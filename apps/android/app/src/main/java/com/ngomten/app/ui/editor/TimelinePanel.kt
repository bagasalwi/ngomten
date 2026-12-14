package com.ngomten.app.ui.editor

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedIconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.ngomten.app.data.TimelineClipDto
import com.ngomten.app.data.WaveformDto
import com.ngomten.app.editor.NativeEditorState
import com.ngomten.app.editor.TimelineMath
import com.ngomten.app.editor.TimelineMath.Clip
import com.ngomten.app.editor.TimelineMath.Timing
import com.ngomten.app.editor.TimelineMath.Trim
import com.ngomten.app.ui.theme.NgomtenTheme
import kotlinx.coroutines.launch
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

private val ROW = 44.dp
private val RULER = 24.dp
private val NAMES = 64.dp
private val HANDLE = 22.dp
private const val VIDEO = "video"

/**
 * Waktu: the timeline under the preview, as the web editor's (ReelsTimeline.svelte). A ruler that
 * scrubs, one row per timed layer (Kartu, Logo, each Gambar) and the Video row with the kept part
 * (Potong video), its stills and audio wave. A clip's body moves it, its edges trim it, snapping to
 * whole seconds, the other clips, the kept part's start and the playhead; a tap selects it, and
 * the bar below sets its start or end at the playhead. − / + or a pinch zooms the strip.
 */
@Composable
fun TimelinePanel(
    state: NativeEditorState,
    frames: List<ImageBitmap>,
    onPlay: () -> Unit,
    onSeek: (Double) -> Unit,
    onTiming: (clipId: String, timing: Timing) -> Unit,
    onTrim: (Trim) -> Unit,
    onDone: () -> Unit,
) {
    val timeline = state.timeline
    val clips = timeline?.clips.orEmpty()
    val range = timeline?.range
    val isVideo = timeline?.trim == true
    // The ruler runs over the whole source video (or the picture's length: its clips' ends).
    val source = when {
        isVideo && state.duration > 0 -> min(state.duration, 180.0)
        isVideo -> state.data?.media?.duration ?: range?.end ?: 0.0
        else -> clips.maxOfOrNull { it.end } ?: 0.0
    }
    val length = range?.end ?: source
    val keptStart = range?.start ?: 0.0
    var zoom by remember { mutableDoubleStateOf(1.0) }
    var selected by remember { mutableStateOf<String?>(null) }
    val selectedClip = clips.firstOrNull { it.id == selected }

    Surface(color = MaterialTheme.colorScheme.surfaceContainerLowest, shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp), shadowElevation = 6.dp) {
        Column(Modifier.fillMaxWidth().navigationBarsPadding()) {
            Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 12.dp, top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("Waktu", style = MaterialTheme.typography.headlineSmall, modifier = Modifier.weight(1f))
                TextButton(onClick = onDone) { Text("Selesai") }
            }
            Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilledIconButton(onClick = onPlay, enabled = isVideo, colors = IconButtonDefaults.filledIconButtonColors(containerColor = MaterialTheme.colorScheme.primary)) {
                    Icon(if (state.playing) Icons.Rounded.Pause else Icons.Rounded.PlayArrow, contentDescription = if (state.playing) "Jeda" else "Putar")
                }
                Text(
                    "${TimelineMath.clock(state.time, tenths = true)} / ${TimelineMath.clock(length)}",
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.weight(1f),
                )
                OutlinedIconButton(onClick = { zoom = TimelineMath.stepZoom(zoom, -1) }, enabled = zoom > TimelineMath.ZOOM_STEPS.first()) {
                    Icon(Icons.Rounded.Remove, contentDescription = "Perkecil timeline")
                }
                OutlinedIconButton(onClick = { zoom = TimelineMath.stepZoom(zoom, 1) }, enabled = zoom < TimelineMath.ZOOM_STEPS.last()) {
                    Icon(Icons.Rounded.Add, contentDescription = "Perbesar timeline")
                }
            }
            if (timeline == null || (clips.isEmpty() && !isVideo)) {
                Text(
                    if (timeline == null) "Menyiapkan timeline…" else "Desain ini belum punya lapisan berwaktu.",
                    style = MaterialTheme.typography.bodyMedium, color = NgomtenTheme.colors.mutedForeground,
                    modifier = Modifier.padding(16.dp),
                )
            } else {
                Strip(
                    clips = clips, rangeStart = range?.start, rangeEnd = range?.end, isVideo = isVideo,
                    source = source, length = length, keptStart = keptStart, time = state.time, playing = state.playing,
                    zoom = zoom, onZoom = { zoom = TimelineMath.stepZoom(zoom, it) },
                    wave = state.wave, frames = frames, selected = selected,
                    onSelect = { selected = it }, onSeek = onSeek, onTiming = onTiming, onTrim = onTrim,
                )
                SelectionBar(
                    clip = selectedClip, videoSelected = selected == VIDEO && range != null,
                    rangeStart = keptStart, rangeEnd = range?.end ?: source, source = source, length = length, keptStart = keptStart, time = state.time,
                    onTiming = onTiming, onTrim = onTrim,
                )
            }
        }
    }
}

