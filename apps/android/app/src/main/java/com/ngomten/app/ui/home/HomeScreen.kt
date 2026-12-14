package com.ngomten.app.ui.home

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.TextFields
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.ngomten.app.data.ContentDto
import com.ngomten.app.data.MeResponse
import com.ngomten.app.data.Session
import com.ngomten.app.ui.LocalSession
import com.ngomten.app.ui.components.PaperCard
import com.ngomten.app.ui.components.SectionTitle
import com.ngomten.app.ui.content.ContentThumb
import com.ngomten.app.ui.theme.NgomtenTheme
import java.time.LocalTime

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(onOpenContent: (String) -> Unit, onOpenContents: () -> Unit, onOpenNotDownloaded: () -> Unit, onOpenDrafts: () -> Unit, onOpenMore: () -> Unit) {
    val session = LocalSession.current
    val vm: HomeViewModel = viewModel { HomeViewModel(session) }
    val state by vm.state.collectAsState()
    val me = (session.state.collectAsState().value as? Session.State.SignedIn)?.me ?: return
    HomeContent(me, state, vm::refresh, vm::switchWorkspace, onOpenContent, onOpenContents, onOpenNotDownloaded, onOpenDrafts, onOpenMore)
}

/** The dashboard from its data (previews and screenshots render this). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeContent(
    me: MeResponse,
    state: HomeState,
    onRefresh: () -> Unit,
    onSwitchWorkspace: (String) -> Unit,
    onOpenContent: (String) -> Unit,
    onOpenContents: () -> Unit,
    onOpenNotDownloaded: () -> Unit,
    onOpenDrafts: () -> Unit,
    onOpenMore: () -> Unit,
) {
    var switcher by remember { mutableStateOf(false) }

    PullToRefreshBox(isRefreshing = state.loading && state.recent.isNotEmpty(), onRefresh = onRefresh, modifier = Modifier.fillMaxSize().statusBarsPadding()) {
        LazyColumn(contentPadding = PaddingValues(bottom = 96.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
            item { TopRow(me, onSwitch = { switcher = true }, onAccount = onOpenMore) }
            item {
                Column(Modifier.padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("${greeting()}, ${me.user.name.substringBefore(' ')}", style = MaterialTheme.typography.headlineLarge)
                    val todo = (if (state.readyToDownload > 0) 1 else 0) + (if (state.withoutCaption > 0) 1 else 0)
                    Text(
                        if (state.loading) "Memuat…" else if (todo == 0) "Semua beres untuk sekarang." else "Ada $todo hal yang perlu dicek.",
                        style = MaterialTheme.typography.bodyMedium, color = NgomtenTheme.colors.mutedForeground,
                    )
                    state.error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error) }
                }
            }
            item {
                PaperCard(Modifier.padding(horizontal = 16.dp)) {
                    SectionTitle("Perlu dicek", Modifier.padding(start = 16.dp, top = 14.dp, bottom = 6.dp))
                    TodoRow(Icons.Outlined.Download, NgomtenTheme.colors.okContainer, NgomtenTheme.colors.onOk,
                        if (state.readyToDownload > 0) "${state.readyToDownload} render selesai" else "Tidak ada render baru", "Belum diunduh", onOpenNotDownloaded)
                    HorizontalDivider(color = NgomtenTheme.colors.divider)
                    TodoRow(Icons.Outlined.TextFields, NgomtenTheme.colors.warnContainer, NgomtenTheme.colors.onWarn,
                        if (state.withoutCaption > 0) "${state.withoutCaption} konten tanpa caption" else "Semua punya caption", "Buat caption sebelum diposting", onOpenContents)
                    HorizontalDivider(color = NgomtenTheme.colors.divider)
                    TodoRow(Icons.Outlined.Inbox, MaterialTheme.colorScheme.surfaceVariant, MaterialTheme.colorScheme.onSurface,
                        "Draft sumber", "Dari sumber otomatis", onOpenDrafts)
                }
            }
            if (state.processing.isNotEmpty()) item {
                PaperCard(Modifier.padding(horizontal = 16.dp)) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        SectionTitle("Sedang diproses")
                        state.processing.forEach { content ->
                            Column(Modifier.fillMaxWidth().clickable { onOpenContent(content.id) }, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text(content.name, style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                LinearProgressIndicator(Modifier.fillMaxWidth(), color = MaterialTheme.colorScheme.primary, trackColor = NgomtenTheme.colors.divider)
                            }
                        }
                    }
                }
            }
            item {
                Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    SectionTitle("Konten terbaru", Modifier.weight(1f))
                    TextButton(onClick = onOpenContents) { Text("Lihat semua") }
                }
                LazyRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(state.recent, key = { it.id }) { content -> RecentCard(content) { onOpenContent(content.id) } }
                }
            }
        }
    }

    if (switcher) {
        ModalBottomSheet(onDismissRequest = { switcher = false }, containerColor = MaterialTheme.colorScheme.background) {
            Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("Workspace", style = MaterialTheme.typography.headlineSmall, modifier = Modifier.padding(bottom = 8.dp))
                me.workspaces.forEach { ws ->
                    val active = ws.id == me.workspace?.id
                    Row(
                        Modifier.fillMaxWidth().heightIn(min = 64.dp)
                            .background(if (active) NgomtenTheme.colors.selected else Color.Transparent, RoundedCornerShape(14.dp))
                            .clickable { switcher = false; if (!active) onSwitchWorkspace(ws.id) }
                            .padding(horizontal = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        WorkspaceMark(ws.name)
                        Column(Modifier.weight(1f)) {
                            Text(ws.name, style = MaterialTheme.typography.titleMedium)
                            Text(if (ws.role == "admin") "Admin workspace" else "Creator", style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
                        }
                        if (active) Icon(Icons.Outlined.Check, contentDescription = "Aktif")
                    }
                }
            }
        }
    }
}

@Composable
private fun TopRow(me: MeResponse, onSwitch: () -> Unit, onAccount: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(start = 12.dp, end = 8.dp, top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Row(
            Modifier.clickable(onClick = onSwitch).heightIn(min = 48.dp).padding(horizontal = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            WorkspaceMark(me.workspace?.name ?: "?")
            Text(me.workspace?.name ?: "Pilih workspace", style = MaterialTheme.typography.titleMedium)
            Icon(Icons.Outlined.KeyboardArrowDown, contentDescription = "Ganti workspace", modifier = Modifier.size(18.dp))
        }
        Spacer(Modifier.weight(1f))
        Box(
            Modifier.size(48.dp).clickable(onClick = onAccount),
            contentAlignment = Alignment.Center,
        ) {
            Box(Modifier.size(34.dp).background(NgomtenTheme.colors.selected, CircleShape), contentAlignment = Alignment.Center) {
                Text(me.user.name.take(1).uppercase(), style = MaterialTheme.typography.titleSmall)
            }
        }
    }
}

@Composable
fun WorkspaceMark(name: String) {
    Box(Modifier.size(34.dp).background(MaterialTheme.colorScheme.primary, RoundedCornerShape(9.dp)), contentAlignment = Alignment.Center) {
        Text(name.take(1).uppercase(), style = MaterialTheme.typography.headlineSmall.copy(fontSize = MaterialTheme.typography.titleMedium.fontSize), color = MaterialTheme.colorScheme.onPrimary)
    }
}

@Composable
private fun TodoRow(icon: ImageVector, bg: Color, fg: Color, title: String, subtitle: String, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).heightIn(min = 60.dp).padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(Modifier.size(36.dp).background(bg, RoundedCornerShape(10.dp)), contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = null, tint = fg, modifier = Modifier.size(20.dp))
        }
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyMedium)
            Text(subtitle, style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
        }
        Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, contentDescription = null, tint = NgomtenTheme.colors.mutedForeground)
    }
}

@Composable
private fun RecentCard(content: ContentDto, onClick: () -> Unit) {
    Column(Modifier.width(120.dp).clip(RoundedCornerShape(12.dp)).clickable(onClick = onClick), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        ContentThumb(content, Modifier.fillMaxWidth(), corner = 12.dp)
        Text(content.name, style = MaterialTheme.typography.bodySmall, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(horizontal = 2.dp))
    }
}

private fun greeting(): String = when (LocalTime.now().hour) {
    in 4..10 -> "Selamat pagi"
    in 11..14 -> "Selamat siang"
    in 15..17 -> "Selamat sore"
    else -> "Selamat malam"
}
