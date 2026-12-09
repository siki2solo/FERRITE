package dev.ferrite.runtime.domain.model

data class ChatMessage(
    val id: String,
    val role: Role,
    val content: String,
    val thinkingTrace: String? = null,
    val tokensPerSec: Double? = null,
    val modelLabel: String? = null,
    val attachmentLabel: String? = null,
    val ragSources: List<String> = emptyList(),
    val timestampMs: Long = System.currentTimeMillis()
) {
    enum class Role { USER, ASSISTANT, SYSTEM }
}

data class RuntimeState(
    val status: Status = Status.IDLE,
    val activeModel: LocalModelSpec? = null,
    val activeEngineLabel: String = "Idle",
    val activeBackendLabel: String = "Standby",
    val ramUsedMb: Int = 92,
    val ramCeilingMb: Int = WorkspaceTier.COMPACT_1GB.ramCeilingMb,
    val availSystemRamMb: Int = 2400,
    val tokensPerSec: Double = 0.0,
    val lastFallbackNotice: String? = null,
    val lastError: String? = null
) {
    enum class Status { IDLE, LOADING, READY, GENERATING, ERROR }
}
