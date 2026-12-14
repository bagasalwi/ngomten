package com.ngomten.app.editor

import android.webkit.CookieManager
import com.ngomten.app.data.Session
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

/** The app's session cookies into the WebView's own store (the editors' WebViews keep their own). */
suspend fun syncWebViewCookies(session: Session) {
    val base = session.server()
    val manager = CookieManager.getInstance()
    manager.setAcceptCookie(true)
    // setCookie is asynchronous: wait for each before the page asks for them.
    session.cookieLines().forEach { line -> suspendCancellableCoroutine { done -> manager.setCookie(base, line) { done.resume(Unit) } } }
    manager.flush()
}
