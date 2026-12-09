package dev.ferrite.runtime.data.engine

import android.content.Context
import android.graphics.Bitmap
import android.util.Log
import com.google.ai.edge.litertlm.Backend
import com.google.ai.edge.litertlm.Content
import com.google.ai.edge.litertlm.Contents
import com.google.ai.edge.litertlm.Conversation
import com.google.ai.edge.litertlm.ConversationConfig
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import dev.ferrite.runtime.domain.engine.LocalAiEngine
import dev.ferrite.runtime.domain.model.PreferredBackend
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Google LiteRT-LM (.litertlm) engine wrapper for Gemma 4 E2B:
 * - Dedicated single-thread ExecutorService for all init/inference/teardown
 * - Always calls cancelProcess() before close() with AtomicBoolean double-close guard
 * - AUTO / FORCE_CPU / FORCE_GPU delegate selection
 * - Automatic 3,000 ms GPU first-token watchdog -> transparent Backend.CPU() fallback
 */
class LiteRtEngineImpl(
    private val context: Context
) : LocalAiEngine {

    override val engineName: String = "LiteRT-LM"

    @Volatile
    override var activeBackendLabel: String = "Standby"
        private set

    @Volatile
    var lastFallbackNotice: String? = null
        private set

    private val singleThreadExecutor = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "FerriteLiteRtThread").apply { isDaemon = true }
    }
    private val engineDispatcher = singleThreadExecutor.asCoroutineDispatcher()

    private val isClosing = AtomicBoolean(false)
    private var engine: Engine? = null
    private var activeConversation: Conversation? = null
    private var loadedFile: File? = null
    private var loadedContextLength: Int = 4096
    private var loadedPreference: PreferredBackend = PreferredBackend.AUTO

    override suspend fun loadModel(
        modelFile: File,
        contextLength: Int,
        preferredBackend: PreferredBackend
    ) = withContext(engineDispatcher) {
        require(modelFile.name.endsWith(".litertlm", ignoreCase = true)) {
            "Extension mismatch: LiteRT-LM requires a .litertlm file"
        }

        releaseInternal()
        isClosing.set(false)
        lastFallbackNotice = null
        loadedFile = modelFile
        loadedContextLength = contextLength
        loadedPreference = preferredBackend

        when (preferredBackend) {
            PreferredBackend.FORCE_CPU -> {
                initEngineWithBackend(modelFile, Backend.CPU(), "CPU")
            }
            PreferredBackend.FORCE_GPU -> {
                initEngineWithBackend(modelFile, Backend.GPU(), "GPU")
            }
            PreferredBackend.AUTO -> {
                try {
                    initEngineWithBackend(modelFile, Backend.GPU(), "GPU (Auto)")
                } catch (gpuError: Throwable) {
                    Log.w(TAG, "GPU init failed, falling back to Backend.CPU()", gpuError)
                    lastFallbackNotice = "GPU init failed (${gpuError.message ?: "driver error"}); switched to Backend.CPU()"
                    initEngineWithBackend(modelFile, Backend.CPU(), "CPU (Fallback)")
                }
            }
        }
    }

    private fun initEngineWithBackend(modelFile: File, backend: Backend, label: String) {
        val config = EngineConfig(
            modelPath = modelFile.absolutePath,
            backend = backend,
            maxNumTokens = loadedContextLength,
            cacheDir = context.cacheDir.absolutePath
        )
        val created = Engine(config)
        created.initialize()
        engine = created
        activeBackendLabel = label
    }

    override fun generateStream(
        systemPrompt: String,
        userPrompt: String,
        image: Bitmap?,
        maxTokens: Int
    ): Flow<String> = callbackFlow {
        val allowGpuFallback = loadedPreference == PreferredBackend.AUTO &&
            activeBackendLabel.startsWith("GPU")

        val firstTokenSignal = CompletableDeferred<Boolean>()
        val emittedAnyToken = AtomicBoolean(false)
        val fallbackTriggered = AtomicBoolean(false)

        val payload: Contents = if (image != null) {
            val stream = ByteArrayOutputStream()
            image.compress(Bitmap.CompressFormat.JPEG, 85, stream)
            Contents.of(
                Content.ImageBytes(stream.toByteArray()),
                Content.Text(userPrompt)
            )
        } else {
            Contents.of(userPrompt)
        }

        suspend fun streamFromEngine(targetEngine: Engine, canFallbackOnError: Boolean) {
            val conversation = withContext(engineDispatcher) {
                targetEngine.createConversation(
                    ConversationConfig(systemInstruction = Contents.of(systemPrompt))
                ).also { activeConversation = it }
            }

            try {
                conversation.sendMessageAsync(payload).collect { chunk ->
                    if (fallbackTriggered.get()) return@collect
                    val text = chunk.toString()
                    if (text.isNotEmpty()) {
                        emittedAnyToken.set(true)
                        firstTokenSignal.complete(true)
                        trySend(text)
                    }
                }
                if (!fallbackTriggered.get()) {
                    firstTokenSignal.complete(emittedAnyToken.get())
                    close()
                }
            } catch (throwable: Throwable) {
                if (canFallbackOnError && !emittedAnyToken.get() && fallbackTriggered.compareAndSet(false, true)) {
                    Log.w(TAG, "GPU stream error; retrying on Backend.CPU()", throwable)
                    firstTokenSignal.complete(false)
                } else if (!fallbackTriggered.get()) {
                    close(throwable)
                }
            }
        }

        val runnerJob = launch(Dispatchers.Default) {
            val currentEngine = engine ?: run {
                close(IllegalStateException("LiteRT-LM engine not loaded"))
                return@launch
            }

            val streamJob = launch(Dispatchers.Default) {
                streamFromEngine(currentEngine, canFallbackOnError = allowGpuFallback)
            }

            if (allowGpuFallback) {
                val gotFirstToken = withTimeoutOrNull(GPU_WATCHDOG_TIMEOUT_MS) {
                    firstTokenSignal.await()
                } ?: false

                if (!gotFirstToken && !emittedAnyToken.get()) {
                    fallbackTriggered.set(true)
                    Log.w(TAG, "LiteRT-LM GPU emitted 0 tokens within 3000ms; switching to Backend.CPU()")
                    lastFallbackNotice = "GPU watchdog timeout (3,000 ms, 0 tokens); switched to Backend.CPU()"
                    runCatching { activeConversation?.cancelProcess() }
                    streamJob.cancel()
                    val modelFile = loadedFile ?: run {
                        close(IllegalStateException("LiteRT-LM model file unavailable for CPU fallback"))
                        return@launch
                    }
                    withContext(engineDispatcher) {
                        releaseInternal()
                        initEngineWithBackend(modelFile, Backend.CPU(), "CPU (Fallback)")
                    }
                    fallbackTriggered.set(false)
                    engine?.let { cpuEngine ->
                        streamFromEngine(cpuEngine, canFallbackOnError = false)
                    }
                } else {
                    streamJob.join()
                }
            } else {
                streamJob.join()
            }
        }

        awaitClose {
            runnerJob.cancel()
            cancelProcess()
        }
    }

    override fun cancelProcess() {
        singleThreadExecutor.execute {
            runCatching { activeConversation?.cancelProcess() }
        }
    }

    private fun releaseInternal() {
        runCatching { activeConversation?.cancelProcess() }
        runCatching { activeConversation?.close() }
        activeConversation = null
        runCatching { engine?.close() }
        engine = null
        activeBackendLabel = "Standby"
    }

    override fun close() {
        if (!isClosing.compareAndSet(false, true)) return
        singleThreadExecutor.execute {
            releaseInternal()
        }
    }

    companion object {
        private const val TAG = "LiteRtEngineImpl"
        private const val GPU_WATCHDOG_TIMEOUT_MS = 3_000L
    }
}
