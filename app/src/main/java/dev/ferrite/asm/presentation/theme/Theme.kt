package dev.ferrite.asm.presentation.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val PitchBlack = Color(0xFF000000)
val SurfaceObsidian = Color(0xFF0A0A0F)
val BorderHairline = Color(0xFF1E1E2B)
val AccentIndigo = Color(0xFF818CF8)
val AccentViolet = Color(0xFFA78BFA)
val TextPrimary = Color(0xFFF4F4F8)
val TextMuted = Color(0xFF9494A8)
val StatusEmerald = Color(0xFF22C55E)
val StatusAmber = Color(0xFFF59E0B)
val StatusError = Color(0xFFEF4444)

private val FerriteAsmColors = darkColorScheme(
    primary = AccentIndigo,
    onPrimary = Color(0xFF090912),
    secondary = AccentViolet,
    background = PitchBlack,
    onBackground = TextPrimary,
    surface = SurfaceObsidian,
    onSurface = TextPrimary,
    surfaceVariant = Color(0xFF12121B),
    onSurfaceVariant = TextMuted,
    outline = BorderHairline,
    error = StatusError,
)

@Composable
fun FerriteAsmTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = FerriteAsmColors,
        content = content,
    )
}
