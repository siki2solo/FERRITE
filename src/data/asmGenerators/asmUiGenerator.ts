import type { FerriteAsmConfig } from '../../types/ferriteStudio';

/**
 * Generates the pitch-black #000000 AMOLED 2-tab (Chat + Models) Jetpack Compose UI
 * for Ferrite ASM: compact thread bar, slide-out Room Chat History Drawer, <think>
 * accordion, pure text composer, and zero-login one-click Qwen3-0.6B Q8_0 Model Manager.
 */
export function generateAsmUiFiles(config: FerriteAsmConfig): Record<string, string> {
  const pkg = config.packageId;
  const javaBase = `app/src/main/java/${pkg.replace(/\./g, '/')}`;

  const mainActivityKt = `package ${pkg}

import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.mutableStateOf
import androidx.core.content.IntentCompat
import ${pkg}.presentation.navigation.AppNavGraph
import ${pkg}.presentation.theme.FerriteAsmTheme
import dagger.hilt.android.AndroidEntryPoint

@AndroidEntryPoint
class MainActivity : ComponentActivity() {

    private val sharedTextState = mutableStateOf<String?>(null)
    private val sharedImageUriState = mutableStateOf<Uri?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.BLACK),
            navigationBarStyle = SystemBarStyle.dark(Color.BLACK),
        )
        handleIncomingIntent(intent)
        setContent {
            FerriteAsmTheme {
                AppNavGraph(
                    incomingSharedText = sharedTextState.value,
                    onConsumeSharedText = { sharedTextState.value = null },
                    incomingSharedImageUri = sharedImageUriState.value,
                    onConsumeSharedImageUri = { sharedImageUriState.value = null },
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIncomingIntent(intent)
    }

    private fun handleIncomingIntent(intent: Intent?) {
        if (intent?.action != Intent.ACTION_SEND) return
        val mime = intent.type.orEmpty()
        when {
            mime == "text/plain" -> {
                sharedTextState.value = intent.getStringExtra(Intent.EXTRA_TEXT)
            }
            mime.startsWith("image/") -> {
                sharedImageUriState.value = IntentCompat.getParcelableExtra(
                    intent,
                    Intent.EXTRA_STREAM,
                    Uri::class.java,
                )
            }
        }
    }
}
`;

  const themeKt = `package ${pkg}.presentation.theme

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
`;

  const thinkingAccordionKt = `package ${pkg}.presentation.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ${pkg}.presentation.theme.AccentViolet
import ${pkg}.presentation.theme.PitchBlack

@Composable
fun ThinkingAccordion(thinking: String) {
    var expanded by remember { mutableStateOf(false) }
    Surface(
        color = PitchBlack,
        shape = RoundedCornerShape(10.dp),
        border = BorderStroke(1.dp, AccentViolet.copy(alpha = 0.35f)),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { expanded = !expanded }
                    .padding(horizontal = 10.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "Reasoning trace",
                    color = AccentViolet,
                    fontSize = 11.sp,
                )
                Icon(
                    imageVector = if (expanded) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore,
                    contentDescription = "Toggle reasoning trace",
                    tint = AccentViolet,
                )
            }
            if (expanded) {
                HorizontalDivider(color = AccentViolet.copy(alpha = 0.2f))
                Text(
                    text = thinking,
                    color = AccentViolet.copy(alpha = 0.9f),
                    fontSize = 11.sp,
                    fontFamily = FontFamily.Monospace,
                    lineHeight = 16.sp,
                    modifier = Modifier.padding(10.dp),
                )
            }
        }
    }
}
`;

  const ramTelemetryBarKt = `package ${pkg}.presentation.components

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
import ${pkg}.domain.model.AsmRuntimeState
import ${pkg}.presentation.theme.AccentIndigo
import ${pkg}.presentation.theme.BorderHairline
import ${pkg}.presentation.theme.PitchBlack
import ${pkg}.presentation.theme.StatusAmber
import ${pkg}.presentation.theme.StatusError
import ${pkg}.presentation.theme.TextMuted
import ${pkg}.presentation.theme.TextPrimary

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
                    " · \${String.format("%.1f", state.tokensPerSec)} tok/s"
                } else {
                    ""
                }
                Text(
                    text = "\${state.engineLabel} · \${state.backendLabel} · \${state.ramUsedMb}/\${state.ramCeilingMb} MB\$tpsSuffix",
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
`;

  const chatViewModelKt = `package ${pkg}.presentation.chat

import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import ${pkg}.data.download.AsmModelRepository
import ${pkg}.data.local.ChatHistoryDao
import ${pkg}.data.local.ChatMessageEntity
import ${pkg}.data.local.ChatSessionEntity
import ${pkg}.data.media.NativeOcrHelper
import ${pkg}.data.prefs.AsmPreferencesRepository
import ${pkg}.data.rag.AsmRagRepository
import ${pkg}.data.voice.NativeVoiceController
import ${pkg}.domain.engine.AsmModelOrchestrator
import ${pkg}.domain.model.AsmFeatureToggles
import ${pkg}.domain.model.AsmRuntimeState
import ${pkg}.domain.model.ChatMessage
import ${pkg}.domain.model.ChatRole
import ${pkg}.domain.model.PendingImageAttachment
import ${pkg}.domain.model.RagDocumentSummary
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.util.UUID
import javax.inject.Inject

@HiltViewModel
class ChatViewModel @Inject constructor(
    private val orchestrator: AsmModelOrchestrator,
    private val repository: AsmModelRepository,
    private val historyDao: ChatHistoryDao,
    private val preferencesRepo: AsmPreferencesRepository,
    private val ragRepo: AsmRagRepository,
    private val ocrHelper: NativeOcrHelper,
    private val voiceController: NativeVoiceController,
) : ViewModel() {

    val runtimeState: StateFlow<AsmRuntimeState> = orchestrator.state
    val toggles: StateFlow<AsmFeatureToggles> = preferencesRepo.toggles
    val isListening: StateFlow<Boolean> = voiceController.isListening
    val voiceNotice: StateFlow<String?> = voiceController.voiceNotice
    val speakingMessageId: StateFlow<String?> = voiceController.speakingMessageId

    val ragDocuments: StateFlow<List<RagDocumentSummary>> = ragRepo.documents
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val sessions: StateFlow<List<ChatSessionEntity>> = historyDao.observeSessions()
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    private val _activeSessionId = MutableStateFlow<String?>(null)
    val activeSessionId: StateFlow<String?> = _activeSessionId

    private val _pendingImage = MutableStateFlow<PendingImageAttachment?>(null)
    val pendingImage: StateFlow<PendingImageAttachment?> = _pendingImage.asStateFlow()

    private val _isProcessingImage = MutableStateFlow(false)
    val isProcessingImage: StateFlow<Boolean> = _isProcessingImage.asStateFlow()

    private val _statusNotice = MutableStateFlow<String?>(null)
    val statusNotice: StateFlow<String?> = _statusNotice.asStateFlow()

    private val _streamingMessage = MutableStateFlow<ChatMessage?>(null)
    private var generationJob: Job? = null

    init {
        viewModelScope.launch {
            historyDao.observeSessions().collect { list ->
                if (list.isEmpty()) {
                    createNewChat()
                } else if (_activeSessionId.value == null || list.none { it.id == _activeSessionId.value }) {
                    _activeSessionId.value = list.first().id
                }
            }
        }
    }

    @OptIn(ExperimentalCoroutinesApi::class)
    val messages: StateFlow<List<ChatMessage>> = _activeSessionId
        .flatMapLatest { sid ->
            if (sid == null) {
                flowOf(emptyList())
            } else {
                historyDao.observeMessages(sid).map { entities ->
                    entities.map { e ->
                        ChatMessage(
                            id = e.id,
                            role = runCatching { ChatRole.valueOf(e.role) }.getOrDefault(ChatRole.ASSISTANT),
                            content = e.content,
                            thinking = e.thinking,
                            attachmentLabel = e.attachmentLabel,
                            ragSources = e.ragSourcesCsv
                                ?.split("|")
                                ?.map { it.trim() }
                                ?.filter { it.isNotEmpty() }
                                .orEmpty(),
                            tokensPerSec = e.tokensPerSec,
                            modelLabel = e.modelLabel,
                            createdAtMs = e.createdAtMs,
                        )
                    }
                }
            }
        }
        .combine(_streamingMessage) { persisted, live ->
            if (live != null) persisted + live else persisted
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    fun setCameraEnabled(enabled: Boolean) {
        preferencesRepo.setCameraEnabled(enabled)
        if (!enabled) _pendingImage.value = null
    }

    fun setMicEnabled(enabled: Boolean) {
        preferencesRepo.setMicEnabled(enabled)
        if (!enabled) voiceController.stopListening()
    }

    fun setRagEnabled(enabled: Boolean) {
        preferencesRepo.setRagEnabled(enabled)
    }

    fun setTtsAutoRead(enabled: Boolean) {
        preferencesRepo.setTtsAutoRead(enabled)
        if (!enabled) voiceController.stopSpeaking()
    }

    fun createTempCameraUri(): Uri = ocrHelper.createTempCameraUri()

    fun attachImageUri(uri: Uri, sourceLabel: String) {
        if (!toggles.value.cameraEnabled) return
        viewModelScope.launch {
            _isProcessingImage.value = true
            _statusNotice.value = null
            val result = ocrHelper.extractImageContext(uri, sourceLabel)
            _isProcessingImage.value = false
            result.fold(
                onSuccess = { _pendingImage.value = it },
                onFailure = { _statusNotice.value = it.message ?: "Failed to read image." },
            )
        }
    }

    fun clearPendingImage() {
        _pendingImage.value = null
    }

    fun toggleVoiceInput(
        onPartial: (String) -> Unit,
        onFinal: (String) -> Unit,
    ) {
        if (!toggles.value.micEnabled) return
        if (voiceController.isListening.value) {
            voiceController.stopListening()
        } else {
            voiceController.startListening(onPartial = onPartial, onFinal = onFinal)
        }
    }

    fun toggleSpeakMessage(messageId: String, text: String) {
        if (voiceController.speakingMessageId.value == messageId) {
            voiceController.stopSpeaking()
        } else {
            voiceController.speak(messageId, text)
        }
    }

    fun stopSpeaking() {
        voiceController.stopSpeaking()
    }

    fun indexSampleDocument() {
        viewModelScope.launch {
            val res = ragRepo.indexSampleDocument()
            _statusNotice.value = res.fold(
                onSuccess = { it },
                onFailure = { it.message ?: "Could not index sample document." },
            )
        }
    }

    fun importTextDocument(uri: Uri) {
        viewModelScope.launch {
            val res = ragRepo.importTextDocument(uri)
            _statusNotice.value = res.fold(
                onSuccess = { it },
                onFailure = { it.message ?: "Could not import .txt file." },
            )
        }
    }

    fun clearRagDocuments() {
        viewModelScope.launch {
            ragRepo.clearAll()
            _statusNotice.value = "Cleared local .txt document index."
        }
    }

    fun showNotice(message: String) {
        _statusNotice.value = message
    }

    fun dismissNotice() {
        _statusNotice.value = null
        voiceController.clearNotice()
    }

    fun createNewChat() {
        stopGeneration()
        viewModelScope.launch {
            val now = System.currentTimeMillis()
            val id = UUID.randomUUID().toString()
            historyDao.upsertSession(
                ChatSessionEntity(
                    id = id,
                    title = "New Chat",
                    createdAtMs = now,
                    updatedAtMs = now,
                    messageCount = 0,
                ),
            )
            _activeSessionId.value = id
        }
    }

    fun selectSession(sessionId: String) {
        if (sessionId == _activeSessionId.value) return
        stopGeneration()
        _activeSessionId.value = sessionId
    }

    fun deleteSession(sessionId: String) {
        if (sessionId == _activeSessionId.value) {
            stopGeneration()
        }
        viewModelScope.launch {
            historyDao.deleteSessionById(sessionId)
        }
    }

    fun sendPrompt(rawText: String) {
        val attached = _pendingImage.value
        val trimmed = rawText.trim()
        if ((trimmed.isEmpty() && attached == null) || generationJob?.isActive == true) return

        val displayText = trimmed.ifEmpty { "Analyze attached image." }
        _pendingImage.value = null
        voiceController.stopListening()

        val priorHistory = messages.value
            .filter {
                (it.role == ChatRole.USER || it.role == ChatRole.ASSISTANT) &&
                    it.content.isNotBlank() &&
                    it.content != "[Stopped]"
            }
            .takeLast(12)
            .map { msg ->
                (if (msg.role == ChatRole.USER) "user" else "assistant") to msg.content
            }

        generationJob = viewModelScope.launch {
            val sessionId = ensureActiveSession()
            val now = System.currentTimeMillis()

            val currentSession = sessions.value.find { it.id == sessionId }
            val nextTitle = if (currentSession == null || currentSession.title == "New Chat") {
                displayText.replace(Regex("\\\\s+"), " ").take(40)
            } else {
                currentSession.title
            }
            val nextCount = (currentSession?.messageCount ?: 0) + 1
            historyDao.updateSessionMeta(sessionId, nextTitle, now, nextCount)
            historyDao.upsertMessage(
                ChatMessageEntity(
                    id = UUID.randomUUID().toString(),
                    sessionId = sessionId,
                    role = ChatRole.USER.name,
                    content = displayText,
                    attachmentLabel = attached?.label,
                    createdAtMs = now,
                ),
            )

            // Auto-load installed model if standby
            if (runtimeState.value.activeModelId == null) {
                val installed = repository.models.value.firstOrNull { it.installed }
                if (installed == null) {
                    historyDao.upsertMessage(
                        ChatMessageEntity(
                            id = UUID.randomUUID().toString(),
                            sessionId = sessionId,
                            role = ChatRole.SYSTEM.name,
                            content = "No GGUF model downloaded yet. Open the Models tab and tap One-Click Download on SmolLM2-135M, Qwen2.5-0.5B, Qwen3-0.6B, Llama-3.2-1B, or Gemma 4 E2B (no login required).",
                            createdAtMs = System.currentTimeMillis(),
                        ),
                    )
                    return@launch
                }
                val loaded = orchestrator.loadModel(installed, repository.getModelFile(installed))
                if (loaded.isFailure) {
                    historyDao.upsertMessage(
                        ChatMessageEntity(
                            id = UUID.randomUUID().toString(),
                            sessionId = sessionId,
                            role = ChatRole.SYSTEM.name,
                            content = loaded.exceptionOrNull()?.message ?: "Failed to load model.",
                            createdAtMs = System.currentTimeMillis(),
                        ),
                    )
                    return@launch
                }
            }

            val ragResult = if (toggles.value.ragEnabled && ragDocuments.value.isNotEmpty()) {
                ragRepo.retrieveRelevantContext(displayText, topK = 3)
            } else {
                null
            }

            val finalUserPayload = buildString {
                if (attached != null) {
                    appendLine("[Attached Image OCR / Context: \${attached.label}]")
                    appendLine(attached.extractedText)
                    appendLine()
                }
                if (!ragResult?.contextBlock.isNullOrBlank()) {
                    appendLine(ragResult!!.contextBlock)
                    appendLine()
                }
                append(displayText)
            }.trim()

            val chatTurns = priorHistory + ("user" to finalUserPayload)
            val ragSources = ragResult?.sourceTitles.orEmpty()

            val assistantId = UUID.randomUUID().toString()
            val modelLabel = runtimeState.value.activeModelName ?: "Ferrite ASM"
            val rawBuffer = StringBuilder()

            _streamingMessage.value = ChatMessage(
                id = assistantId,
                role = ChatRole.ASSISTANT,
                content = "",
                ragSources = ragSources,
                modelLabel = modelLabel,
                createdAtMs = System.currentTimeMillis(),
            )

            try {
                orchestrator.generateStream(
                    systemPrompt = "You are Ferrite ASM, a helpful offline assistant. Answer clearly and directly using any provided image OCR or local document excerpts when relevant.",
                    history = chatTurns,
                ).collect { chunk ->
                    rawBuffer.append(chunk)
                    val (think, answer) = splitThinkBlock(rawBuffer.toString())
                    _streamingMessage.value = ChatMessage(
                        id = assistantId,
                        role = ChatRole.ASSISTANT,
                        content = answer,
                        thinking = think,
                        ragSources = ragSources,
                        tokensPerSec = runtimeState.value.tokensPerSec.takeIf { it > 0.1f },
                        modelLabel = modelLabel,
                        createdAtMs = System.currentTimeMillis(),
                    )
                }
            } finally {
                val finalMsg = _streamingMessage.value
                _streamingMessage.value = null
                if (finalMsg != null && (finalMsg.content.isNotBlank() || !finalMsg.thinking.isNullOrBlank())) {
                    val doneMs = System.currentTimeMillis()
                    val finalContent = finalMsg.content.ifBlank { "[Stopped]" }
                    historyDao.upsertMessage(
                        ChatMessageEntity(
                            id = finalMsg.id,
                            sessionId = sessionId,
                            role = ChatRole.ASSISTANT.name,
                            content = finalContent,
                            thinking = finalMsg.thinking,
                            ragSourcesCsv = ragSources.takeIf { it.isNotEmpty() }?.joinToString("|"),
                            tokensPerSec = finalMsg.tokensPerSec,
                            modelLabel = finalMsg.modelLabel,
                            createdAtMs = doneMs,
                        ),
                    )
                    historyDao.updateSessionMeta(sessionId, nextTitle, doneMs, nextCount + 1)
                    if (toggles.value.ttsAutoRead && finalContent != "[Stopped]") {
                        voiceController.speak(finalMsg.id, finalContent)
                    }
                }
            }
        }
    }

    fun stopGeneration() {
        orchestrator.cancelGeneration()
        generationJob?.cancel()
        generationJob = null
    }

    fun unloadModel() {
        viewModelScope.launch { orchestrator.unloadActiveModel() }
    }

    fun buildDiagnostics(): String = orchestrator.buildDiagnosticsReport()

    override fun onCleared() {
        super.onCleared()
        voiceController.stopListening()
        voiceController.stopSpeaking()
    }

    private suspend fun ensureActiveSession(): String {
        _activeSessionId.value?.let { return it }
        val now = System.currentTimeMillis()
        val id = UUID.randomUUID().toString()
        historyDao.upsertSession(
            ChatSessionEntity(id = id, title = "New Chat", createdAtMs = now, updatedAtMs = now),
        )
        _activeSessionId.value = id
        return id
    }

    private fun splitThinkBlock(raw: String): Pair<String?, String> {
        val thinkStart = raw.indexOf("<think>")
        if (thinkStart != -1) {
            val end = raw.indexOf("</think>", thinkStart + 7)
            return if (end == -1) {
                raw.substring(thinkStart + 7).trim() to ""
            } else {
                val thought = raw.substring(thinkStart + 7, end).trim()
                val after = (raw.substring(0, thinkStart) + raw.substring(end + 8)).trim()
                thought.ifBlank { null } to after
            }
        }
        val g4Tag = "<|channel>thought"
        val g4Start = raw.indexOf(g4Tag)
        if (g4Start != -1) {
            val bodyStart = g4Start + g4Tag.length
            val end = raw.indexOf("<channel|>", bodyStart)
            return if (end == -1) {
                raw.substring(bodyStart).trim() to ""
            } else {
                val thought = raw.substring(bodyStart, end).trim()
                val after = (raw.substring(0, g4Start) + raw.substring(end + 10)).trim()
                thought.ifBlank { null } to after
            }
        }
        return null to raw.trimStart()
    }
}
`;

  const chatScreenKt = `package ${pkg}.presentation.chat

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
import ${pkg}.domain.model.AsmRuntimeStatus
import ${pkg}.domain.model.ChatRole
import ${pkg}.presentation.components.RamTelemetryBar
import ${pkg}.presentation.components.ThinkingAccordion
import ${pkg}.presentation.theme.AccentIndigo
import ${pkg}.presentation.theme.BorderHairline
import ${pkg}.presentation.theme.PitchBlack
import ${pkg}.presentation.theme.StatusEmerald
import ${pkg}.presentation.theme.StatusError
import ${pkg}.presentation.theme.SurfaceObsidian
import ${pkg}.presentation.theme.TextMuted
import ${pkg}.presentation.theme.TextPrimary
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
            draft = if (draft.isBlank()) incomingSharedText else "\$draft\\n\$incomingSharedText"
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
                                            text = "\${session.messageCount} msgs",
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
                                    text = "Attachment · \${msg.attachmentLabel}",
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
                                    text = "Sources: \${msg.ragSources.joinToString(", ")}",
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
                                        msg.tokensPerSec?.let { "\${String.format("%.1f", it)} tok/s" },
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
                        text = if (ragDocuments.isEmpty()) "0 docs" else "\${ragDocuments.size}d · \${totalChunks}ch",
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
`;

  const modelManagerViewModelKt = `package ${pkg}.presentation.models

import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import ${pkg}.data.download.AsmModelRepository
import ${pkg}.domain.engine.AsmModelOrchestrator
import ${pkg}.domain.model.AsmModelSpec
import ${pkg}.domain.model.AsmRuntimeState
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class ModelManagerViewModel @Inject constructor(
    private val repository: AsmModelRepository,
    private val orchestrator: AsmModelOrchestrator,
) : ViewModel() {

    val models: StateFlow<List<AsmModelSpec>> = repository.models
    val runtimeState: StateFlow<AsmRuntimeState> = orchestrator.state

    private val _byomMessage = MutableStateFlow<String?>(null)
    val byomMessage: StateFlow<String?> = _byomMessage.asStateFlow()

    fun startOneClickDownload(modelId: String) = repository.startOneClickDownload(modelId)

    fun pauseDownload(modelId: String) = repository.pauseDownload(modelId)

    fun loadModel(spec: AsmModelSpec) {
        viewModelScope.launch {
            orchestrator.loadModel(spec, repository.getModelFile(spec))
        }
    }

    fun unloadModel() {
        viewModelScope.launch { orchestrator.unloadActiveModel() }
    }

    fun deleteModel(modelId: String) {
        viewModelScope.launch {
            if (runtimeState.value.activeModelId == modelId) {
                orchestrator.unloadActiveModel()
            }
            repository.deleteModel(modelId)
        }
    }

    fun importLocalGguf(uri: Uri) {
        viewModelScope.launch {
            val res = repository.importLocalGguf(uri)
            _byomMessage.value = res.fold(
                onSuccess = { it },
                onFailure = { it.message ?: "Import failed." },
            )
        }
    }

    fun buildDiagnostics(): String = orchestrator.buildDiagnosticsReport()
}
`;

  const modelManagerScreenKt = `package ${pkg}.presentation.models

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
import ${pkg}.BuildConfig
import ${pkg}.domain.model.AsmDownloadStatus
import ${pkg}.presentation.components.RamTelemetryBar
import ${pkg}.presentation.theme.AccentIndigo
import ${pkg}.presentation.theme.BorderHairline
import ${pkg}.presentation.theme.PitchBlack
import ${pkg}.presentation.theme.StatusAmber
import ${pkg}.presentation.theme.StatusEmerald
import ${pkg}.presentation.theme.StatusError
import ${pkg}.presentation.theme.SurfaceObsidian
import ${pkg}.presentation.theme.TextMuted
import ${pkg}.presentation.theme.TextPrimary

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
                            text = "Q4_K_M & Q8_0 GGUF · Auto-fit ctx (\${BuildConfig.DEFAULT_CONTEXT_WINDOW} base) · \${BuildConfig.DEFAULT_THREAD_COUNT}T · Zero login",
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
                        val companionNote = spec.companionFileName?.let { " + \$it" }.orEmpty()
                        Text(
                            text = "\${spec.fileName}\$companionNote · \${spec.fileSizeMb} MB · ~\${spec.estimatedRamMb} MB RAM",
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
                                        text = "\${spec.downloadProgress}% · \${spec.activeMirrorLabel ?: "Public direct"}",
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
                                            "One-Click Download (\${spec.fileSizeMb} MB)"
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
`;

  const appNavGraphKt = `package ${pkg}.presentation.navigation

import android.net.Uri
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.Layers
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import ${pkg}.presentation.chat.ChatScreen
import ${pkg}.presentation.models.ModelManagerScreen
import ${pkg}.presentation.theme.AccentIndigo
import ${pkg}.presentation.theme.PitchBlack
import ${pkg}.presentation.theme.SurfaceObsidian
import ${pkg}.presentation.theme.TextMuted

private enum class AsmTab(val route: String, val label: String, val icon: ImageVector) {
    CHAT("chat", "Chat", Icons.Outlined.ChatBubbleOutline),
    MODELS("models", "Models", Icons.Outlined.Layers),
}

@Composable
fun AppNavGraph(
    incomingSharedText: String?,
    onConsumeSharedText: () -> Unit,
    incomingSharedImageUri: Uri?,
    onConsumeSharedImageUri: () -> Unit,
) {
    val navController = rememberNavController()
    val backStack by navController.currentBackStackEntryAsState()
    val currentRoute = backStack?.destination?.route

    Scaffold(
        containerColor = PitchBlack,
        bottomBar = {
            NavigationBar(containerColor = SurfaceObsidian) {
                AsmTab.entries.forEach { tab ->
                    val selected = currentRoute == tab.route
                    NavigationBarItem(
                        selected = selected,
                        onClick = {
                            navController.navigate(tab.route) {
                                popUpTo(navController.graph.findStartDestination().id) {
                                    saveState = true
                                }
                                launchSingleTop = true
                                restoreState = true
                            }
                        },
                        icon = { Icon(tab.icon, contentDescription = tab.label) },
                        label = { Text(tab.label) },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = AccentIndigo,
                            selectedTextColor = AccentIndigo,
                            unselectedIconColor = TextMuted,
                            unselectedTextColor = TextMuted,
                            indicatorColor = PitchBlack,
                        ),
                    )
                }
            }
        },
    ) { innerPadding ->
        NavHost(
            navController = navController,
            startDestination = AsmTab.CHAT.route,
            modifier = Modifier.padding(innerPadding),
        ) {
            composable(AsmTab.CHAT.route) {
                ChatScreen(
                    incomingSharedText = incomingSharedText,
                    onConsumeSharedText = onConsumeSharedText,
                    incomingSharedImageUri = incomingSharedImageUri,
                    onConsumeSharedImageUri = onConsumeSharedImageUri,
                )
            }
            composable(AsmTab.MODELS.route) {
                ModelManagerScreen()
            }
        }
    }
}
`;

  return {
    [`${javaBase}/MainActivity.kt`]: mainActivityKt,
    [`${javaBase}/presentation/theme/Theme.kt`]: themeKt,
    [`${javaBase}/presentation/components/ThinkingAccordion.kt`]: thinkingAccordionKt,
    [`${javaBase}/presentation/components/RamTelemetryBar.kt`]: ramTelemetryBarKt,
    [`${javaBase}/presentation/chat/ChatViewModel.kt`]: chatViewModelKt,
    [`${javaBase}/presentation/chat/ChatScreen.kt`]: chatScreenKt,
    [`${javaBase}/presentation/models/ModelManagerViewModel.kt`]: modelManagerViewModelKt,
    [`${javaBase}/presentation/models/ModelManagerScreen.kt`]: modelManagerScreenKt,
    [`${javaBase}/presentation/navigation/AppNavGraph.kt`]: appNavGraphKt,
  };
}
