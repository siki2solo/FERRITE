package dev.ferrite.runtime.presentation.vision

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Bitmap
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.ferrite.runtime.presentation.theme.AmoledBlack
import dev.ferrite.runtime.presentation.theme.CarbonSurface
import dev.ferrite.runtime.presentation.theme.HairlineBorder
import dev.ferrite.runtime.presentation.theme.IndigoAccent
import dev.ferrite.runtime.presentation.theme.InkMuted
import dev.ferrite.runtime.presentation.theme.InkPrimary
import dev.ferrite.runtime.presentation.theme.StatusError

@Composable
fun VisionVoiceScreen(
    viewModel: VisionVoiceViewModel,
    onSendTextToChat: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val ocrText by viewModel.ocrText.collectAsStateWithLifecycle()
    val vlmAnswer by viewModel.vlmAnswer.collectAsStateWithLifecycle()
    val voiceStatus by viewModel.voiceStatus.collectAsStateWithLifecycle()
    val isRecording by viewModel.isRecording.collectAsStateWithLifecycle()

    var hasCameraPermission by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
        )
    }
    var hasAudioPermission by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        )
    }
    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestMultiplePermissions()
    ) { grants ->
        hasCameraPermission = grants[Manifest.permission.CAMERA] ?: hasCameraPermission
        hasAudioPermission = grants[Manifest.permission.RECORD_AUDIO] ?: hasAudioPermission
    }

    val previewView = remember { PreviewView(context) }

    if (hasCameraPermission) {
        DisposableEffect(lifecycleOwner) {
            val cameraProviderFuture = ProcessCameraProvider.getInstance(context)
            val executor = ContextCompat.getMainExecutor(context)
            cameraProviderFuture.addListener({
                val provider = cameraProviderFuture.get()
                val preview = Preview.Builder().build().also {
                    it.surfaceProvider = previewView.surfaceProvider
                }
                runCatching {
                    provider.unbindAll()
                    provider.bindToLifecycle(lifecycleOwner, CameraSelector.DEFAULT_BACK_CAMERA, preview)
                }
            }, executor)

            onDispose {
                runCatching { cameraProviderFuture.get().unbindAll() }
            }
        }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(AmoledBlack)
            .verticalScroll(rememberScrollState())
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Surface(
            color = CarbonSurface,
            shape = RoundedCornerShape(10.dp),
            border = BorderStroke(1.dp, HairlineBorder),
            modifier = Modifier
                .fillMaxWidth()
                .height(220.dp)
        ) {
            if (hasCameraPermission) {
                AndroidView(factory = { previewView }, modifier = Modifier.fillMaxSize())
            } else {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    OutlinedButton(onClick = {
                        permissionLauncher.launch(arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO))
                    }) {
                        Text("Grant Camera & Mic Access", color = IndigoAccent)
                    }
                }
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Button(
                onClick = {
                    val bmp: Bitmap? = previewView.bitmap
                    if (bmp != null) viewModel.askVlm(bmp)
                },
                colors = ButtonDefaults.buttonColors(containerColor = IndigoAccent),
                modifier = Modifier.weight(1f)
            ) {
                Text("Ask VLM", fontSize = 13.sp)
            }
            OutlinedButton(
                onClick = {
                    val bmp: Bitmap? = previewView.bitmap
                    if (bmp != null) viewModel.runOfflineOcr(bmp)
                },
                modifier = Modifier.weight(1f)
            ) {
                Text("Run OCR", color = InkPrimary, fontSize = 13.sp)
            }
        }

        Surface(
            color = CarbonSurface,
            shape = RoundedCornerShape(10.dp),
            border = BorderStroke(1.dp, HairlineBorder),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Voice Loop (16 kHz -> Whisper -> LLM -> TTS)", color = InkPrimary, fontSize = 13.sp)
                Text(voiceStatus, color = InkMuted, fontSize = 12.sp)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = {
                            if (!hasAudioPermission) {
                                permissionLauncher.launch(arrayOf(Manifest.permission.RECORD_AUDIO))
                            } else {
                                viewModel.toggleVoiceLoop()
                            }
                        },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = if (isRecording) StatusError else IndigoAccent
                        )
                    ) {
                        Text(if (isRecording) "Stop & Process" else "Push to Talk")
                    }
                    OutlinedButton(onClick = viewModel::stopSpeech) {
                        Text("Silence", color = InkMuted)
                    }
                }
            }
        }

        if (ocrText.isNotBlank()) {
            Surface(
                color = CarbonSurface,
                shape = RoundedCornerShape(10.dp),
                border = BorderStroke(1.dp, HairlineBorder),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(12.dp)) {
                    Text("ML Kit Offline OCR Output", color = IndigoAccent, fontSize = 12.sp)
                    Spacer(modifier = Modifier.height(6.dp))
                    SelectionContainer {
                        Text(ocrText, color = InkPrimary, fontSize = 13.sp)
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                    OutlinedButton(onClick = { onSendTextToChat(ocrText) }) {
                        Text("Send to Chat", color = IndigoAccent)
                    }
                }
            }
        }

        if (vlmAnswer.isNotBlank()) {
            Surface(
                color = CarbonSurface,
                shape = RoundedCornerShape(10.dp),
                border = BorderStroke(1.dp, HairlineBorder),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(12.dp)) {
                    Text("Gemma 4 E2B Vision Output", color = IndigoAccent, fontSize = 12.sp)
                    Spacer(modifier = Modifier.height(6.dp))
                    SelectionContainer {
                        Text(vlmAnswer, color = InkPrimary, fontSize = 13.sp)
                    }
                }
            }
        }
    }
}
