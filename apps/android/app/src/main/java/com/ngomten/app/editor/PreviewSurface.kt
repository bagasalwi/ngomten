package com.ngomten.app.editor

import android.annotation.SuppressLint
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.Canvas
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
                    val x = (offset.x / density.density - l.left) / l.scale
                    val y = (offset.y / density.density - l.top) / l.scale
                    val hit = l.parts.filter { x >= it.x - 12 && x <= it.x + it.w + 12 && y >= it.y - 12 && y <= it.y + it.h + 12 }
                        .minByOrNull { it.w * it.h }
                    onTap(hit?.task)
                }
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
