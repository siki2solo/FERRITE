import {
  GEMMA_4_E2B_Q4_K_M_MIRRORS,
  LLAMA_3_2_1B_Q4_K_M_MIRRORS,
  QWEN2_5_0_5B_Q4_K_M_MIRRORS,
  QWEN3_0_6B_Q8_MIRRORS,
  SMOLLM2_135M_Q4_K_M_MIRRORS,
  type FerriteAsmConfig,
} from '../../types/ferriteStudio';

/**
 * Generates the single-engine ARM64 NEON assembly runtime, Room SQLite chat history,
 * multi-mirror zero-login one-click WorkManager downloader, and Hilt DI modules
 * for the ultra-lean Ferrite ASM Android APK.
 */
export function generateAsmRuntimeFiles(config: FerriteAsmConfig): Record<string, string> {
  const pkg = config.packageId;
  const javaBase = `app/src/main/java/${pkg.replace(/\./g, '/')}`;

  const aiApplicationKt = `package ${pkg}

import android.app.Application
import android.content.ComponentCallbacks2
import androidx.hilt.work.HiltWorkerFactory
import androidx.work.Configuration
import ${pkg}.domain.engine.AsmModelOrchestrator
import dagger.hilt.android.HiltAndroidApp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltAndroidApp
class AiApplication : Application(), Configuration.Provider {

    @Inject lateinit var workerFactory: HiltWorkerFactory
    @Inject lateinit var orchestrator: AsmModelOrchestrator

    private val appScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override val workManagerConfiguration: Configuration
        get() = Configuration.Builder()
            .setWorkerFactory(workerFactory)
            .build()

    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        if (level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL) {
            appScope.launch {
                orchestrator.unloadActiveModel("Android OS memory pressure (level=$level)")
            }
        }
    }
}
`;

  const asmModelsKt = `package ${pkg}.domain.model

enum class AsmDownloadStatus {
    IDLE,
    DOWNLOADING,
    PAUSED,
    VERIFYING,
    INSTALLED,
    ERROR,
}

data class AsmFeatureToggles(
    val cameraEnabled: Boolean = true,
    val micEnabled: Boolean = true,
    val ragEnabled: Boolean = true,
    val ttsAutoRead: Boolean = false,
)

data class PendingImageAttachment(
    val label: String,
    val extractedText: String,
    val summaryLine: String,
)

data class RagDocumentSummary(
    val id: String,
    val title: String,
    val chunkCount: Int,
    val charCount: Int,
    val createdAtMs: Long,
)

data class AsmModelSpec(
    val id: String,
    val displayName: String,
    val fileName: String,
    val fileSizeMb: Int,
    val estimatedRamMb: Int,
    val contextWindow: Int,
    val mirrorUrls: List<String>,
    val companionFileName: String? = null,
    val companionMirrorUrls: List<String> = emptyList(),
    val capabilitiesLabel: String = "Text · RAG",
    val installed: Boolean = false,
    val isByom: Boolean = false,
    val downloadStatus: AsmDownloadStatus = if (installed) AsmDownloadStatus.INSTALLED else AsmDownloadStatus.IDLE,
    val downloadProgress: Int = if (installed) 100 else 0,
    val activeMirrorLabel: String? = null,
    val errorMessage: String? = null,
)

enum class AsmRuntimeStatus {
    IDLE,
    LOADING,
    READY,
    GENERATING,
    ERROR,
}

data class AsmRuntimeState(
    val status: AsmRuntimeStatus = AsmRuntimeStatus.IDLE,
    val activeModelId: String? = null,
    val activeModelName: String? = null,
    val engineLabel: String = "llm.asm",
    val backendLabel: String = "Standby",
    val ramUsedMb: Int = 64,
    val ramCeilingMb: Int = ${config.ramCeilingMb},
    val tokensPerSec: Float = 0f,
    val lastError: String? = null,
)

enum class ChatRole {
    USER,
    ASSISTANT,
    SYSTEM,
}

data class ChatMessage(
    val id: String,
    val role: ChatRole,
    val content: String,
    val thinking: String? = null,
    val attachmentLabel: String? = null,
    val ragSources: List<String> = emptyList(),
    val tokensPerSec: Float? = null,
    val modelLabel: String? = null,
    val createdAtMs: Long = System.currentTimeMillis(),
)
`;

  const chatHistoryEntitiesKt = `package ${pkg}.data.local

import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.RoomDatabase
import kotlinx.coroutines.flow.Flow

@Entity(tableName = "chat_sessions")
data class ChatSessionEntity(
    @PrimaryKey val id: String,
    val title: String,
    val createdAtMs: Long,
    val updatedAtMs: Long,
    val messageCount: Int = 0,
)

@Entity(
    tableName = "chat_messages",
    foreignKeys = [
        ForeignKey(
            entity = ChatSessionEntity::class,
            parentColumns = ["id"],
            childColumns = ["sessionId"],
            onDelete = ForeignKey.CASCADE,
        ),
    ],
    indices = [Index("sessionId")],
)
data class ChatMessageEntity(
    @PrimaryKey val id: String,
    val sessionId: String,
    val role: String,
    val content: String,
    val thinking: String? = null,
    val attachmentLabel: String? = null,
    val ragSourcesCsv: String? = null,
    val tokensPerSec: Float? = null,
    val modelLabel: String? = null,
    val createdAtMs: Long,
)

@Entity(tableName = "rag_documents")
data class RagDocumentEntity(
    @PrimaryKey val id: String,
    val title: String,
    val chunkCount: Int,
    val charCount: Int,
    val createdAtMs: Long,
)

@Entity(
    tableName = "rag_chunks",
    foreignKeys = [
        ForeignKey(
            entity = RagDocumentEntity::class,
            parentColumns = ["id"],
            childColumns = ["documentId"],
            onDelete = ForeignKey.CASCADE,
        ),
    ],
    indices = [Index("documentId")],
)
data class RagChunkEntity(
    @PrimaryKey val id: String,
    val documentId: String,
    val documentTitle: String,
    val chunkIndex: Int,
    val text: String,
)

@Dao
interface ChatHistoryDao {
    @Query("SELECT * FROM chat_sessions ORDER BY updatedAtMs DESC")
    fun observeSessions(): Flow<List<ChatSessionEntity>>

    @Query("SELECT * FROM chat_messages WHERE sessionId = :sessionId ORDER BY createdAtMs ASC")
    fun observeMessages(sessionId: String): Flow<List<ChatMessageEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertSession(session: ChatSessionEntity)

    @Query("UPDATE chat_sessions SET title = :title, updatedAtMs = :updatedAtMs, messageCount = :messageCount WHERE id = :sessionId")
    suspend fun updateSessionMeta(sessionId: String, title: String, updatedAtMs: Long, messageCount: Int)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertMessage(message: ChatMessageEntity)

    @Query("DELETE FROM chat_sessions WHERE id = :sessionId")
    suspend fun deleteSessionById(sessionId: String)
}

@Dao
interface RagDocumentDao {
    @Query("SELECT * FROM rag_documents ORDER BY createdAtMs DESC")
    fun observeDocuments(): Flow<List<RagDocumentEntity>>

    @Query("SELECT * FROM rag_chunks ORDER BY documentId, chunkIndex ASC")
    suspend fun getAllChunks(): List<RagChunkEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertDocument(doc: RagDocumentEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertChunks(chunks: List<RagChunkEntity>)

    @Query("DELETE FROM rag_documents WHERE id = :docId")
    suspend fun deleteDocumentById(docId: String)

    @Query("DELETE FROM rag_documents")
    suspend fun deleteAllDocuments()
}

@Database(
    entities = [
        ChatSessionEntity::class,
        ChatMessageEntity::class,
        RagDocumentEntity::class,
        RagChunkEntity::class,
    ],
    version = 2,
    exportSchema = false,
)
abstract class AppDatabase : RoomDatabase() {
    abstract fun chatHistoryDao(): ChatHistoryDao
    abstract fun ragDocumentDao(): RagDocumentDao
}
`;

  const databaseModuleKt = `package ${pkg}.di

import android.content.Context
import androidx.room.Room
import ${pkg}.data.local.AppDatabase
import ${pkg}.data.local.ChatHistoryDao
import ${pkg}.data.local.RagDocumentDao
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object DatabaseModule {

    @Provides
    @Singleton
    fun provideDatabase(@ApplicationContext context: Context): AppDatabase =
        Room.databaseBuilder(context, AppDatabase::class.java, "ferrite_asm_chat.db")
            .fallbackToDestructiveMigration(true)
            .build()

    @Provides
    fun provideChatHistoryDao(db: AppDatabase): ChatHistoryDao = db.chatHistoryDao()

    @Provides
    fun provideRagDocumentDao(db: AppDatabase): RagDocumentDao = db.ragDocumentDao()
}
`;

  const llmAsmEngineImplKt = `package ${pkg}.data.engine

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
                    "GGUF file not found: \${modelFile.name}"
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
                backendLabel = "ARM64 NEON \$quant"
                loadedContextWindow = nCtx
                nativeHandle.set(ptr)
            }
        }

    fun getNativeDiagnostics(): String {
        val ptr = nativeHandle.get()
        if (ptr == 0L) return "Standby (no GGUF loaded)"
        return runCatching { nativeGetDiagnostics(ptr) }
            .getOrElse { "Diagnostics unavailable: \${it.message}" }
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
`;

  const asmOrchestratorKt = `package ${pkg}.domain.engine

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import ${pkg}.BuildConfig
import ${pkg}.data.engine.LlmAsmEngineImpl
import ${pkg}.domain.model.AsmModelSpec
import ${pkg}.domain.model.AsmRuntimeState
import ${pkg}.domain.model.AsmRuntimeStatus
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
            val msg = "Low OS free RAM (\${availMb} MB available). Close background apps and retry."
            _state.update { it.copy(status = AsmRuntimeStatus.ERROR, lastError = msg) }
            return Result.failure(IllegalStateException(msg))
        }

        val (effectiveCtx, autoFitTag) = computeAutoFitContextWindow(spec, availMb)
        lastAutoFitSummary = "\$effectiveCtx ctx (\$autoFitTag, osAvail=\${availMb}MB)"

        _state.update {
            it.copy(
                status = AsmRuntimeStatus.LOADING,
                activeModelId = spec.id,
                activeModelName = spec.displayName,
                backendLabel = "Mapping GGUF (\$effectiveCtx ctx)...",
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
                    " · \${effectiveCtx} ctx (auto)"
                } else {
                    " · \${effectiveCtx} ctx"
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
            appendLine("Package: ${pkg} v\${BuildConfig.VERSION_NAME} (build \${BuildConfig.VERSION_CODE})")
            appendLine("Device: \${Build.MANUFACTURER} \${Build.MODEL} · Android \${Build.VERSION.RELEASE} (API \${Build.VERSION.SDK_INT})")
            appendLine("ABI: \${Build.SUPPORTED_ABIS.joinToString()}")
            appendLine("Engine: \${s.engineLabel} · \${s.backendLabel}")
            appendLine("Active Model: \${s.activeModelName ?: "None"}")
            appendLine("RAM: \${s.ramUsedMb} / \${s.ramCeilingMb} MB (OS Avail: \${readAvailableRamMb()} MB)")
            appendLine("Context / Threads: \$activeCtx ctx (\$lastAutoFitSummary) · \${BuildConfig.DEFAULT_THREAD_COUNT}T")
            s.lastError?.let { appendLine("Last Error: \$it") }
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
`;

  const downloadWorkerKt = `package ${pkg}.data.download

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.StatFs
import androidx.core.app.NotificationCompat
import androidx.hilt.work.HiltWorker
import androidx.work.CoroutineWorker
import androidx.work.ForegroundInfo
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import dagger.assisted.Assisted
import dagger.assisted.AssistedInject
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.util.concurrent.TimeUnit

@HiltWorker
class AsmModelDownloadWorker @AssistedInject constructor(
    @Assisted private val appContext: Context,
    @Assisted params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    private val client = OkHttpClient.Builder()
        .connectTimeout(30, TimeUnit.SECONDS)
        .readTimeout(90, TimeUnit.SECONDS)
        .followRedirects(true)
        .followSslRedirects(true)
        .build()

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val modelId = inputData.getString(KEY_MODEL_ID) ?: return@withContext Result.failure()
        val fileName = inputData.getString(KEY_FILE_NAME) ?: return@withContext Result.failure()
        val expectedMb = inputData.getInt(KEY_EXPECTED_MB, 650)
        val mirrorUrls = inputData.getStringArray(KEY_MIRROR_URLS)?.toList().orEmpty()
        val companionFileName = inputData.getString(KEY_COMPANION_FILE_NAME)
        val companionMirrors = inputData.getStringArray(KEY_COMPANION_MIRROR_URLS)?.toList().orEmpty()
        if (mirrorUrls.isEmpty()) {
            return@withContext Result.failure(workDataOf(KEY_ERROR to "No public download URL configured."))
        }

        val modelsDir = File(appContext.getExternalFilesDir("models"), "").apply { mkdirs() }
        val finalFile = File(modelsDir, fileName)
        val partFile = File(modelsDir, "\$fileName.part")

        val stat = StatFs(modelsDir.absolutePath)
        val freeMb = (stat.availableBytes / (1024L * 1024L))
        val requiredMb = (expectedMb * 1.2).toLong()
        if (freeMb < requiredMb && !finalFile.exists()) {
            return@withContext Result.failure(
                workDataOf(KEY_ERROR to "Need ~\${requiredMb} MB free storage (\${freeMb} MB available)."),
            )
        }

        setForegroundSafely(fileName, 0)

        var lastFailure = "Unable to download from public mirrors."
        var mainOk = finalFile.exists() && finalFile.length() > 64L
        if (!mainOk) {
            for ((index, url) in mirrorUrls.withIndex()) {
                val mirrorLabel = "Mirror \${index + 1}/\${mirrorUrls.size}"
                val attempt = downloadFromUrl(url, mirrorLabel, fileName, partFile, finalFile)
                if (attempt.isSuccess) {
                    mainOk = true
                    break
                }
                lastFailure = attempt.exceptionOrNull()?.message ?: lastFailure
                if (isStopped) {
                    return@withContext Result.retry()
                }
            }
        }
        if (!mainOk) {
            return@withContext Result.failure(workDataOf(KEY_ERROR to lastFailure))
        }

        if (!companionFileName.isNullOrBlank() && companionMirrors.isNotEmpty()) {
            val compFinal = File(modelsDir, companionFileName)
            val compPart = File(modelsDir, "\$companionFileName.part")
            if (!compFinal.exists() || compFinal.length() <= 64L) {
                var compOk = false
                for ((index, url) in companionMirrors.withIndex()) {
                    val label = "mmproj \${index + 1}/\${companionMirrors.size}"
                    val attempt = downloadFromUrl(url, label, companionFileName, compPart, compFinal)
                    if (attempt.isSuccess) {
                        compOk = true
                        break
                    }
                    lastFailure = attempt.exceptionOrNull()?.message ?: lastFailure
                    if (isStopped) return@withContext Result.retry()
                }
                if (!compOk) {
                    return@withContext Result.failure(workDataOf(KEY_ERROR to "mmproj: \$lastFailure"))
                }
            }
        }

        Result.success(workDataOf(KEY_MODEL_ID to modelId, KEY_PROGRESS to 100))
    }

    private suspend fun downloadFromUrl(
        url: String,
        mirrorLabel: String,
        fileName: String,
        partFile: File,
        finalFile: File,
    ): kotlin.Result<Unit> = runCatching {
        var existingBytes = if (partFile.exists()) partFile.length() else 0L
        val reqBuilder = Request.Builder()
            .url(url)
            .header("User-Agent", "FerriteASM/1.0 (Android arm64-v8a)")
        if (existingBytes > 0L) {
            reqBuilder.header("Range", "bytes=\${existingBytes}-")
        }

        client.newCall(reqBuilder.build()).execute().use { response ->
            if (response.code == 416) {
                partFile.delete()
                existingBytes = 0L
                error("HTTP 416 range mismatch; cleared partial file.")
            }
            if (!response.isSuccessful) {
                error("HTTP \${response.code} on \$mirrorLabel")
            }

            val isPartial = response.code == 206
            if (!isPartial && existingBytes > 0L) {
                partFile.delete()
                existingBytes = 0L
            }

            val body = response.body ?: error("Empty response body on \$mirrorLabel")
            val contentLength = body.contentLength()
            val totalBytes = if (contentLength > 0L) existingBytes + contentLength else -1L

            FileOutputStream(partFile, isPartial).use { out ->
                body.byteStream().use { input ->
                    val buf = ByteArray(64 * 1024)
                    var downloaded = existingBytes
                    var lastReportMs = 0L
                    while (true) {
                        if (isStopped) error("Download paused by user.")
                        val read = input.read(buf)
                        if (read == -1) break
                        out.write(buf, 0, read)
                        downloaded += read
                        val now = System.currentTimeMillis()
                        if (now - lastReportMs >= 350L) {
                            lastReportMs = now
                            val pct = if (totalBytes > 0L) {
                                ((downloaded * 100L) / totalBytes).toInt().coerceIn(0, 99)
                            } else {
                                0
                            }
                            setProgress(
                                workDataOf(
                                    KEY_PROGRESS to pct,
                                    KEY_MIRROR_LABEL to mirrorLabel,
                                ),
                            )
                            setForegroundSafely(fileName, pct)
                        }
                    }
                }
            }
        }

        // Verify GGUF magic header 0x47475546 ("GGUF") before moving into place
        val magic = ByteArray(4)
        RandomAccessFile(partFile, "r").use { raf ->
            if (raf.read(magic) != 4) error("Downloaded file is truncated.")
        }
        val validGguf = magic[0] == 0x47.toByte() &&
            magic[1] == 0x47.toByte() &&
            magic[2] == 0x55.toByte() &&
            magic[3] == 0x46.toByte()
        if (!validGguf) {
            partFile.delete()
            error("Mirror returned non-GGUF payload (invalid magic header).")
        }

        if (finalFile.exists()) finalFile.delete()
        check(partFile.renameTo(finalFile)) { "Could not finalize \${finalFile.name}" }
    }

    private suspend fun setForegroundSafely(fileName: String, progress: Int) {
        val channelId = "ferrite_asm_downloads"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = appContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val ch = NotificationChannel(channelId, "Model Downloads", NotificationManager.IMPORTANCE_LOW)
            nm.createNotificationChannel(ch)
        }
        val notification = NotificationCompat.Builder(appContext, channelId)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle("Downloading \$fileName")
            .setContentText("\${progress}% · Public direct download")
            .setProgress(100, progress, progress == 0)
            .setOngoing(true)
            .build()

        runCatching {
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ForegroundInfo(4101, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
            } else {
                ForegroundInfo(4101, notification)
            }
            setForeground(info)
        }
    }

    companion object {
        const val KEY_MODEL_ID = "model_id"
        const val KEY_FILE_NAME = "file_name"
        const val KEY_EXPECTED_MB = "expected_mb"
        const val KEY_MIRROR_URLS = "mirror_urls"
        const val KEY_COMPANION_FILE_NAME = "companion_file_name"
        const val KEY_COMPANION_MIRROR_URLS = "companion_mirror_urls"
        const val KEY_PROGRESS = "progress"
        const val KEY_MIRROR_LABEL = "mirror_label"
        const val KEY_ERROR = "error"
    }
}
`;

  const modelRepositoryKt = `package ${pkg}.data.download

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.workDataOf
import ${pkg}.BuildConfig
import ${pkg}.domain.model.AsmDownloadStatus
import ${pkg}.domain.model.AsmModelSpec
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
                    id = "byom_\${file.name.lowercase().replace(Regex("[^a-z0-9]+"), "_")}",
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

        val workName = "asm_dl_\${spec.id}"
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
        workManager.cancelUniqueWork("asm_dl_\${modelId}")
        updateModel(modelId) { it.copy(downloadStatus = AsmDownloadStatus.PAUSED) }
    }

    fun deleteModel(modelId: String) {
        val spec = _models.value.find { it.id == modelId } ?: return
        workManager.cancelUniqueWork("asm_dl_\${modelId}")
        File(modelsDir, spec.fileName).delete()
        File(modelsDir, "\${spec.fileName}.part").delete()
        spec.companionFileName?.let { comp ->
            File(modelsDir, comp).delete()
            File(modelsDir, "\$comp.part").delete()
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
            "Verified GGUF header and imported \$fileName."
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
                "${SMOLLM2_135M_Q4_K_M_MIRRORS[0]}",
                "${SMOLLM2_135M_Q4_K_M_MIRRORS[1]}",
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
                "${QWEN2_5_0_5B_Q4_K_M_MIRRORS[0]}",
                "${QWEN2_5_0_5B_Q4_K_M_MIRRORS[1]}",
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
                "${QWEN3_0_6B_Q8_MIRRORS[0]}",
                "${QWEN3_0_6B_Q8_MIRRORS[1]}",
                "${QWEN3_0_6B_Q8_MIRRORS[2]}",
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
                "${LLAMA_3_2_1B_Q4_K_M_MIRRORS[0]}",
                "${LLAMA_3_2_1B_Q4_K_M_MIRRORS[1]}",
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
                "${GEMMA_4_E2B_Q4_K_M_MIRRORS[0]}",
                "${GEMMA_4_E2B_Q4_K_M_MIRRORS[1]}",
            ),
            capabilitiesLabel = "Text + OCR · PLE mmap · Auto-fit ctx · Skips ~900 MB mmproj",
        ),
    )
}
`;

  const engineModuleKt = `package ${pkg}.di

import ${pkg}.data.engine.LlmAsmEngineImpl
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object AsmEngineModule {

    @Provides
    @Singleton
    fun provideLlmAsmEngine(): LlmAsmEngineImpl = LlmAsmEngineImpl()
}
`;

  const preferencesRepoKt = `package ${pkg}.data.prefs

import android.content.Context
import ${pkg}.domain.model.AsmFeatureToggles
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class AsmPreferencesRepository @Inject constructor(
    @ApplicationContext context: Context,
) {
    private val prefs = context.getSharedPreferences("ferrite_asm_feature_toggles", Context.MODE_PRIVATE)

    private val _toggles = MutableStateFlow(readStored())
    val toggles: StateFlow<AsmFeatureToggles> = _toggles.asStateFlow()

    fun setCameraEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_CAMERA, enabled).apply()
        _toggles.value = _toggles.value.copy(cameraEnabled = enabled)
    }

    fun setMicEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_MIC, enabled).apply()
        _toggles.value = _toggles.value.copy(micEnabled = enabled)
    }

    fun setRagEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_RAG, enabled).apply()
        _toggles.value = _toggles.value.copy(ragEnabled = enabled)
    }

    fun setTtsAutoRead(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_TTS_AUTO, enabled).apply()
        _toggles.value = _toggles.value.copy(ttsAutoRead = enabled)
    }

    private fun readStored(): AsmFeatureToggles = AsmFeatureToggles(
        cameraEnabled = prefs.getBoolean(KEY_CAMERA, true),
        micEnabled = prefs.getBoolean(KEY_MIC, true),
        ragEnabled = prefs.getBoolean(KEY_RAG, true),
        ttsAutoRead = prefs.getBoolean(KEY_TTS_AUTO, false),
    )

    companion object {
        private const val KEY_CAMERA = "camera_enabled"
        private const val KEY_MIC = "mic_enabled"
        private const val KEY_RAG = "rag_enabled"
        private const val KEY_TTS_AUTO = "tts_auto_read"
    }
}
`;

  const ragRepoKt = `package ${pkg}.data.rag

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import ${pkg}.data.local.RagChunkEntity
import ${pkg}.data.local.RagDocumentDao
import ${pkg}.data.local.RagDocumentEntity
import ${pkg}.domain.model.RagDocumentSummary
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.math.ln

data class RagRetrievalResult(
    val contextBlock: String?,
    val sourceTitles: List<String>,
)

@Singleton
class AsmRagRepository @Inject constructor(
    @ApplicationContext private val context: Context,
    private val ragDao: RagDocumentDao,
) {
    val documents: Flow<List<RagDocumentSummary>> = ragDao.observeDocuments().map { list ->
        list.map { d ->
            RagDocumentSummary(
                id = d.id,
                title = d.title,
                chunkCount = d.chunkCount,
                charCount = d.charCount,
                createdAtMs = d.createdAtMs,
            )
        }
    }

    suspend fun indexSampleDocument(): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val sampleTitle = "ferrite_asm_quickstart.txt"
            val sampleBody = """
                Ferrite ASM Offline Field Notes:
                Ferrite ASM runs quantized GGUF models directly on ARM64 NEON assembly without heavy third-party AI SDKs.
                Recommended daily models: SmolLM2-135M Q4_K_M (105 MB) for instant responses, Qwen2.5-0.5B Q4_K_M (398 MB) for balanced speed, Qwen3-0.6B Q8_0 (639 MB) for reasoning traces, and Llama-3.2-1B Q4_K_M (808 MB) for higher instruction quality.
                Native Android features can each be toggled on or off from the Feature Toggles sheet: Camera & Gallery OCR uses Android TakePicture/PickVisualMedia with thin Play Services text recognition, Voice Mic uses Android SpeechRecognizer, Document Chat stores .txt chunks locally in Room SQLite with BM25 keyword retrieval, and Read Replies Aloud uses Android TextToSpeech.
                Memory guard: Android onTrimMemory automatically unloads the active GGUF file if free OS memory drops critically low.
            """.trimIndent()
            indexRawText(sampleTitle, sampleBody)
        }
    }

    suspend fun importTextDocument(uri: Uri): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val title = resolveDisplayName(uri) ?: "document.txt"
            val bytes = context.contentResolver.openInputStream(uri)?.use { input ->
                val out = ByteArray(MAX_IMPORT_BYTES)
                var offset = 0
                while (offset < out.size) {
                    val read = input.read(out, offset, out.size - offset)
                    if (read <= 0) break
                    offset += read
                }
                out.copyOf(offset)
            } ?: error("Unable to read selected text document.")
            val text = bytes.toString(Charsets.UTF_8).trim()
            require(text.isNotBlank()) { "Selected .txt file is empty." }
            indexRawText(title, text)
        }
    }

    suspend fun deleteDocument(docId: String) = withContext(Dispatchers.IO) {
        ragDao.deleteDocumentById(docId)
    }

    suspend fun clearAll() = withContext(Dispatchers.IO) {
        ragDao.deleteAllDocuments()
    }

    suspend fun retrieveRelevantContext(query: String, topK: Int = 3): RagRetrievalResult =
        withContext(Dispatchers.IO) {
            val chunks = ragDao.getAllChunks()
            if (chunks.isEmpty()) return@withContext RagRetrievalResult(null, emptyList())

            val queryTerms = tokenize(query)
            if (queryTerms.isEmpty()) return@withContext RagRetrievalResult(null, emptyList())

            val chunkTokens = chunks.map { tokenize(it.text) }
            val avgLen = chunkTokens.map { it.size }.average().coerceAtLeast(1.0)
            val totalDocs = chunks.size.toDouble()
            val docFreq = mutableMapOf<String, Int>()
            for (tokens in chunkTokens) {
                for (term in tokens.toSet()) {
                    docFreq[term] = (docFreq[term] ?: 0) + 1
                }
            }

            val scored = chunks.mapIndexed { idx, chunk ->
                val tokens = chunkTokens[idx]
                val tfMap = tokens.groupingBy { it }.eachCount()
                var score = 0.0
                val k1 = 1.5
                val b = 0.75
                for (qTerm in queryTerms) {
                    val tf = (tfMap[qTerm] ?: 0).toDouble()
                    if (tf <= 0.0) continue
                    val df = (docFreq[qTerm] ?: 0).toDouble()
                    val idf = ln(((totalDocs - df + 0.5) / (df + 0.5)) + 1.0)
                    val norm = tf + k1 * (1.0 - b + b * (tokens.size.toDouble() / avgLen))
                    score += idf * ((tf * (k1 + 1.0)) / norm)
                }
                chunk to score
            }
                .filter { it.second > 0.0 }
                .sortedByDescending { it.second }
                .take(topK)

            if (scored.isEmpty()) {
                return@withContext RagRetrievalResult(null, emptyList())
            }

            val sources = scored.map { it.first.documentTitle }.distinct()
            val block = buildString {
                appendLine("[Local .txt Document Excerpts]")
                scored.forEachIndexed { idx, (chunk, _) ->
                    appendLine("Source \${idx + 1} (\${chunk.documentTitle}): \${chunk.text}")
                }
            }.trim()

            RagRetrievalResult(contextBlock = block, sourceTitles = sources)
        }

    private suspend fun indexRawText(title: String, rawText: String): String {
        val cleaned = rawText.replace(Regex("[ \\t\\r]+"), " ").replace(Regex("\\n{3,}"), "\\n\\n").trim()
        val chunks = chunkText(cleaned, CHUNK_SIZE, CHUNK_OVERLAP)
        val docId = UUID.randomUUID().toString()
        val now = System.currentTimeMillis()
        ragDao.upsertDocument(
            RagDocumentEntity(
                id = docId,
                title = title,
                chunkCount = chunks.size,
                charCount = cleaned.length,
                createdAtMs = now,
            ),
        )
        ragDao.insertChunks(
            chunks.mapIndexed { idx, text ->
                RagChunkEntity(
                    id = "\${docId}_\$idx",
                    documentId = docId,
                    documentTitle = title,
                    chunkIndex = idx,
                    text = text,
                )
            },
        )
        return "Indexed \$title (\${chunks.size} chunks)."
    }

    private fun chunkText(text: String, maxChars: Int, overlap: Int): List<String> {
        if (text.length <= maxChars) return listOf(text)
        val out = mutableListOf<String>()
        var start = 0
        while (start < text.length) {
            var end = (start + maxChars).coerceAtMost(text.length)
            if (end < text.length) {
                val breakIdx = text.lastIndexOf(' ', end)
                if (breakIdx > start + maxChars / 2) end = breakIdx
            }
            val slice = text.substring(start, end).trim()
            if (slice.isNotEmpty()) out.add(slice)
            if (end >= text.length) break
            start = (end - overlap).coerceAtLeast(start + 1)
        }
        return out
    }

    private fun tokenize(text: String): List<String> =
        text.lowercase()
            .split(Regex("[^a-z0-9]+"))
            .filter { it.length >= 2 && it !in STOP_WORDS }

    private fun resolveDisplayName(uri: Uri): String? {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
            ?.use { cursor ->
                if (cursor.moveToFirst()) return cursor.getString(0)
            }
        return uri.lastPathSegment?.substringAfterLast('/')
    }

    companion object {
        private const val MAX_IMPORT_BYTES = 512 * 1024
        private const val CHUNK_SIZE = 420
        private const val CHUNK_OVERLAP = 60
        private val STOP_WORDS = setOf(
            "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
            "have", "has", "had", "not", "but", "you", "your", "can", "all", "its", "about",
        )
    }
}
`;

  const nativeOcrHelperKt = `package ${pkg}.data.media

import android.content.Context
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.core.content.FileProvider
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import ${pkg}.domain.model.PendingImageAttachment
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.io.File
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.coroutines.resume

@Singleton
class NativeOcrHelper @Inject constructor(
    @ApplicationContext private val context: Context,
) {
    fun createTempCameraUri(): Uri {
        val dir = File(context.cacheDir, "camera").apply { mkdirs() }
        val file = File(dir, "capture_\${System.currentTimeMillis()}.jpg")
        return FileProvider.getUriForFile(context, "\${context.packageName}.fileprovider", file)
    }

    suspend fun extractImageContext(
        uri: Uri,
        sourceLabel: String = "Image",
    ): Result<PendingImageAttachment> = withContext(Dispatchers.IO) {
        runCatching {
            val dims = readImageDimensions(uri)
            val ocrText = runPlayServicesOcr(uri).trim()
            if (ocrText.isNotBlank()) {
                val clipped = ocrText.take(1200)
                val preview = clipped.replace(Regex("\\\\s+"), " ").take(44)
                PendingImageAttachment(
                    label = "\$sourceLabel · OCR (\${clipped.length} chars)",
                    extractedText = clipped,
                    summaryLine = "\$sourceLabel (\$dims): \$preview",
                )
            } else {
                val fallback = "Attached \$sourceLabel (\$dims). No printed text was detected by on-device OCR."
                PendingImageAttachment(
                    label = "\$sourceLabel · \$dims",
                    extractedText = fallback,
                    summaryLine = "\$sourceLabel (\$dims) attached",
                )
            }
        }
    }

    private suspend fun runPlayServicesOcr(uri: Uri): String =
        suspendCancellableCoroutine { cont ->
            try {
                val image = InputImage.fromFilePath(context, uri)
                val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
                recognizer.process(image)
                    .addOnSuccessListener { result ->
                        recognizer.close()
                        if (cont.isActive) cont.resume(result.text.orEmpty())
                    }
                    .addOnFailureListener {
                        recognizer.close()
                        if (cont.isActive) cont.resume("")
                    }
                cont.invokeOnCancellation {
                    runCatching { recognizer.close() }
                }
            } catch (_: Throwable) {
                if (cont.isActive) cont.resume("")
            }
        }

    private fun readImageDimensions(uri: Uri): String {
        return runCatching {
            val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            context.contentResolver.openInputStream(uri)?.use { stream ->
                BitmapFactory.decodeStream(stream, null, opts)
            }
            if (opts.outWidth > 0 && opts.outHeight > 0) {
                "\${opts.outWidth}x\${opts.outHeight}"
            } else {
                "image"
            }
        }.getOrDefault("image")
    }
}
`;

  const nativeVoiceControllerKt = `package ${pkg}.data.voice

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.Locale
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class NativeVoiceController @Inject constructor(
    @ApplicationContext private val context: Context,
) {
    private val mainHandler = Handler(Looper.getMainLooper())
    private var speechRecognizer: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private var pendingUtterance: Pair<String, String>? = null

    private val _isListening = MutableStateFlow(false)
    val isListening: StateFlow<Boolean> = _isListening.asStateFlow()

    private val _voiceNotice = MutableStateFlow<String?>(null)
    val voiceNotice: StateFlow<String?> = _voiceNotice.asStateFlow()

    private val _speakingMessageId = MutableStateFlow<String?>(null)
    val speakingMessageId: StateFlow<String?> = _speakingMessageId.asStateFlow()

    fun startListening(
        onPartial: (String) -> Unit,
        onFinal: (String) -> Unit,
    ) {
        mainHandler.post {
            if (!SpeechRecognizer.isRecognitionAvailable(context)) {
                _voiceNotice.value = "Android Speech Recognition service is not installed on this device."
                _isListening.value = false
                return@post
            }
            stopSpeaking()
            _voiceNotice.value = null
            runCatching { speechRecognizer?.destroy() }
            val recognizer = SpeechRecognizer.createSpeechRecognizer(context)
            speechRecognizer = recognizer
            recognizer.setRecognitionListener(
                object : RecognitionListener {
                    override fun onReadyForSpeech(params: Bundle?) {
                        _isListening.value = true
                    }
                    override fun onBeginningOfSpeech() = Unit
                    override fun onRmsChanged(rmsdB: Float) = Unit
                    override fun onBufferReceived(buffer: ByteArray?) = Unit
                    override fun onEndOfSpeech() {
                        _isListening.value = false
                    }
                    override fun onError(error: Int) {
                        _isListening.value = false
                        _voiceNotice.value = when (error) {
                            SpeechRecognizer.ERROR_AUDIO -> "Microphone audio error."
                            SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Grant Microphone permission to dictate."
                            SpeechRecognizer.ERROR_NO_MATCH -> "No speech detected. Try again."
                            SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "Listening timed out."
                            else -> "Speech recognizer unavailable (code \$error)."
                        }
                    }
                    override fun onResults(results: Bundle?) {
                        _isListening.value = false
                        val text = results
                            ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            ?.firstOrNull()
                            .orEmpty()
                            .trim()
                        if (text.isNotEmpty()) onFinal(text)
                    }
                    override fun onPartialResults(partialResults: Bundle?) {
                        val partial = partialResults
                            ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            ?.firstOrNull()
                            .orEmpty()
                            .trim()
                        if (partial.isNotEmpty()) onPartial(partial)
                    }
                    override fun onEvent(eventType: Int, params: Bundle?) = Unit
                },
            )

            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault())
                putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            }
            _isListening.value = true
            recognizer.startListening(intent)
        }
    }

    fun stopListening() {
        mainHandler.post {
            _isListening.value = false
            runCatching {
                speechRecognizer?.stopListening()
                speechRecognizer?.destroy()
            }
            speechRecognizer = null
        }
    }

    fun speak(messageId: String, rawText: String) {
        val clean = sanitizeForSpeech(rawText)
        if (clean.isBlank()) return
        mainHandler.post {
            val engine = tts
            if (engine != null && ttsReady) {
                speakNow(engine, messageId, clean)
                return@post
            }
            pendingUtterance = messageId to clean
            if (tts == null) {
                tts = TextToSpeech(context) { status ->
                    if (status == TextToSpeech.SUCCESS) {
                        ttsReady = true
                        tts?.language = Locale.getDefault()
                        tts?.setOnUtteranceProgressListener(
                            object : UtteranceProgressListener() {
                                override fun onStart(utteranceId: String?) {
                                    _speakingMessageId.value = utteranceId
                                }
                                override fun onDone(utteranceId: String?) {
                                    if (_speakingMessageId.value == utteranceId) {
                                        _speakingMessageId.value = null
                                    }
                                }
                                @Deprecated("Deprecated in Java")
                                override fun onError(utteranceId: String?) {
                                    if (_speakingMessageId.value == utteranceId) {
                                        _speakingMessageId.value = null
                                    }
                                }
                            },
                        )
                        val queued = pendingUtterance
                        pendingUtterance = null
                        val activeTts = tts
                        if (queued != null && activeTts != null) {
                            speakNow(activeTts, queued.first, queued.second)
                        }
                    } else {
                        _voiceNotice.value = "Android Text-to-Speech engine unavailable on this device."
                        pendingUtterance = null
                    }
                }
            }
        }
    }

    fun stopSpeaking() {
        mainHandler.post {
            pendingUtterance = null
            _speakingMessageId.value = null
            runCatching { tts?.stop() }
        }
    }

    fun clearNotice() {
        _voiceNotice.value = null
    }

    fun release() {
        stopListening()
        mainHandler.post {
            runCatching { tts?.shutdown() }
            tts = null
            ttsReady = false
            _speakingMessageId.value = null
        }
    }

    private fun speakNow(engine: TextToSpeech, messageId: String, text: String) {
        _speakingMessageId.value = messageId
        engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, messageId)
    }

    private fun sanitizeForSpeech(raw: String): String {
        var text = raw.replace(Regex("<think>[\\\\s\\\\S]*?</think>"), " ")
        text = text.replace(Regex("<\\\\|channel>thought[\\\\s\\\\S]*?<channel\\\\|>"), " ")
        val openIdx = text.indexOf("<think>")
        if (openIdx >= 0) text = text.substring(0, openIdx)
        val openG4 = text.indexOf("<|channel>thought")
        if (openG4 >= 0) text = text.substring(0, openG4)
        return text
            .replace(Regex("[*#\`_~]"), " ")
            .replace(Regex("\\\\s+"), " ")
            .trim()
            .take(3500)
    }
}
`;

  return {
    [`${javaBase}/AiApplication.kt`]: aiApplicationKt,
    [`${javaBase}/domain/model/AsmModels.kt`]: asmModelsKt,
    [`${javaBase}/data/local/ChatHistoryEntities.kt`]: chatHistoryEntitiesKt,
    [`${javaBase}/di/DatabaseModule.kt`]: databaseModuleKt,
    [`${javaBase}/di/AsmEngineModule.kt`]: engineModuleKt,
    [`${javaBase}/data/engine/LlmAsmEngineImpl.kt`]: llmAsmEngineImplKt,
    [`${javaBase}/domain/engine/AsmModelOrchestrator.kt`]: asmOrchestratorKt,
    [`${javaBase}/data/download/AsmModelDownloadWorker.kt`]: downloadWorkerKt,
    [`${javaBase}/data/download/AsmModelRepository.kt`]: modelRepositoryKt,
    [`${javaBase}/data/prefs/AsmPreferencesRepository.kt`]: preferencesRepoKt,
    [`${javaBase}/data/rag/AsmRagRepository.kt`]: ragRepoKt,
    [`${javaBase}/data/media/NativeOcrHelper.kt`]: nativeOcrHelperKt,
    [`${javaBase}/data/voice/NativeVoiceController.kt`]: nativeVoiceControllerKt,
  };
}
