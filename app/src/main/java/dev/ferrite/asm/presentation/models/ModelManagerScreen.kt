package dev.ferrite.asm.presentation.models

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.ferrite.asm.BuildConfig
import dev.ferrite.asm.domain.model.AsmDownloadStatus
import dev.ferrite.asm.presentation.components.RamTelemetryBar
import dev.ferrite.asm.presentation.theme.AccentIndigo
import dev.ferrite.asm.presentation.theme.BorderHairline
import dev.ferrite.asm.presentation.theme.PitchBlack
import dev.ferrite.asm.presentation.theme.StatusAmber
import dev.ferrite.asm.presentation.theme.StatusEmerald
import dev.ferrite.asm.presentation.theme.StatusError
import dev.ferrite.asm.presentation.theme.SurfaceObsidian
import dev.ferrite.asm.presentation.theme.TextMuted
import dev.ferrite.asm.presentation.theme.TextPrimary

@Composable
fun ModelManagerScreen(
    viewModel: ModelManagerViewModel = hiltViewModel(),
) {
    val models by viewModel.models.collectAsStateWithLifecycle()
    val runtimeState by viewModel.runtimeState.collectAsStateWithLifecycle()
    val byomMessage by viewModel.byomMessage.collectAsStateWithLifecycle()

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            viewModel.importLocalGguf(uri)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(PitchBlack),
    ) {
        RamTelemetryBar(
            state = runtimeState,
            onUnload = viewModel::unloadModel,
            onBuildDiagnostics = viewModel::buildDiagnostics,
        )

        LazyColumn(
            contentPadding = PaddingValues(14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.weight(1f),
        ) {
            item {
                Surface(
                    color = SurfaceObsidian,
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, BorderHairline),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Text(
                            text = "Native ARM64 NEON Assembly Runtime",
                            color = TextPrimary,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(
                            text = "Q4_K_M & Q8_0 GGUF · Auto-fit ctx (${BuildConfig.DEFAULT_CONTEXT_WINDOW} base) · ${BuildConfig.DEFAULT_THREAD_COUNT}T · Zero login",
                            color = TextMuted,
                            fontSize = 11.sp,
                            fontFamily = FontFamily.Monospace,
                        )
                        Spacer(Modifier.height(10.dp))
                        OutlinedButton(
                            onClick = { picker.launch(arrayOf("*/*")) },
                            border = BorderStroke(1.dp, AccentIndigo.copy(alpha = 0.5f)),
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.fillMaxWidth().height(44.dp),
                        ) {
                            Text("Import Local GGUF (Q4_K_M / Q8_0)", color = AccentIndigo, fontSize = 12.sp)
                        }
                        byomMessage?.let { msg ->
                            Spacer(Modifier.height(8.dp))
                            Text(
                                text = msg,
                                color = if (msg.startsWith("Verified")) StatusEmerald else StatusError,
                                fontSize = 11.sp,
                            )
                        }
                    }
                }
            }

            items(models, key = { it.id }) { spec ->
                val isLoaded = runtimeState.activeModelId == spec.id
                Surface(
                    color = if (isLoaded) Color(0xFF0E0E18) else SurfaceObsidian,
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, if (isLoaded) AccentIndigo else BorderHairline),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Text(
                            text = spec.displayName,
                            color = TextPrimary,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Spacer(Modifier.height(3.dp))
                        val companionNote = spec.companionFileName?.let { " + $it" }.orEmpty()
                        Text(
                            text = "${spec.fileName}$companionNote · ${spec.fileSizeMb} MB · ~${spec.estimatedRamMb} MB RAM",
                            color = TextMuted,
                            fontSize = 11.sp,
                            fontFamily = FontFamily.Monospace,
                        )
                        Spacer(Modifier.height(2.dp))
                        Text(
                            text = spec.capabilitiesLabel,
                            color = AccentIndigo.copy(alpha = 0.85f),
                            fontSize = 10.sp,
                            fontFamily = FontFamily.Monospace,
                        )
                        Spacer(Modifier.height(10.dp))

                        when {
                            spec.downloadStatus == AsmDownloadStatus.DOWNLOADING -> {
                                LinearProgressIndicator(
                                    progress = { spec.downloadProgress / 100f },
                                    color = AccentIndigo,
                                    trackColor = PitchBlack,
                                    modifier = Modifier.fillMaxWidth().height(5.dp),
                                )
                                Spacer(Modifier.height(8.dp))
                                Row(
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Text(
                                        text = "${spec.downloadProgress}% · ${spec.activeMirrorLabel ?: "Public direct"}",
                                        color = AccentIndigo,
                                        fontSize = 11.sp,
                                        fontFamily = FontFamily.Monospace,
                                    )
                                    OutlinedButton(
                                        onClick = { viewModel.pauseDownload(spec.id) },
                                        border = BorderStroke(1.dp, BorderHairline),
                                    ) {
                                        Text("Pause", color = TextPrimary, fontSize = 11.sp)
                                    }
                                }
                            }

                            spec.installed -> {
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Button(
                                        onClick = {
                                            if (isLoaded) viewModel.unloadModel() else viewModel.loadModel(spec)
                                        },
                                        colors = ButtonDefaults.buttonColors(
                                            containerColor = if (isLoaded) Color(0xFF1A1408) else AccentIndigo,
                                            contentColor = if (isLoaded) StatusAmber else Color(0xFF090912),
                                        ),
                                        shape = RoundedCornerShape(10.dp),
                                        modifier = Modifier.height(44.dp),
                                    ) {
                                        Text(
                                            text = if (isLoaded) "Unload" else "Load Model",
                                            fontWeight = FontWeight.SemiBold,
                                            fontSize = 12.sp,
                                        )
                                    }
                                    OutlinedButton(
                                        onClick = { viewModel.deleteModel(spec.id) },
                                        border = BorderStroke(1.dp, BorderHairline),
                                        shape = RoundedCornerShape(10.dp),
                                        modifier = Modifier.height(44.dp),
                                    ) {
                                        Text("Remove", color = TextMuted, fontSize = 12.sp)
                                    }
                                }
                            }

                            else -> {
                                Button(
                                    onClick = { viewModel.startOneClickDownload(spec.id) },
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = AccentIndigo,
                                        contentColor = Color(0xFF090912),
                                    ),
                                    shape = RoundedCornerShape(10.dp),
                                    modifier = Modifier.fillMaxWidth().height(44.dp),
                                ) {
                                    Text(
                                        text = if (spec.downloadStatus == AsmDownloadStatus.PAUSED) {
                                            "Resume Download (.part)"
                                        } else {
                                            "One-Click Download (${spec.fileSizeMb} MB)"
                                        },
                                        fontWeight = FontWeight.SemiBold,
                                        fontSize = 12.sp,
                                    )
                                }
                            }
                        }

                        spec.errorMessage?.let { err ->
                            Spacer(Modifier.height(8.dp))
                            Text(text = err, color = StatusError, fontSize = 11.sp)
                        }
                    }
                }
            }
        }
    }
}
