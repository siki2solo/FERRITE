package dev.ferrite.asm.data.download

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.workDataOf
import dev.ferrite.asm.BuildConfig
import dev.ferrite.asm.domain.model.AsmDownloadStatus
import dev.ferrite.asm.domain.model.AsmModelSpec
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class AsmModelRepository @Inject constructor(
    @ApplicationContext private val context: Context,
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val modelsDir: File = File(context.getExternalFilesDir("models"), "").apply { mkdirs() }
    private val workManager: WorkManager = WorkManager.getInstance(context)

    private val _models = MutableStateFlow(buildInitialCatalog())
    val models: StateFlow<List<AsmModelSpec>> = _models.asStateFlow()

    init {
        refreshInstalledFlags()
    }

    fun getModelFile(spec: AsmModelSpec): File = File(modelsDir, spec.fileName)

    fun refreshInstalledFlags() {
        val existingFiles = modelsDir.listFiles()?.associateBy { it.name }.orEmpty()
        val curated = buildInitialCatalog().map { spec ->
            val mainReady = existingFiles.containsKey(spec.fileName)
            val compReady = spec.companionFileName == null || existingFiles.containsKey(spec.companionFileName)
            val installed = mainReady && compReady
            spec.copy(
                installed = installed,
                downloadStatus = if (installed) AsmDownloadStatus.INSTALLED else AsmDownloadStatus.IDLE,
                downloadProgress = if (installed) 100 else 0,
            )
        }
        val managedNames = curated.flatMap { listOfNotNull(it.fileName, it.companionFileName) }.toSet()
        val byom = existingFiles.values
            .filter { it.isFile && it.name.endsWith(".gguf", ignoreCase = true) && it.name !in managedNames }
            .map { file ->
                val sizeMb = ((file.length() / (1024L * 1024L)).toInt()).coerceAtLeast(1)
                AsmModelSpec(
                    id = "byom_${file.name.lowercase().replace(Regex("[^a-z0-9]+"), "_")}",
                    displayName = file.name.removeSuffix(".gguf"),
                    fileName = file.name,
                    fileSizeMb = sizeMb,
                    estimatedRamMb = (sizeMb * 1.15f).toInt(),
                    contextWindow = BuildConfig.DEFAULT_CONTEXT_WINDOW,
                    mirrorUrls = emptyList(),
                    installed = true,
                    isByom = true,
                    downloadStatus = AsmDownloadStatus.INSTALLED,
                    downloadProgress = 100,
                )
            }
        _models.value = curated + byom
    }

    fun startOneClickDownload(modelId: String) {
        val spec = _models.value.find { it.id == modelId } ?: return
        if (spec.mirrorUrls.isEmpty()) return

        val workName = "asm_dl_${spec.id}"
        val request = OneTimeWorkRequestBuilder<AsmModelDownloadWorker>()
            .setInputData(
                workDataOf(
                    AsmModelDownloadWorker.KEY_MODEL_ID to spec.id,
                    AsmModelDownloadWorker.KEY_FILE_NAME to spec.fileName,
                    AsmModelDownloadWorker.KEY_EXPECTED_MB to spec.fileSizeMb,
                    AsmModelDownloadWorker.KEY_MIRROR_URLS to spec.mirrorUrls.toTypedArray(),
                    AsmModelDownloadWorker.KEY_COMPANION_FILE_NAME to spec.companionFileName,
                    AsmModelDownloadWorker.KEY_COMPANION_MIRROR_URLS to spec.companionMirrorUrls.toTypedArray(),
                ),
            )
            .build()

        workManager.enqueueUniqueWork(workName, ExistingWorkPolicy.REPLACE, request)
        updateModel(spec.id) {
            it.copy(
                downloadStatus = AsmDownloadStatus.DOWNLOADING,
                errorMessage = null,
            )
        }

        scope.launch {
            workManager.getWorkInfoByIdFlow(request.id).collect { info ->
                if (info == null) return@collect
                when (info.state) {
                    WorkInfo.State.RUNNING, WorkInfo.State.ENQUEUED -> {
                        val pct = info.progress.getInt(AsmModelDownloadWorker.KEY_PROGRESS, 0)
                        val mirror = info.progress.getString(AsmModelDownloadWorker.KEY_MIRROR_LABEL)
                        updateModel(spec.id) {
                            it.copy(
                                downloadStatus = AsmDownloadStatus.DOWNLOADING,
                                downloadProgress = pct.coerceAtLeast(it.downloadProgress),
                                activeMirrorLabel = mirror,
                                errorMessage = null,
                            )
                        }
                    }
                    WorkInfo.State.SUCCEEDED -> {
                        refreshInstalledFlags()
                    }
                    WorkInfo.State.CANCELLED -> {
                        updateModel(spec.id) {
                            it.copy(downloadStatus = AsmDownloadStatus.PAUSED)
                        }
                    }
                    WorkInfo.State.FAILED -> {
                        val err = info.outputData.getString(AsmModelDownloadWorker.KEY_ERROR)
                            ?: "Download failed. Tap Download to resume."
                        updateModel(spec.id) {
                            it.copy(
                                downloadStatus = AsmDownloadStatus.ERROR,
                                errorMessage = err,
                            )
                        }
                    }
                    else -> Unit
                }
            }
        }
    }

    fun pauseDownload(modelId: String) {
        workManager.cancelUniqueWork("asm_dl_${modelId}")
        updateModel(modelId) { it.copy(downloadStatus = AsmDownloadStatus.PAUSED) }
    }

    fun deleteModel(modelId: String) {
        val spec = _models.value.find { it.id == modelId } ?: return
        workManager.cancelUniqueWork("asm_dl_${modelId}")
        File(modelsDir, spec.fileName).delete()
        File(modelsDir, "${spec.fileName}.part").delete()
        spec.companionFileName?.let { comp ->
            File(modelsDir, comp).delete()
            File(modelsDir, "$comp.part").delete()
        }
        refreshInstalledFlags()
    }

    suspend fun importLocalGguf(uri: Uri): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val fileName = resolveDisplayName(uri) ?: "imported_model.gguf"
            require(fileName.endsWith(".gguf", ignoreCase = true)) {
                "Unsupported file: select a Q4_K_M or Q8_0 .gguf model."
            }
            val dest = File(modelsDir, fileName)
            context.contentResolver.openInputStream(uri)?.use { input ->
                val header = ByteArray(4)
                val readHeader = input.read(header)
                val validMagic = readHeader == 4 &&
                    header[0] == 0x47.toByte() &&
                    header[1] == 0x47.toByte() &&
                    header[2] == 0x55.toByte() &&
                    header[3] == 0x46.toByte()
                require(validMagic) { "Invalid GGUF file: expected magic header 0x47475546." }

                FileOutputStream(dest).use { out ->
                    out.write(header)
                    input.copyTo(out, bufferSize = 64 * 1024)
                }
            } ?: error("Unable to open selected file.")

            refreshInstalledFlags()
            "Verified GGUF header and imported $fileName."
        }
    }

    private fun resolveDisplayName(uri: Uri): String? {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
            ?.use { cursor ->
                if (cursor.moveToFirst()) return cursor.getString(0)
            }
        return uri.lastPathSegment?.substringAfterLast('/')
    }

    private fun updateModel(modelId: String, transform: (AsmModelSpec) -> AsmModelSpec) {
        _models.update { list -> list.map { if (it.id == modelId) transform(it) else it } }
    }

    private fun buildInitialCatalog(): List<AsmModelSpec> = listOf(
        AsmModelSpec(
            id = "smollm2_135m_q4_k_m_asm",
            displayName = "SmolLM2-135M Instruct Q4_K_M (ARM64 ASM)",
            fileName = "SmolLM2-135M-Instruct-Q4_K_M.gguf",
            fileSizeMb = 105,
            estimatedRamMb = 165,
            contextWindow = BuildConfig.DEFAULT_CONTEXT_WINDOW,
            mirrorUrls = listOf(
                "https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF/resolve/main/SmolLM2-135M-Instruct-Q4_K_M.gguf",
                "https://hf-mirror.com/bartowski/SmolLM2-135M-Instruct-GGUF/resolve/main/SmolLM2-135M-Instruct-Q4_K_M.gguf",
            ),
            capabilitiesLabel = "Ultra-Fast · Text · OCR · Voice · RAG",
        ),
        AsmModelSpec(
            id = "qwen2_5_0_5b_q4_k_m_asm",
            displayName = "Qwen2.5-0.5B Instruct Q4_K_M (ARM64 ASM)",
            fileName = "Qwen2.5-0.5B-Instruct-Q4_K_M.gguf",
            fileSizeMb = 398,
            estimatedRamMb = 520,
            contextWindow = BuildConfig.DEFAULT_CONTEXT_WINDOW,
            mirrorUrls = listOf(
                "https://huggingface.co/bartowski/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/Qwen2.5-0.5B-Instruct-Q4_K_M.gguf",
                "https://hf-mirror.com/bartowski/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/Qwen2.5-0.5B-Instruct-Q4_K_M.gguf",
            ),
            capabilitiesLabel = "Fast Chat · Text · OCR · Voice · RAG",
        ),
        AsmModelSpec(
            id = "qwen3_0_6b_q8_asm",
            displayName = "Qwen3-0.6B Q8_0 (ARM64 ASM)",
            fileName = "Qwen3-0.6B-Q8_0.gguf",
            fileSizeMb = 639,
            estimatedRamMb = 710,
            contextWindow = BuildConfig.DEFAULT_CONTEXT_WINDOW,
            mirrorUrls = listOf(
                "https://huggingface.co/Qwen/Qwen3-0.6B-GGUF/resolve/main/Qwen3-0.6B-Q8_0.gguf",
                "https://www.modelscope.cn/models/Qwen/Qwen3-0.6B-GGUF/resolve/master/Qwen3-0.6B-Q8_0.gguf",
                "https://huggingface.co/bartowski/Qwen_Qwen3-0.6B-GGUF/resolve/main/Qwen_Qwen3-0.6B-Q8_0.gguf",
            ),
            capabilitiesLabel = "Reasoning <think> · Text · OCR · Voice · RAG",
        ),
        AsmModelSpec(
            id = "llama_3_2_1b_q4_k_m_asm",
            displayName = "Llama-3.2-1B Instruct Q4_K_M (ARM64 ASM)",
            fileName = "Llama-3.2-1B-Instruct-Q4_K_M.gguf",
            fileSizeMb = 808,
            estimatedRamMb = 1050,
            contextWindow = BuildConfig.DEFAULT_CONTEXT_WINDOW,
            mirrorUrls = listOf(
                "https://huggingface.co/bartowski/Llama-3.2-1B-Instruct-GGUF/resolve/main/Llama-3.2-1B-Instruct-Q4_K_M.gguf",
                "https://hf-mirror.com/bartowski/Llama-3.2-1B-Instruct-GGUF/resolve/main/Llama-3.2-1B-Instruct-Q4_K_M.gguf",
            ),
            capabilitiesLabel = "1B Instruct · Text · OCR · Voice · RAG",
        ),
        AsmModelSpec(
            id = "gemma_4_e2b_q4_k_m_asm",
            displayName = "Gemma 4 E2B Instruct Q4_K_M (Experimental ASM)",
            fileName = "gemma-4-E2B-it-Q4_K_M.gguf",
            fileSizeMb = 3110,
            estimatedRamMb = 3450,
            contextWindow = 2048,
            mirrorUrls = listOf(
                "https://huggingface.co/unsloth/gemma-4-E2B-it-GGUF/resolve/main/gemma-4-E2B-it-Q4_K_M.gguf",
                "https://hf-mirror.com/unsloth/gemma-4-E2B-it-GGUF/resolve/main/gemma-4-E2B-it-Q4_K_M.gguf",
            ),
            capabilitiesLabel = "Text + OCR · PLE mmap · Auto-fit ctx · Skips ~900 MB mmproj",
        ),
    )
}
