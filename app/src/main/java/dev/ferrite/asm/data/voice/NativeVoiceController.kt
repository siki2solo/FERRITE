package dev.ferrite.asm.data.voice

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.Locale
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class NativeVoiceController @Inject constructor(
    @ApplicationContext private val context: Context,
) {
    private val mainHandler = Handler(Looper.getMainLooper())
    private var speechRecognizer: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private var pendingUtterance: Pair<String, String>? = null

    private val _isListening = MutableStateFlow(false)
    val isListening: StateFlow<Boolean> = _isListening.asStateFlow()

    private val _voiceNotice = MutableStateFlow<String?>(null)
    val voiceNotice: StateFlow<String?> = _voiceNotice.asStateFlow()

    private val _speakingMessageId = MutableStateFlow<String?>(null)
    val speakingMessageId: StateFlow<String?> = _speakingMessageId.asStateFlow()

    fun startListening(
        onPartial: (String) -> Unit,
        onFinal: (String) -> Unit,
    ) {
        mainHandler.post {
            if (!SpeechRecognizer.isRecognitionAvailable(context)) {
                _voiceNotice.value = "Android Speech Recognition service is not installed on this device."
                _isListening.value = false
                return@post
            }
            stopSpeaking()
            _voiceNotice.value = null
            runCatching { speechRecognizer?.destroy() }
            val recognizer = SpeechRecognizer.createSpeechRecognizer(context)
            speechRecognizer = recognizer
            recognizer.setRecognitionListener(
                object : RecognitionListener {
                    override fun onReadyForSpeech(params: Bundle?) {
                        _isListening.value = true
                    }
                    override fun onBeginningOfSpeech() = Unit
                    override fun onRmsChanged(rmsdB: Float) = Unit
                    override fun onBufferReceived(buffer: ByteArray?) = Unit
                    override fun onEndOfSpeech() {
                        _isListening.value = false
                    }
                    override fun onError(error: Int) {
                        _isListening.value = false
                        _voiceNotice.value = when (error) {
                            SpeechRecognizer.ERROR_AUDIO -> "Microphone audio error."
                            SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "Grant Microphone permission to dictate."
                            SpeechRecognizer.ERROR_NO_MATCH -> "No speech detected. Try again."
                            SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "Listening timed out."
                            else -> "Speech recognizer unavailable (code $error)."
                        }
                    }
                    override fun onResults(results: Bundle?) {
                        _isListening.value = false
                        val text = results
                            ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            ?.firstOrNull()
                            .orEmpty()
                            .trim()
                        if (text.isNotEmpty()) onFinal(text)
                    }
                    override fun onPartialResults(partialResults: Bundle?) {
                        val partial = partialResults
                            ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            ?.firstOrNull()
                            .orEmpty()
                            .trim()
                        if (partial.isNotEmpty()) onPartial(partial)
                    }
                    override fun onEvent(eventType: Int, params: Bundle?) = Unit
                },
            )

            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault())
                putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            }
            _isListening.value = true
            recognizer.startListening(intent)
        }
    }

    fun stopListening() {
        mainHandler.post {
            _isListening.value = false
            runCatching {
                speechRecognizer?.stopListening()
                speechRecognizer?.destroy()
            }
            speechRecognizer = null
        }
    }

    fun speak(messageId: String, rawText: String) {
        val clean = sanitizeForSpeech(rawText)
        if (clean.isBlank()) return
        mainHandler.post {
            val engine = tts
            if (engine != null && ttsReady) {
                speakNow(engine, messageId, clean)
                return@post
            }
            pendingUtterance = messageId to clean
            if (tts == null) {
                tts = TextToSpeech(context) { status ->
                    if (status == TextToSpeech.SUCCESS) {
                        ttsReady = true
                        tts?.language = Locale.getDefault()
                        tts?.setOnUtteranceProgressListener(
                            object : UtteranceProgressListener() {
                                override fun onStart(utteranceId: String?) {
                                    _speakingMessageId.value = utteranceId
                                }
                                override fun onDone(utteranceId: String?) {
                                    if (_speakingMessageId.value == utteranceId) {
                                        _speakingMessageId.value = null
                                    }
                                }
                                @Deprecated("Deprecated in Java")
                                override fun onError(utteranceId: String?) {
                                    if (_speakingMessageId.value == utteranceId) {
                                        _speakingMessageId.value = null
                                    }
                                }
                            },
                        )
                        val queued = pendingUtterance
                        pendingUtterance = null
                        val activeTts = tts
                        if (queued != null && activeTts != null) {
                            speakNow(activeTts, queued.first, queued.second)
                        }
                    } else {
                        _voiceNotice.value = "Android Text-to-Speech engine unavailable on this device."
                        pendingUtterance = null
                    }
                }
            }
        }
    }

    fun stopSpeaking() {
        mainHandler.post {
            pendingUtterance = null
            _speakingMessageId.value = null
            runCatching { tts?.stop() }
        }
    }

    fun clearNotice() {
        _voiceNotice.value = null
    }

    fun release() {
        stopListening()
        mainHandler.post {
            runCatching { tts?.shutdown() }
            tts = null
            ttsReady = false
            _speakingMessageId.value = null
        }
    }

    private fun speakNow(engine: TextToSpeech, messageId: String, text: String) {
        _speakingMessageId.value = messageId
        engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, messageId)
    }

    private fun sanitizeForSpeech(raw: String): String {
        var text = raw.replace(Regex("<think>[\\s\\S]*?</think>"), " ")
        text = text.replace(Regex("<\\|channel>thought[\\s\\S]*?<channel\\|>"), " ")
        val openIdx = text.indexOf("<think>")
        if (openIdx >= 0) text = text.substring(0, openIdx)
        val openG4 = text.indexOf("<|channel>thought")
        if (openG4 >= 0) text = text.substring(0, openG4)
        return text
            .replace(Regex("[*#`_~]"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()
            .take(3500)
    }
}
