package dev.ferrite.runtime.presentation.vision

import android.graphics.Bitmap
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dev.ferrite.runtime.data.download.ModelRepository
import dev.ferrite.runtime.data.engine.MlKitOcrEngineImpl
import dev.ferrite.runtime.data.engine.SherpaAudioEngineImpl
import dev.ferrite.runtime.domain.engine.ModelOrchestrator
import dev.ferrite.runtime.domain.model.RuntimeState
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class VisionVoiceViewModel @Inject constructor(
    private val orchestrator: ModelOrchestrator,
    private val repository: ModelRepository,
    private val ocrEngine: MlKitOcrEngineImpl,
    private val audioEngine: SherpaAudioEngineImpl
) : ViewModel() {

    val runtimeState: StateFlow<RuntimeState> = orchestrator.runtimeState

    private val _ocrText = MutableStateFlow("")
    val ocrText: StateFlow<String> = _ocrText.asStateFlow()

    private val _vlmAnswer = MutableStateFlow("")
    val vlmAnswer: StateFlow<String> = _vlmAnswer.asStateFlow()

    private val _voiceStatus = MutableStateFlow("Hold Push-to-Talk to speak")
    val voiceStatus: StateFlow<String> = _voiceStatus.asStateFlow()

    private val _isRecording = MutableStateFlow(false)
    val isRecording: StateFlow<Boolean> = _isRecording.asStateFlow()

    fun runOfflineOcr(bitmap: Bitmap) {
        viewModelScope.launch {
            _ocrText.value = "Running bundled ML Kit OCR..."
            runCatching { ocrEngine.recognizeText(bitmap) }
                .onSuccess { extracted ->
                    _ocrText.value = extracted.ifBlank { "No text detected in frame." }
                }
                .onFailure { err ->
                    _ocrText.value = "OCR error: ${err.message}"
                }
        }
    }

    fun askVlm(bitmap: Bitmap, question: String = "Describe the visible scene and summarize key details.") {
        viewModelScope.launch {
            val loaded = orchestrator.ensureModelLoadedForChat().getOrElse { err ->
                _vlmAnswer.value = err.message ?: "Load Gemma 4 E2B in Models first."
                return@launch
            }
            if (!loaded.supportsVision) {
                _vlmAnswer.value = "Active model (${loaded.displayName}) is text-only. Switch to 3GB Standard and load Gemma 4 E2B (.litertlm) for vision."
                return@launch
            }

            _vlmAnswer.value = ""
            val sb = StringBuilder()
            runCatching {
                orchestrator.generateStream(
                    systemPrompt = "You are Ferrite Vision. Answer clearly based strictly on the image.",
                    userPrompt = question,
                    image = bitmap
                ).collect { chunk ->
                    sb.append(chunk)
                    _vlmAnswer.value = sb.toString()
                }
            }.onFailure { err ->
                _vlmAnswer.value = "VLM inference failed: ${err.message}"
            }
        }
    }

    fun toggleVoiceLoop() {
        if (!_isRecording.value) {
            _isRecording.value = true
            _voiceStatus.value = "Recording 16 kHz PCM..."
            viewModelScope.launch {
                audioEngine.startCapture()
            }
        } else {
            _isRecording.value = false
            viewModelScope.launch {
                _voiceStatus.value = "Transcribing via Sherpa-ONNX Whisper..."
                val transcript = audioEngine.stopAndTranscribe(repository.modelsDirectory())
                if (transcript.isBlank()) {
                    _voiceStatus.value = "No speech captured. Tap again to speak."
                    return@launch
                }
                _voiceStatus.value = "Transcript: $transcript"

                val loaded = orchestrator.ensureModelLoadedForChat().getOrNull() ?: return@launch
                val reply = StringBuilder()
                runCatching {
                    orchestrator.generateStream(
                        systemPrompt = "Answer in two concise spoken sentences.",
                        userPrompt = transcript
                    ).collect { reply.append(it) }
                }
                val finalReply = reply.toString().trim()
                if (finalReply.isNotEmpty()) {
                    _voiceStatus.value = "Speaking (${loaded.displayName}): $finalReply"
                    audioEngine.speakSentenceChunked(finalReply)
                }
            }
        }
    }

    fun stopSpeech() {
        audioEngine.stopSpeaking()
        orchestrator.cancelGeneration()
    }

    override fun onCleared() {
        audioEngine.stopSpeaking()
        orchestrator.cancelGeneration()
        super.onCleared()
    }
}
