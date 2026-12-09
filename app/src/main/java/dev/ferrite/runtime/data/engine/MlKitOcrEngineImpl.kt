package dev.ferrite.runtime.data.engine

import android.graphics.Bitmap
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/**
 * Bundled offline OCR via com.google.mlkit:text-recognition:16.0.1.
 * Works immediately with zero model downloads or network connectivity.
 */
class MlKitOcrEngineImpl : AutoCloseable {

    private val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)

    suspend fun recognizeText(bitmap: Bitmap): String = suspendCancellableCoroutine { cont ->
        val image = InputImage.fromBitmap(bitmap, 0)
        recognizer.process(image)
            .addOnSuccessListener { result ->
                if (cont.isActive) {
                    cont.resume(result.text.trim())
                }
            }
            .addOnFailureListener { error ->
                if (cont.isActive) {
                    cont.resumeWithException(error)
                }
            }
    }

    override fun close() {
        recognizer.close()
    }
}
