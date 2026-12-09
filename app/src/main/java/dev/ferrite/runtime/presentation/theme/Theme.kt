package dev.ferrite.runtime.presentation.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

val AmoledBlack = Color(0xFF000000)
val CarbonSurface = Color(0xFF0A0A0F)
val ObsidianSurface = Color(0xFF12121B)
val HairlineBorder = Color(0xFF232336)
val IndigoAccent = Color(0xFF818CF8)
val VioletThink = Color(0xFFA78BFA)
val InkPrimary = Color(0xFFF4F4F8)
val InkMuted = Color(0xFF9494A8)
val StatusNominal = Color(0xFF22C55E)
val StatusWarning = Color(0xFFF59E0B)
val StatusError = Color(0xFFEF4444)

private val FerriteDarkColorScheme = darkColorScheme(
    primary = IndigoAccent,
    onPrimary = Color(0xFF090912),
    secondary = VioletThink,
    onSecondary = Color(0xFF090912),
    background = AmoledBlack,
    onBackground = InkPrimary,
    surface = CarbonSurface,
    onSurface = InkPrimary,
    surfaceVariant = ObsidianSurface,
    onSurfaceVariant = InkMuted,
    outline = HairlineBorder,
    error = StatusError,
    onError = Color.White
)

private val FerriteTypography = Typography(
    titleMedium = TextStyle(
        fontWeight = FontWeight.SemiBold,
        fontSize = 16.sp,
        lineHeight = 22.sp,
        color = InkPrimary
    ),
    bodyMedium = TextStyle(
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp,
        color = InkPrimary
    ),
    labelSmall = TextStyle(
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 14.sp,
        fontFeatureSettings = "tnum",
        color = InkMuted
    )
)

@Composable
fun FerriteTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = FerriteDarkColorScheme,
        typography = FerriteTypography,
        content = content
    )
}
