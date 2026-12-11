package dev.ferrite.asm.data.media

import android.content.Context
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.core.content.FileProvider
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import dev.ferrite.asm.domain.model.PendingImageAttachment
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.io.File
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.coroutines.resume

@Singleton
class NativeOcrHelper @Inject constructor(
    @ApplicationContext private val context: Context,
) {
    fun createTempCameraUri(): Uri {
        val dir = File(context.cacheDir, "camera").apply { mkdirs() }
        val file = File(dir, "capture_${System.currentTimeMillis()}.jpg")
        return FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
    }

    suspend fun extractImageContext(
        uri: Uri,
        sourceLabel: String = "Image",
    ): Result<PendingImageAttachment> = withContext(Dispatchers.IO) {
        runCatching {
            val dims = readImageDimensions(uri)
            val ocrText = runPlayServicesOcr(uri).trim()
            if (ocrText.isNotBlank()) {
                val clipped = ocrText.take(1200)
                val preview = clipped.replace(Regex("\\s+"), " ").take(44)
                PendingImageAttachment(
                    label = "$sourceLabel · OCR (${clipped.length} chars)",
                    extractedText = clipped,
                    summaryLine = "$sourceLabel ($dims): $preview",
                )
            } else {
                val fallback = "Attached $sourceLabel ($dims). No printed text was detected by on-device OCR."
                PendingImageAttachment(
                    label = "$sourceLabel · $dims",
                    extractedText = fallback,
                    summaryLine = "$sourceLabel ($dims) attached",
                )
            }
        }
    }

    private suspend fun runPlayServicesOcr(uri: Uri): String =
        suspendCancellableCoroutine { cont ->
            try {
                val image = InputImage.fromFilePath(context, uri)
                val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
                recognizer.process(image)
                    .addOnSuccessListener { result ->
                        recognizer.close()
                        if (cont.isActive) cont.resume(result.text.orEmpty())
                    }
                    .addOnFailureListener {
                        recognizer.close()
                        if (cont.isActive) cont.resume("")
                    }
                cont.invokeOnCancellation {
                    runCatching { recognizer.close() }
                }
            } catch (_: Throwable) {
                if (cont.isActive) cont.resume("")
            }
        }

    private fun readImageDimensions(uri: Uri): String {
        return runCatching {
            val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            context.contentResolver.openInputStream(uri)?.use { stream ->
                BitmapFactory.decodeStream(stream, null, opts)
            }
            if (opts.outWidth > 0 && opts.outHeight > 0) {
                "${opts.outWidth}x${opts.outHeight}"
            } else {
                "image"
            }
        }.getOrDefault("image")
    }
}
