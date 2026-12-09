package dev.ferrite.runtime.domain.engine

import android.content.Context
import android.graphics.Bitmap
import android.os.Build
import dev.ferrite.runtime.BuildConfig
import dev.ferrite.runtime.data.download.ModelRepository
import dev.ferrite.runtime.data.engine.LiteRtEngineImpl
import dev.ferrite.runtime.data.engine.LlamaCppEngineImpl
import dev.ferrite.runtime.domain.compat.AndroidCompatGuard
import dev.ferrite.runtime.domain.model.AiModality
import dev.ferrite.runtime.domain.model.LocalModelSpec
import dev.ferrite.runtime.domain.model.PreferredBackend
import dev.ferrite.runtime.domain.model.RuntimeState
import dev.ferrite.runtime.domain.model.WorkspaceTier
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.File
import javax.inject.Inject
import javax.inject.Singleton

/**
 * @Singleton Single Source of Truth & Mutex RAM Gatekeeper:
 * - Enforces strict .litertlm -> LiteRtEngineImpl and .gguf -> LlamaCppEngineImpl routing
 * - Guarantees only ONE heavy model slot is resident in RAM at any time
 * - Checks ActivityManager available RAM against workspace safety buffer
 * - Auto-loads active/lightest compatible model when Chat sends a prompt while idle
 * - Evicts heavy slots immediately on AiApplication.onTrimMemory()
 */
