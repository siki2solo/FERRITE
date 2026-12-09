package dev.ferrite.runtime.data.download

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.StatFs
import androidx.core.app.NotificationCompat
import androidx.hilt.work.HiltWorker
import androidx.work.CoroutineWorker
import androidx.work.ForegroundInfo
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import dagger.assisted.Assisted
import dagger.assisted.AssistedInject
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.BufferedInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import java.util.zip.ZipInputStream

/**
 * Resumable Hugging Face & GitHub model downloader:
 * - Zero storage permissions (context.getExternalFilesDir("models"))
 * - OkHttp followRedirects + HTTP Range .part resume + HTTP 416 auto-reset
 * - Optional HF Bearer token for gated repos (401/403 actionable error)
 * - StatFs 1.2x free-space pre-flight check + SHA-256 verification
 * - Zip-Slip protected archive extraction + atomic rename
 */
@HiltWorker
class ModelDownloadWorker @AssistedInject constructor(
    @Assisted appContext: Context,
    @Assisted workerParams: WorkerParameters,
    private val modelRepository: ModelRepository
) : CoroutineWorker(appContext, workerParams) {

    private val okHttpClient = OkHttpClient.Builder()
        .followRedirects(true)
        .followSslRedirects(true)
        .connectTimeout(30, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .build()

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val modelId = inputData.getString(KEY_MODEL_ID) ?: return@withContext Result.failure()
        val url = inputData.getString(KEY_URL) ?: return@withContext Result.failure()
        val fileName = inputData.getString(KEY_FILE_NAME) ?: return@withContext Result.failure()
        val expectedSha256 = inputData.getString(KEY_SHA256).orEmpty()
        val expectedSizeMb = inputData.getLong(KEY_SIZE_MB, 100L)
        val hfToken = inputData.getString(KEY_HF_TOKEN).orEmpty()

        val modelsDir = applicationContext.getExternalFilesDir("models")
            ?: return@withContext Result.failure(workDataOf(KEY_ERROR to "Models directory unavailable"))
        if (!modelsDir.exists()) modelsDir.mkdirs()

        // Pre-flight 1.2x storage space check
        val statFs = StatFs(modelsDir.absolutePath)
        val requiredBytes = (expectedSizeMb * 1024L * 1024L * 12L) / 10L
        if (statFs.availableBytes < requiredBytes) {
            val msg = "Insufficient storage: need at least 1.2x model size free"
            modelRepository.markDownloadFailed(modelId, msg)
            return@withContext Result.failure(workDataOf(KEY_ERROR to msg))
        }

        setForeground(createForegroundInfo(fileName, 0))

        val partFile = File(modelsDir, "${fileName}.part")
        val existingBytes = if (partFile.exists()) partFile.length() else 0L

        val requestBuilder = Request.Builder().url(url)
        if (existingBytes > 0L) {
            requestBuilder.addHeader("Range", "bytes=${existingBytes}-")
        }
        if (hfToken.isNotBlank() && url.contains("huggingface.co", ignoreCase = true)) {
            requestBuilder.addHeader("Authorization", "Bearer $hfToken")
        }

        try {
            okHttpClient.newCall(requestBuilder.build()).execute().use { response ->
                when (response.code) {
                    401, 403 -> {
                        val msg = "Auth required (HTTP ${response.code}): add a Hugging Face Bearer token"
                        modelRepository.markDownloadFailed(modelId, msg)
                        return@withContext Result.failure(workDataOf(KEY_ERROR to msg))
                    }
                    416 -> {
                        // Stale .part length exceeds remote asset — reset and retry cleanly from byte 0
                        partFile.delete()
                        return@withContext Result.retry()
                    }
                    !in 200..299 -> {
                        val msg = "HTTP ${response.code}: Model file unreachable at URL"
                        modelRepository.markDownloadFailed(modelId, msg)
                        return@withContext Result.failure(workDataOf(KEY_ERROR to msg))
                    }
                }

                val body = response.body ?: run {
                    val msg = "Empty response body for $fileName"
                    modelRepository.markDownloadFailed(modelId, msg)
                    return@withContext Result.failure(workDataOf(KEY_ERROR to msg))
                }

                val isResumed = response.code == 206 && existingBytes > 0L
                val totalBytes = if (isResumed) existingBytes + body.contentLength() else body.contentLength()
                var downloadedBytes = if (isResumed) existingBytes else 0L

                FileOutputStream(partFile, isResumed).use { fos ->
                    body.byteStream().use { input ->
                        val buffer = ByteArray(64 * 1024)
                        var lastEmitPercent = -1
                        while (true) {
                            if (isStopped) return@withContext Result.retry()
                            val read = input.read(buffer)
                            if (read == -1) break
                            fos.write(buffer, 0, read)
                            downloadedBytes += read
                            val pct = if (totalBytes > 0L) {
                                ((downloadedBytes * 100L) / totalBytes).toInt().coerceIn(0, 99)
                            } else {
                                50
                            }
                            if (pct != lastEmitPercent) {
                                lastEmitPercent = pct
                                modelRepository.updateDownloadProgress(modelId, pct)
                                setProgress(workDataOf(KEY_PROGRESS to pct))
                                setForeground(createForegroundInfo(fileName, pct))
                            }
                        }
                    }
                }
            }

            // SHA-256 verification when non-empty digest is configured
            if (expectedSha256.length == 64 && expectedSha256 != PLACEHOLDER_SHA) {
                val actualSha = computeSha256(partFile)
                if (!actualSha.equals(expectedSha256, ignoreCase = true)) {
                    partFile.delete()
                    val msg = "SHA-256 verification mismatch for $fileName"
                    modelRepository.markDownloadFailed(modelId, msg)
                    return@withContext Result.failure(workDataOf(KEY_ERROR to msg))
                }
            }

            if (fileName.endsWith(".zip", ignoreCase = true)) {
                val extractDir = File(modelsDir, modelId)
                extractZipSafely(partFile, extractDir)
                partFile.delete()
            } else {
                val targetFile = File(modelsDir, fileName)
                if (targetFile.exists()) targetFile.delete()
                if (!partFile.renameTo(targetFile)) {
                    val msg = "Atomic rename failed for $fileName"
                    modelRepository.markDownloadFailed(modelId, msg)
                    return@withContext Result.failure(workDataOf(KEY_ERROR to msg))
                }
            }

            modelRepository.refreshInstalledModels()
            modelRepository.updateDownloadProgress(modelId, 100)
            Result.success(workDataOf(KEY_PROGRESS to 100))
        } catch (ex: Exception) {
            val msg = ex.message ?: "Download failed for $fileName"
            modelRepository.markDownloadFailed(modelId, msg)
            Result.failure(workDataOf(KEY_ERROR to msg))
        }
    }

    private fun extractZipSafely(zipFile: File, targetDir: File) {
        if (!targetDir.exists()) targetDir.mkdirs()
        val canonicalRoot = targetDir.canonicalPath + File.separator
        ZipInputStream(BufferedInputStream(FileInputStream(zipFile))).use { zis ->
            var entry = zis.nextEntry
            while (entry != null) {
                val outFile = File(targetDir, entry.name)
                val canonicalOut = outFile.canonicalPath
                if (!canonicalOut.startsWith(canonicalRoot)) {
                    throw SecurityException("Blocked unsafe zip entry path: ${entry.name}")
                }
                if (entry.isDirectory) {
                    outFile.mkdirs()
                } else {
                    outFile.parentFile?.mkdirs()
                    FileOutputStream(outFile).use { fos ->
                        zis.copyTo(fos)
                    }
                }
                zis.closeEntry()
                entry = zis.nextEntry
            }
        }
    }

    private fun computeSha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        FileInputStream(file).use { fis ->
            val buf = ByteArray(64 * 1024)
            while (true) {
                val read = fis.read(buf)
                if (read <= 0) break
                digest.update(buf, 0, read)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    private fun createForegroundInfo(fileName: String, progress: Int): ForegroundInfo {
        val channelId = "ferrite_model_downloads"
        val manager = applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                channelId,
                "Model Downloads",
                NotificationManager.IMPORTANCE_LOW
            )
            manager.createNotificationChannel(channel)
        }

        val notification = NotificationCompat.Builder(applicationContext, channelId)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle("Downloading $fileName")
            .setContentText("${progress}% complete")
            .setProgress(100, progress, false)
            .setOngoing(true)
            .build()

        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ForegroundInfo(
                fileName.hashCode(),
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            )
        } else {
            ForegroundInfo(fileName.hashCode(), notification)
        }
    }

    companion object {
        const val KEY_MODEL_ID = "model_id"
        const val KEY_URL = "url"
        const val KEY_FILE_NAME = "file_name"
        const val KEY_SHA256 = "sha256"
        const val KEY_SIZE_MB = "size_mb"
        const val KEY_HF_TOKEN = "hf_token"
        const val KEY_PROGRESS = "progress"
        const val KEY_ERROR = "error"
        private const val PLACEHOLDER_SHA = "verify_upstream_on_release"
    }
}