@Composable
private fun Strip(
    clips: List<TimelineClipDto>, rangeStart: Double?, rangeEnd: Double?, isVideo: Boolean,
    source: Double, length: Double, keptStart: Double, time: Double, playing: Boolean,
    zoom: Double, onZoom: (Int) -> Unit,
    wave: WaveformDto?, frames: List<ImageBitmap>, selected: String?,
    onSelect: (String?) -> Unit, onSeek: (Double) -> Unit, onTiming: (String, Timing) -> Unit, onTrim: (Trim) -> Unit,
) {
    val density = LocalDensity.current
    val scroll = rememberScrollState()
    val scope = rememberCoroutineScope()
    val rows = clips.size + if (isVideo && rangeEnd != null) 1 else 0
    // The clip under the finger while it is dragged (drawn instead of the kit's).
    var live by remember { mutableStateOf<Pair<String, Timing>?>(null) }
    var liveTrim by remember { mutableStateOf<Trim?>(null) }
    val inserts = clips.filter { it.kind == "insert" }

    // Many rows (several Sisipan gambar) scroll up and down, names and clips together.
    Row(Modifier.fillMaxWidth().heightIn(max = RULER + ROW * 4).verticalScroll(rememberScrollState()).padding(top = 4.dp)) {
        Column(Modifier.width(NAMES)) {
            Spacer(Modifier.height(RULER))
            clips.forEach { clip ->
                val name = when (clip.kind) { "card" -> "Kartu"; "logo" -> "Logo"; else -> if (inserts.size > 1) "Gambar ${inserts.indexOf(clip) + 1}" else "Gambar" }
                RowName(name)
            }
            if (isVideo && rangeEnd != null) RowName("Video")
        }
        BoxWithConstraints(
            Modifier.weight(1f)
                // Two fingers zoom the strip (a step per pinch), before the scroll sees them.
                .pointerInput(Unit) {
                    awaitEachGesture {
                        var scale = 1f
                        do {
                            val event = awaitPointerEvent(PointerEventPass.Initial)
                            if (event.changes.count { it.pressed } >= 2) {
                                scale *= event.calculateZoom()
                                if (scale > 1.35f) { onZoom(1); scale = 1f } else if (scale < 0.74f) { onZoom(-1); scale = 1f }
                                event.changes.forEach { it.consume() }
                            }
                        } while (event.changes.any { it.pressed })
                    }
                },
        ) {
            val pps = TimelineMath.scale(maxWidth.value.toDouble() - 2, source, zoom)
            val inner = max(maxWidth.value.toDouble(), source * pps).dp
            val tolerance = 8 / pps
            fun x(t: Double): Dp = (t * pps).dp
            val toSeconds = { px: Float -> px / density.density / pps }
            val playheadDp = x(time)
            // The playhead stays in view while the video plays.
            LaunchedEffect(playheadDp, playing) {
                if (!playing) return@LaunchedEffect
                val at = with(density) { playheadDp.toPx() }.roundToInt()
                val view = with(density) { maxWidth.toPx() }.roundToInt()
                val margin = with(density) { 24.dp.toPx() }.roundToInt()
                if (at < scroll.value + margin || at > scroll.value + view - margin) scope.launch { scroll.scrollTo(max(0, at - margin)) }
            }
            val asClip = { c: TimelineClipDto -> Clip(c.id, c.start, c.end, c.openEnd) }
            val all = clips.map(asClip)

            Box(Modifier.horizontalScroll(scroll)) {
                Box(Modifier.width(inner).height(RULER + ROW * rows)) {
                    Ruler(source, pps, Modifier.fillMaxWidth().height(RULER).pointerInput(pps) {
                        detectTapGestures { onSeek((it.x / density.density / pps).coerceIn(0.0, source)) }
                    }.pointerInput(pps) {
                        detectHorizontalDragGestures { change, _ -> onSeek((change.position.x / density.density / pps).coerceIn(0.0, source)) }
                    })
                    clips.forEachIndexed { index, clip ->
                        val shown = live?.takeIf { it.first == clip.id }?.second?.let { t -> clip.copy(start = t.start, end = t.duration?.let { min(length, t.start + it) } ?: length) } ?: clip
                        val top = RULER + ROW * index
                        // Empty parts of a row scrub, as the ruler does.
                        Box(Modifier.offset(y = top).fillMaxWidth().height(ROW).pointerInput(pps) {
                            detectTapGestures { onSelect(null); onSeek((it.x / density.density / pps).coerceIn(0.0, source)) }
                        })
                        ClipBox(
                            clip = shown, left = x(shown.start), width = max(18.0, (shown.end - shown.start) * pps).dp, top = top,
                            selected = selected == clip.id,
                            onTap = { onSelect(clip.id) },
                            onDrag = { mode, dxPx ->
                                val dt = toSeconds(dxPx)
                                val snaps = TimelineMath.snapCandidates(all, clip.id, length, pps, listOf(keptStart, time))
                                val base = asClip(clip)
                                live = clip.id to when (mode) {
                                    DragMode.Move -> TimelineMath.move(base, dt, length, snaps, tolerance, keptStart)
                                    DragMode.Start -> TimelineMath.trimStart(base, dt, length, snaps, tolerance, keptStart)
                                    DragMode.End -> TimelineMath.trimEnd(base, dt, length, snaps, tolerance)
                                }
                            },
                            onDragEnd = { live?.let { (id, timing) -> onTiming(id, timing) }; live = null },
                        )
                    }
                    if (isVideo && rangeStart != null && rangeEnd != null) {
                        val top = RULER + ROW * clips.size
                        val kept = liveTrim?.let { it.start to (it.end ?: source) } ?: (rangeStart to rangeEnd)
                        VideoRow(
                            top = top, width = inner, keptLeft = x(kept.first), keptWidth = max(18.0, (kept.second - kept.first) * pps).dp,
                            keptLength = kept.second - kept.first, wave = wave, frames = frames, source = source, pps = pps,
                            selected = selected == VIDEO, live = liveTrim != null,
                            onTap = { onSelect(VIDEO) },
                            onEdge = { start, dxPx ->
                                val snaps = TimelineMath.snapCandidates(all, "", source, pps, listOf(time))
                                liveTrim = TimelineMath.trimVideo(rangeStart, rangeEnd, start, toSeconds(dxPx), source, snaps, tolerance)
                            },
                            onEdgeEnd = { liveTrim?.let(onTrim); liveTrim = null },
                        )
                        // The cut parts, dimmed over every row (the ruler stays readable).
                        val dim = NgomtenTheme.colors.mutedForeground.copy(alpha = 0.22f)
                        if (kept.first > 0) Box(Modifier.offset(y = RULER).width(x(kept.first)).height(ROW * rows).background(dim))
                        if (kept.second < source) Box(Modifier.offset(x = x(kept.second), y = RULER).width(inner - x(kept.second)).height(ROW * rows).background(dim))
                    }
                    // The playhead.
                    val ink = MaterialTheme.colorScheme.primary
                    Canvas(Modifier.offset(x = playheadDp - 6.dp).width(12.dp).height(RULER + ROW * rows)) {
                        drawRect(ink, topLeft = Offset(size.width / 2 - 1.dp.toPx(), 0f), size = androidx.compose.ui.geometry.Size(2.dp.toPx(), size.height))
                        drawRect(ink, topLeft = Offset(0f, 0f), size = androidx.compose.ui.geometry.Size(size.width, 8.dp.toPx()))
                    }
                }
            }
        }
    }
}

