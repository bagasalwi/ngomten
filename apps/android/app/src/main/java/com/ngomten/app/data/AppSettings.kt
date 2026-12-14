package com.ngomten.app.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.appSettings by preferencesDataStore(name = "app_settings")

/** Tampilan: follow the phone, or always light / dark. */
enum class ThemeChoice(val id: String, val label: String) {
    System("system", "Ikuti sistem"), Light("light", "Terang"), Dark("dark", "Gelap");

    companion object {
        fun of(id: String?) = entries.firstOrNull { it.id == id } ?: System
    }
}

/** The app's own settings on this phone (Pengaturan aplikasi). */
class AppSettings(private val context: Context) {
    private val themeKey = stringPreferencesKey("theme")

    val theme: Flow<ThemeChoice> = context.appSettings.data.map { ThemeChoice.of(it[themeKey]) }

    suspend fun setTheme(choice: ThemeChoice) {
        context.appSettings.edit { it[themeKey] = choice.id }
    }
}
