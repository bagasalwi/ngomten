package com.ngomten.app.download

import android.Manifest
import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.ngomten.app.NgomtenApp
import com.ngomten.app.R
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Request
import java.io.IOException
import java.net.URLDecoder
import java.util.zip.ZipInputStream

/**
 * Downloads an output's render (GET /api/outputs/:id/download, which the server records as a
 * download) and saves it to the gallery: a video or picture as one file, a carousel's ZIP as its
 * pictures in page order.
 */
class DownloadWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    private val notificationId = (inputData.getString(OUTPUT_ID) ?: inputData.getString(URL) ?: "").hashCode()

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val outputId = inputData.getString(OUTPUT_ID)
        val directUrl = inputData.getString(URL)
        if (outputId == null && directUrl == null) return@withContext Result.failure()
        val title = inputData.getString(TITLE).orEmpty().ifBlank { "Ngomten" }
        val session = (applicationContext as NgomtenApp).session
        notify(title, "Mengunduh…", null)
        try {
            val server = session.server()
            // An output's render (recorded by the server as a download), or a link from the in-app editor.
            val url = directUrl ?: "$server/api/outputs/$outputId/download"
            val response = session.http().newCall(Request.Builder().url(url).build()).execute()
            response.use {
                if (response.code == 401) throw IOException("Sesi berakhir. Masuk lagi.")
                // 404: no files for this render on the server (older carousel renders were not kept): render again.
                if (response.code == 404) throw IOException("File render tidak ada di server. Tekan Render ulang, lalu simpan lagi.")
                if (!response.isSuccessful) throw IOException("Server menjawab ${response.code}.")
                val body = response.body ?: throw IOException("Unduhan kosong.")
                val type = body.contentType()?.toString()
                val name = fileName(response.header("Content-Disposition"), response.request.url.queryParameter("filename"), title)
                val total = body.contentLength().takeIf { it > 0 }
                val resolver = applicationContext.contentResolver
                var lastPercent = -1
                val onBytes: (Long) -> Unit = { done ->
                    val percent = total?.let { (done * 100 / it).toInt().coerceIn(0, 100) }
                    if (percent != null && percent >= lastPercent + 5) {
                        lastPercent = percent
                        setProgressAsync(workDataOf(PERCENT to percent))
                        notify(title, "Mengunduh… $percent%", percent)
                    }
                }
                val saved = mutableListOf<Uri>()
                if (type?.startsWith("application/zip") == true || name.endsWith(".zip", ignoreCase = true)) {
                    // Carousel: every page into the gallery, named as in the ZIP (page order).
                    ZipInputStream(body.byteStream()).use { zip ->
                        while (true) {
                            val entry = zip.nextEntry ?: break
                            if (entry.isDirectory) continue
                            val entryName = entry.name.substringAfterLast('/')
                            saved += Gallery.save(resolver, entryName, Gallery.mimeFor(entryName, null), zip)
                        }
                    }
                } else {
                    saved += Gallery.save(resolver, name, Gallery.mimeFor(name, type), body.byteStream(), onBytes)
                }
                if (saved.isEmpty()) throw IOException("Tidak ada file di unduhan.")
                done(title, if (saved.size == 1) "Tersimpan di galeri" else "${saved.size} gambar tersimpan di galeri", saved.first())
            }
            Result.success()
        } catch (e: Exception) {
            val message = when (e) {
                is IOException -> e.message ?: "Koneksi terputus."
                else -> e.message ?: "Gagal menyimpan."
            }
            notify(title, "Gagal: $message", null, ongoing = false)
            Result.failure(workDataOf(ERROR to message))
        }
    }

    private fun fileName(disposition: String?, fromUrl: String?, title: String): String {
        val star = disposition?.let { Regex("""filename\*=UTF-8''([^;]+)""", RegexOption.IGNORE_CASE).find(it)?.groupValues?.get(1) }
            ?.let { runCatching { URLDecoder.decode(it, "UTF-8") }.getOrNull() }
        val plain = disposition?.let { Regex("""filename="([^"]+)"""").find(it)?.groupValues?.get(1) }
        return (star ?: fromUrl ?: plain ?: "$title.mp4").replace(Regex("""[\\/:*?"<>|]"""), "").trim().ifBlank { "ngomten.mp4" }
    }

    private fun canNotify() = ContextCompat.checkSelfPermission(applicationContext, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    @SuppressLint("MissingPermission")
    private fun notify(title: String, text: String, percent: Int?, ongoing: Boolean = true) {
        if (!canNotify()) return
        val builder = NotificationCompat.Builder(applicationContext, Downloads.CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_download)
            .setContentTitle(title)
            .setContentText(text)
            .setOngoing(ongoing)
            .setOnlyAlertOnce(true)
        if (ongoing) builder.setProgress(100, percent ?: 0, percent == null)
        NotificationManagerCompat.from(applicationContext).notify(notificationId, builder.build())
    }

    @SuppressLint("MissingPermission")
    private fun done(title: String, text: String, uri: Uri) {
        if (!canNotify()) return
        val open = Intent(Intent.ACTION_VIEW).setDataAndType(uri, applicationContext.contentResolver.getType(uri)).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        val pending = PendingIntent.getActivity(applicationContext, notificationId, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val notification = NotificationCompat.Builder(applicationContext, Downloads.CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_download)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(pending)
            .setAutoCancel(true)
            .build()
        NotificationManagerCompat.from(applicationContext).notify(notificationId, notification)
    }

    companion object {
        const val OUTPUT_ID = "outputId"
        const val URL = "url"
        const val TITLE = "title"
        const val PERCENT = "percent"
        const val ERROR = "error"
    }
}
