package dev.ferrite.runtime.presentation.models

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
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
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.ferrite.runtime.domain.compat.AndroidCompatGuard
import dev.ferrite.runtime.domain.model.AiModality
import dev.ferrite.runtime.domain.model.PreferredBackend
import dev.ferrite.runtime.domain.model.WorkspaceTier
import dev.ferrite.runtime.presentation.theme.AmoledBlack
import dev.ferrite.runtime.presentation.theme.CarbonSurface
import dev.ferrite.runtime.presentation.theme.HairlineBorder
import dev.ferrite.runtime.presentation.theme.IndigoAccent
import dev.ferrite.runtime.presentation.theme.InkMuted
import dev.ferrite.runtime.presentation.theme.InkPrimary
import dev.ferrite.runtime.presentation.theme.StatusError
import dev.ferrite.runtime.presentation.theme.StatusNominal

@Composable
fun ModelManagerScreen(
    viewModel: ModelManagerViewModel,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val models by viewModel.installedModels.collectAsStateWithLifecycle()
    val workspaceTier by viewModel.workspaceTier.collectAsStateWithLifecycle()
    val preferredBackend by viewModel.preferredBackend.collectAsStateWithLifecycle()
    val hfToken by viewModel.hfToken.collectAsStateWithLifecycle()
    val progressMap by viewModel.downloadProgress.collectAsStateWithLifecycle()
    val errorMap by viewModel.downloadErrors.collectAsStateWithLifecycle()
    val runtimeState by viewModel.runtimeState.collectAsStateWithLifecycle()
    val byomStatus by viewModel.byomStatus.collectAsStateWithLifecycle()

    val byomPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) viewModel.importLocalModel(uri)
    }

    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .background(AmoledBlack)
            .padding(horizontal = 12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            Surface(
                color = CarbonSurface,
                shape = RoundedCornerShape(10.dp),
                border = BorderStroke(1.dp, HairlineBorder),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 8.dp)
            ) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("RAM Workspace Ceiling", color = InkPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                        WorkspaceTier.entries.forEach { tier ->
                            val selected = tier == workspaceTier
                            Button(
                                onClick = { viewModel.selectWorkspace(tier) },
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = if (selected) IndigoAccent else AmoledBlack
                                ),
                                border = BorderStroke(1.dp, if (selected) IndigoAccent else HairlineBorder),
                                modifier = Modifier.weight(1f)
                            ) {
                                Text(tier.displayName, fontSize = 12.sp)
                            }
                        }
                    }

                    Text("LiteRT-LM Compute Delegate", color = InkPrimary, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                        PreferredBackend.entries.forEach { backend ->
                            val selected = backend == preferredBackend
                            OutlinedButton(
                                onClick = { viewModel.selectBackend(backend) },
                                border = BorderStroke(1.dp, if (selected) IndigoAccent else HairlineBorder),
                                modifier = Modifier.weight(1f)
                            ) {
                                Text(
                                    text = when (backend) {
                                        PreferredBackend.AUTO -> "Auto"
                                        PreferredBackend.FORCE_CPU -> "CPU"
                                        PreferredBackend.FORCE_GPU -> "GPU"
                                    },
                                    color = if (selected) IndigoAccent else InkMuted,
                                    fontSize = 12.sp
                                )
                            }
                        }
                    }

                    OutlinedTextField(
                        value = hfToken,
                        onValueChange = viewModel::updateHfToken,
                        label = { Text("Optional Hugging Face Bearer Token", fontSize = 12.sp) },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = IndigoAccent,
                            unfocusedBorderColor = HairlineBorder,
                            focusedTextColor = InkPrimary,
                            unfocusedTextColor = InkPrimary
                        )
                    )

                    OutlinedButton(
                        onClick = { byomPicker.launch(arrayOf("*/*")) },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("Import Local Model (.gguf / .litertlm)", color = IndigoAccent)
                    }
                    byomStatus?.let { status ->
                        Text(status, color = InkMuted, fontSize = 11.sp)
                    }
                }
            }
        }

        items(models, key = { it.id }) { spec ->
            val progress = progressMap[spec.id]
            val error = errorMap[spec.id]
            val isLoaded = runtimeState.activeModel?.id == spec.id
            val isLoadableLlm = spec.modalities.contains(AiModality.TEXT_LLM)

            Surface(
                color = CarbonSurface,
                shape = RoundedCornerShape(10.dp),
                border = BorderStroke(1.dp, if (isLoaded) IndigoAccent else HairlineBorder),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(spec.displayName, color = InkPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                    Text(
                        text = "${spec.fileName} · ${spec.fileSizeMb} MB · ~${spec.estimatedRamMb} MB RAM · ${spec.recommendedTier.displayName}",
                        color = InkMuted,
                        fontSize = 11.sp
                    )

                    if (progress != null) {
                        LinearProgressIndicator(
                            progress = { progress / 100f },
                            modifier = Modifier.fillMaxWidth(),
                            color = IndigoAccent,
                            trackColor = AmoledBlack
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("${progress}%", color = IndigoAccent, fontSize = 11.sp)
                            OutlinedButton(onClick = { viewModel.cancelDownload(spec.id) }) {
                                Text("Pause", color = InkMuted, fontSize = 12.sp)
                            }
                        }
                    } else if (spec.isInstalled) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (isLoadableLlm) {
                                Button(
                                    onClick = { if (isLoaded) viewModel.unloadModel() else viewModel.loadModel(spec) },
                                    colors = ButtonDefaults.buttonColors(containerColor = IndigoAccent)
                                ) {
                                    Text(if (isLoaded) "Unload" else "Load", fontSize = 12.sp)
                                }
                            } else {
                                Text("Installed Offline Asset", color = StatusNominal, fontSize = 12.sp)
                            }
                            OutlinedButton(onClick = { viewModel.deleteModel(spec) }) {
                                Text("Remove", color = InkMuted, fontSize = 12.sp)
                            }
                        }
                    } else {
                        Button(
                            onClick = { viewModel.startDownload(spec) },
                            colors = ButtonDefaults.buttonColors(containerColor = IndigoAccent)
                        ) {
                            Text("Download", fontSize = 12.sp)
                        }
                    }

                    if (!error.isNullOrBlank()) {
                        Text(error, color = StatusError, fontSize = 11.sp)
                    }
                }
            }
        }

        if (AndroidCompatGuard.isSideloadRestrictedOs()) {
            item {
                Surface(
                    color = CarbonSurface,
                    shape = RoundedCornerShape(10.dp),
                    border = BorderStroke(1.dp, HairlineBorder),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 12.dp)
                ) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text("Android 13-16+ Sideload Compatibility", color = InkPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        AndroidCompatGuard.restrictedSettingsGuide().forEach { step ->
                            Text(step, color = InkMuted, fontSize = 11.sp)
                        }
                        Spacer(modifier = Modifier.height(4.dp))
                        OutlinedButton(onClick = { context.startActivity(AndroidCompatGuard.createAppInfoIntent(context)) }) {
                            Text("Open App Info", color = IndigoAccent, fontSize = 12.sp)
                        }
                    }
                }
            }
        }
    }
}
