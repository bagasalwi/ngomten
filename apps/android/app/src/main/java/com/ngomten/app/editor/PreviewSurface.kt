package com.ngomten.app.editor

import android.annotation.SuppressLint
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.float
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.json.JSONObject

/** The app's play button and scrubber, sent to the kit's video. */
class PreviewController {
    internal var webView: WebView? = null
    fun play(on: Boolean) { webView?.evaluateJavascript("NgomtenPreview.play($on)", null) }
    fun seek(seconds: Double) { webView?.evaluateJavascript("NgomtenPreview.seek($seconds)", null) }
    /** Move a part while it is dragged (design pixels), without drawing the design again. */
    fun nudge(selector: String, dx: Float, dy: Float) { webView?.evaluateJavascript("NgomtenPreview.nudge(${JSONObject.quote(selector)}, $dx, $dy)", null) }
    /** The config values a finished drag saves, worked out by the kit within the template's limits (JSON object, or null). */
    fun dragPatch(payload: String, task: String, dx: Float, dy: Float, result: (String?) -> Unit) =
        call("NgomtenPreview.dragPatch($payload, ${JSONObject.quote(task)}, $dx, $dy)", result)
    /** The design's timeline over a [source]-second video (TimelineDto as JSON, or null). */
    fun timeline(payload: String, source: Double, result: (String?) -> Unit) = call("NgomtenPreview.timeline($payload, $source)", result)
    /** The config values a clip's new timing writes (JSON object, or null); a null duration runs to the video's end. */
    fun timingPatch(payload: String, clipId: String, start: Double, duration: Double?, result: (String?) -> Unit) =
        call("NgomtenPreview.timingPatch($payload, ${JSONObject.quote(clipId)}, $start, ${duration ?: "null"})", result)

    /** Runs a kit function that returns a string; evaluateJavascript hands it back JSON-encoded ("\"{…}\""). */
    private fun call(script: String, result: (String?) -> Unit) {
        val view = webView ?: return result(null)
        view.evaluateJavascript("(function(){ try { return $script; } catch (e) { return null; } })()") { raw ->
            result(runCatching { org.json.JSONTokener(raw).nextValue() as? String }.getOrNull())
        }
    }
}

