package dev.ferrite.runtime.data.download

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.workDataOf
import dev.ferrite.runtime.BuildConfig
import dev.ferrite.runtime.domain.model.AiModality
import dev.ferrite.runtime.domain.model.LocalModelSpec
import dev.ferrite.runtime.domain.model.PreferredBackend
import dev.ferrite.runtime.domain.model.WorkspaceTier
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream
import javax.inject.Inject
import javax.inject.Singleton

// Single DataStore instance across the entire Ferrite Android application
private val Context.ferriteDataStore: DataStore<Preferences> by preferencesDataStore(name = "ferrite_runtime_prefs")

@Singleton
class ModelRepository @Inject constructor(
    @ApplicationContext private val context: Context
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val KEY_WORKSPACE_TIER = stringPreferencesKey("workspace_tier")
    private val KEY_PREFERRED_BACKEND = stringPreferencesKey("preferred_backend")
    private val KEY_HF_TOKEN = stringPreferencesKey("hf_token")

    private val _workspaceTier = MutableStateFlow(
        runCatching { WorkspaceTier.valueOf(BuildConfig.DEFAULT_WORKSPACE_TIER) }
            .getOrDefault(WorkspaceTier.COMPACT_1GB)
    )
    val workspaceTier: StateFlow<WorkspaceTier> = _workspaceTier.asStateFlow()

    private val _preferredBackend = MutableStateFlow(
        runCatching { PreferredBackend.valueOf(BuildConfig.DEFAULT_BACKEND) }
            .getOrDefault(PreferredBackend.AUTO)
    )
    val preferredBackend: StateFlow<PreferredBackend> = _preferredBackend.asStateFlow()

    private val _hfToken = MutableStateFlow("")
    val hfToken: StateFlow<String> = _hfToken.asStateFlow()

    private val _installedModels = MutableStateFlow<List<LocalModelSpec>>(emptyList())
    val installedModels: StateFlow<List<LocalModelSpec>> = _installedModels.asStateFlow()

    private val _downloadProgress = MutableStateFlow<Map<String, Int>>(emptyMap())
    val downloadProgress: StateFlow<Map<String, Int>> = _downloadProgress.asStateFlow()

    private val _downloadErrors = MutableStateFlow<Map<String, String>>(emptyMap())
    val downloadErrors: StateFlow<Map<String, String>> = _downloadErrors.asStateFlow()

    init {
        scope.launch {
            val prefs = context.ferriteDataStore.data.first()
            prefs[KEY_WORKSPACE_TIER]?.let { raw ->
                runCatching { WorkspaceTier.valueOf(raw) }.getOrNull()?.let { _workspaceTier.value = it }
            }
            prefs[KEY_PREFERRED_BACKEND]?.let { raw ->
                runCatching { PreferredBackend.valueOf(raw) }.getOrNull()?.let { _preferredBackend.value = it }
            }
            prefs[KEY_HF_TOKEN]?.let { _hfToken.value = it }
            refreshInstalledModels()
        }
    }

    fun modelsDirectory(): File {
        val dir = context.getExternalFilesDir("models") ?: File(context.filesDir, "models")
        if (!dir.exists()) dir.mkdirs()
        return dir
    }

    fun getCuratedCatalog(): List<LocalModelSpec> = listOf(
        LocalModelSpec(
            id = "qwen3_5_0_8b_gguf",
            displayName = "Qwen3.5-0.8B Instruct",
            fileName = "Qwen3.5-0.8B-Q4_K_M.gguf",
            modalities = setOf(AiModality.TEXT_LLM, AiModality.RAG),
            recommendedTier = WorkspaceTier.COMPACT_1GB,
            fileSizeMb = 560,
            estimatedRamMb = 528,
            contextWindow = 1536,
            supportsThinking = true,
            supportsVision = false,
            downloadUrl = "https://huggingface.co/Qwen/Qwen3.5-0.8B-GGUF/resolve/main/Qwen3.5-0.8B-Q4_K_M.gguf",
            sha256 = "verify_upstream_on_release",
            requiresHfToken = false
        ),
        LocalModelSpec(
            id = "gemma_4_e2b_litertlm",
            displayName = "Gemma 4 E2B Multimodal",
            fileName = "gemma-4-E2B-it.litertlm",
            modalities = setOf(AiModality.TEXT_LLM, AiModality.MULTIMODAL_VLM, AiModality.RAG),
            recommendedTier = WorkspaceTier.STANDARD_3GB,
            fileSizeMb = 2580,
            estimatedRamMb = 2088,
            contextWindow = 4096,
            supportsThinking = true,
            supportsVision = true,
            downloadUrl = "https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/main/gemma-4-E2B-it.litertlm",
            sha256 = "verify_upstream_on_release",
            requiresHfToken = true
        ),
        LocalModelSpec(
            id = "whisper_tiny_asr",
            displayName = "Whisper Tiny EN (Sherpa-ONNX)",
            fileName = "sherpa-onnx-whisper-tiny.en.zip",
            modalities = setOf(AiModality.ASR),
            recommendedTier = WorkspaceTier.COMPACT_1GB,
            fileSizeMb = 112,
            estimatedRamMb = 145,
            contextWindow = 0,
            supportsThinking = false,
            supportsVision = false,
            downloadUrl = "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-tiny.en.zip",
            sha256 = "verify_upstream_on_release",
            requiresHfToken = false
        ),
        LocalModelSpec(
            id = "kokoro_en_tts",
            displayName = "Kokoro 82M EN TTS Bundle",
            fileName = "kokoro-en-v0_19-int8.zip",
            modalities = setOf(AiModality.TTS),
            recommendedTier = WorkspaceTier.COMPACT_1GB,
            fileSizeMb = 94,
            estimatedRamMb = 120,
            contextWindow = 0,
            supportsThinking = false,
            supportsVision = false,
            downloadUrl = "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-en-v0_19-int8.zip",
            sha256 = "verify_upstream_on_release",
            requiresHfToken = false
        ),
        LocalModelSpec(
            id = "mediapipe_minilm_rag",
            displayName = "All-MiniLM-L6-v2 Embedder",
            fileName = "universal_sentence_encoder.tflite",
            modalities = setOf(AiModality.RAG),
            recommendedTier = WorkspaceTier.COMPACT_1GB,
            fileSizeMb = 28,
            estimatedRamMb = 64,
            contextWindow = 512,
            supportsThinking = false,
            supportsVision = false,
            downloadUrl = "https://storage.googleapis.com/mediapipe-models/text_embedder/universal_sentence_encoder/float32/latest/universal_sentence_encoder.tflite",
            sha256 = "verify_upstream_on_release",
            requiresHfToken = false
        )
    )

    fun refreshInstalledModels() {
        val dir = modelsDirectory()
        val curated = getCuratedCatalog()
        val knownFileNames = curated.map { it.fileName }.toSet()

        val updatedCurated = curated.map { spec ->
            val file = if (spec.fileName.endsWith(".zip", ignoreCase = true)) {
                File(dir, spec.id)
            } else {
                File(dir, spec.fileName)
            }
            val exists = if (file.isDirectory) (file.listFiles()?.isNotEmpty() == true) else (file.exists() && file.length() > 0L)
            spec.copy(
                isInstalled = exists,
                localPath = if (exists) file.absolutePath else null
            )
        }

        val byomModels = dir.listFiles()
            ?.filter { file ->
                file.isFile &&
                    !knownFileNames.contains(file.name) &&
                    (file.name.endsWith(".gguf", ignoreCase = true) || file.name.endsWith(".litertlm", ignoreCase = true))
            }
            ?.map { file ->
                val sizeMb = (file.length() / (1024L * 1024L)).toInt().coerceAtLeast(1)
                val isLitert = file.name.endsWith(".litertlm", ignoreCase = true)
                LocalModelSpec(
                    id = "byom_${file.nameWithoutExtension.lowercase().replace(Regex("[^a-z0-9]+"), "_")}",
                    displayName = file.nameWithoutExtension,
                    fileName = file.name,
                    modalities = if (isLitert) setOf(AiModality.TEXT_LLM, AiModality.MULTIMODAL_VLM) else setOf(AiModality.TEXT_LLM),
                    recommendedTier = if (sizeMb > 1000) WorkspaceTier.STANDARD_3GB else WorkspaceTier.COMPACT_1GB,
                    fileSizeMb = sizeMb,
                    estimatedRamMb = (sizeMb * 13) / 10,
                    contextWindow = if (isLitert) 4096 else 1536,
                    supportsThinking = true,
                    supportsVision = isLitert,
                    downloadUrl = "",
                    sha256 = "",
                    requiresHfToken = false,
                    isInstalled = true,
                    isByom = true,
                    localPath = file.absolutePath
                )
            }
            .orEmpty()

        _installedModels.value = updatedCurated + byomModels
    }

    suspend fun setWorkspaceTier(tier: WorkspaceTier) {
        _workspaceTier.value = tier
        context.ferriteDataStore.edit { it[KEY_WORKSPACE_TIER] = tier.name }
    }

    suspend fun setPreferredBackend(backend: PreferredBackend) {
        _preferredBackend.value = backend
        context.ferriteDataStore.edit { it[KEY_PREFERRED_BACKEND] = backend.name }
    }

    suspend fun setHfToken(token: String) {
        _hfToken.value = token.trim()
        context.ferriteDataStore.edit { it[KEY_HF_TOKEN] = token.trim() }
    }

    fun enqueueDownload(spec: LocalModelSpec) {
        _downloadErrors.update { it - spec.id }
        _downloadProgress.update { it + (spec.id to 1) }

        val data = workDataOf(
            ModelDownloadWorker.KEY_MODEL_ID to spec.id,
            ModelDownloadWorker.KEY_URL to spec.downloadUrl,
            ModelDownloadWorker.KEY_FILE_NAME to spec.fileName,
            ModelDownloadWorker.KEY_SHA256 to spec.sha256,
            ModelDownloadWorker.KEY_SIZE_MB to spec.fileSizeMb.toLong(),
            ModelDownloadWorker.KEY_HF_TOKEN to _hfToken.value
        )

        val request = OneTimeWorkRequestBuilder<ModelDownloadWorker>()
            .setInputData(data)
            .setConstraints(
                Constraints.Builder()
                    .setRequiredNetworkType(NetworkType.CONNECTED)
                    .build()
            )
            .build()

        WorkManager.getInstance(context).enqueueUniqueWork(
            "download_${spec.id}",
            ExistingWorkPolicy.REPLACE,
            request
        )
    }

    fun cancelDownload(modelId: String) {
        WorkManager.getInstance(context).cancelUniqueWork("download_$modelId")
        _downloadProgress.update { it - modelId }
    }

    fun deleteInstalledModel(spec: LocalModelSpec) {
        val target = spec.localPath?.let { File(it) } ?: return
        if (target.isDirectory) target.deleteRecursively() else target.delete()
        refreshInstalledModels()
    }

    /**
     * Imports a user-selected local .gguf or .litertlm file via OpenDocument,
     * verifying the GGUF magic header (0x47475546 -> ASCII "GGUF") before saving.
     */
    suspend fun importLocalModel(uri: Uri): Result<LocalModelSpec> = withContext(Dispatchers.IO) {
        runCatching {
            val fileName = resolveDisplayName(uri)
                ?: throw IllegalArgumentException("Cannot determine file name from selected URI")
            val isGguf = fileName.endsWith(".gguf", ignoreCase = true)
            val isLitert = fileName.endsWith(".litertlm", ignoreCase = true)
            if (!isGguf && !isLitert) {
                throw IllegalArgumentException("Unsupported model format: select a .gguf or .litertlm file")
            }

            val inputStream = context.contentResolver.openInputStream(uri)
                ?: throw IllegalStateException("Cannot open URI stream")

            val header = ByteArray(4)
            inputStream.use { stream ->
                val readHeader = stream.read(header)
                if (isGguf) {
                    val isMagicGguf = readHeader == 4 &&
                        header[0] == 0x47.toByte() &&
                        header[1] == 0x47.toByte() &&
                        header[2] == 0x55.toByte() &&
                        header[3] == 0x46.toByte()
                    if (!isMagicGguf) {
                        throw IllegalArgumentException("Invalid GGUF file: expected magic header 0x47475546 (GGUF)")
                    }
                }

                val targetFile = File(modelsDirectory(), fileName)
                FileOutputStream(targetFile).use { fos ->
                    if (readHeader > 0) fos.write(header, 0, readHeader)
                    stream.copyTo(fos, bufferSize = 64 * 1024)
                }
            }

            refreshInstalledModels()
            _installedModels.value.first { it.fileName == fileName }
        }
    }

    private fun resolveDisplayName(uri: Uri): String? {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) {
                val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (idx >= 0) return cursor.getString(idx)
            }
        }
        return uri.lastPathSegment?.substringAfterLast('/')
    }

    internal fun updateDownloadProgress(modelId: String, progress: Int) {
        _downloadProgress.update { current ->
            if (progress >= 100) current - modelId else current + (modelId to progress)
        }
    }

    internal fun markDownloadFailed(modelId: String, error: String) {
        _downloadProgress.update { it - modelId }
        _downloadErrors.update { it + (modelId to error) }
    }
}
