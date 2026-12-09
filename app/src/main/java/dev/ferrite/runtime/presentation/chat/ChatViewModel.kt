package dev.ferrite.runtime.presentation.chat

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.ferrite.runtime.data.engine.RagVectorEngineImpl
import dev.ferrite.runtime.domain.engine.ModelOrchestrator
import dev.ferrite.runtime.domain.model.ChatMessage
import dev.ferrite.runtime.domain.model.RuntimeState
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.UUID
import javax.inject.Inject

@HiltViewModel
class ChatViewModel @Inject constructor(
    @ApplicationContext private val context: Context,
    private val orchestrator: ModelOrchestrator,
    private val ragEngine: RagVectorEngineImpl
) : ViewModel() {

    val runtimeState: StateFlow<RuntimeState> = orchestrator.runtimeState

    val indexedDocuments: StateFlow<List<String>> = ragEngine.indexedDocuments
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    private val _messages = MutableStateFlow<List<ChatMessage>>(emptyList())
    val messages: StateFlow<List<ChatMessage>> = _messages.asStateFlow()

    private val _draft = MutableStateFlow("")
    val draft: StateFlow<String> = _draft.asStateFlow()

    private val _attachedImageLabel = MutableStateFlow<String?>(null)
    val attachedImageLabel: StateFlow<String?> = _attachedImageLabel.asStateFlow()

    private var attachedBitmap: Bitmap? = null
    private var generationJob: Job? = null

    fun onDraftChange(value: String) {
        _draft.value = value
    }

    fun attachImageUri(uri: Uri) {
        viewModelScope.launch(Dispatchers.IO) {
            val stream = context.contentResolver.openInputStream(uri) ?: return@launch
            val bmp = stream.use { BitmapFactory.decodeStream(it) } ?: return@launch
            attachedBitmap = bmp
            _attachedImageLabel.value = resolveName(uri) ?: "Attached image"
        }
    }

    fun clearAttachment() {
        attachedBitmap = null
        _attachedImageLabel.value = null
    }

    fun injectExternalText(text: String) {
        _draft.value = if (_draft.value.isBlank()) text else "${_draft.value}\n$text"
    }

    fun importRagTextDocument(uri: Uri) {
        viewModelScope.launch(Dispatchers.IO) {
            val docName = resolveName(uri) ?: "note.txt"
            val content = context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }.orEmpty()
            val count = ragEngine.indexPlainText(docName, content)
            val notice = if (count > 0) {
                "Indexed $docName ($count vector chunks in local Room SQLite)."
            } else {
                "No readable text extracted from $docName."
            }
            _messages.update {
                it + ChatMessage(
                    id = UUID.randomUUID().toString(),
                    role = ChatMessage.Role.SYSTEM,
                    content = notice
                )
            }
        }
    }

    fun sendPrompt() {
        val prompt = _draft.value.trim()
        if (prompt.isEmpty() || runtimeState.value.status == RuntimeState.Status.GENERATING) return

        val bitmapSnapshot = attachedBitmap
        val labelSnapshot = _attachedImageLabel.value
        _draft.value = ""
        clearAttachment()

        val userMessage = ChatMessage(
            id = UUID.randomUUID().toString(),
            role = ChatMessage.Role.USER,
            content = prompt,
            attachmentLabel = labelSnapshot
        )
        val assistantId = UUID.randomUUID().toString()
        _messages.update {
            it + userMessage + ChatMessage(
                id = assistantId,
                role = ChatMessage.Role.ASSISTANT,
                content = ""
            )
        }

        generationJob = viewModelScope.launch {
            val loadedModel = orchestrator.ensureModelLoadedForChat().getOrElse { err ->
                updateAssistantMessage(assistantId, content = err.message ?: "No model available.")
                return@launch
            }

            val ragChunks = ragEngine.retrieveTopK(prompt, topK = 3)
            val augmentedPrompt = if (ragChunks.isNotEmpty()) {
                val contextBlock = ragChunks.joinToString("\n---\n") { "[${it.documentName}] ${it.content}" }
                "Use the following local document excerpts when relevant:\n$contextBlock\n\nUser: $prompt"
            } else {
                prompt
            }

            val rawBuffer = StringBuilder()
            runCatching {
                orchestrator.generateStream(
                    systemPrompt = "You are Ferrite, a deterministic offline Android assistant. Be direct and concise.",
                    userPrompt = augmentedPrompt,
                    image = bitmapSnapshot
                ).collect { token ->
                    rawBuffer.append(token)
                    val parsed = splitThinkingTags(rawBuffer.toString())
                    updateAssistantMessage(
                        id = assistantId,
                        content = parsed.second,
                        thinking = parsed.first,
                        tps = orchestrator.runtimeState.value.tokensPerSec,
                        modelLabel = loadedModel.displayName,
                        ragSources = ragChunks.map { it.documentName }.distinct()
                    )
                }
            }.onFailure { err ->
                updateAssistantMessage(
                    id = assistantId,
                    content = err.message ?: "Inference error"
                )
            }

            val finalParsed = splitThinkingTags(rawBuffer.toString())
            if (finalParsed.second.isBlank() && !finalParsed.first.isNullOrBlank()) {
                updateAssistantMessage(
                    id = assistantId,
                    content = "Model finished reasoning without a final reply. Expand the reasoning trace above.",
                    thinking = finalParsed.first,
                    tps = orchestrator.runtimeState.value.tokensPerSec,
                    modelLabel = loadedModel.displayName
                )
            }
        }
    }

    fun stopGeneration() {
        orchestrator.cancelGeneration()
        generationJob?.cancel()
    }

    fun unloadModel() {
        viewModelScope.launch { orchestrator.unloadActiveModel() }
    }

    fun buildDiagnostics(): String = orchestrator.buildDiagnosticsReport()

    private fun updateAssistantMessage(
        id: String,
        content: String,
        thinking: String? = null,
        tps: Double? = null,
        modelLabel: String? = null,
        ragSources: List<String> = emptyList()
    ) {
        _messages.update { list ->
            list.map { msg ->
                if (msg.id == id) {
                    msg.copy(
                        content = content,
                        thinkingTrace = thinking ?: msg.thinkingTrace,
                        tokensPerSec = tps ?: msg.tokensPerSec,
                        modelLabel = modelLabel ?: msg.modelLabel,
                        ragSources = ragSources.ifEmpty { msg.ragSources }
                    )
                } else {
                    msg
                }
            }
        }
    }

    private fun splitThinkingTags(raw: String): Pair<String?, String> {
        val startIdx = raw.indexOf("<think>")
        if (startIdx == -1) return null to raw.trim()
        val endIdx = raw.indexOf("</think>", startIdx + 7)
        return if (endIdx == -1) {
            raw.substring(startIdx + 7).trim() to ""
        } else {
            val think = raw.substring(startIdx + 7, endIdx).trim()
            val answer = (raw.substring(0, startIdx) + raw.substring(endIdx + 8)).trim()
            think to answer
        }
    }

    private suspend fun resolveName(uri: Uri): String? = withContext(Dispatchers.IO) {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) {
                val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (idx >= 0) return@withContext c.getString(idx)
            }
        }
        uri.lastPathSegment?.substringAfterLast('/')
    }

    override fun onCleared() {
        // Only cancel active generation; NEVER close the singleton engine inside ViewModel.onCleared()
        orchestrator.cancelGeneration()
        super.onCleared()
    }
}
