package dev.ferrite.runtime.data.engine

import android.content.Context
import android.graphics.Bitmap
import android.util.Log
import com.google.ai.edge.litertlm.Backend
import com.google.ai.edge.litertlm.Content
import com.google.ai.edge.litertlm.Conversation
import com.google.ai.edge.litertlm.ConversationConfig
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import com.google.ai.edge.litertlm.Message
import com.google.ai.edge.litertlm.MessageCallback
import dev.ferrite.runtime.domain.engine.LocalAiEngine
import dev.ferrite.runtime.domain.model.PreferredBackend
import kotlinx.coroutines.CompletableDeferred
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

        fun dispatchPrompt(targetEngine: Engine) {
            val conversation = targetEngine.createConversation(
                ConversationConfig(systemInstruction = Message.of(systemPrompt))
            )
            activeConversation = conversation

            val contents = mutableListOf<Content>()
            if (image != null) {
                val stream = ByteArrayOutputStream()
                image.compress(Bitmap.CompressFormat.JPEG, 85, stream)
                contents.add(Content.ImageBytes(stream.toByteArray()))
            }
            contents.add(Content.Text(userPrompt))

            conversation.sendMessageAsync(
                Message.of(contents),
                object : MessageCallback {
                    override fun onMessage(message: Message) {
                        if (fallbackTriggered.get()) return
                        val text = message.toString()
                        if (text.isNotEmpty()) {
                            emittedAnyToken.set(true)
                            firstTokenSignal.complete(true)
                            trySend(text)
                        }
                    }

                    override fun onDone() {
                        if (!fallbackTriggered.get()) {
                            firstTokenSignal.complete(emittedAnyToken.get())
                            close()
                        }
                    }

                    override fun onError(throwable: Throwable) {
                        if (allowGpuFallback && !emittedAnyToken.get() && fallbackTriggered.compareAndSet(false, true)) {
                            Log.w(TAG, "GPU stream error; retrying on Backend.CPU()", throwable)
                            firstTokenSignal.complete(false)
                        } else {
                            close(throwable)
                        }
                    }
                }
            )
        }

        val runnerJob = launch(engineDispatcher) {
            val currentEngine = engine ?: run {
                close(IllegalStateException("LiteRT-LM engine not loaded"))
                return@launch
            }
            dispatchPrompt(currentEngine)

            if (allowGpuFallback) {
                val gotFirstToken = withTimeoutOrNull(GPU_WATCHDOG_TIMEOUT_MS) {
                    firstTokenSignal.await()
                } ?: false

                if (!gotFirstToken && !emittedAnyToken.get() && fallbackTriggered.compareAndSet(false, true)) {
                    Log.w(TAG, "LiteRT-LM GPU emitted 0 tokens within 3000ms; switching to Backend.CPU()")
                    lastFallbackNotice = "GPU watchdog timeout (3,000 ms, 0 tokens); switched to Backend.CPU()"
                    val modelFile = loadedFile ?: return@launch
                    releaseInternal()
                    initEngineWithBackend(modelFile, Backend.CPU(), "CPU (Fallback)")
                    fallbackTriggered.set(false)
                    engine?.let { dispatchPrompt(it) }
                }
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