/**
 * The design drawn by the server's preview kit (the same code that renders the post) in a WebView
 * with no UI of its own: nothing on it is touched directly. Taps and the selection frame are
 * native, on top, from the part boxes the kit reports.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun PreviewSurface(
    server: String,
    kitUrl: String,
    payload: String,
    selected: String?,
    stageColor: Color,
    onLayout: (PreviewLayout) -> Unit,
    onTap: (String?) -> Unit,
    onError: (String) -> Unit,
    modifier: Modifier = Modifier,
    controller: PreviewController? = null,
    onTime: (current: Double, duration: Double, playing: Boolean) -> Unit = { _, _, _ -> },
    /** Parts that move under a finger (their drag rules), and what a finished drag moved, in design pixels. */
    draggable: Set<String> = emptySet(),
    onDragMove: (task: String, dx: Float, dy: Float) -> Unit = { _, _, _ -> },
    onDragEnd: (task: String, dx: Float, dy: Float) -> Unit = { _, _, _ -> },
) {
    val latestOnTime by rememberUpdatedState(onTime)
    var webView by remember { mutableStateOf<WebView?>(null) }
    var ready by remember { mutableStateOf(false) }
    var layout by remember { mutableStateOf<PreviewLayout?>(null) }
    val latestOnLayout by rememberUpdatedState(onLayout)
    val latestOnError by rememberUpdatedState(onError)
    val main = remember { Handler(Looper.getMainLooper()) }
    val density = LocalDensity.current
    val bridge = remember {
        object {
            @JavascriptInterface
            fun onParts(json: String) {
                val parsed = parseLayout(json) ?: return
                main.post { layout = parsed; latestOnLayout(parsed) }
            }

            @JavascriptInterface
            fun onError(message: String) { main.post { latestOnError(message) } }

            @JavascriptInterface
            fun onTime(current: Double, duration: Double, playing: Boolean) { main.post { latestOnTime(current, duration, playing) } }
        }
    }

    // Every change of the design: the kit draws it again (the video element stays).
    LaunchedEffect(payload, ready) {
        if (ready) webView?.evaluateJavascript("NgomtenPreview.show(${JSONObject.quote(payload)})", null)
    }
    DisposableEffect(Unit) { onDispose { webView?.destroy() } }

    Box(modifier) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { context ->
                WebView(context).apply {
                    settings.javaScriptEnabled = true
                    settings.mediaPlaybackRequiresUserGesture = false
                    settings.allowFileAccess = false
                    setBackgroundColor(android.graphics.Color.TRANSPARENT)
                    addJavascriptInterface(bridge, "NgomtenApp")
                    webViewClient = object : WebViewClient() {
                        override fun onPageFinished(view: WebView, url: String?) { ready = true }
                    }
                    val stage = String.format("#%06X", 0xFFFFFF and stageColor.toArgb())
                    val html = """<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
                        <style>html,body{margin:0;height:100%;overflow:hidden;background:$stage}</style></head>
                        <body><div id="stage"></div><script src="$kitUrl"></script></body></html>"""
                    // The server's address as the base: its fonts, logos and media load as on the web.
                    loadDataWithBaseURL("$server/", html, "text/html", "utf-8", null)
                    webView = this
                    controller?.webView = this
                }
            },
        )
        // Native layer: the selection frame, and taps turned into the part under the finger.
        Canvas(
            Modifier.fillMaxSize().pointerInput(layout) {
                detectTapGestures { offset ->
                    val l = layout ?: return@detectTapGestures onTap(null)
                    onTap(partAt(l, offset.x / density.density, offset.y / density.density)?.task)
                }
            }.pointerInput(layout, draggable, selected) {
                // Drag: the selected part when the finger starts on it, else the smallest draggable part there.
                var task: String? = null
                var dx = 0f
                var dy = 0f
                detectDragGestures(
                    onDragStart = { start ->
                        val l = layout
                        task = null; dx = 0f; dy = 0f
                        if (l != null) {
                            val x = start.x / density.density
                            val y = start.y / density.density
                            val onSelected = l.parts.firstOrNull { it.task == selected && it.task in draggable && contains(l, it, x, y) }
                            task = (onSelected ?: partAt(l, x, y, draggable))?.task
                            task?.let { if (it != selected) onTap(it) }
                        }
                    },
                    onDrag = { change, amount ->
                        val l = layout
                        val t = task
                        if (l != null && t != null) {
                            change.consume()
                            dx += amount.x / density.density / l.scale
                            dy += amount.y / density.density / l.scale
                            onDragMove(t, dx, dy)
                        }
                    },
                    onDragEnd = { task?.let { onDragEnd(it, dx, dy) }; task = null },
                    onDragCancel = { task?.let { onDragEnd(it, 0f, 0f) }; task = null },
                )
            },
        ) {
            val l = layout ?: return@Canvas
            val part = l.parts.firstOrNull { it.task == selected } ?: return@Canvas
            val px = density.density
            val pad = 6.dp.toPx()
            drawRoundRect(
                color = Color(0xFF1A1A1A),
                topLeft = Offset((l.left + part.x * l.scale) * px - pad, (l.top + part.y * l.scale) * px - pad),
                size = Size(part.w * l.scale * px + pad * 2, part.h * l.scale * px + pad * 2),
                cornerRadius = CornerRadius(4.dp.toPx()),
                style = Stroke(width = 2.dp.toPx()),
            )
        }
    }
}

private fun contains(l: PreviewLayout, p: PreviewPart, xDp: Float, yDp: Float): Boolean {
    val x = (xDp - l.left) / l.scale
    val y = (yDp - l.top) / l.scale
    return x >= p.x - 12 && x <= p.x + p.w + 12 && y >= p.y - 12 && y <= p.y + p.h + 12
}

/** The smallest part under a point (dp in the preview), optionally only among [among]. */
private fun partAt(l: PreviewLayout, xDp: Float, yDp: Float, among: Set<String>? = null): PreviewPart? =
    l.parts.filter { (among == null || it.task in among) && contains(l, it, xDp, yDp) }.minByOrNull { it.w * it.h }

private val json = Json { ignoreUnknownKeys = true }

/** `{ frame: { left, top, scale, width, height }, parts: [{ task, x, y, w, h }] }` from the kit. */
internal fun parseLayout(text: String): PreviewLayout? = runCatching {
    val root = json.parseToJsonElement(text).jsonObject
    val frame = root["frame"]!!.jsonObject
    PreviewLayout(
        left = frame["left"]!!.jsonPrimitive.float,
        top = frame["top"]!!.jsonPrimitive.float,
        scale = frame["scale"]!!.jsonPrimitive.float,
        width = frame["width"]!!.jsonPrimitive.int,
        height = frame["height"]!!.jsonPrimitive.int,
        parts = root["parts"]!!.jsonArray.map {
            val o = it.jsonObject
            PreviewPart(o["task"]!!.jsonPrimitive.content, o["x"]!!.jsonPrimitive.int, o["y"]!!.jsonPrimitive.int, o["w"]!!.jsonPrimitive.int, o["h"]!!.jsonPrimitive.int)
        },
    )
}.getOrNull()