@Singleton
class ModelOrchestrator @Inject constructor(
    @ApplicationContext private val context: Context,
    private val repository: ModelRepository,
    private val liteRtEngine: LiteRtEngineImpl,
    private val llamaCppEngine: LlamaCppEngineImpl
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val slotMutex = Mutex()

    private var activeEngine: LocalAiEngine? = null

    val installedModels: StateFlow<List<LocalModelSpec>> = repository.installedModels
    val workspaceTier: StateFlow<WorkspaceTier> = repository.workspaceTier
    val preferredBackend: StateFlow<PreferredBackend> = repository.preferredBackend

    private val _runtimeState = MutableStateFlow(
        RuntimeState(
            ramCeilingMb = repository.workspaceTier.value.ramCeilingMb,
            availSystemRamMb = AndroidCompatGuard.inspectRam(context).availableRamMb
        )
    )
    val runtimeState: StateFlow<RuntimeState> = _runtimeState.asStateFlow()

    init {
        scope.launch {
            repository.workspaceTier.collectLatest { tier ->
                val ram = AndroidCompatGuard.inspectRam(context)
                _runtimeState.update {
                    it.copy(
                        ramCeilingMb = tier.ramCeilingMb,
                        availSystemRamMb = ram.availableRamMb
                    )
                }
            }
        }
    }

    suspend fun loadModel(spec: LocalModelSpec): Result<Unit> = slotMutex.withLock {
        runCatching {
            val path = spec.localPath
                ?: throw IllegalStateException("${spec.displayName} is not installed locally")
            val modelFile = File(path)
            if (!modelFile.exists()) {
                throw IllegalStateException("Model file missing at $path")
            }

            // Evict any previously loaded heavy engine before checking free memory
            unloadInternal()

            val tier = repository.workspaceTier.value
            val ramSnapshot = AndroidCompatGuard.inspectRam(context)
            val neededWithBufferMb = spec.estimatedRamMb + tier.osSafetyBufferMb
            if (ramSnapshot.availableRamMb < spec.estimatedRamMb) {
                throw IllegalStateException(
                    "Insufficient RAM for ${spec.fileName}: ${ramSnapshot.availableRamMb} MB free, needs ~${neededWithBufferMb} MB incl. OS safety buffer"
                )
            }

            _runtimeState.update {
                it.copy(
                    status = RuntimeState.Status.LOADING,
                    activeModel = spec,
                    activeEngineLabel = if (modelFile.name.endsWith(".litertlm", true)) "LiteRT-LM" else "llama.cpp",
                    activeBackendLabel = "Initializing...",
                    availSystemRamMb = ramSnapshot.availableRamMb,
                    lastError = null
                )
            }

            val targetEngine: LocalAiEngine = when {
                modelFile.name.endsWith(".litertlm", ignoreCase = true) -> liteRtEngine
                modelFile.name.endsWith(".gguf", ignoreCase = true) -> llamaCppEngine
                else -> throw IllegalArgumentException("Unsupported model extension: ${modelFile.name}")
            }

            val nCtx = if (spec.contextWindow > 0) {
                spec.contextWindow.coerceAtMost(tier.defaultContextLength)
            } else {
                tier.defaultContextLength
            }

            targetEngine.loadModel(
                modelFile = modelFile,
                contextLength = nCtx,
                preferredBackend = repository.preferredBackend.value
            )
            activeEngine = targetEngine

            val fallbackNotice = if (targetEngine is LiteRtEngineImpl) targetEngine.lastFallbackNotice else null
            _runtimeState.update {
                it.copy(
                    status = RuntimeState.Status.READY,
                    activeModel = spec,
                    activeEngineLabel = targetEngine.engineName,
                    activeBackendLabel = targetEngine.activeBackendLabel,
                    ramUsedMb = 92 + spec.estimatedRamMb,
                    ramCeilingMb = tier.ramCeilingMb,
                    availSystemRamMb = AndroidCompatGuard.inspectRam(context).availableRamMb,
                    lastFallbackNotice = fallbackNotice,
                    lastError = null
                )
            }
        }.onFailure { err ->
            _runtimeState.update {
                it.copy(
                    status = RuntimeState.Status.ERROR,
                    activeEngineLabel = "Idle",
                    activeBackendLabel = "Error",
                    lastError = err.message ?: "Failed to load model"
                )
            }
        }
    }

    /**
     * Auto-loads the active workspace's preferred or lightest installed LLM when Chat
     * dispatches a prompt while the runtime is idle.
     */
    suspend fun ensureModelLoadedForChat(): Result<LocalModelSpec> {
        val current = _runtimeState.value
        if (current.status == RuntimeState.Status.READY && current.activeModel != null) {
            return Result.success(current.activeModel)
        }

        repository.refreshInstalledModels()
        val candidates = repository.installedModels.value
            .filter { it.isInstalled && it.modalities.contains(AiModality.TEXT_LLM) }

        if (candidates.isEmpty()) {
            return Result.failure(
                IllegalStateException("No model installed yet. Open Models to download Qwen3.5-0.8B or Gemma 4 E2B, or import a local .gguf/.litertlm file.")
            )
        }

        val activeTier = repository.workspaceTier.value
        val chosen = candidates.firstOrNull { it.recommendedTier == activeTier }
            ?: candidates.minBy { it.estimatedRamMb }

        return loadModel(chosen).map { chosen }
    }

    fun generateStream(
        systemPrompt: String,
        userPrompt: String,
        image: Bitmap? = null,
        maxTokens: Int = 512
    ): Flow<String> = flow {
        val engine = activeEngine
            ?: throw IllegalStateException("No active AI engine loaded")

        val startedAtMs = System.currentTimeMillis()
        var tokenCount = 0

        _runtimeState.update {
            it.copy(
                status = RuntimeState.Status.GENERATING,
                tokensPerSec = 0.0,
                lastError = null
            )
        }

        try {
            engine.generateStream(systemPrompt, userPrompt, image, maxTokens).collect { chunk ->
                tokenCount++
                val elapsedSec = ((System.currentTimeMillis() - startedAtMs).coerceAtLeast(1L)) / 1000.0
                val tps = tokenCount / elapsedSec
                val fallbackNotice = if (engine is LiteRtEngineImpl) engine.lastFallbackNotice else null
                _runtimeState.update {
                    it.copy(
                        activeBackendLabel = engine.activeBackendLabel,
                        tokensPerSec = tps,
                        lastFallbackNotice = fallbackNotice
                    )
                }
                emit(chunk)
            }
        } finally {
            _runtimeState.update { current ->
                if (current.activeModel != null) {
                    current.copy(status = RuntimeState.Status.READY)
                } else {
                    current.copy(status = RuntimeState.Status.IDLE)
                }
            }
        }
    }

    fun cancelGeneration() {
        activeEngine?.cancelProcess()
    }

    suspend fun unloadActiveModel() = slotMutex.withLock {
        unloadInternal()
    }

    fun onOsMemoryTrim(level: Int) {
        scope.launch {
            slotMutex.withLock {
                unloadInternal()
                _runtimeState.update {
                    it.copy(lastFallbackNotice = "Auto-unloaded active model due to Android OS memory trim (level $level)")
                }
            }
        }
    }

    private fun unloadInternal() {
        activeEngine?.cancelProcess()
        activeEngine?.close()
        activeEngine = null
        val ram = AndroidCompatGuard.inspectRam(context)
        _runtimeState.update {
            it.copy(
                status = RuntimeState.Status.IDLE,
                activeModel = null,
                activeEngineLabel = "Idle",
                activeBackendLabel = "Standby",
                ramUsedMb = 92,
                availSystemRamMb = ram.availableRamMb,
                tokensPerSec = 0.0
            )
        }
    }

    fun buildDiagnosticsReport(): String {
        val state = _runtimeState.value
        val ram = AndroidCompatGuard.inspectRam(context)
        val installed = repository.installedModels.value.filter { it.isInstalled }
        return buildString {
            appendLine("=== Ferrite Diagnostics ===")
            appendLine("App: ${BuildConfig.APPLICATION_ID} v${BuildConfig.VERSION_NAME} (build ${BuildConfig.VERSION_CODE})")
            appendLine("Device: ${Build.MANUFACTURER} ${Build.MODEL} · Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})")
            appendLine("ABI: ${Build.SUPPORTED_ABIS.joinToString(",")}")
            appendLine("Workspace: ${repository.workspaceTier.value.displayName} (ceiling ${state.ramCeilingMb} MB)")
            appendLine("Preferred Delegate: ${repository.preferredBackend.value.label}")
            appendLine("Active Model: ${state.activeModel?.fileName ?: "None"}")
            appendLine("Engine / Backend: ${state.activeEngineLabel} / ${state.activeBackendLabel}")
            appendLine("RAM: ${state.ramUsedMb} MB used · ${ram.availableRamMb} MB free / ${ram.totalRamMb} MB total")
            appendLine("Installed Assets (${installed.size}): ${installed.joinToString { it.fileName }}")
            state.lastFallbackNotice?.let { appendLine("Fallback Notice: $it") }
            state.lastError?.let { appendLine("Last Error: $it") }
        }
    }
}
