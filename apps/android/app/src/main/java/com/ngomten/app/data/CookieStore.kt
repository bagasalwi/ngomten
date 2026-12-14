package com.ngomten.app.data

import android.content.Context
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl

/**
 * Keeps the server's cookies (session, active workspace, device) across app restarts, in the app's
 * private storage. The session itself lasts as long as the server says (7 days).
 */
class PersistentCookieJar(context: Context) : CookieJar {
    private val prefs = context.getSharedPreferences("cookies", Context.MODE_PRIVATE)
    private val json = Json { ignoreUnknownKeys = true }
    private val cookies = mutableMapOf<String, Cookie>()

    init {
        prefs.all.values.filterIsInstance<String>().forEach { raw ->
            runCatching { json.decodeFromString<StoredCookie>(raw).toCookie() }.getOrNull()
                ?.takeIf { it.expiresAt > System.currentTimeMillis() }
                ?.let { cookies[key(it)] = it }
        }
    }

    @Synchronized
    override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
        val editor = prefs.edit()
        for (cookie in cookies) {
            val key = key(cookie)
            if (cookie.expiresAt <= System.currentTimeMillis()) {
                this.cookies.remove(key)
                editor.remove(key)
            } else {
                this.cookies[key] = cookie
                if (cookie.persistent) editor.putString(key, json.encodeToString(StoredCookie.from(cookie)))
            }
        }
        editor.apply()
    }

    @Synchronized
    override fun loadForRequest(url: HttpUrl): List<Cookie> {
        val now = System.currentTimeMillis()
        cookies.values.removeAll { it.expiresAt <= now }
        return cookies.values.filter { it.matches(url) }
    }

    /** The cookies this server would get, as Set-Cookie lines for the in-app editor's WebView. */
    @Synchronized
    fun setCookieLines(url: HttpUrl): List<String> = loadForRequest(url).map { cookie ->
        buildString {
            append("${cookie.name}=${cookie.value}; Path=${cookie.path}")
            if (cookie.persistent) append("; Max-Age=${((cookie.expiresAt - System.currentTimeMillis()) / 1000).coerceAtLeast(0)}")
            if (cookie.secure) append("; Secure")
            if (cookie.httpOnly) append("; HttpOnly")
        }
    }

    @Synchronized
    fun hasSession(host: String): Boolean = cookies.values.any { it.name == SESSION_COOKIE && it.domain == host }

    @Synchronized
    fun clear() {
        cookies.clear()
        prefs.edit().clear().apply()
    }

    private fun key(cookie: Cookie) = "${cookie.domain}|${cookie.path}|${cookie.name}"

    @Serializable
    private data class StoredCookie(
        val name: String, val value: String, val domain: String, val path: String,
        val expiresAt: Long, val secure: Boolean, val httpOnly: Boolean, val hostOnly: Boolean,
    ) {
        fun toCookie(): Cookie = Cookie.Builder().name(name).value(value).path(path).expiresAt(expiresAt)
            .apply { if (hostOnly) hostOnlyDomain(domain) else domain(domain) }
            .apply { if (secure) secure() }
            .apply { if (httpOnly) httpOnly() }
            .build()

        companion object {
            fun from(c: Cookie) = StoredCookie(c.name, c.value, c.domain, c.path, c.expiresAt, c.secure, c.httpOnly, c.hostOnly)
        }
    }

    companion object {
        const val SESSION_COOKIE = "ngomten_session"
    }
}
