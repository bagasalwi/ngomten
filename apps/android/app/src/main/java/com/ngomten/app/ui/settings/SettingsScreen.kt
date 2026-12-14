package com.ngomten.app.ui.settings

import android.Manifest
import android.app.DownloadManager
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.webkit.WebStorage
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.RadioButtonDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.ngomten.app.BuildConfig
import com.ngomten.app.NgomtenApp
import com.ngomten.app.data.LatestApkDto
import com.ngomten.app.data.ThemeChoice
import com.ngomten.app.data.apiCall
import com.ngomten.app.notify.RenderAlerts
import com.ngomten.app.ui.LocalSession
import com.ngomten.app.ui.components.PaperCard
import com.ngomten.app.ui.components.SectionTitle
import com.ngomten.app.ui.theme.NgomtenTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

/** Pengaturan aplikasi: this phone's settings (the account's are on the web). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(onBack: () -> Unit) {
    val context = LocalContext.current
    val settings = (context.applicationContext as NgomtenApp).settings
    val session = LocalSession.current
    val scope = rememberCoroutineScope()
    val theme by settings.theme.collectAsState(initial = ThemeChoice.System)
    var server by remember { mutableStateOf("") }
    LaunchedEffect(Unit) { server = session.server() }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Pengaturan aplikasi", style = MaterialTheme.typography.titleLarge) },
                navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "Kembali") } },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background),
            )
        },
        containerColor = MaterialTheme.colorScheme.background,
    ) { padding ->
        Column(
            Modifier.fillMaxSize().padding(padding).verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            PaperCard {
                SectionTitle("Tampilan", Modifier.padding(start = 16.dp, top = 14.dp, bottom = 4.dp))
                Column(Modifier.padding(bottom = 6.dp)) {
                    ThemeChoice.entries.forEach { choice ->
                        Row(
                            Modifier.fillMaxWidth().selectable(selected = theme == choice, role = Role.RadioButton) { scope.launch { settings.setTheme(choice) } }
                                .heightIn(min = 52.dp).padding(horizontal = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            RadioButton(selected = theme == choice, onClick = null, colors = RadioButtonDefaults.colors(selectedColor = MaterialTheme.colorScheme.primary), modifier = Modifier.padding(horizontal = 8.dp))
                            Text(choice.label, style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                }
                Hint("Editor desain mengikuti tema HP.", Modifier.padding(start = 16.dp, end = 16.dp, bottom = 14.dp))
            }

            NotificationsCard(context)
            ExperimentsCard(settings)
            StorageCard(context)
            AboutCard(context, server)
        }
    }
}

@Composable
private fun NotificationsCard(context: Context) {
    var on by remember { mutableStateOf(RenderAlerts.enabled(context)) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted -> on = granted; RenderAlerts.setEnabled(context, granted) }
    PaperCard {
        SectionTitle("Notifikasi", Modifier.padding(start = 16.dp, top = 14.dp, bottom = 4.dp))
        Row(Modifier.fillMaxWidth().heightIn(min = 64.dp).padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(Modifier.weight(1f)) {
                Text("Render selesai atau gagal", style = MaterialTheme.typography.bodyMedium)
                Hint("Langsung untuk render dari HP ini; yang lain dicek tiap 15 menit.")
            }
            Switch(
                checked = on,
                onCheckedChange = { want ->
                    val needPermission = want && Build.VERSION.SDK_INT >= 33 &&
                        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                    if (needPermission) ask.launch(Manifest.permission.POST_NOTIFICATIONS) else { on = want; RenderAlerts.setEnabled(context, want) }
                },
                colors = SwitchDefaults.colors(checkedTrackColor = MaterialTheme.colorScheme.primary, checkedThumbColor = MaterialTheme.colorScheme.onPrimary),
            )
        }
    }
}

/** Temporary files: copies waiting to upload, pictures and pages the app kept for speed. */
@Composable
private fun StorageCard(context: Context) {
    val scope = rememberCoroutineScope()
    var bytes by remember { mutableStateOf<Long?>(null) }
    LaunchedEffect(Unit) { bytes = withContext(Dispatchers.IO) { context.cacheDir.walkBottomUp().filter { it.isFile }.sumOf { it.length() } } }
    PaperCard {
        SectionTitle("Penyimpanan", Modifier.padding(start = 16.dp, top = 14.dp, bottom = 4.dp))
        Row(Modifier.fillMaxWidth().heightIn(min = 64.dp).padding(start = 16.dp, end = 8.dp, top = 4.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("File sementara", style = MaterialTheme.typography.bodyMedium)
                Hint(bytes?.let { megabytes(it) } ?: "Menghitung…")
            }
            TextButton(onClick = {
                scope.launch {
                    withContext(Dispatchers.IO) {
                        // Copies of an upload still running are kept (the job deletes them itself).
                        val uploading = File(context.cacheDir, "uploads").listFiles()?.any { it.lastModified() > System.currentTimeMillis() - 6 * 3_600_000 } == true
                        context.cacheDir.listFiles()?.forEach { file -> if (!(uploading && file.name == "uploads")) file.deleteRecursively() }
                    }
                    WebStorage.getInstance().deleteAllData()
                    bytes = withContext(Dispatchers.IO) { context.cacheDir.walkBottomUp().filter { it.isFile }.sumOf { it.length() } }
                }
            }, enabled = (bytes ?: 0) > 0) { Text("Hapus") }
        }
    }
}

