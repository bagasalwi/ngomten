package com.ngomten.app.ui.content

import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.ngomten.app.data.ContentDto
import com.ngomten.app.ui.LocalSession
import com.ngomten.app.ui.components.LoadingBox
import com.ngomten.app.ui.components.MessageBox
import com.ngomten.app.ui.components.ScreenTitle
import com.ngomten.app.ui.components.StageChip
import com.ngomten.app.ui.theme.NgomtenTheme

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ContentListScreen(notDownloaded: Boolean, onOpen: (String) -> Unit) {
    val session = LocalSession.current
    val vm: ContentListViewModel = viewModel(key = "contents:$notDownloaded") { ContentListViewModel(session, notDownloaded) }
    val state by vm.state.collectAsState()
    ContentListContent(state, onKind = { vm.load(it) }, onToggleNotDownloaded = vm::toggleNotDownloaded, onRefresh = { vm.load() }, onLoadMore = vm::loadMore, onOpen = onOpen)
}

/** Konten from its data (previews and screenshots render this). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ContentListContent(
    state: ContentListState,
    onKind: (Kind) -> Unit,
    onToggleNotDownloaded: () -> Unit,
    onRefresh: () -> Unit,
    onLoadMore: () -> Unit,
    onOpen: (String) -> Unit,
) {
    val list = rememberLazyListState()

    // Near the end: the next page (keyset cursor from the server).
    val nearEnd by remember { derivedStateOf { list.layoutInfo.visibleItemsInfo.lastOrNull()?.index?.let { it >= list.layoutInfo.totalItemsCount - 4 } ?: false } }
    LaunchedEffect(nearEnd) { if (nearEnd) onLoadMore() }

    Column(Modifier.fillMaxSize().statusBarsPadding()) {
        ScreenTitle("Konten")
        Row(Modifier.horizontalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Kind.entries.forEach { kind ->
                FilterChip(
                    selected = state.kind == kind,
                    onClick = { onKind(kind) },
                    label = { Text(kind.label) },
                    shape = RoundedCornerShape(999.dp),
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = MaterialTheme.colorScheme.primary,
                        selectedLabelColor = MaterialTheme.colorScheme.onPrimary,
                    ),
                    border = FilterChipDefaults.filterChipBorder(enabled = true, selected = state.kind == kind, borderColor = NgomtenTheme.colors.border),
                )
            }
            FilterChip(
                selected = state.notDownloaded,
                onClick = onToggleNotDownloaded,
                label = { Text("Belum diunduh") },
                shape = RoundedCornerShape(10.dp),
                colors = FilterChipDefaults.filterChipColors(
                    selectedContainerColor = NgomtenTheme.colors.selected,
                    selectedLabelColor = MaterialTheme.colorScheme.onSurface,
                ),
                border = FilterChipDefaults.filterChipBorder(enabled = true, selected = state.notDownloaded, borderColor = NgomtenTheme.colors.border),
            )
        }
        PullToRefreshBox(isRefreshing = state.loading && state.items.isNotEmpty(), onRefresh = onRefresh, modifier = Modifier.fillMaxSize()) {
            when {
                state.loading && state.items.isEmpty() -> LoadingBox()
                state.error != null && state.items.isEmpty() -> MessageBox("Gagal memuat", state.error, "Coba lagi", onRefresh)
                state.items.isEmpty() -> if (state.notDownloaded) MessageBox("Semua sudah diunduh", "Render baru yang belum diunduh muncul di sini.")
                else MessageBox("Belum ada konten", "Tekan + untuk membuat konten pertama.")
                else -> LazyColumn(state = list, contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 96.dp)) {
                    items(state.items, key = { it.id }) { content ->
                        ContentRow(content) { onOpen(content.id) }
                        HorizontalDivider(color = NgomtenTheme.colors.divider)
                    }
                    if (state.loadingMore) item {
                        Box(Modifier.fillMaxWidth().padding(16.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                    }
                }
            }
        }
    }
}

@Composable
private fun ContentRow(content: ContentDto, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(vertical = 12.dp),
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        ContentThumb(content, Modifier.width(56.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(content.name, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                StageChip(content.pipelineStage)
                Text(
                    listOfNotNull(shortTime(content.createdAt).ifEmpty { null }, if (content.outputCount > 1) "${content.outputCount} desain" else null).joinToString(" · "),
                    style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground, maxLines = 1, overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}
