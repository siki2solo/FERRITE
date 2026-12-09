package dev.ferrite.runtime.presentation.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.PowerSettingsNew
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import dev.ferrite.runtime.domain.model.RuntimeState
import dev.ferrite.runtime.presentation.theme.AmoledBlack
import dev.ferrite.runtime.presentation.theme.CarbonSurface
import dev.ferrite.runtime.presentation.theme.HairlineBorder
import dev.ferrite.runtime.presentation.theme.IndigoAccent
import dev.ferrite.runtime.presentation.theme.InkMuted
import dev.ferrite.runtime.presentation.theme.InkPrimary
import dev.ferrite.runtime.presentation.theme.StatusError
import dev.ferrite.runtime.presentation.theme.StatusNominal
import dev.ferrite.runtime.presentation.theme.StatusWarning

@Composable
fun RamTelemetryBar(
    runtimeState: RuntimeState,
    onUnloadClick: () -> Unit,
    onBuildDiagnostics: () -> String,
    modifier: Modifier = Modifier
) {
    val clipboard = LocalClipboardManager.current
    var copiedFeedback by remember { mutableStateOf(false) }

    val ramRatio = (runtimeState.ramUsedMb.toFloat() / runtimeState.ramCeilingMb.coerceAtLeast(1).toFloat())
        .coerceIn(0f, 1f)
    val barColor = when {
        ramRatio >= 0.90f -> StatusError
        ramRatio >= 0.72f -> StatusWarning
        else -> IndigoAccent
    }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .background(AmoledBlack)
            .padding(horizontal = 12.dp, vertical = 8.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = runtimeState.activeModel?.displayName ?: "Runtime Standby",
                    color = InkPrimary,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = "${runtimeState.activeEngineLabel} · ${runtimeState.activeBackendLabel} · ${runtimeState.ramUsedMb}/${runtimeState.ramCeilingMb} MB" +
                        if (runtimeState.tokensPerSec > 0.1) " · %.1f tok/s".format(runtimeState.tokensPerSec) else "",
                    style = TextStyle(
                        fontFamily = FontFamily.Monospace,
                        fontSize = 11.sp,
                        fontFeatureSettings = "tnum",
                        color = InkMuted
                    ),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }

            Spacer(modifier = Modifier.width(8.dp))

            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(
                    onClick = {
                        clipboard.setText(AnnotatedString(onBuildDiagnostics()))
                        copiedFeedback = true
                    }
                ) {
                    Icon(
                        imageVector = Icons.Outlined.ContentCopy,
                        contentDescription = "Copy Diagnostics",
                        tint = if (copiedFeedback) StatusNominal else InkMuted
                    )
                }

                if (runtimeState.activeModel != null) {
                    IconButton(onClick = onUnloadClick) {
                        Icon(
                            imageVector = Icons.Outlined.PowerSettingsNew,
                            contentDescription = "Unload Model",
                            tint = StatusWarning
                        )
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(4.dp))
        LinearProgressIndicator(
            progress = { ramRatio },
            modifier = Modifier
                .fillMaxWidth()
                .height(3.dp),
            color = barColor,
            trackColor = CarbonSurface
        )

        runtimeState.lastFallbackNotice?.let { notice ->
            Spacer(modifier = Modifier.height(6.dp))
            Surface(
                color = CarbonSurface,
                shape = RoundedCornerShape(6.dp),
                border = BorderStroke(1.dp, StatusWarning.copy(alpha = 0.5f))
            ) {
                Text(
                    text = notice,
                    color = StatusWarning,
                    fontSize = 11.sp,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                )
            }
        }

        runtimeState.lastError?.let { err ->
            Spacer(modifier = Modifier.height(6.dp))
            Surface(
                color = CarbonSurface,
                shape = RoundedCornerShape(6.dp),
                border = BorderStroke(1.dp, StatusError.copy(alpha = 0.5f))
            ) {
                Text(
                    text = err,
                    color = StatusError,
                    fontSize = 11.sp,
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                )
            }
        }

        Spacer(modifier = Modifier.height(6.dp))
        HorizontalDivider(color = HairlineBorder, thickness = 1.dp)
    }
}
