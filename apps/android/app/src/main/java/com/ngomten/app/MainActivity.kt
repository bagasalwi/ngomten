package com.ngomten.app

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import com.ngomten.app.ui.NgomtenRoot
import kotlinx.coroutines.flow.MutableStateFlow

class MainActivity : ComponentActivity() {
    /** A link shared to Ngomten ("Bagikan → Ngomten"), waiting to open Buat konten. */
    private val sharedLink = MutableStateFlow<String?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        if (savedInstanceState == null) readShare(intent)
        val session = (application as NgomtenApp).session
        setContent {
            NgomtenRoot(session = session, sharedLink = sharedLink, onSharedLinkUsed = { sharedLink.value = null })
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        readShare(intent)
    }

    private fun readShare(intent: Intent?) {
        if (intent?.action != Intent.ACTION_SEND) return
        val text = intent.getStringExtra(Intent.EXTRA_TEXT) ?: return
        sharedLink.value = firstLink(text) ?: text.trim()
    }
}

/** Apps share "Lihat post ini https://…" or just the link: take the first http(s) link. */
fun firstLink(text: String): String? = Regex("""https?://\S+""").find(text)?.value?.trimEnd('.', ',', ')', '"', '\'')
