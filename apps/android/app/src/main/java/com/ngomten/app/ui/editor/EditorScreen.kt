package com.ngomten.app.ui.editor

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.webkit.CookieManager
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import com.ngomten.app.BuildConfig
import com.ngomten.app.download.Downloads
import com.ngomten.app.ui.LocalSession
import com.ngomten.app.ui.components.MessageBox
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

/**
 * The web editor (/content/<id>) inside the app, signed in with the app's session: every template
 * and tool of the web, its preview the same as the render. Leaving the content (the editor's back
 * arrow, another page) closes it; downloads go to the gallery through the app's download job.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun EditorScreen(contentId: String, outputId: String?, onClose: () -> Unit) {
    val session = LocalSession.current
    val context = LocalContext.current
    var server by remember { mutableStateOf<String?>(null) }
    var progress by remember { mutableStateOf(0) }
    var failed by remember { mutableStateOf<String?>(null) }
    var webView by remember { mutableStateOf<WebView?>(null) }
    var fileCallback by remember { mutableStateOf<ValueCallback<Array<Uri>>?>(null) }

    // The session cookies into the WebView's own cookie store, then the editor's address.
    LaunchedEffect(Unit) {
        val base = session.server()
        val manager = CookieManager.getInstance()
        manager.setAcceptCookie(true)
        // setCookie is asynchronous: wait for each before the page asks for them.
        session.cookieLines().forEach { line -> suspendCancellableCoroutine { done -> manager.setCookie(base, line) { done.resume(Unit) } } }
        manager.flush()
        server = base
    }

    val chooser = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val data = result.data
        val uris: Array<Uri>? = if (result.resultCode != Activity.RESULT_OK) null else {
            val clip = data?.clipData
            if (clip != null && clip.itemCount > 0) Array(clip.itemCount) { clip.getItemAt(it).uri }
            else WebChromeClient.FileChooserParams.parseResult(result.resultCode, data)
        }
        fileCallback?.onReceiveValue(uris)
        fileCallback = null
    }

    BackHandler {
        val view = webView
        if (view != null && view.canGoBack()) view.goBack() else onClose()
    }

    DisposableEffect(Unit) { onDispose { webView?.destroy() } }

    val base = server ?: return
    if (failed != null) {
        MessageBox("Editor tidak bisa dibuka", failed, "Tutup", onClose)
        return
    }
    val contentPath = "/content/$contentId"
    val start = base + contentPath + (outputId?.let { "?output=$it" } ?: "")

    Box(Modifier.fillMaxSize().safeDrawingPadding()) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { ctx ->
                WebView(ctx).apply {
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.mediaPlaybackRequiresUserGesture = false
                    settings.allowFileAccess = false
                    settings.allowContentAccess = true
                    // Lets the web know it runs in the app (for later app-only touches).
                    settings.userAgentString = settings.userAgentString + " NgomtenAndroid/" + BuildConfig.VERSION_NAME
                    webViewClient = object : WebViewClient() {
                        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                            val url = request.url
                            // Other sites (a source post, a help link): the browser.
                            if (!url.toString().startsWith(base)) {
                                runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, url)) }
                                return true
                            }
                            return false
                        }

                        // Also catches the editor's own (client-side) navigation, e.g. its back arrow to /content.
                        override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
                            val path = Uri.parse(url).path.orEmpty()
                            if (url.startsWith(base) && !path.startsWith(contentPath)) {
                                view.stopLoading()
                                if (path.startsWith("/login")) Toast.makeText(context, "Sesi berakhir. Masuk lagi di aplikasi.", Toast.LENGTH_LONG).show()
                                onClose()
                            }
                        }

                        override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) { progress = 1 }

                        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: android.webkit.WebResourceError) {
                            if (request.isForMainFrame) failed = "Periksa koneksi, lalu buka lagi. (${error.description})"
                        }
                    }
                    webChromeClient = object : WebChromeClient() {
                        override fun onProgressChanged(view: WebView, newProgress: Int) { progress = newProgress }

                        override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                            fileCallback?.onReceiveValue(null)
                            fileCallback = callback
                            val intent = params.createIntent().apply {
                                if (params.mode == FileChooserParams.MODE_OPEN_MULTIPLE) putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                            }
                            return runCatching { chooser.launch(intent) }.isSuccess.also { if (!it) fileCallback = null }
                        }
                    }
                    setDownloadListener { url, _, disposition, mimeType, _ ->
                        when {
                            url.startsWith(base) -> {
                                Downloads.saveUrl(context, url, URLUtil.guessFileName(url, disposition, mimeType))
                                Toast.makeText(context, "Menyimpan ke galeri…", Toast.LENGTH_SHORT).show()
                            }
                            else -> Toast.makeText(context, "File ini tidak bisa diunduh di aplikasi. Pakai Simpan ke galeri di halaman konten.", Toast.LENGTH_LONG).show()
                        }
                    }
                    loadUrl(start)
                    webView = this
                }
            },
        )
        if (progress in 1..99) LinearProgressIndicator(
            progress = { progress / 100f },
            modifier = Modifier.fillMaxWidth().align(Alignment.TopCenter),
            color = MaterialTheme.colorScheme.primary,
        )
    }
}
