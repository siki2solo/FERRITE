package dev.ferrite.asm.domain.model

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
    val ramCeilingMb: Int = 4064,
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
