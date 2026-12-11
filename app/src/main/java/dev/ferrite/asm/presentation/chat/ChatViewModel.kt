package dev.ferrite.asm.presentation.chat

import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.ferrite.asm.data.download.AsmModelRepository
import dev.ferrite.asm.data.local.ChatHistoryDao
import dev.ferrite.asm.data.local.ChatMessageEntity
import dev.ferrite.asm.data.local.ChatSessionEntity
import dev.ferrite.asm.data.media.NativeOcrHelper
import dev.ferrite.asm.data.prefs.AsmPreferencesRepository
import dev.ferrite.asm.data.rag.AsmRagRepository
import dev.ferrite.asm.data.voice.NativeVoiceController
import dev.ferrite.asm.domain.engine.AsmModelOrchestrator
import dev.ferrite.asm.domain.model.AsmFeatureToggles
import dev.ferrite.asm.domain.model.AsmRuntimeState
import dev.ferrite.asm.domain.model.ChatMessage
import dev.ferrite.asm.domain.model.ChatRole
import dev.ferrite.asm.domain.model.PendingImageAttachment
import dev.ferrite.asm.domain.model.RagDocumentSummary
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
                displayText.replace(Regex("\\s+"), " ").take(40)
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
                    appendLine("[Attached Image OCR / Context: ${attached.label}]")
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
