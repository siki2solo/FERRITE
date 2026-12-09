package dev.ferrite.runtime.domain.model

enum class WorkspaceTier(
    val displayName: String,
    val ramCeilingMb: Int,
    val osSafetyBufferMb: Int,
    val defaultContextLength: Int
) {
    COMPACT_1GB(
        displayName = "1GB Compact",
        ramCeilingMb = 850,
        osSafetyBufferMb = 600,
        defaultContextLength = 1536
    ),
    STANDARD_3GB(
        displayName = "3GB Standard",
        ramCeilingMb = 2600,
        osSafetyBufferMb = 1500,
        defaultContextLength = 4096
    )
}

enum class PreferredBackend(val label: String) {
    AUTO("Auto (GPU -> CPU)"),
    FORCE_CPU("Force CPU"),
    FORCE_GPU("Force GPU")
}
