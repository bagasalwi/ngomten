package com.ngomten.app.upload

import android.Manifest
import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.ForegroundInfo
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.ngomten.app.MainActivity
import com.ngomten.app.NgomtenApp
import com.ngomten.app.R
import com.ngomten.app.data.ApiJson
import com.ngomten.app.data.CreateResponse
import com.ngomten.app.data.ErrorBody
import com.ngomten.app.data.UploadStartRequest
import com.ngomten.app.data.UploadStatusDto
import com.ngomten.app.data.apiCall
import com.ngomten.app.download.Downloads
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.File
import java.io.IOException
import java.io.RandomAccessFile

/**
 * Buat konten from files on the phone, in the background: every file goes up in pieces
 * (POST /api/uploads, PUT pieces at their offset, POST to complete; a dropped piece resumes from
 * what the server has), then POST /api/content names the uploads. A foreground job with a
 * notification, so large videos keep going when the app is closed.
 */
/** What to make from the uploaded files (kept in a file next to them). */
@Serializable
data class UploadSpec(
    val paths: List<String>,
    val names: List<String>,
    val types: List<String>,
    val title: String,
    val context: String,
    val contentType: String?,
    val imageMode: String?,
    /** JSON of the output requests; null: the server's default plan. */
    val outputs: String?,
    /** JSON of Identitas karya; null when none was given. */
    val workIdentity: String? = null,
)

@Serializable
private data class PieceAnswer(val received: Long = 0, val size: Long = 0)

class UploadWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    private val notificationId = id.hashCode()

    override suspend fun getForegroundInfo(): ForegroundInfo = foreground("Mengunggah…", null)

    private val spec: UploadSpec? by lazy {
        inputData.getString(SPEC)?.let { path -> runCatching { ApiJson.decodeFromString(UploadSpec.serializer(), File(path).readText()) }.getOrNull() }
    }

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val spec = spec ?: return@withContext Result.failure(workDataOf(ERROR to "Data unggahan hilang."))
        val names = spec.names
        val types = spec.types
        val files = spec.paths.map(::File)
        try {
            runCatching { setForeground(foreground("Mengunggah…", 0)) }
            val session = (applicationContext as NgomtenApp).session
            val server = session.server()
            val total = files.sumOf { it.length() }.coerceAtLeast(1)
            var sentBefore = 0L
            val uploadIds = files.mapIndexed { index, file ->
                val start = session.api().startUpload(UploadStartRequest(names.getOrElse(index) { file.name }, types.getOrElse(index) { "application/octet-stream" }, file.length()))
                sendPieces(server, start, file) { received -> progress(((sentBefore + received) * 100 / total).toInt()) }
                sentBefore += file.length()
                session.api().completeUpload(start.id)
                start.id
            }
            notify("Membuat konten…", null)
            val form = MultipartBody.Builder().setType(MultipartBody.FORM).apply {
                uploadIds.forEach { addFormDataPart("sourceUploads", it) }
                addFormDataPart("context", spec.context)
                spec.contentType?.let { addFormDataPart("contentType", it) }
                spec.imageMode?.let { addFormDataPart("imageMode", it) }
                spec.outputs?.let { addFormDataPart("outputs", it) }
                spec.workIdentity?.let { addFormDataPart("workIdentity", it) }
            }.build()
            val response = session.http().newCall(Request.Builder().url("$server/api/content").header("Accept", "application/json").post(form).build()).execute()
            val text = response.use { it.body?.string().orEmpty() }
            if (!response.isSuccessful) {
                val body = runCatching { ApiJson.decodeFromString(ErrorBody.serializer(), text) }.getOrNull()
                throw IOException(body?.message ?: body?.error ?: "Server menjawab ${response.code}.")
            }
            val contentId = ApiJson.decodeFromString(CreateResponse.serializer(), text).content?.id
            done(contentId)
            Result.success(workDataOf(CONTENT_ID to contentId))
        } catch (e: Exception) {
            if (e is kotlinx.coroutines.CancellationException) throw e
            val message = e.message ?: "Unggahan gagal."
            notify("Gagal: $message", null, ongoing = false)
            Result.failure(workDataOf(ERROR to message))
        } finally {
            if (!isStopped) {
                files.forEach { it.delete() }
                inputData.getString(SPEC)?.let { File(it).delete() }
            }
        }
    }

    /** Sends the file in the server's piece size; after an error, asks where it stands and goes on from there. */
    private suspend fun sendPieces(server: String, start: UploadStatusDto, file: File, onReceived: suspend (Long) -> Unit) {
        val session = (applicationContext as NgomtenApp).session
        // The server takes up to chunkSize (16 MB); 8 MB pieces, as the web sends, suit mobile data better.
        val piece = (if (start.chunkSize > 0) minOf(start.chunkSize, 8L * 1024 * 1024) else 4L * 1024 * 1024).toInt()
        var offset = start.received
        var failures = 0
        RandomAccessFile(file, "r").use { raf ->
            while (offset < file.length()) {
                val length = minOf(piece.toLong(), file.length() - offset).toInt()
                val bytes = ByteArray(length)
                raf.seek(offset)
                raf.readFully(bytes)
                val request = Request.Builder().url("$server/api/uploads/${start.id}")
                    .header("X-Upload-Offset", offset.toString())
                    .put(bytes.toRequestBody("application/octet-stream".toMediaType()))
                    .build()
                val result = apiCall {
                    session.http().newCall(request).execute().use { response ->
                        val text = response.body?.string().orEmpty()
                        if (!response.isSuccessful) throw IOException(runCatching { ApiJson.decodeFromString(ErrorBody.serializer(), text).error }.getOrNull() ?: "Server menjawab ${response.code}.")
                        ApiJson.decodeFromString(PieceAnswer.serializer(), text)
                    }
                }
                result.onSuccess { offset = it.received; failures = 0; onReceived(offset) }
                result.onFailure { error ->
                    failures++
                    if (failures > 6) throw IOException(error.message ?: "Koneksi terputus.")
                    delay(2_000L * failures)
                    // Where the server is now (a piece may have arrived before the answer was lost).
                    apiCall {
                        session.http().newCall(Request.Builder().url("$server/api/uploads/${start.id}").build()).execute().use { response ->
                            ApiJson.decodeFromString(UploadStatusDto.serializer(), response.body?.string().orEmpty())
                        }
                    }.onSuccess { offset = it.received }
                }
            }
        }
    }

    private var lastPercent = -1
    private suspend fun progress(percent: Int) {
        if (percent < lastPercent + 2) return
        lastPercent = percent
        setProgress(workDataOf(PERCENT to percent))
        notify("Mengunggah… $percent%", percent)
    }

    private fun canNotify() = ContextCompat.checkSelfPermission(applicationContext, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    private fun builder(text: String, percent: Int?, ongoing: Boolean) = NotificationCompat.Builder(applicationContext, Downloads.CHANNEL)
        .setSmallIcon(R.drawable.ic_stat_upload)
        .setContentTitle(spec?.title ?: "Buat konten")
        .setContentText(text)
        .setOngoing(ongoing)
        .setOnlyAlertOnce(true)
        .apply { if (ongoing) setProgress(100, percent ?: 0, percent == null) }

    private fun foreground(text: String, percent: Int?) =
        ForegroundInfo(notificationId, builder(text, percent, true).build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)

    @SuppressLint("MissingPermission")
    private fun notify(text: String, percent: Int?, ongoing: Boolean = true) {
        if (canNotify()) NotificationManagerCompat.from(applicationContext).notify(notificationId, builder(text, percent, ongoing).build())
    }

    @SuppressLint("MissingPermission")
    private fun done(contentId: String?) {
        if (!canNotify()) return
        val open = Intent(applicationContext, MainActivity::class.java).putExtra(MainActivity.EXTRA_OPEN_CONTENT, contentId).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val pending = PendingIntent.getActivity(applicationContext, notificationId, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        // A new id: the foreground notification goes away with the job.
        NotificationManagerCompat.from(applicationContext).notify(notificationId + 1, builder("Konten dibuat. Ketuk untuk membuka.", null, false).setContentIntent(pending).setAutoCancel(true).build())
    }

    companion object {
        const val SPEC = "spec"
        const val PERCENT = "percent"
        const val ERROR = "error"
        const val CONTENT_ID = "contentId"
        const val TAG = "ngomten-upload"

        fun enqueue(context: Context, spec: UploadSpec) {
            val file = File(File(context.cacheDir, "uploads").apply { mkdirs() }, "job-${System.currentTimeMillis()}.json")
            file.writeText(ApiJson.encodeToString(UploadSpec.serializer(), spec))
            val request = OneTimeWorkRequestBuilder<UploadWorker>()
                .setInputData(workDataOf(SPEC to file.absolutePath))
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .addTag(TAG)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork("upload-${System.currentTimeMillis()}", ExistingWorkPolicy.KEEP, request)
        }
    }
}
