package dev.ferrite.runtime.domain.model

data class LocalModelSpec(
    val id: String,
    val displayName: String,
    val fileName: String,
    val modalities: Set<AiModality>,
    val recommendedTier: WorkspaceTier,
    val fileSizeMb: Int,
    val estimatedRamMb: Int,
    val contextWindow: Int,
    val supportsThinking: Boolean,
    val supportsVision: Boolean,
    val downloadUrl: String,
    val sha256: String,
    val requiresHfToken: Boolean,
    val isInstalled: Boolean = false,
    val isByom: Boolean = false,
    val localPath: String? = null
)
