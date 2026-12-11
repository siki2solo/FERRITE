package dev.ferrite.asm.presentation.chat

import android.Manifest
import android.content.pm.PackageManager
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.automirrored.outlined.VolumeUp
import androidx.compose.material.icons.outlined.AddComment
import androidx.compose.material.icons.outlined.CameraAlt
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Menu
import androidx.compose.material.icons.outlined.Mic
import androidx.compose.material.icons.outlined.PhotoLibrary
import androidx.compose.material.icons.outlined.Stop
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material.icons.outlined.VolumeOff
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.ferrite.asm.domain.model.AsmRuntimeStatus
import dev.ferrite.asm.domain.model.ChatRole
import dev.ferrite.asm.presentation.components.RamTelemetryBar
import dev.ferrite.asm.presentation.components.ThinkingAccordion
import dev.ferrite.asm.presentation.theme.AccentIndigo
import dev.ferrite.asm.presentation.theme.BorderHairline
import dev.ferrite.asm.presentation.theme.PitchBlack
import dev.ferrite.asm.presentation.theme.StatusEmerald
import dev.ferrite.asm.presentation.theme.StatusError
import dev.ferrite.asm.presentation.theme.SurfaceObsidian
import dev.ferrite.asm.presentation.theme.TextMuted
import dev.ferrite.asm.presentation.theme.TextPrimary
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChatScreen(
    incomingSharedText: String?,
    onConsumeSharedText: () -> Unit,
    incomingSharedImageUri: Uri?,
    onConsumeSharedImageUri: () -> Unit,
    viewModel: ChatViewModel = hiltViewModel(),
) {
    val context = LocalContext.current
    val runtimeState by viewModel.runtimeState.collectAsStateWithLifecycle()
    val sessions by viewModel.sessions.collectAsStateWithLifecycle()
    val activeSessionId by viewModel.activeSessionId.collectAsStateWithLifecycle()
    val messages by viewModel.messages.collectAsStateWithLifecycle()
    val toggles by viewModel.toggles.collectAsStateWithLifecycle()
    val ragDocuments by viewModel.ragDocuments.collectAsStateWithLifecycle()
    val pendingImage by viewModel.pendingImage.collectAsStateWithLifecycle()
    val isProcessingImage by viewModel.isProcessingImage.collectAsStateWithLifecycle()
    val isListening by viewModel.isListening.collectAsStateWithLifecycle()
    val statusNotice by viewModel.statusNotice.collectAsStateWithLifecycle()
    val voiceNotice by viewModel.voiceNotice.collectAsStateWithLifecycle()
    val speakingMessageId by viewModel.speakingMessageId.collectAsStateWithLifecycle()

    var draft by remember { mutableStateOf("") }
    var showTogglesSheet by remember { mutableStateOf(false) }
    var showMediaSheet by remember { mutableStateOf(false) }
    var pendingCameraUri by remember { mutableStateOf<Uri?>(null) }

    val drawerState = rememberDrawerState(DrawerValue.Closed)
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()

    val takePictureLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.TakePicture(),
    ) { saved ->
        val uri = pendingCameraUri
        pendingCameraUri = null
        if (saved && uri != null) {
            viewModel.attachImageUri(uri, "Camera")
        }
    }

    val cameraPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) {
            val uri = viewModel.createTempCameraUri()
            pendingCameraUri = uri
            takePictureLauncher.launch(uri)
        } else {
            viewModel.showNotice("Camera permission denied. Choose an image from Gallery instead.")
        }
    }

    val galleryPickerLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia(),
    ) { uri ->
        if (uri != null) {
            viewModel.attachImageUri(uri, "Gallery")
        }
    }

    val audioPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) {
            viewModel.toggleVoiceInput(
                onPartial = { partial -> draft = partial },
                onFinal = { finalText -> draft = finalText },
            )
        } else {
            viewModel.showNotice("Microphone permission denied. Grant audio access to dictate prompts.")
        }
    }

    val txtPickerLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri != null) {
            viewModel.importTextDocument(uri)
        }
    }

    LaunchedEffect(incomingSharedText) {
        if (!incomingSharedText.isNullOrBlank()) {
            draft = if (draft.isBlank()) incomingSharedText else "$draft\n$incomingSharedText"
            onConsumeSharedText()
        }
    }

    LaunchedEffect(incomingSharedImageUri) {
        if (incomingSharedImageUri != null) {
            if (!toggles.cameraEnabled) viewModel.setCameraEnabled(true)
            viewModel.attachImageUri(incomingSharedImageUri, "Shared Image")
            onConsumeSharedImageUri()
        }
    }

    LaunchedEffect(messages.size) {
        if (messages.isNotEmpty()) {
            listState.animateScrollToItem(messages.lastIndex)
        }
    }

    val activeTitle = sessions.find { it.id == activeSessionId }?.title ?: "New Chat"
    val totalChunks = ragDocuments.sumOf { it.chunkCount }
    val activeNotice = voiceNotice ?: statusNotice

    if (showTogglesSheet) {
        ModalBottomSheet(
            onDismissRequest = { showTogglesSheet = false },
            containerColor = SurfaceObsidian,
            contentColor = TextPrimary,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 18.dp, vertical = 8.dp),
            ) {
                Text(
                    text = "Native Feature Toggles",
                    color = TextPrimary,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    text = "Turn tools on or off individually. Zero heavy AI SDKs.",
                    color = TextMuted,
                    fontSize = 11.sp,
                )
                Spacer(Modifier.height(14.dp))
                FeatureToggleRow(
                    title = "Camera & Gallery OCR",
                    subtitle = "Take photos or pick images for text extraction",
                    checked = toggles.cameraEnabled,
                    onCheckedChange = viewModel::setCameraEnabled,
                )
                HorizontalDivider(color = BorderHairline)
                FeatureToggleRow(
                    title = "Voice Microphone",
                    subtitle = "Native Android SpeechRecognizer dictation",
                    checked = toggles.micEnabled,
                    onCheckedChange = viewModel::setMicEnabled,
                )
                HorizontalDivider(color = BorderHairline)
                FeatureToggleRow(
                    title = "Document Chat (.txt)",
                    subtitle = "Local Room SQLite .txt chunking & retrieval",
                    checked = toggles.ragEnabled,
                    onCheckedChange = viewModel::setRagEnabled,
                )
                HorizontalDivider(color = BorderHairline)
                FeatureToggleRow(
                    title = "Read Replies Aloud (TTS)",
                    subtitle = "Android TextToSpeech auto-read & replay button",
                    checked = toggles.ttsAutoRead,
                    onCheckedChange = viewModel::setTtsAutoRead,
                )
                Spacer(Modifier.height(22.dp))
            }
        }
    }

    if (showMediaSheet) {
        ModalBottomSheet(
            onDismissRequest = { showMediaSheet = false },
            containerColor = SurfaceObsidian,
            contentColor = TextPrimary,
        ) {
            Column(
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 18.dp, vertical = 10.dp),
            ) {
                Text(
                    text = "Attach Image (Native OCR)",
                    color = TextPrimary,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                Button(
                    onClick = {
                        showMediaSheet = false
                        val hasCam = ContextCompat.checkSelfPermission(
                            context,
                            Manifest.permission.CAMERA,
                        ) == PackageManager.PERMISSION_GRANTED
                        if (hasCam) {
                            val uri = viewModel.createTempCameraUri()
                            pendingCameraUri = uri
                            takePictureLauncher.launch(uri)
                        } else {
                            cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
                        }
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = AccentIndigo,
                        contentColor = Color(0xFF090912),
                    ),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth().height(46.dp),
                ) {
                    Icon(Icons.Outlined.CameraAlt, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text("Take Photo with Camera", fontWeight = FontWeight.SemiBold)
                }
                OutlinedButton(
                    onClick = {
                        showMediaSheet = false
                        galleryPickerLauncher.launch(
                            PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly),
                        )
                    },
                    border = BorderStroke(1.dp, BorderHairline),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth().height(46.dp),
                ) {
                    Icon(Icons.Outlined.PhotoLibrary, contentDescription = null, tint = TextPrimary)
                    Spacer(Modifier.width(8.dp))
                    Text("Choose Image from Gallery", color = TextPrimary)
                }
                Spacer(Modifier.height(16.dp))
            }
        }
    }

    ModalNavigationDrawer(
        drawerState = drawerState,
        drawerContent = {
            ModalDrawerSheet(
                drawerContainerColor = SurfaceObsidian,
                drawerContentColor = TextPrimary,
                modifier = Modifier
                    .width(296.dp)
                    .fillMaxHeight(),
            ) {
                Column(modifier = Modifier.fillMaxSize().padding(14.dp)) {
                    Text(
                        text = "Chat History",
                        color = TextPrimary,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Spacer(Modifier.height(12.dp))
                    Button(
                        onClick = {
                            viewModel.createNewChat()
                            scope.launch { drawerState.close() }
                        },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = AccentIndigo,
                            contentColor = Color(0xFF090912),
                        ),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.fillMaxWidth().height(44.dp),
                    ) {
                        Text("New Chat", fontWeight = FontWeight.SemiBold)
                    }
                    Spacer(Modifier.height(12.dp))
                    HorizontalDivider(color = BorderHairline)
                    Spacer(Modifier.height(8.dp))
                    LazyColumn(
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        items(sessions, key = { it.id }) { session ->
                            val selected = session.id == activeSessionId
                            Surface(
                                color = if (selected) Color(0xFF121222) else PitchBlack,
                                shape = RoundedCornerShape(10.dp),
                                border = BorderStroke(
                                    1.dp,
                                    if (selected) AccentIndigo.copy(alpha = 0.6f) else BorderHairline,
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable {
                                        viewModel.selectSession(session.id)
                                        scope.launch { drawerState.close() }
                                    },
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier.padding(start = 12.dp, top = 8.dp, bottom = 8.dp, end = 4.dp),
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = session.title,
                                            color = TextPrimary,
                                            fontSize = 13.sp,
                                            fontWeight = FontWeight.Medium,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Text(
                                            text = "${session.messageCount} msgs",
                                            color = TextMuted,
                                            fontSize = 11.sp,
                                            fontFamily = FontFamily.Monospace,
                                        )
                                    }
                                    IconButton(onClick = { viewModel.deleteSession(session.id) }) {
                                        Icon(
                                            imageVector = Icons.Outlined.DeleteOutline,
                                            contentDescription = "Delete chat",
                                            tint = TextMuted,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        },
    ) {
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

            // Compact Thread Bar ([Menu] · Title · [Feature Toggles] · [+ New Chat])
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Color(0xFF06060A))
                    .padding(horizontal = 6.dp, vertical = 4.dp),
            ) {
                IconButton(onClick = { scope.launch { drawerState.open() } }) {
                    Icon(
                        imageVector = Icons.Outlined.Menu,
                        contentDescription = "Open chat history",
                        tint = TextPrimary,
                    )
                }
                Text(
                    text = activeTitle,
                    color = TextPrimary,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f).padding(horizontal = 6.dp),
                )
                IconButton(onClick = { showTogglesSheet = true }) {
                    Icon(
                        imageVector = Icons.Outlined.Tune,
                        contentDescription = "Feature toggles",
                        tint = TextMuted,
                    )
                }
                IconButton(onClick = viewModel::createNewChat) {
                    Icon(
                        imageVector = Icons.Outlined.AddComment,
                        contentDescription = "Start new chat",
                        tint = AccentIndigo,
                    )
                }
            }
            HorizontalDivider(color = BorderHairline)

            LazyColumn(
                state = listState,
                contentPadding = PaddingValues(12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.weight(1f),
            ) {
                if (messages.isEmpty()) {
                    item {
                        Surface(
                            color = SurfaceObsidian,
                            shape = RoundedCornerShape(12.dp),
                            border = BorderStroke(1.dp, BorderHairline),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = "Ferrite ASM ready. Pure ARM64 NEON assembly runtime with toggleable Camera OCR, Voice Mic, .txt Document Chat, and TTS. Tap the sliders icon above to customize tools.",
                                color = TextMuted,
                                fontSize = 12.sp,
                                lineHeight = 18.sp,
                                modifier = Modifier.padding(14.dp),
                            )
                        }
                    }
                }
                items(messages, key = { it.id }) { msg ->
                    val isUser = msg.role == ChatRole.USER
                    val isSystem = msg.role == ChatRole.SYSTEM
                    val isSpeaking = speakingMessageId == msg.id
                    Surface(
                        color = when {
                            isUser -> Color(0xFF11111B)
                            isSystem -> Color(0xFF08080D)
                            else -> Color(0xFF0B0B11)
                        },
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(
                            1.dp,
                            if (isUser) AccentIndigo.copy(alpha = 0.45f) else BorderHairline,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(12.dp)) {
                            if (!msg.attachmentLabel.isNullOrBlank()) {
                                Text(
                                    text = "Attachment · ${msg.attachmentLabel}",
                                    color = AccentIndigo,
                                    fontSize = 10.sp,
                                    fontFamily = FontFamily.Monospace,
                                )
                                Spacer(Modifier.height(4.dp))
                            }
                            if (!msg.thinking.isNullOrBlank()) {
                                ThinkingAccordion(msg.thinking)
                                Spacer(Modifier.height(8.dp))
                            }
                            Text(
                                text = msg.content.ifBlank { "..." },
                                color = if (isSystem) TextMuted else TextPrimary,
                                fontSize = 13.sp,
                                lineHeight = 19.sp,
                            )
                            if (msg.ragSources.isNotEmpty()) {
                                Spacer(Modifier.height(5.dp))
                                Text(
                                    text = "Sources: ${msg.ragSources.joinToString(", ")}",
                                    color = StatusEmerald,
                                    fontSize = 10.sp,
                                    fontFamily = FontFamily.Monospace,
                                )
                            }
                            if (msg.role == ChatRole.ASSISTANT && (msg.modelLabel != null || msg.tokensPerSec != null || toggles.ttsAutoRead)) {
                                Spacer(Modifier.height(6.dp))
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    val meta = listOfNotNull(
                                        msg.modelLabel,
                                        msg.tokensPerSec?.let { "${String.format("%.1f", it)} tok/s" },
                                    ).joinToString(" · ")
                                    Text(
                                        text = meta,
                                        color = TextMuted,
                                        fontSize = 10.sp,
                                        fontFamily = FontFamily.Monospace,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f),
                                    )
                                    if (toggles.ttsAutoRead && msg.content.isNotBlank()) {
                                        IconButton(
                                            onClick = { viewModel.toggleSpeakMessage(msg.id, msg.content) },
                                            modifier = Modifier.size(32.dp),
                                        ) {
                                            Icon(
                                                imageVector = if (isSpeaking) Icons.Outlined.VolumeOff else Icons.AutoMirrored.Outlined.VolumeUp,
                                                contentDescription = if (isSpeaking) "Stop speaking" else "Read aloud",
                                                tint = if (isSpeaking) AccentIndigo else TextMuted,
                                                modifier = Modifier.size(16.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            if (activeNotice != null) {
                HorizontalDivider(color = BorderHairline)
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(Color(0xFF0A0A12))
                        .padding(horizontal = 12.dp, vertical = 4.dp),
                ) {
                    Text(
                        text = activeNotice,
                        color = TextMuted,
                        fontSize = 11.sp,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    IconButton(
                        onClick = viewModel::dismissNotice,
                        modifier = Modifier.size(28.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Close,
                            contentDescription = "Dismiss notice",
                            tint = TextMuted,
                            modifier = Modifier.size(15.dp),
                        )
                    }
                }
            }

            if (toggles.ragEnabled) {
                HorizontalDivider(color = BorderHairline)
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(Color(0xFF06060A))
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Description,
                        contentDescription = null,
                        tint = AccentIndigo,
                        modifier = Modifier.size(15.dp),
                    )
                    TextButton(
                        onClick = viewModel::indexSampleDocument,
                        contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp),
                    ) {
                        Text("Sample .txt", color = AccentIndigo, fontSize = 11.sp)
                    }
                    TextButton(
                        onClick = { txtPickerLauncher.launch(arrayOf("text/plain", "text/*")) },
                        contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp),
                    ) {
                        Text("Import .txt", color = TextPrimary, fontSize = 11.sp)
                    }
                    Text(
                        text = if (ragDocuments.isEmpty()) "0 docs" else "${ragDocuments.size}d · ${totalChunks}ch",
                        color = TextMuted,
                        fontSize = 10.sp,
                        fontFamily = FontFamily.Monospace,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    if (ragDocuments.isNotEmpty()) {
                        TextButton(
                            onClick = viewModel::clearRagDocuments,
                            contentPadding = PaddingValues(horizontal = 4.dp, vertical = 2.dp),
                        ) {
                            Text("Clear", color = TextMuted, fontSize = 11.sp)
                        }
                    }
                }
            }

            if (isProcessingImage || pendingImage != null) {
                HorizontalDivider(color = BorderHairline)
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(Color(0xFF0E0E18))
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                ) {
                    Text(
                        text = if (isProcessingImage) {
                            "Extracting image text (native OCR)..."
                        } else {
                            pendingImage?.summaryLine.orEmpty()
                        },
                        color = AccentIndigo,
                        fontSize = 11.sp,
                        fontFamily = FontFamily.Monospace,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    if (!isProcessingImage) {
                        IconButton(
                            onClick = viewModel::clearPendingImage,
                            modifier = Modifier.size(28.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Close,
                                contentDescription = "Remove attached image",
                                tint = TextMuted,
                                modifier = Modifier.size(16.dp),
                            )
                        }
                    }
                }
            }

            HorizontalDivider(color = BorderHairline)
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .background(PitchBlack)
                    .padding(horizontal = 8.dp, vertical = 8.dp),
            ) {
                if (toggles.cameraEnabled) {
                    IconButton(
                        onClick = { showMediaSheet = true },
                        modifier = Modifier
                            .background(SurfaceObsidian, RoundedCornerShape(10.dp)),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.CameraAlt,
                            contentDescription = "Attach camera or gallery image",
                            tint = if (pendingImage != null) AccentIndigo else TextPrimary,
                        )
                    }
                }
                if (toggles.micEnabled) {
                    IconButton(
                        onClick = {
                            if (isListening) {
                                viewModel.toggleVoiceInput(onPartial = {}, onFinal = {})
                            } else {
                                val hasMic = ContextCompat.checkSelfPermission(
                                    context,
                                    Manifest.permission.RECORD_AUDIO,
                                ) == PackageManager.PERMISSION_GRANTED
                                if (hasMic) {
                                    viewModel.toggleVoiceInput(
                                        onPartial = { partial -> draft = partial },
                                        onFinal = { finalText -> draft = finalText },
                                    )
                                } else {
                                    audioPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                                }
                            }
                        },
                        modifier = Modifier
                            .background(
                                if (isListening) StatusError else SurfaceObsidian,
                                RoundedCornerShape(10.dp),
                            ),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Mic,
                            contentDescription = if (isListening) "Stop listening" else "Dictate with microphone",
                            tint = if (isListening) Color.White else TextPrimary,
                        )
                    }
                }
                OutlinedTextField(
                    value = draft,
                    onValueChange = { draft = it },
                    placeholder = {
                        Text(
                            text = if (isListening) "Listening..." else "Prompt local GGUF...",
                            color = if (isListening) StatusError else TextMuted,
                            fontSize = 13.sp,
                        )
                    },
                    singleLine = true,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = AccentIndigo,
                        unfocusedBorderColor = BorderHairline,
                        focusedContainerColor = SurfaceObsidian,
                        unfocusedContainerColor = SurfaceObsidian,
                        focusedTextColor = TextPrimary,
                        unfocusedTextColor = TextPrimary,
                    ),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.weight(1f),
                )
                if (runtimeState.status == AsmRuntimeStatus.GENERATING) {
                    IconButton(
                        onClick = viewModel::stopGeneration,
                        modifier = Modifier
                            .background(StatusError, RoundedCornerShape(10.dp)),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Stop,
                            contentDescription = "Stop generation",
                            tint = Color.White,
                        )
                    }
                } else {
                    IconButton(
                        onClick = {
                            val toSend = draft
                            draft = ""
                            viewModel.sendPrompt(toSend)
                        },
                        modifier = Modifier
                            .background(AccentIndigo, RoundedCornerShape(10.dp)),
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Outlined.Send,
                            contentDescription = "Send prompt",
                            tint = Color(0xFF090912),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun FeatureToggleRow(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 10.dp),
    ) {
        Column(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
            Text(
                text = title,
                color = TextPrimary,
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
            )
            Text(
                text = subtitle,
                color = TextMuted,
                fontSize = 11.sp,
            )
        }
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = Color(0xFF090912),
                checkedTrackColor = AccentIndigo,
                uncheckedThumbColor = TextMuted,
                uncheckedTrackColor = PitchBlack,
            ),
        )
    }
}
