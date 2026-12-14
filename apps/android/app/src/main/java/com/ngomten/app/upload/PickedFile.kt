package com.ngomten.app.upload

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

/** A photo or video chosen on the phone (picker or "Bagikan → Ngomten"). */
data class PickedFile(val uri: Uri, val name: String, val mime: String, val size: Long) {
    val isVideo: Boolean get() = mime.startsWith("video/")
}

object PickedFiles {
    /** Name, type and size of each uri; ones that are not a picture or video are left out. */
    suspend fun describe(context: Context, uris: List<Uri>): List<PickedFile> = withContext(Dispatchers.IO) {
        uris.mapNotNull { uri ->
            val resolver = context.contentResolver
            val mime = resolver.getType(uri) ?: return@mapNotNull null
            if (!mime.startsWith("image/") && !mime.startsWith("video/")) return@mapNotNull null
            var name = "file"
            var size = -1L
            resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { cursor ->
                if (cursor.moveToFirst()) {
                    cursor.getString(0)?.let { name = it }
                    if (!cursor.isNull(1)) size = cursor.getLong(1)
                }
            }
            PickedFile(uri, name, mime, size)
        }
    }

    /** The web's limits for uploads in pieces (lib/upload PIECED_UPLOAD_LIMITS); null when fine. */
    fun limitError(files: List<PickedFile>): String? {
        val mb = 1024L * 1024L
        return when {
            files.size > 10 -> "Paling banyak 10 file sekaligus."
            files.any { !it.isVideo && it.size > 20 * mb } -> "Gambar paling besar 20 MB."
            files.any { it.isVideo && it.size > 300 * mb } -> "Video paling besar 300 MB."
            files.sumOf { it.size.coerceAtLeast(0) } > 300 * mb -> "Semua file paling besar 300 MB."
            else -> null
        }
    }

    /**
     * Copies the files into the app's own folder first: access to a shared or picked file can end
     * with the screen, the upload goes on in the background.
     */
    suspend fun copyToCache(context: Context, files: List<PickedFile>, onProgress: (Float) -> Unit): List<File> = withContext(Dispatchers.IO) {
        val dir = File(context.cacheDir, "uploads").apply { mkdirs() }
        val total = files.sumOf { it.size.coerceAtLeast(1) }.toFloat()
        var done = 0L
        files.mapIndexed { index, file ->
            val target = File(dir, "${System.currentTimeMillis()}-$index-${file.name.replace(Regex("[^A-Za-z0-9._-]"), "_")}")
            context.contentResolver.openInputStream(file.uri)?.use { input ->
                target.outputStream().use { out ->
                    val buffer = ByteArray(256 * 1024)
                    while (true) {
                        val read = input.read(buffer)
                        if (read < 0) break
                        out.write(buffer, 0, read)
                        done += read
                        onProgress((done / total).coerceIn(0f, 1f))
                    }
                }
            } ?: error("File ${file.name} tidak bisa dibuka.")
            target
        }
    }
}
