package com.ngomten.app.ui.content

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material.icons.outlined.TextFields
import androidx.compose.material.icons.automirrored.outlined.ViewQuilt
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.ngomten.app.data.ContentDto
import com.ngomten.app.ui.LocalServer
import com.ngomten.app.ui.theme.NgomtenTheme

/**
 * The 4:5 thumbnail of a content, as the web's ContentThumb: its media's picture from the server,
 * and an icon for the source type until there is media (or while it loads).
 */
@Composable
fun ContentThumb(content: ContentDto, modifier: Modifier = Modifier, corner: Dp = 8.dp) {
    val server = LocalServer.current
    Box(
        modifier.aspectRatio(4f / 5f).clip(RoundedCornerShape(corner)).background(MaterialTheme.colorScheme.surfaceVariant),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            when (content.sourceType) { "url" -> Icons.Outlined.Link; "text" -> Icons.Outlined.TextFields; "template" -> Icons.AutoMirrored.Outlined.ViewQuilt; else -> Icons.Outlined.Image },
            contentDescription = null,
            tint = NgomtenTheme.colors.mutedForeground,
            modifier = Modifier.size(20.dp),
        )
        val asset = content.thumbAssetId
        if (asset != null && server.isNotEmpty()) {
            AsyncImage(model = "$server/api/assets/$asset/thumbnail", contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
        }
    }
}

/** "2026-12-13T02:05:00.000Z" → "13 Des 09.05" in the phone's time zone (the year only when not this year). */
fun shortTime(iso: String?): String {
    if (iso == null) return ""
    return runCatching {
        val t = java.time.Instant.parse(iso).atZone(java.time.ZoneId.systemDefault())
        val months = listOf("Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des")
        val year = if (t.year != java.time.LocalDate.now().year) " ${t.year}" else ""
        "%d %s%s %02d.%02d".format(t.dayOfMonth, months[t.monthValue - 1], year, t.hour, t.minute)
    }.getOrDefault("")
}