@Composable
private fun RowName(text: String) {
    Box(Modifier.height(ROW).fillMaxWidth().padding(start = 12.dp), contentAlignment = Alignment.CenterStart) {
        Text(text, style = MaterialTheme.typography.labelMedium, color = NgomtenTheme.colors.mutedForeground, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun Ruler(source: Double, pps: Double, modifier: Modifier) {
    val step = TimelineMath.tickStep(pps)
    val line = NgomtenTheme.colors.border
    Box(modifier.background(MaterialTheme.colorScheme.surfaceContainer)) {
        var t = 0.0
        while (t <= source + 1e-9) {
            Row(Modifier.offset(x = (t * pps).dp).fillMaxHeight(), verticalAlignment = Alignment.Bottom) {
                Box(Modifier.width(1.dp).height(8.dp).background(line))
                Text(tick(t), style = MaterialTheme.typography.labelSmall, color = NgomtenTheme.colors.mutedForeground, modifier = Modifier.padding(start = 3.dp, bottom = 2.dp))
            }
            t = TimelineMath.round1(t + step)
        }
    }
}

/** "2", "2,5", "1:05" for a tick, as on the web. */
private fun tick(seconds: Double): String = when {
    seconds >= 60 -> TimelineMath.clock(seconds)
    seconds == Math.floor(seconds) -> seconds.toInt().toString()
    else -> seconds.toString().replace('.', ',')
}

private enum class DragMode { Move, Start, End }

@Composable
private fun ClipBox(
    clip: TimelineClipDto, left: Dp, width: Dp, top: Dp, selected: Boolean,
    onTap: () -> Unit, onDrag: (DragMode, Float) -> Unit, onDragEnd: () -> Unit,
) {
    val ink = MaterialTheme.colorScheme.onSurface
    val (bg, fg) = when (clip.kind) {
        "card" -> ink to MaterialTheme.colorScheme.surface
        "logo" -> ink.copy(alpha = 0.10f) to ink
        else -> MaterialTheme.colorScheme.surfaceContainerHigh to ink
    }
    val name = when (clip.kind) { "card" -> "Kartu"; "logo" -> "Logo"; else -> "Sisipan ${clip.label}" }
    val shape = RoundedCornerShape(8.dp)
    Box(
        Modifier.offset(x = left, y = top + 4.dp).width(width).height(ROW - 8.dp)
            .clip(shape).background(bg)
            .then(if (selected) Modifier.border(2.dp, ink, shape) else Modifier.border(1.dp, ink.copy(alpha = 0.25f), shape))
            .semantics { contentDescription = "$name, ${TimelineMath.clock(clip.start, true)} sampai ${if (clip.openEnd) "akhir video" else TimelineMath.clock(clip.end, true)}" }
            .pointerInput(clip.id) { detectTapGestures { onTap() } }
            .dragging(clip.id, DragMode.Move, onDrag, onDragEnd),
    ) {
        Text(
            clip.label, style = MaterialTheme.typography.labelMedium, color = fg, maxLines = 1, overflow = TextOverflow.Ellipsis,
            modifier = Modifier.align(Alignment.CenterStart).padding(horizontal = HANDLE),
        )
        Handle(Modifier.align(Alignment.CenterStart).dragging(clip.id, DragMode.Start, onDrag, onDragEnd), fg)
        Handle(Modifier.align(Alignment.CenterEnd).dragging(clip.id, DragMode.End, onDrag, onDragEnd), fg, dashed = clip.openEnd)
    }
}

/** A drag that reports the distance (px) from where it started, then its end. */
private fun Modifier.dragging(key: Any, mode: DragMode, onDrag: (DragMode, Float) -> Unit, onEnd: () -> Unit): Modifier = pointerInput(key, mode) {
    var total = 0f
    detectDragGestures(
        onDragStart = { total = 0f },
        onDrag = { change, amount -> change.consume(); total += amount.x; onDrag(mode, total) },
        onDragEnd = onEnd,
        onDragCancel = onEnd,
    )
}

@Composable
private fun Handle(modifier: Modifier, color: Color, dashed: Boolean = false) {
    Box(modifier.width(HANDLE).fillMaxHeight(), contentAlignment = Alignment.Center) {
        Box(Modifier.width(if (dashed) 2.dp else 3.dp).height(if (dashed) 10.dp else 16.dp).clip(RoundedCornerShape(2.dp)).background(color.copy(alpha = 0.55f)))
    }
}

@Composable
private fun VideoRow(
    top: Dp, width: Dp, keptLeft: Dp, keptWidth: Dp, keptLength: Double,
    wave: WaveformDto?, frames: List<ImageBitmap>, source: Double, pps: Double,
    selected: Boolean, live: Boolean,
    onTap: () -> Unit, onEdge: (start: Boolean, dxPx: Float) -> Unit, onEdgeEnd: () -> Unit,
) {
    val ink = MaterialTheme.colorScheme.onSurface
    Box(Modifier.offset(y = top).width(width).height(ROW)) {
        // Stills along the whole video, then the wave over them.
        if (frames.isNotEmpty()) {
            Row(Modifier.width((source * pps).dp).height(ROW).padding(vertical = 4.dp).clip(RoundedCornerShape(6.dp))) {
                frames.forEach { frame -> Image(frame, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.weight(1f).fillMaxHeight()) }
            }
        }
        val peaks = wave?.peaks.orEmpty()
        if (peaks.isNotEmpty()) {
            val waveColor = if (frames.isNotEmpty()) Color.White.copy(alpha = 0.85f) else ink.copy(alpha = 0.55f)
            Canvas(Modifier.width((source * pps).dp).height(ROW)) {
                val columns = size.width.toInt().coerceAtLeast(1)
                val perColumn = (source / columns) / wave!!.step
                val mid = size.height / 2
                for (column in 0 until columns step 2) {
                    val from = (column * perColumn).toInt()
                    val to = max(from + 1, ((column + 2) * perColumn).toInt())
                    var loudest = 0.0
                    for (i in from until min(to, peaks.size)) if (peaks[i] > loudest) loudest = peaks[i]
                    val h = max(0.5f, (loudest * mid * 0.8).toFloat())
                    drawLine(waveColor, Offset(column + 0.5f, mid - h), Offset(column + 0.5f, mid + h), strokeWidth = 1.2f)
                }
            }
        }
        val shape = RoundedCornerShape(8.dp)
        Box(
            Modifier.offset(x = keptLeft, y = 4.dp).width(keptWidth).height(ROW - 8.dp)
                .clip(shape).background(MaterialTheme.colorScheme.primary.copy(alpha = if (live) 0.14f else 0.08f))
                .border(if (selected) 2.dp else 1.5.dp, if (selected) ink else MaterialTheme.colorScheme.primary.copy(alpha = 0.6f), shape)
                .semantics { contentDescription = "Video yang dipakai, ${TimelineMath.clock(keptLength, true)}" }
                .pointerInput(Unit) { detectTapGestures { onTap() } },
        ) {
            VideoEdge(Modifier.align(Alignment.CenterStart), onDrag = { onEdge(true, it) }, onEnd = onEdgeEnd)
            VideoEdge(Modifier.align(Alignment.CenterEnd), onDrag = { onEdge(false, it) }, onEnd = onEdgeEnd)
        }
    }
}

@Composable
private fun VideoEdge(modifier: Modifier, onDrag: (Float) -> Unit, onEnd: () -> Unit) {
    val ink = MaterialTheme.colorScheme.primary
    Box(
        modifier.width(HANDLE + 4.dp).fillMaxHeight().background(ink.copy(alpha = 0.85f)).pointerInput(Unit) {
            var total = 0f
            detectDragGestures(
                onDragStart = { total = 0f },
                onDrag = { change, amount -> change.consume(); total += amount.x; onDrag(total) },
                onDragEnd = onEnd, onDragCancel = onEnd,
            )
        },
        contentAlignment = Alignment.Center,
    ) {
        Box(Modifier.width(3.dp).height(16.dp).clip(RoundedCornerShape(2.dp)).background(MaterialTheme.colorScheme.onPrimary))
    }
}

/** What the selected clip can do at the playhead (exact, where a finger is not). */
@Composable
private fun SelectionBar(
    clip: TimelineClipDto?, videoSelected: Boolean, rangeStart: Double, rangeEnd: Double, source: Double,
    length: Double, keptStart: Double, time: Double,
    onTiming: (String, Timing) -> Unit, onTrim: (Trim) -> Unit,
) {
    if (clip == null && !videoSelected) {
        Text(
            "Ketuk klip untuk memilih. Geser badannya untuk memindah, tepinya untuk mengubah durasi.",
            style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground,
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
        )
        return
    }
    Column(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            val name = when { videoSelected -> "Video"; clip!!.kind == "card" -> "Kartu"; clip.kind == "logo" -> "Logo"; else -> clip.label }
            val from = if (videoSelected) rangeStart else clip!!.start
            val until = if (videoSelected) (if (rangeEnd >= source - 1e-9) "akhir" else TimelineMath.clock(rangeEnd, true)) else if (clip!!.openEnd) "akhir video" else TimelineMath.clock(clip.end, true)
            Text(name, style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text("${TimelineMath.clock(from, true)} – $until", style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            val mod = Modifier.weight(1f).heightIn(min = 48.dp)
            if (videoSelected) {
                val t = TimelineMath.round1(time)
                OutlinedButton(onClick = { onTrim(TimelineMath.trimVideo(rangeStart, rangeEnd, true, t - rangeStart, source)) }, modifier = mod) { Text("Mulai di sini", maxLines = 1) }
                OutlinedButton(onClick = { onTrim(TimelineMath.trimVideo(rangeStart, rangeEnd, false, t - rangeEnd, source)) }, modifier = mod) { Text("Akhir di sini", maxLines = 1) }
                OutlinedButton(onClick = { onTrim(Trim(0.0, null)) }, modifier = mod, enabled = rangeStart > 0 || rangeEnd < source - 1e-9) { Text("Pakai semua", maxLines = 1) }
            } else {
                val base = Clip(clip!!.id, clip.start, clip.end, clip.openEnd)
                OutlinedButton(onClick = { onTiming(clip.id, TimelineMath.startAt(base, time, length, keptStart)) }, modifier = mod) { Text("Mulai di sini", maxLines = 1) }
                OutlinedButton(onClick = { onTiming(clip.id, TimelineMath.endAt(base, time, length)) }, modifier = mod, enabled = time > clip.start) { Text("Akhir di sini", maxLines = 1) }
                OutlinedButton(onClick = { onTiming(clip.id, Timing(clip.start, null)) }, modifier = mod, enabled = !clip.openEnd) { Text("Sampai akhir", maxLines = 1) }
            }
        }
    }
}
