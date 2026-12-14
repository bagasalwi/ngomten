package com.ngomten.app.editor

import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Stills along a video for the timeline's Video row, read from the server's (preview) copy with
 * the session cookie. Small and few ([count] frames, [height] px tall); an empty list when the
 * video cannot be read, and the row is drawn plain.
 */
suspend fun videoFrames(url: String, cookie: String, duration: Double, count: Int, height: Int = 96): List<Bitmap> = withContext(Dispatchers.IO) {
    if (!(duration > 0) || count <= 0) return@withContext emptyList()
    val retriever = MediaMetadataRetriever()
    try {
        retriever.setDataSource(url, if (cookie.isNotEmpty()) mapOf("Cookie" to cookie) else emptyMap())
        val w = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 9
        val h = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 16
        val rotation = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
        val (vw, vh) = if (rotation % 180 != 0) h to w else w to h
        val width = (height * vw.toFloat() / vh.coerceAtLeast(1)).toInt().coerceIn(16, 400)
        (0 until count).mapNotNull { index ->
            val at = ((index + 0.5) / count * duration * 1_000_000).toLong()
            runCatching { retriever.getScaledFrameAtTime(at, MediaMetadataRetriever.OPTION_CLOSEST_SYNC, width, height) }.getOrNull()
        }
    } catch (_: Exception) {
        emptyList()
    } finally {
        runCatching { retriever.release() }
    }
}
