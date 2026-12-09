package dev.ferrite.runtime.data.engine

import android.graphics.Bitmap
import dev.ferrite.runtime.domain.engine.LocalAiEngine
import dev.ferrite.runtime.domain.model.PreferredBackend
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/**
 * Native llama.cpp JNI engine for Q4_K_M .gguf models (Qwen3.5-0.8B Compact Workspace).
 */
class LlamaCppEngineImpl : LocalAiEngine {

    interface TokenCallback {
        fun onToken(token: String)
    }

    override val engineName: String = "llama.cpp"

    @Volatile
    override var activeBackendLabel: String = "CPU (ARM64 NEON)"
        private set

    private val nativeHandle = AtomicLong(0L)
    private val isClosing = AtomicBoolean(false)
    private val executor = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "FerriteLlamaCppThread").apply { isDaemon = true }
    }
    private val dispatcher = executor.asCoroutineDispatcher()

    override suspend fun loadModel(
        modelFile: File,
        contextLength: Int,
        preferredBackend: PreferredBackend
    ) = withContext(dispatcher) {
        require(modelFile.name.endsWith(".gguf", ignoreCase = true)) {
            "Extension mismatch: llama.cpp requires a .gguf file"
        }
        releaseHandleInternal()
        isClosing.set(false)

        val threads = Runtime.getRuntime().availableProcessors().coerceIn(2, 6)
        val ptr = nativeLoadModel(modelFile.absolutePath, contextLength, threads)
        if (ptr == 0L) {
            throw IllegalStateException("nativeLoadModel failed for ${modelFile.name}")
        }
        nativeHandle.set(ptr)
        activeBackendLabel = "CPU (${threads}T NEON)"
    }

    override fun generateStream(
        systemPrompt: String,
        userPrompt: String,
        image: Bitmap?,
        maxTokens: Int
    ): Flow<String> = callbackFlow {
        val job = launch(dispatcher) {
            val ptr = nativeHandle.get()
            if (ptr == 0L) {
                close(IllegalStateException("GGUF model not loaded"))
                return@launch
            }
            val code = nativeGenerate(
                ptr,
                systemPrompt,
                userPrompt,
                maxTokens,
                object : TokenCallback {
                    override fun onToken(token: String) {
                        trySend(token)
                    }
                }
            )
            if (code < 0) {
                close(IllegalStateException("GGUF inference returned error code $code"))
            } else {
                close()
            }
        }
        awaitClose {
            cancelProcess()
            job.cancel()
        }
    }

    override fun cancelProcess() {
        val ptr = nativeHandle.get()
        if (ptr != 0L) {
            nativeCancel(ptr)
        }
    }

    private fun releaseHandleInternal() {
        val ptr = nativeHandle.getAndSet(0L)
        if (ptr != 0L) {
            nativeCancel(ptr)
            nativeFreeModel(ptr)
        }
    }

    override fun close() {
        if (!isClosing.compareAndSet(false, true)) return
        executor.execute { releaseHandleInternal() }
    }

    private external fun nativeLoadModel(modelPath: String, nCtx: Int, nThreads: Int): Long
    private external fun nativeGenerate(
        handle: Long,
        systemPrompt: String,
        userPrompt: String,
        maxTokens: Int,
        callback: TokenCallback
    ): Int
    private external fun nativeCancel(handle: Long)
    private external fun nativeFreeModel(handle: Long)

    companion object {
        init {
            System.loadLibrary("llama_jni")
        }
    }
}
