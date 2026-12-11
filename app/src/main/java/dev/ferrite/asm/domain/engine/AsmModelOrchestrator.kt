package dev.ferrite.asm.domain.engine

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import dev.ferrite.asm.BuildConfig
import dev.ferrite.asm.data.engine.LlmAsmEngineImpl
import dev.ferrite.asm.domain.model.AsmModelSpec
import dev.ferrite.asm.domain.model.AsmRuntimeState
import dev.ferrite.asm.domain.model.AsmRuntimeStatus
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.onCompletion
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.File
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class AsmModelOrchestrator @Inject constructor(
    @ApplicationContext private val context: Context,
    private val llmAsmEngine: LlmAsmEngineImpl,
) {
    private val slotMutex = Mutex()
    private val _state = MutableStateFlow(
        AsmRuntimeState(ramCeilingMb = BuildConfig.DEFAULT_RAM_CEILING_MB),
    )
    val state: StateFlow<AsmRuntimeState> = _state.asStateFlow()

    @Volatile private var lastAutoFitSummary: String = "standby"

    suspend fun loadModel(spec: AsmModelSpec, modelFile: File): Result<Unit> = slotMutex.withLock {
        val requiredRamMb = 64 + spec.estimatedRamMb
        val effectiveCeiling = maxOf(BuildConfig.DEFAULT_RAM_CEILING_MB, requiredRamMb + 128)
        val availMb = readAvailableRamMb()
        if (availMb in 1..450) {
            val msg = "Low OS free RAM (${availMb} MB available). Close background apps and retry."
            _state.update { it.copy(status = AsmRuntimeStatus.ERROR, lastError = msg) }
            return Result.failure(IllegalStateException(msg))
        }

        val (effectiveCtx, autoFitTag) = computeAutoFitContextWindow(spec, availMb)
        lastAutoFitSummary = "$effectiveCtx ctx ($autoFitTag, osAvail=${availMb}MB)"

        _state.update {
            it.copy(
                status = AsmRuntimeStatus.LOADING,
                activeModelId = spec.id,
                activeModelName = spec.displayName,
                backendLabel = "Mapping GGUF ($effectiveCtx ctx)...",
                ramCeilingMb = effectiveCeiling,
                lastError = null,
            )
        }

        val result = llmAsmEngine.loadModel(
            modelFile = modelFile,
            nCtx = effectiveCtx,
            nThreads = BuildConfig.DEFAULT_THREAD_COUNT,
        )

        result.fold(
            onSuccess = {
                val ctxSuffix = if (autoFitTag.startsWith("auto")) {
                    " · ${effectiveCtx} ctx (auto)"
                } else {
                    " · ${effectiveCtx} ctx"
                }
                _state.update {
                    it.copy(
                        status = AsmRuntimeStatus.READY,
                        activeModelId = spec.id,
                        activeModelName = spec.displayName,
                        engineLabel = llmAsmEngine.engineName,
                        backendLabel = llmAsmEngine.backendLabel + ctxSuffix,
                        ramUsedMb = requiredRamMb.coerceAtMost(effectiveCeiling),
                        ramCeilingMb = effectiveCeiling,
                        tokensPerSec = 0f,
                        lastError = null,
                    )
                }
            },
            onFailure = { err ->
                lastAutoFitSummary = "load failed"
                _state.update {
                    it.copy(
                        status = AsmRuntimeStatus.ERROR,
                        activeModelId = null,
                        activeModelName = null,
                        backendLabel = "Standby",
                        ramUsedMb = 64,
                        lastError = err.message ?: "Failed to load GGUF model.",
                    )
                }
            },
        )
        result
    }

    private fun computeAutoFitContextWindow(spec: AsmModelSpec, availMb: Int): Pair<Int, String> {
        val requested = spec.contextWindow.coerceIn(512, 4096)
        if (spec.estimatedRamMb >= 2500) {
            // Large models (e.g. Gemma 4 E2B): auto-fit context window to live OS free RAM
            // while PLE tables stay zero-copy mmap-streamed from disk.
            return when {
                availMb <= 0 -> requested.coerceAtMost(1024) to "auto-default"
                availMb >= 4200 -> requested.coerceAtMost(2048) to "auto-high"
                availMb >= 2800 -> requested.coerceAtMost(1024) to "auto-mid"
                else -> 512 to "auto-tight"
            }
        }
        return if (availMb in 1..1100 && requested > 1024) {
            1024 to "auto-compact"
        } else {
            requested to "configured"
        }
    }

    fun generateStream(systemPrompt: String, userPrompt: String): Flow<String> =
        generateStream(systemPrompt, listOf("user" to userPrompt))

    fun generateStream(systemPrompt: String, history: List<Pair<String, String>>): Flow<String> {
        var firstTokenAt = 0L
        var decodeCount = 0
        _state.update { it.copy(status = AsmRuntimeStatus.GENERATING, tokensPerSec = 0f, lastError = null) }
        return llmAsmEngine.generateStream(systemPrompt, history)
            .onEach {
                val now = System.nanoTime()
                if (firstTokenAt == 0L) {
                    firstTokenAt = now
                }
                decodeCount++
                if (decodeCount >= 2) {
                    val sec = ((now - firstTokenAt) / 1_000_000_000.0f).coerceAtLeast(0.08f)
                    _state.update { s -> s.copy(tokensPerSec = (decodeCount - 1) / sec) }
                }
            }
            .onCompletion {
                _state.update { s ->
                    s.copy(
                        status = if (s.activeModelId != null) AsmRuntimeStatus.READY else AsmRuntimeStatus.IDLE,
                        tokensPerSec = 0f,
                    )
                }
            }
    }

    fun cancelGeneration() {
        llmAsmEngine.cancelGeneration()
    }

    suspend fun unloadActiveModel(reason: String? = null) = slotMutex.withLock {
        withContext(Dispatchers.IO) {
            llmAsmEngine.close()
        }
        lastAutoFitSummary = "standby"
        _state.update {
            it.copy(
                status = AsmRuntimeStatus.IDLE,
                activeModelId = null,
                activeModelName = null,
                backendLabel = "Standby",
                ramUsedMb = 64,
                tokensPerSec = 0f,
                lastError = reason,
            )
        }
    }

    fun buildDiagnosticsReport(): String {
        val s = _state.value
        val activeCtx = llmAsmEngine.loadedContextWindow.takeIf { it > 0 } ?: BuildConfig.DEFAULT_CONTEXT_WINDOW
        return buildString {
            appendLine("=== Ferrite ASM Diagnostics ===")
            appendLine("Package: dev.ferrite.asm v${BuildConfig.VERSION_NAME} (build ${BuildConfig.VERSION_CODE})")
            appendLine("Device: ${Build.MANUFACTURER} ${Build.MODEL} · Android ${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})")
            appendLine("ABI: ${Build.SUPPORTED_ABIS.joinToString()}")
            appendLine("Engine: ${s.engineLabel} · ${s.backendLabel}")
            appendLine("Active Model: ${s.activeModelName ?: "None"}")
            appendLine("RAM: ${s.ramUsedMb} / ${s.ramCeilingMb} MB (OS Avail: ${readAvailableRamMb()} MB)")
            appendLine("Context / Threads: $activeCtx ctx ($lastAutoFitSummary) · ${BuildConfig.DEFAULT_THREAD_COUNT}T")
            s.lastError?.let { appendLine("Last Error: $it") }
            appendLine("--- Native llm.asm GGUF & Token Diagnostics ---")
            appendLine(llmAsmEngine.getNativeDiagnostics())
        }
    }

    private fun readAvailableRamMb(): Int {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return 0
        val info = ActivityManager.MemoryInfo()
        am.getMemoryInfo(info)
        return (info.availMem / (1024L * 1024L)).toInt()
    }
}
