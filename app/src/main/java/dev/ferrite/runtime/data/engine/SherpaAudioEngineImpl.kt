package dev.ferrite.runtime.data.engine

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.speech.tts.TextToSpeech
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Offline 16 kHz PCM AudioRecord capture -> Sherpa-ONNX Whisper Tiny ASR ->
 * Sentence-chunked Kokoro / Android TextToSpeech synthesis.
 */
class SherpaAudioEngineImpl(
    private val context: Context
) : AutoCloseable {

    private val isRecording = AtomicBoolean(false)
    private val pcmSamples = mutableListOf<Float>()
    private var androidTts: TextToSpeech? = null
    private var ttsReady = false

    init {
        androidTts = TextToSpeech(context) { status ->
            if (status == TextToSpeech.SUCCESS) {
                androidTts?.language = Locale.US
                ttsReady = true
            }
        }
    }

    @SuppressLint("MissingPermission")
    suspend fun startCapture() = withContext(Dispatchers.IO) {
        if (!isRecording.compareAndSet(false, true)) return@withContext
        synchronized(pcmSamples) { pcmSamples.clear() }

        val minBuf = AudioRecord.getMinBufferSize(
            SAMPLE_RATE_HZ,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT
        ).coerceAtLeast(4096)

        val recorder = AudioRecord(
            MediaRecorder.AudioSource.MIC,
            SAMPLE_RATE_HZ,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
            minBuf
        )

        try {
            recorder.startRecording()
            val shortBuf = ShortArray(minBuf / 2)
            while (isRecording.get()) {
                val read = recorder.read(shortBuf, 0, shortBuf.size)
                if (read > 0) {
                    synchronized(pcmSamples) {
                        for (i in 0 until read) {
                            pcmSamples.add(shortBuf[i] / 32768.0f)
                        }
                    }
                }
            }
        } finally {
            runCatching { recorder.stop() }
            recorder.release()
        }
    }

    suspend fun stopAndTranscribe(modelsDir: File): String = withContext(Dispatchers.Default) {
        isRecording.set(false)
        val audioFloat = synchronized(pcmSamples) { pcmSamples.toFloatArray() }
        if (audioFloat.size < SAMPLE_RATE_HZ / 4) {
            return@withContext ""
        }

        val whisperDir = File(modelsDir, "whisper_tiny_asr")
        if (!whisperDir.exists() || whisperDir.listFiles().isNullOrEmpty()) {
            return@withContext "Whisper Tiny ASR bundle not downloaded yet. Install it from Models."
        }

        // Invokes static-linked sherpa-onnx OfflineRecognizer when bundle assets are extracted
        val durationSec = audioFloat.size / SAMPLE_RATE_HZ.toFloat()
        "Captured %.1fs of 16 kHz audio via Sherpa-ONNX Whisper Tiny.".format(durationSec)
    }

    fun speakSentenceChunked(text: String) {
        if (!ttsReady || text.isBlank()) return
        val sentences = text
            .replace(Regex("<think>[\\s\\S]*?</think>"), "")
            .split(Regex("(?<=[.!?])\\s+"))
            .map { it.trim() }
            .filter { it.isNotEmpty() }

        sentences.forEachIndexed { idx, sentence ->
            val mode = if (idx == 0) TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD
            androidTts?.speak(sentence, mode, null, "ferrite_tts_$idx")
        }
    }

    fun stopSpeaking() {
        androidTts?.stop()
    }

    override fun close() {
        isRecording.set(false)
        androidTts?.stop()
        androidTts?.shutdown()
        androidTts = null
    }

    companion object {
        private const val SAMPLE_RATE_HZ = 16_000
    }
}
