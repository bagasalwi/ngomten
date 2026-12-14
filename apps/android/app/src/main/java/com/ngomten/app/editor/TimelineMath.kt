package com.ngomten.app.editor

import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToLong

/**
 * The timeline's maths, as the web editor's (apps/web/src/lib/reels-timeline.ts): a clip moved or
 * trimmed by a drag, snapping to whole seconds, the other clips' edges, the kept part's start and
 * the playhead. Times are seconds rounded to a tenth; a null duration means "sampai akhir video".
 * The config keys a timing writes are worked out by the kit (`timingPatch`), not here.
 */
object TimelineMath {
    /** The shortest clip (seconds). */
    const val MIN_LENGTH = 0.1
    /** The shortest kept part of a video (Potong video). */
    const val TRIM_MIN = 0.5
    /** Pixels (dp) per second: the strip fits the video when it can, else it scrolls. */
    const val SCALE_MIN = 36.0
    const val SCALE_MAX = 140.0
    val ZOOM_STEPS = listOf(0.25, 0.5, 1.0, 2.0, 4.0, 8.0)

    data class Clip(val id: String, val start: Double, val end: Double, val openEnd: Boolean)
    data class Timing(val start: Double, val duration: Double?)
    data class Trim(val start: Double, val end: Double?)

    fun round1(value: Double): Double = (value * 10).roundToLong() / 10.0
    private fun clamp(value: Double, low: Double, high: Double) = max(low, min(high, value))

    /** dp per second for a strip [width] dp wide showing [duration] seconds at [zoom]. */
    fun scale(width: Double, duration: Double, zoom: Double = 1.0): Double {
        if (!(duration > 0) || !(width > 0)) return SCALE_MAX
        val fitted = clamp(width / duration, SCALE_MIN, SCALE_MAX)
        return if (zoom == 1.0) fitted else clamp(fitted * zoom, 2.0, 600.0)
    }

    /** The next zoom step in [direction] (1 in, -1 out), or the same at the ends. */
    fun stepZoom(current: Double, direction: Int): Double {
        val index = ZOOM_STEPS.indexOfFirst { abs(it - current) < 1e-9 }.takeIf { it >= 0 } ?: ZOOM_STEPS.indexOf(1.0)
        return ZOOM_STEPS[(index + direction).coerceIn(0, ZOOM_STEPS.lastIndex)]
    }

    /** The ruler's tick spacing: labels at least 52 dp apart. */
    fun tickStep(dpPerSecond: Double): Double = listOf(0.5, 1.0, 2.0, 5.0, 10.0, 15.0, 30.0, 60.0).firstOrNull { it * dpPerSecond >= 52 } ?: 60.0

    /** "0:07", "1:05"; with tenths as "0:06,4". */
    fun clock(seconds: Double, tenths: Boolean = false): String {
        val total = max(0.0, seconds)
        val m = floor(total / 60).toInt()
        val s = total - m * 60
        return if (tenths) {
            val t = round1(s)
            "$m:" + (if (t < 10) "0" else "") + String.format(java.util.Locale.ROOT, "%.1f", t).replace('.', ',')
        } else "$m:" + floor(s).toInt().toString().padStart(2, '0')
    }

    /** What an edge or a clip snaps to: 0, the end, every second (every 5 when zoomed out), other clips, [extra]. */
    fun snapCandidates(clips: List<Clip>, exceptId: String, duration: Double, dpPerSecond: Double, extra: List<Double> = emptyList()): List<Double> {
        val times = linkedSetOf(0.0, round1(duration))
        extra.forEach { times.add(round1(it)) }
        val every = if (dpPerSecond >= 30) 1 else 5
        var t = every.toDouble()
        while (t < duration) { times.add(t); t += every }
        clips.filter { it.id != exceptId }.forEach { times.add(round1(it.start)); times.add(round1(it.end)) }
        return times.toList()
    }

