package com.ngomten.app.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.ngomten.app.BuildConfig
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map

private val Context.settings by preferencesDataStore(name = "settings")

/** Which Ngomten server this app talks to (any self-hosted install; the default is the main one). */
class ServerStore(private val context: Context) {
    private val key = stringPreferencesKey("server")

    val server: Flow<String> = context.settings.data.map { it[key] ?: BuildConfig.DEFAULT_SERVER }

    suspend fun current(): String = server.first()

    suspend fun set(value: String) {
        context.settings.edit { it[key] = normalizeServer(value) }
    }
}

/** "mokusocial.mokultur.com/" → "https://mokusocial.mokultur.com" (no trailing slash, https unless given). */
fun normalizeServer(input: String): String {
    val trimmed = input.trim().trimEnd('/')
    return if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) trimmed else "https://$trimmed"
}
