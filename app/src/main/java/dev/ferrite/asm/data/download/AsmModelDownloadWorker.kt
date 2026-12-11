package dev.ferrite.asm.data.download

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
import java.io.File
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.util.concurrent.TimeUnit

@HiltWorker
class AsmModelDownloadWorker @AssistedInject constructor(
    @Assisted private val appContext: Context,
    @Assisted params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    private val client = OkHttpClient.Builder()
        .connectTimeout(30, TimeUnit.SECONDS)
        .readTimeout(90, TimeUnit.SECONDS)
        .followRedirects(true)
        .followSslRedirects(true)
        .build()

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val modelId = inputData.getString(KEY_MODEL_ID) ?: return@withContext Result.failure()
        val fileName = inputData.getString(KEY_FILE_NAME) ?: return@withContext Result.failure()
        val expectedMb = inputData.getInt(KEY_EXPECTED_MB, 650)
        val mirrorUrls = inputData.getStringArray(KEY_MIRROR_URLS)?.toList().orEmpty()
        val companionFileName = inputData.getString(KEY_COMPANION_FILE_NAME)
        val companionMirrors = inputData.getStringArray(KEY_COMPANION_MIRROR_URLS)?.toList().orEmpty()
        if (mirrorUrls.isEmpty()) {
            return@withContext Result.failure(workDataOf(KEY_ERROR to "No public download URL configured."))
        }

        val modelsDir = File(appContext.getExternalFilesDir("models"), "").apply { mkdirs() }
        val finalFile = File(modelsDir, fileName)
        val partFile = File(modelsDir, "$fileName.part")

        val stat = StatFs(modelsDir.absolutePath)
        val freeMb = (stat.availableBytes / (1024L * 1024L))
        val requiredMb = (expectedMb * 1.2).toLong()
        if (freeMb < requiredMb && !finalFile.exists()) {
            return@withContext Result.failure(
                workDataOf(KEY_ERROR to "Need ~${requiredMb} MB free storage (${freeMb} MB available)."),
            )
        }

        setForegroundSafely(fileName, 0)

        var lastFailure = "Unable to download from public mirrors."
        var mainOk = finalFile.exists() && finalFile.length() > 64L
        if (!mainOk) {
            for ((index, url) in mirrorUrls.withIndex()) {
                val mirrorLabel = "Mirror ${index + 1}/${mirrorUrls.size}"
                val attempt = downloadFromUrl(url, mirrorLabel, fileName, partFile, finalFile)
                if (attempt.isSuccess) {
                    mainOk = true
                    break
                }
                lastFailure = attempt.exceptionOrNull()?.message ?: lastFailure
                if (isStopped) {
                    return@withContext Result.retry()
                }
            }
        }
        if (!mainOk) {
            return@withContext Result.failure(workDataOf(KEY_ERROR to lastFailure))
        }

        if (!companionFileName.isNullOrBlank() && companionMirrors.isNotEmpty()) {
            val compFinal = File(modelsDir, companionFileName)
            val compPart = File(modelsDir, "$companionFileName.part")
            if (!compFinal.exists() || compFinal.length() <= 64L) {
                var compOk = false
                for ((index, url) in companionMirrors.withIndex()) {
                    val label = "mmproj ${index + 1}/${companionMirrors.size}"
                    val attempt = downloadFromUrl(url, label, companionFileName, compPart, compFinal)
                    if (attempt.isSuccess) {
                        compOk = true
                        break
                    }
                    lastFailure = attempt.exceptionOrNull()?.message ?: lastFailure
                    if (isStopped) return@withContext Result.retry()
                }
                if (!compOk) {
                    return@withContext Result.failure(workDataOf(KEY_ERROR to "mmproj: $lastFailure"))
                }
            }
        }

        Result.success(workDataOf(KEY_MODEL_ID to modelId, KEY_PROGRESS to 100))
    }

    private suspend fun downloadFromUrl(
        url: String,
        mirrorLabel: String,
        fileName: String,
        partFile: File,
        finalFile: File,
    ): kotlin.Result<Unit> = runCatching {
        var existingBytes = if (partFile.exists()) partFile.length() else 0L
        val reqBuilder = Request.Builder()
            .url(url)
            .header("User-Agent", "FerriteASM/1.0 (Android arm64-v8a)")
        if (existingBytes > 0L) {
            reqBuilder.header("Range", "bytes=${existingBytes}-")
        }

        client.newCall(reqBuilder.build()).execute().use { response ->
            if (response.code == 416) {
                partFile.delete()
                existingBytes = 0L
                error("HTTP 416 range mismatch; cleared partial file.")
            }
            if (!response.isSuccessful) {
                error("HTTP ${response.code} on $mirrorLabel")
            }

            val isPartial = response.code == 206
            if (!isPartial && existingBytes > 0L) {
                partFile.delete()
                existingBytes = 0L
            }

            val body = response.body ?: error("Empty response body on $mirrorLabel")
            val contentLength = body.contentLength()
            val totalBytes = if (contentLength > 0L) existingBytes + contentLength else -1L

            FileOutputStream(partFile, isPartial).use { out ->
                body.byteStream().use { input ->
                    val buf = ByteArray(64 * 1024)
                    var downloaded = existingBytes
                    var lastReportMs = 0L
                    while (true) {
                        if (isStopped) error("Download paused by user.")
                        val read = input.read(buf)
                        if (read == -1) break
                        out.write(buf, 0, read)
                        downloaded += read
                        val now = System.currentTimeMillis()
                        if (now - lastReportMs >= 350L) {
                            lastReportMs = now
                            val pct = if (totalBytes > 0L) {
                                ((downloaded * 100L) / totalBytes).toInt().coerceIn(0, 99)
                            } else {
                                0
                            }
                            setProgress(
                                workDataOf(
                                    KEY_PROGRESS to pct,
                                    KEY_MIRROR_LABEL to mirrorLabel,
                                ),
                            )
                            setForegroundSafely(fileName, pct)
                        }
                    }
                }
            }
        }

        // Verify GGUF magic header 0x47475546 ("GGUF") before moving into place
        val magic = ByteArray(4)
        RandomAccessFile(partFile, "r").use { raf ->
            if (raf.read(magic) != 4) error("Downloaded file is truncated.")
        }
        val validGguf = magic[0] == 0x47.toByte() &&
            magic[1] == 0x47.toByte() &&
            magic[2] == 0x55.toByte() &&
            magic[3] == 0x46.toByte()
        if (!validGguf) {
            partFile.delete()
            error("Mirror returned non-GGUF payload (invalid magic header).")
        }

        if (finalFile.exists()) finalFile.delete()
        check(partFile.renameTo(finalFile)) { "Could not finalize ${finalFile.name}" }
    }

    private suspend fun setForegroundSafely(fileName: String, progress: Int) {
        val channelId = "ferrite_asm_downloads"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = appContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val ch = NotificationChannel(channelId, "Model Downloads", NotificationManager.IMPORTANCE_LOW)
            nm.createNotificationChannel(ch)
        }
        val notification = NotificationCompat.Builder(appContext, channelId)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle("Downloading $fileName")
            .setContentText("${progress}% · Public direct download")
            .setProgress(100, progress, progress == 0)
            .setOngoing(true)
            .build()

        runCatching {
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ForegroundInfo(4101, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
            } else {
                ForegroundInfo(4101, notification)
            }
            setForeground(info)
        }
    }

    companion object {
        const val KEY_MODEL_ID = "model_id"
        const val KEY_FILE_NAME = "file_name"
        const val KEY_EXPECTED_MB = "expected_mb"
        const val KEY_MIRROR_URLS = "mirror_urls"
        const val KEY_COMPANION_FILE_NAME = "companion_file_name"
        const val KEY_COMPANION_MIRROR_URLS = "companion_mirror_urls"
        const val KEY_PROGRESS = "progress"
        const val KEY_MIRROR_LABEL = "mirror_label"
        const val KEY_ERROR = "error"
    }
}
