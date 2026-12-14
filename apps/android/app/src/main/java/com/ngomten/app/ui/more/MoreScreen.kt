package com.ngomten.app.ui.more

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat
import com.ngomten.app.notify.RenderAlerts
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.outlined.Collections
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.Palette
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material.icons.outlined.TextFields
import androidx.compose.material.icons.outlined.ViewModule
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.ngomten.app.BuildConfig
import com.ngomten.app.data.Session
import com.ngomten.app.ui.LocalSession
import com.ngomten.app.ui.components.MessageBox
import com.ngomten.app.ui.components.PaperCard
import com.ngomten.app.ui.components.SecondaryButton
import com.ngomten.app.ui.components.SectionTitle
import com.ngomten.app.ui.theme.NgomtenTheme
import kotlinx.coroutines.launch

private data class WebPage(val label: String, val path: String, val icon: ImageVector, val adminOnly: Boolean = false)

private val pages = listOf(
    WebPage("Aset", "/assets", Icons.Outlined.Collections),
    WebPage("Publikasi", "/posts", Icons.AutoMirrored.Outlined.Send),
    WebPage("Brand", "/brand", Icons.Outlined.Palette, adminOnly = true),
    WebPage("Template", "/templates", Icons.Outlined.ViewModule, adminOnly = true),
    WebPage("Profil caption", "/caption-profiles", Icons.Outlined.TextFields, adminOnly = true),
    WebPage("Anggota", "/members", Icons.Outlined.Group, adminOnly = true),
)

/** Lainnya: the account, and the web pages the app does not have yet (opened in the browser). */
@Composable
fun MoreScreen() {
    val session = LocalSession.current
    val me = (session.state.collectAsState().value as? Session.State.SignedIn)?.me ?: return
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val open: (String) -> Unit = { path -> scope.launch { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(session.server() + path))) } }
    val admin = me.membership?.role == "admin"

    Column(
        Modifier.fillMaxSize().statusBarsPadding().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Text("Lainnya", style = MaterialTheme.typography.headlineMedium)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            Box(Modifier.size(56.dp).background(NgomtenTheme.colors.selected, CircleShape), contentAlignment = Alignment.Center) {
                Text(me.user.name.take(1).uppercase(), style = MaterialTheme.typography.titleLarge)
            }
            Column {
                Text(me.user.name, style = MaterialTheme.typography.titleMedium)
                Text(
                    listOfNotNull(if (me.user.role == "admin") "App Admin" else null, me.workspace?.let { "${if (admin) "Admin" else "Creator"} di ${it.name}" }).joinToString(" · "),
                    style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground,
                )
            }
        }

        PaperCard {
            SectionTitle("Di web", Modifier.padding(start = 16.dp, top = 14.dp, bottom = 4.dp))
            pages.filter { admin || !it.adminOnly }.forEachIndexed { i, page ->
                if (i > 0) HorizontalDivider(color = NgomtenTheme.colors.divider)
                LinkRow(page.icon, page.label) { open(page.path) }
            }
        }

        PaperCard {
            SectionTitle("Notifikasi", Modifier.padding(start = 16.dp, top = 14.dp, bottom = 4.dp))
            var renderAlerts by remember { mutableStateOf(RenderAlerts.enabled(context)) }
            val askPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
                renderAlerts = granted
                RenderAlerts.setEnabled(context, granted)
            }
            Row(
                Modifier.fillMaxWidth().heightIn(min = 64.dp).padding(horizontal = 16.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Icon(Icons.Outlined.Notifications, contentDescription = null)
                Column(Modifier.weight(1f)) {
                    Text("Render selesai atau gagal", style = MaterialTheme.typography.bodyMedium)
                    Text("Langsung untuk render dari HP ini; yang lain dicek tiap 15 menit.", style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
                }
                Switch(
                    checked = renderAlerts,
                    onCheckedChange = { on ->
                        val needPermission = on && Build.VERSION.SDK_INT >= 33 &&
                            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                        if (needPermission) askPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
                        else { renderAlerts = on; RenderAlerts.setEnabled(context, on) }
                    },
                    colors = SwitchDefaults.colors(checkedTrackColor = MaterialTheme.colorScheme.primary, checkedThumbColor = MaterialTheme.colorScheme.onPrimary),
                )
            }
        }

        PaperCard {
            SectionTitle("Akun", Modifier.padding(start = 16.dp, top = 14.dp, bottom = 4.dp))
            LinkRow(Icons.Outlined.Shield, if (me.user.twoFactor) "Keamanan · verifikasi dua langkah aktif" else "Keamanan · aktifkan verifikasi dua langkah") { open("/akun") }
        }

        SecondaryButton("Keluar", onClick = { RenderAlerts.stopChecks(context); scope.launch { session.logout() } }, modifier = Modifier.fillMaxWidth())
        Text("Ngomten ${BuildConfig.VERSION_NAME}", style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground, modifier = Modifier.align(Alignment.CenterHorizontally))
    }
}

@Composable
private fun LinkRow(icon: ImageVector, label: String, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).heightIn(min = 56.dp).padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(icon, contentDescription = null)
        Text(label, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
        Icon(Icons.AutoMirrored.Outlined.OpenInNew, contentDescription = null, tint = NgomtenTheme.colors.mutedForeground, modifier = Modifier.size(18.dp))
    }
}

/** Draft sumber: not in the app yet; the web page has the inbox. */
@Composable
fun DraftsScreen() {
    val session = LocalSession.current
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    Column(Modifier.fillMaxSize().statusBarsPadding()) {
        Text("Draft sumber", style = MaterialTheme.typography.headlineMedium, modifier = Modifier.padding(start = 20.dp, top = 16.dp))
        MessageBox(
            title = "Segera di aplikasi",
            body = "Kotak masuk dari sumber otomatis masih di web untuk sekarang.",
            action = "Buka di browser",
            onAction = { scope.launch { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(session.server() + "/source-drafts"))) } },
        )
    }
}

