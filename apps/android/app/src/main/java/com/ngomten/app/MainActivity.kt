package com.ngomten.app

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.core.content.IntentCompat
import com.ngomten.app.ui.Incoming
import com.ngomten.app.ui.NgomtenRoot
import kotlinx.coroutines.flow.MutableStateFlow

class MainActivity : ComponentActivity() {
    /** Something shared to Ngomten or a notification tapped, waiting for its screen. */
    private val incoming = MutableStateFlow<Incoming?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        if (savedInstanceState == null) read(intent)
        val session = (application as NgomtenApp).session
        setContent {
            NgomtenRoot(session = session, settings = (application as NgomtenApp).settings, incoming = incoming, onIncomingUsed = { incoming.value = null })
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        read(intent)
    }

    private fun read(intent: Intent?) {
        intent ?: return
        intent.getStringExtra(EXTRA_OPEN_CONTENT)?.let { incoming.value = Incoming.OpenContent(it); return }
        if (intent.getBooleanExtra(EXTRA_OPEN_NOT_DOWNLOADED, false)) { incoming.value = Incoming.OpenNotDownloaded; return }
        appLink(intent.data)?.let { incoming.value = it; return }
        when (intent.action) {
            Intent.ACTION_SEND -> {
                val stream = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java)
                if (stream != null) incoming.value = Incoming.Files(listOf(stream))
                else intent.getStringExtra(Intent.EXTRA_TEXT)?.let { incoming.value = Incoming.Link(firstLink(it) ?: it.trim()) }
            }
            Intent.ACTION_SEND_MULTIPLE -> {
                val streams = IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
                if (streams.isNotEmpty()) incoming.value = Incoming.Files(streams)
            }
        }
    }

    companion object {
        /** A content id: open its Detail konten (from the "Konten dibuat" notification). */
        const val EXTRA_OPEN_CONTENT = "com.ngomten.app.OPEN_CONTENT"
        /** Konten with Belum diunduh (from "N render selesai"). */
        const val EXTRA_OPEN_NOT_DOWNLOADED = "com.ngomten.app.OPEN_NOT_DOWNLOADED"
    }
}

/** ngomten://masuk?server=https://…&code=… → the server (http/https only) and the one-time code. */
fun appLink(uri: Uri?): Incoming.AppLink? {
    if (uri == null || uri.scheme != "ngomten" || uri.host != "masuk") return null
    val server = uri.getQueryParameter("server")?.trim()?.trimEnd('/') ?: return null
    val code = uri.getQueryParameter("code")?.trim() ?: return null
    if (!server.startsWith("https://") && !server.startsWith("http://")) return null
    return Incoming.AppLink(server, code)
}

/** Apps share "Lihat post ini https://…" or just the link: take the first http(s) link. */
fun firstLink(text: String): String? = Regex("""https?://\S+""").find(text)?.value?.trimEnd('.', ',', ')', '"', '\'')
