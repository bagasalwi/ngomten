package com.ngomten.app.ui.content

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.ngomten.app.data.ContentDto
import com.ngomten.app.ui.theme.Newsreader

private val tones = listOf(
    Color(0xFF1D1B19) to Color(0xFFFFF6E5),
    Color(0xFFEFE2C9) to Color(0xFF1A1A1A),
    Color(0xFF3B3530) to Color(0xFFFFF6E5),
    Color(0xFF2A2622) to Color(0xFFFFF6E5),
    Color(0xFFE7D8BD) to Color(0xFF1A1A1A),
)

/**
 * A stand-in cover: a tone picked from the id with the title set in Newsreader. The API has no
 * thumbnail URL yet; when it does, draw that image here instead.
 */
@Composable
fun ContentThumb(content: ContentDto, modifier: Modifier = Modifier, tall: Boolean = true, showTitle: Boolean = false) {
    val (bg, fg) = tones[(content.id.hashCode() and Int.MAX_VALUE) % tones.size]
    Box(
        modifier.aspectRatio(if (tall) 9f / 14.5f else 4f / 5f).background(bg, RoundedCornerShape(if (showTitle) 14.dp else 8.dp)),
        contentAlignment = Alignment.BottomStart,
    ) {
        if (showTitle) Text(
            content.name,
            color = fg,
            fontFamily = Newsreader,
            fontWeight = FontWeight.SemiBold,
            fontSize = 15.sp,
            lineHeight = 17.sp,
            maxLines = 4,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(10.dp),
        )
        else Text(content.name.take(14), color = fg, fontFamily = Newsreader, fontWeight = FontWeight.SemiBold, fontSize = 10.sp, lineHeight = 11.sp, maxLines = 2, modifier = Modifier.padding(5.dp))
    }
}

/** "2026-12-13T02:05:00.000Z" → "13 Des 09.05" in the phone's time zone. */
fun shortTime(iso: String?): String {
    if (iso == null) return ""
    return runCatching {
        val t = java.time.Instant.parse(iso).atZone(java.time.ZoneId.systemDefault())
        val months = listOf("Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des")
        "%d %s %02d.%02d".format(t.dayOfMonth, months[t.monthValue - 1], t.hour, t.minute)
    }.getOrDefault("")
}

