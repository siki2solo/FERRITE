#include <jni.h>
#include <android/log.h>
#include <atomic>
#include <cstdint>
#include <cstring>
#include <mutex>
#include <string>
#include <vector>

#ifdef HAVE_LLAMA_CPP
#include "llama.h"
#endif

#define LOG_TAG "FerriteLlamaJNI"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

namespace {

struct LlamaSessionHandle {
#ifdef HAVE_LLAMA_CPP
    llama_model* model = nullptr;
    llama_context* ctx = nullptr;
    const llama_vocab* vocab = nullptr;
#endif
    int n_ctx = 1536;
    std::atomic<bool> cancelRequested{false};
    std::mutex sessionMutex;
};

/**
 * Returns the length of the longest valid UTF-8 prefix in buf so multi-byte
 * token fragments (e.g. 4-byte emojis) are never split across JNI emissions.
 */
size_t utf8ValidPrefixLen(const std::string& buf) {
    size_t i = 0;
    const size_t n = buf.size();
    while (i < n) {
        const unsigned char c = static_cast<unsigned char>(buf[i]);
        size_t need = 1;
        if ((c & 0x80) == 0x00) {
            need = 1;
        } else if ((c & 0xE0) == 0xC0) {
            need = 2;
        } else if ((c & 0xF0) == 0xE0) {
            need = 3;
        } else if ((c & 0xF8) == 0xF0) {
            need = 4;
        } else {
            // Invalid leading byte: advance by 1 so stream recovers cleanly.
            i += 1;
            continue;
        }
        if (i + need > n) {
            break;
        }
        i += need;
    }
    return i;
}

/**
 * Converts valid UTF-8 into UTF-16 code units (with surrogate pairs for 4-byte
 * non-BMP characters) so ART CheckJNI never aborts on NewStringUTF.
 */
std::vector<jchar> utf8ToUtf16(const std::string& utf8) {
    std::vector<jchar> out;
    out.reserve(utf8.size());
    size_t i = 0;
    const size_t n = utf8.size();
    while (i < n) {
        uint32_t cp = 0;
        const unsigned char c0 = static_cast<unsigned char>(utf8[i]);
        if ((c0 & 0x80) == 0x00) {
            cp = c0;
            i += 1;
        } else if ((c0 & 0xE0) == 0xC0 && i + 1 < n) {
            cp = ((c0 & 0x1F) << 6) | (static_cast<unsigned char>(utf8[i + 1]) & 0x3F);
            i += 2;
        } else if ((c0 & 0xF0) == 0xE0 && i + 2 < n) {
            cp = ((c0 & 0x0F) << 12) |
                 ((static_cast<unsigned char>(utf8[i + 1]) & 0x3F) << 6) |
                 (static_cast<unsigned char>(utf8[i + 2]) & 0x3F);
            i += 3;
        } else if ((c0 & 0xF8) == 0xF0 && i + 3 < n) {
            cp = ((c0 & 0x07) << 18) |
                 ((static_cast<unsigned char>(utf8[i + 1]) & 0x3F) << 12) |
                 ((static_cast<unsigned char>(utf8[i + 2]) & 0x3F) << 6) |
                 (static_cast<unsigned char>(utf8[i + 3]) & 0x3F);
            i += 4;
        } else {
            cp = 0xFFFD;
            i += 1;
        }

        if (cp <= 0xFFFF) {
            out.push_back(static_cast<jchar>(cp));
        } else {
            cp -= 0x10000;
            out.push_back(static_cast<jchar>(0xD800 + (cp >> 10)));
            out.push_back(static_cast<jchar>(0xDC00 + (cp & 0x3FF)));
        }
    }
    return out;
}

void emitTokenUtf16(JNIEnv* env, jobject callback, jmethodID onTokenMethod, const std::string& utf8Piece) {
    if (utf8Piece.empty()) return;
    std::vector<jchar> utf16 = utf8ToUtf16(utf8Piece);
    if (utf16.empty()) return;
    jstring jTok = env->NewString(utf16.data(), static_cast<jsize>(utf16.size()));
    if (jTok != nullptr) {
        env->CallVoidMethod(callback, onTokenMethod, jTok);
        env->DeleteLocalRef(jTok);
    }
}

std::string buildChatMlPrompt(const std::string& systemPrompt, const std::string& userPrompt) {
    std::string formatted(256 + systemPrompt.size() + userPrompt.size(), '\0');
    formatted.clear();
    formatted += "<|im_start|>system\n";
    formatted += systemPrompt;
    formatted += "<|im_end|>\n<|im_start|>user\n";
    formatted += userPrompt;
    formatted += "<|im_end|>\n<|im_start|>assistant\n";
    return formatted;
}

} // namespace