    /** [time], or the nearest candidate within [tolerance] seconds of it. */
    fun snap(time: Double, candidates: List<Double>, tolerance: Double): Double {
        var best = time
        var distance = tolerance
        for (candidate in candidates) {
            val d = abs(candidate - time)
            if (d <= distance) { best = candidate; distance = d }
        }
        return best
    }

    private fun length(clip: Clip) = max(MIN_LENGTH, clip.end - clip.start)
    private fun timing(start: Double, end: Double, duration: Double) =
        Timing(round1(start), if (end >= duration - 1e-9) null else round1(max(MIN_LENGTH, end - start)))

    /** The clip moved by [dt]: its length kept (an open end stays at the video's end), inside the video, snapped by its nearer edge. */
    fun move(clip: Clip, dt: Double, duration: Double, snaps: List<Double> = emptyList(), tolerance: Double = 0.0, minStart: Double = 0.0): Timing {
        val len = if (clip.openEnd) null else length(clip)
        val maxStart = max(minStart, duration - (len ?: MIN_LENGTH))
        var start = clamp(clip.start + dt, minStart, maxStart)
        if (tolerance > 0 && snaps.isNotEmpty()) {
            val snappedStart = snap(start, snaps, tolerance)
            val end = if (len == null) duration else start + len
            val snappedEnd = snap(end, snaps, tolerance)
            if (snappedStart != start && (snappedEnd == end || abs(snappedStart - start) <= abs(snappedEnd - end))) start = snappedStart
            else if (snappedEnd != end) start = snappedEnd - (len ?: 0.0)
            start = clamp(start, minStart, maxStart)
        }
        return Timing(round1(start), len?.let { round1(it) })
    }

    /** The clip's start dragged by [dt]; its end stays (an open end stays open). */
    fun trimStart(clip: Clip, dt: Double, duration: Double, snaps: List<Double> = emptyList(), tolerance: Double = 0.0, minStart: Double = 0.0): Timing {
        val end = if (clip.openEnd) duration else clip.end
        var start = clamp(clip.start + dt, minStart, end - MIN_LENGTH)
        if (tolerance > 0) start = clamp(snap(start, snaps, tolerance), minStart, end - MIN_LENGTH)
        return if (clip.openEnd) Timing(round1(start), null) else timing(start, end, duration)
    }

    /** The clip's end dragged by [dt]; an end at the video's end means "sampai akhir video". */
    fun trimEnd(clip: Clip, dt: Double, duration: Double, snaps: List<Double> = emptyList(), tolerance: Double = 0.0): Timing {
        var end = clamp(clip.end + dt, clip.start + MIN_LENGTH, duration)
        if (tolerance > 0) end = clamp(snap(end, snaps, tolerance), clip.start + MIN_LENGTH, duration)
        return timing(clip.start, end, duration)
    }

    /** Potong video: the kept part's [start] edge (or its end) dragged by [dt] over a [source]-second video. */
    fun trimVideo(rangeStart: Double, rangeEnd: Double, start: Boolean, dt: Double, source: Double, snaps: List<Double> = emptyList(), tolerance: Double = 0.0): Trim {
        if (start) {
            var s = clamp(rangeStart + dt, 0.0, rangeEnd - TRIM_MIN)
            if (tolerance > 0) s = clamp(snap(s, snaps, tolerance), 0.0, rangeEnd - TRIM_MIN)
            return Trim(round1(s), if (rangeEnd >= source - 1e-9) null else round1(rangeEnd))
        }
        var e = clamp(rangeEnd + dt, rangeStart + TRIM_MIN, source)
        if (tolerance > 0) e = clamp(snap(e, snaps, tolerance), rangeStart + TRIM_MIN, source)
        return Trim(round1(rangeStart), if (e >= source - 1e-9) null else round1(e))
    }

    /** The clip starting at the playhead (its length kept, inside the video). */
    fun startAt(clip: Clip, time: Double, duration: Double, minStart: Double = 0.0): Timing = move(clip, time - clip.start, duration, minStart = minStart)

    /** The clip ending at the playhead (its start kept). */
    fun endAt(clip: Clip, time: Double, duration: Double): Timing = trimEnd(clip, time - clip.end, duration)
}