@Composable
private fun AboutCard(context: Context, server: String) {
    val session = LocalSession.current
    val scope = rememberCoroutineScope()
    var checking by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<String?>(null) }
    var update by remember { mutableStateOf<LatestApkDto?>(null) }
    PaperCard {
        SectionTitle("Tentang", Modifier.padding(start = 16.dp, top = 14.dp, bottom = 4.dp))
        InfoRow("Versi", BuildConfig.VERSION_NAME)
        HorizontalDivider(color = NgomtenTheme.colors.divider)
        InfoRow("Server", server.removePrefix("https://").removePrefix("http://"))
        HorizontalDivider(color = NgomtenTheme.colors.divider)
        val found = update
        Row(Modifier.fillMaxWidth().heightIn(min = 64.dp).padding(start = 16.dp, end = 8.dp, top = 4.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("Pembaruan", style = MaterialTheme.typography.bodyMedium)
                when {
                    found != null -> Hint("Versi ${found.version} tersedia (${megabytes(found.size)}). Diunduh ke folder Download; ketuk notifikasinya untuk memasang.")
                    result != null -> Hint(result!!)
                    else -> Hint("Versi baru dari server kamu.")
                }
            }
            if (found != null) {
                TextButton(onClick = {
                    scope.launch {
                        val url = "${session.server()}/api/app/android/${found.file}"
                        val request = DownloadManager.Request(Uri.parse(url))
                            .addRequestHeader("Cookie", session.cookieHeader())
                            .setMimeType("application/vnd.android.package-archive")
                            .setTitle("Ngomten ${found.version}")
                            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                            .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, found.file)
                        context.getSystemService(DownloadManager::class.java).enqueue(request)
                        result = "Mengunduh versi ${found.version}…"
                        update = null
                    }
                }) { Text("Unduh") }
            } else {
                TextButton(onClick = {
                    checking = true
                    scope.launch {
                        apiCall { session.api().latestApk() }
                            .onSuccess { answer ->
                                val latest = answer.latest
                                if (latest != null && newer(latest.version, BuildConfig.VERSION_NAME)) update = latest
                                else result = "Sudah versi terbaru."
                            }
                            .onFailure { result = it.message }
                        checking = false
                    }
                }, enabled = !checking) { Text(if (checking) "Memeriksa…" else "Cek") }
            }
        }
    }
}

@Composable
private fun InfoRow(label: String, value: String) {
    Row(Modifier.fillMaxWidth().heightIn(min = 52.dp).padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
        Text(value, style = MaterialTheme.typography.bodyMedium, color = NgomtenTheme.colors.mutedForeground)
    }
}

@Composable
private fun Hint(text: String, modifier: Modifier = Modifier) {
    Text(text, style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground, modifier = modifier)
}

private fun megabytes(bytes: Long) = if (bytes < 1024 * 1024) "${(bytes / 1024).coerceAtLeast(if (bytes > 0) 1 else 0)} KB" else "%.1f MB".format(bytes / 1024f / 1024f)

/** "0.10.0" is newer than "0.9.2". */
fun newer(candidate: String, current: String): Boolean {
    val a = candidate.split(".").map { it.toIntOrNull() ?: 0 }
    val b = current.substringBefore('-').split(".").map { it.toIntOrNull() ?: 0 }
    for (i in 0 until maxOf(a.size, b.size)) {
        val x = a.getOrElse(i) { 0 }
        val y = b.getOrElse(i) { 0 }
        if (x != y) return x > y
    }
    return false
}


/** Editor native (uji coba): Edit opens the native editor where it supports the template. */
@Composable
private fun ExperimentsCard(settings: com.ngomten.app.data.AppSettings) {
    val scope = rememberCoroutineScope()
    val on by settings.nativeEditor.collectAsState(initial = false)
    PaperCard {
        SectionTitle("Uji coba", Modifier.padding(start = 16.dp, top = 14.dp, bottom = 4.dp))
        Row(Modifier.fillMaxWidth().heightIn(min = 64.dp).padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(Modifier.weight(1f)) {
                Text("Editor native", style = MaterialTheme.typography.bodyMedium)
                Hint("Classic White dan Reels Card: Judul, Sumber, Kategori di editor aplikasi. Template lain tetap editor web.")
            }
            Switch(
                checked = on,
                onCheckedChange = { scope.launch { settings.setNativeEditor(it) } },
                colors = SwitchDefaults.colors(checkedTrackColor = MaterialTheme.colorScheme.primary, checkedThumbColor = MaterialTheme.colorScheme.onPrimary),
            )
        }
    }
}