extern "C" {

JNIEXPORT jlong JNICALL
Java_dev_ferrite_runtime_data_engine_LlamaCppEngineImpl_nativeLoadModel(
    JNIEnv* env,
    jobject /* thiz */,
    jstring jModelPath,
    jint nCtx,
    jint nThreads
) {
    const char* rawPath = env->GetStringUTFChars(jModelPath, nullptr);
    if (rawPath == nullptr) return 0L;
    std::string modelPath(rawPath);
    env->ReleaseStringUTFChars(jModelPath, rawPath);

    auto* handle = new LlamaSessionHandle();
    handle->n_ctx = nCtx > 0 ? static_cast<int>(nCtx) : 1536;

#ifdef HAVE_LLAMA_CPP
    static std::once_flag backendOnce;
    std::call_once(backendOnce, []() {
        llama_backend_init();
    });

    llama_model_params mparams = llama_model_default_params();
    mparams.n_gpu_layers = 0;

    handle->model = llama_model_load_from_file(modelPath.c_str(), mparams);
    if (handle->model == nullptr) {
        LOGE("Failed to load GGUF model from %s", modelPath.c_str());
        delete handle;
        return 0L;
    }

    llama_context_params cparams = llama_context_default_params();
    cparams.n_ctx = static_cast<uint32_t>(handle->n_ctx);
    cparams.n_batch = 512;
    cparams.n_threads = nThreads > 0 ? static_cast<int32_t>(nThreads) : 4;
    cparams.n_threads_batch = cparams.n_threads;

    handle->ctx = llama_init_from_model(handle->model, cparams);
    if (handle->ctx == nullptr) {
        LOGE("Failed to initialize llama_context for %s", modelPath.c_str());
        llama_model_free(handle->model);
        delete handle;
        return 0L;
    }
    handle->vocab = llama_model_get_vocab(handle->model);
    LOGI("Loaded GGUF model: %s (n_ctx=%d, threads=%d)", modelPath.c_str(), handle->n_ctx, cparams.n_threads);
#else
    LOGI("Stub nativeLoadModel invoked (HAVE_LLAMA_CPP not defined): %s", modelPath.c_str());
#endif

    return reinterpret_cast<jlong>(handle);
}

JNIEXPORT jint JNICALL
Java_dev_ferrite_runtime_data_engine_LlamaCppEngineImpl_nativeGenerate(
    JNIEnv* env,
    jobject /* thiz */,
    jlong handlePtr,
    jstring jSystemPrompt,
    jstring jUserPrompt,
    jint maxTokens,
    jobject callback
) {
    if (handlePtr == 0L || callback == nullptr) return -1;
    auto* handle = reinterpret_cast<LlamaSessionHandle*>(handlePtr);

    std::lock_guard<std::mutex> lock(handle->sessionMutex);
    handle->cancelRequested.store(false);

    const char* rawSys = env->GetStringUTFChars(jSystemPrompt, nullptr);
    const char* rawUser = env->GetStringUTFChars(jUserPrompt, nullptr);
    std::string sysPrompt = rawSys ? rawSys : "You are Ferrite, a concise offline Android assistant.";
    std::string userPrompt = rawUser ? rawUser : "";
    if (rawSys) env->ReleaseStringUTFChars(jSystemPrompt, rawSys);
    if (rawUser) env->ReleaseStringUTFChars(jUserPrompt, rawUser);

    jclass cbClass = env->GetObjectClass(callback);
    jmethodID onTokenMethod = env->GetMethodID(cbClass, "onToken", "(Ljava/lang/String;)V");
    if (onTokenMethod == nullptr) {
        LOGE("Callback missing onToken(String) method");
        return -2;
    }

    const std::string formattedPrompt = buildChatMlPrompt(sysPrompt, userPrompt);

#ifdef HAVE_LLAMA_CPP
    if (handle->ctx == nullptr || handle->vocab == nullptr) return -3;

    // Clear KV cache before every turn to prevent multi-turn position collisions.
    llama_memory_clear(llama_get_memory(handle->ctx), true);

    const int nPromptEstimate = static_cast<int>(formattedPrompt.size()) + 32;
    std::vector<llama_token> promptTokens(static_cast<size_t>(nPromptEstimate));
    int nTokens = llama_tokenize(
        handle->vocab,
        formattedPrompt.c_str(),
        static_cast<int32_t>(formattedPrompt.size()),
        promptTokens.data(),
        static_cast<int32_t>(promptTokens.size()),
        true,
        true
    );
    if (nTokens <= 0) {
        LOGE("Prompt tokenization returned 0 tokens");
        return -4;
    }
    promptTokens.resize(static_cast<size_t>(nTokens));

    // Decode prompt in <= 512 token batches matching cparams.n_batch.
    constexpr int kBatchChunk = 512;
    for (int offset = 0; offset < nTokens; offset += kBatchChunk) {
        if (handle->cancelRequested.load()) return 0;
        const int chunkLen = std::min(kBatchChunk, nTokens - offset);
        llama_batch chunk = llama_batch_get_one(promptTokens.data() + offset, chunkLen);
        if (llama_decode(handle->ctx, chunk) != 0) {
            LOGE("GGUF prompt decode failed at offset %d", offset);
            return -5;
        }
    }

    llama_sampler* sampler = llama_sampler_chain_init(llama_sampler_chain_default_params());
    llama_sampler_chain_add(sampler, llama_sampler_init_top_k(40));
    llama_sampler_chain_add(sampler, llama_sampler_init_top_p(0.92f, 1));
    llama_sampler_chain_add(sampler, llama_sampler_init_temp(0.65f));
    llama_sampler_chain_add(sampler, llama_sampler_init_dist(LLAMA_DEFAULT_SEED));

    std::string pendingUtf8;
    const int limit = maxTokens > 0 ? static_cast<int>(maxTokens) : 512;
    int generated = 0;

    for (int step = 0; step < limit; ++step) {
        if (handle->cancelRequested.load()) break;

        const llama_token nextToken = llama_sampler_sample(sampler, handle->ctx, -1);
        if (llama_vocab_is_eog(handle->vocab, nextToken)) {
            break;
        }

        char pieceBuf[256];
        const int pieceLen = llama_token_to_piece(
            handle->vocab,
            nextToken,
            pieceBuf,
            static_cast<int32_t>(sizeof(pieceBuf)),
            0,
            true
        );
        if (pieceLen > 0) {
            pendingUtf8.append(pieceBuf, static_cast<size_t>(pieceLen));
            const size_t validLen = utf8ValidPrefixLen(pendingUtf8);
            if (validLen > 0) {
                emitTokenUtf16(env, callback, onTokenMethod, pendingUtf8.substr(0, validLen));
                pendingUtf8.erase(0, validLen);
            }
        }

        llama_token tokCopy = nextToken;
        llama_batch nextBatch = llama_batch_get_one(&tokCopy, 1);
        if (llama_decode(handle->ctx, nextBatch) != 0) {
            LOGE("GGUF decode failed at step %d", step);
            break;
        }
        generated++;
    }

    if (!pendingUtf8.empty()) {
        emitTokenUtf16(env, callback, onTokenMethod, pendingUtf8);
    }

    llama_sampler_free(sampler);
    return generated;
#else
    const std::string notice =
        "llama.cpp native sources were not present at CMake configure time. "
        "Build via GitHub Actions (.github/workflows/build-apk.yml) to bundle full GGUF inference.";
    emitTokenUtf16(env, callback, onTokenMethod, notice);
    return 1;
#endif
}

JNIEXPORT void JNICALL
Java_dev_ferrite_runtime_data_engine_LlamaCppEngineImpl_nativeCancel(
    JNIEnv* /* env */,
    jobject /* thiz */,
    jlong handlePtr
) {
    if (handlePtr == 0L) return;
    auto* handle = reinterpret_cast<LlamaSessionHandle*>(handlePtr);
    handle->cancelRequested.store(true);
}

JNIEXPORT void JNICALL
Java_dev_ferrite_runtime_data_engine_LlamaCppEngineImpl_nativeFreeModel(
    JNIEnv* /* env */,
    jobject /* thiz */,
    jlong handlePtr
) {
    if (handlePtr == 0L) return;
    auto* handle = reinterpret_cast<LlamaSessionHandle*>(handlePtr);
    handle->cancelRequested.store(true);
    {
        std::lock_guard<std::mutex> lock(handle->sessionMutex);
#ifdef HAVE_LLAMA_CPP
        if (handle->ctx != nullptr) {
            llama_free(handle->ctx);
            handle->ctx = nullptr;
        }
        if (handle->model != nullptr) {
            llama_model_free(handle->model);
            handle->model = nullptr;
        }
#endif
    }
    delete handle;
}

} // extern "C"
