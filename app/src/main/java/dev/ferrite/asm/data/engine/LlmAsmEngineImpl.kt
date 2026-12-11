package dev.ferrite.asm.data.engine

import android.util.Log
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.Closeable
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class LlmAsmEngineImpl @Inject constructor() : Closeable {

    val engineName: String = "llm.asm"
    @Volatile var backendLabel: String = "ARM64 NEON"
        private set
    @Volatile var loadedContextWindow: Int = 0
        private set

    private val nativeHandle = AtomicLong(0L)
    private val closed = AtomicBoolean(false)

    interface NativeTokenCallback {
        fun onToken(token: String)
    }

    private external fun nativeLoadModel(modelPath: String, nCtx: Int, nThreads: Int): Long
    private external fun nativeGetLastError(handlePtr: Long): String
    private external fun nativeGetQuantLabel(handlePtr: Long): String
    private external fun nativeGetDiagnostics(handlePtr: Long): String
    private external fun nativeGenerate(
        handlePtr: Long,
        systemPrompt: String,
        userPrompt: String,
        maxTokens: Int,
        callback: NativeTokenCallback,
    ): Int
    private external fun nativeGenerateChat(
        handlePtr: Long,
        systemPrompt: String,
        roles: Array<String>,
        contents: Array<String>,
        maxTokens: Int,
        callback: NativeTokenCallback,
    ): Int
    private external fun nativeCancel(handlePtr: Long)
    private external fun nativeFreeModel(handlePtr: Long)

    suspend fun loadModel(modelFile: File, nCtx: Int, nThreads: Int): Result<Unit> =
        withContext(Dispatchers.IO) {
            runCatching {
                require(nativeLibLoaded) { "libllm_asm_jni.so failed to load on this ABI." }
                require(modelFile.exists() && modelFile.length() > 64L) {
                    "GGUF file not found: ${modelFile.name}"
                }
                closeActiveHandle()
                closed.set(false)
                val ptr = nativeLoadModel(modelFile.absolutePath, nCtx, nThreads)
                check(ptr != 0L) { "Native ARM64 llm.asm handle allocation failed." }
                val err = nativeGetLastError(ptr)
                if (err.isNotBlank()) {
                    nativeFreeModel(ptr)
                    error(err)
                }
                val quant = nativeGetQuantLabel(ptr).ifBlank { "GGUF" }
                backendLabel = "ARM64 NEON $quant"
                loadedContextWindow = nCtx
                nativeHandle.set(ptr)
            }
        }

    fun getNativeDiagnostics(): String {
        val ptr = nativeHandle.get()
        if (ptr == 0L) return "Standby (no GGUF loaded)"
        return runCatching { nativeGetDiagnostics(ptr) }
            .getOrElse { "Diagnostics unavailable: ${it.message}" }
    }

    fun generateStream(
        systemPrompt: String,
        userPrompt: String,
        maxTokens: Int = 512,
    ): Flow<String> = generateStream(
        systemPrompt = systemPrompt,
        history = listOf("user" to userPrompt),
        maxTokens = maxTokens,
    )

    fun generateStream(
        systemPrompt: String,
        history: List<Pair<String, String>>,
        maxTokens: Int = 512,
    ): Flow<String> = callbackFlow {
        val ptr = nativeHandle.get()
        if (ptr == 0L) {
            trySend("Error: No GGUF model loaded in ARM64 llm.asm.")
            close()
            return@callbackFlow
        }

        val roles = history.map { it.first }.toTypedArray()
        val contents = history.map { it.second }.toTypedArray()

        val workerJob = launch(Dispatchers.IO) {
            nativeGenerateChat(
                ptr,
                systemPrompt,
                roles,
                contents,
                maxTokens,
                object : NativeTokenCallback {
                    override fun onToken(token: String) {
                        trySend(token)
                    }
                },
            )
            close()
        }

        awaitClose {
            cancelGeneration()
            workerJob.cancel()
        }
    }.flowOn(Dispatchers.IO)

    fun cancelGeneration() {
        val ptr = nativeHandle.get()
        if (ptr != 0L) {
            nativeCancel(ptr)
        }
    }

    private fun closeActiveHandle() {
        val ptr = nativeHandle.getAndSet(0L)
        loadedContextWindow = 0
        if (ptr != 0L) {
            nativeCancel(ptr)
            nativeFreeModel(ptr)
        }
    }

    override fun close() {
        if (closed.compareAndSet(false, true)) {
            closeActiveHandle()
        }
    }

    companion object {
        private const val TAG = "LlmAsmEngineImpl"
        private val nativeLibLoaded: Boolean = try {
            System.loadLibrary("llm_asm_jni")
            true
        } catch (t: Throwable) {
            Log.e(TAG, "Unable to load libllm_asm_jni.so", t)
            false
        }
    }
}
