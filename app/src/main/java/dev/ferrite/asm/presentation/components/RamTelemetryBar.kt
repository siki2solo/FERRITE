package dev.ferrite.asm.presentation.components

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.PowerSettingsNew
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.ferrite.asm.domain.model.AsmRuntimeState
import dev.ferrite.asm.presentation.theme.AccentIndigo
import dev.ferrite.asm.presentation.theme.BorderHairline
import dev.ferrite.asm.presentation.theme.PitchBlack
import dev.ferrite.asm.presentation.theme.StatusAmber
import dev.ferrite.asm.presentation.theme.StatusError
import dev.ferrite.asm.presentation.theme.TextMuted
import dev.ferrite.asm.presentation.theme.TextPrimary

@Composable
fun RamTelemetryBar(
    state: AsmRuntimeState,
    onUnload: () -> Unit,
    onBuildDiagnostics: () -> String,
) {
    val context = LocalContext.current
    val ratio = (state.ramUsedMb.toFloat() / state.ramCeilingMb.coerceAtLeast(1)).coerceIn(0f, 1f)
    val barColor = when {
        ratio >= 0.93f -> StatusError
        ratio >= 0.82f -> StatusAmber
        else -> AccentIndigo
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(PitchBlack)
            .padding(horizontal = 14.dp, vertical = 8.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = state.activeModelName ?: "Ferrite ASM Standby",
                    color = TextPrimary,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                val tpsSuffix = if (state.tokensPerSec > 0.1f) {
                    " · ${String.format("%.1f", state.tokensPerSec)} tok/s"
                } else {
                    ""
                }
                Text(
                    text = "${state.engineLabel} · ${state.backendLabel} · ${state.ramUsedMb}/${state.ramCeilingMb} MB$tpsSuffix",
                    color = TextMuted,
                    fontSize = 11.sp,
                    fontFamily = FontFamily.Monospace,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(
                    onClick = {
                        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                        cm?.setPrimaryClip(ClipData.newPlainText("Ferrite ASM Diagnostics", onBuildDiagnostics()))
                    },
                ) {
                    Icon(
                        imageVector = Icons.Outlined.ContentCopy,
                        contentDescription = "Copy diagnostics",
                        tint = TextMuted,
                    )
                }
                if (state.activeModelId != null) {
                    IconButton(onClick = onUnload) {
                        Icon(
                            imageVector = Icons.Outlined.PowerSettingsNew,
                            contentDescription = "Unload model",
                            tint = StatusAmber,
                        )
                    }
                }
            }
        }
        Spacer(Modifier.height(4.dp))
        LinearProgressIndicator(
            progress = { ratio },
            color = barColor,
            trackColor = BorderHairline,
            modifier = Modifier
                .fillMaxWidth()
                .height(3.dp),
        )
        state.lastError?.let { err ->
            Spacer(Modifier.height(6.dp))
            Text(text = err, color = StatusError, fontSize = 11.sp)
        }
    }
    HorizontalDivider(color = BorderHairline)
}
