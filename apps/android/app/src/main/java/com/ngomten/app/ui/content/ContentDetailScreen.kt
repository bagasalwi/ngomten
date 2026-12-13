package com.ngomten.app.ui.content

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.OpenInBrowser
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.ngomten.app.data.ContentDetailResponse
import com.ngomten.app.data.OutputDto
import com.ngomten.app.ui.LocalSession
import com.ngomten.app.ui.components.LoadingBox
import com.ngomten.app.ui.components.MessageBox
import com.ngomten.app.ui.components.PaperCard
import com.ngomten.app.ui.components.PrimaryButton
import com.ngomten.app.ui.components.StageChip
import com.ngomten.app.ui.theme.NgomtenTheme
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ContentDetailScreen(id: String, onBack: () -> Unit) {
    val session = LocalSession.current
    val vm: ContentDetailViewModel = viewModel(key = id) { ContentDetailViewModel(session, id) }
    val state by vm.state.collectAsState()
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val snackbar = remember { SnackbarHostState() }
    val openWeb: () -> Unit = { scope.launch { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(vm.webUrl()))) } }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {},
                navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "Kembali") } },
                actions = { IconButton(onClick = openWeb) { Icon(Icons.Outlined.OpenInBrowser, contentDescription = "Buka di web") } },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background),
            )
        },
        snackbarHost = { SnackbarHost(snackbar) },
        containerColor = MaterialTheme.colorScheme.background,
    ) { padding ->
        val detail = state.detail
        when {
            detail == null && state.loading -> LoadingBox(Modifier.padding(padding))
            detail == null -> MessageBox("Gagal memuat", state.error, "Coba lagi", vm::reload, Modifier.padding(padding))
            else -> Column(Modifier.fillMaxSize().padding(padding)) {
                Column(
                    Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    Header(detail)
                    if (detail.outputs.isNotEmpty()) Outputs(detail)
                    Captions(detail, onCopied = { scope.launch { snackbar.showSnackbar("Caption disalin") } })
                }
                Column(Modifier.navigationBarsPadding().padding(16.dp)) {
                    HorizontalDivider(color = NgomtenTheme.colors.border, modifier = Modifier.padding(bottom = 12.dp))
                    // Editing, downloads and publishing come to the app in the next stages; until then the web page does them.
                    PrimaryButton("Edit dan unduh di web", onClick = openWeb, modifier = Modifier.fillMaxWidth())
                }
            }
        }
    }
}

@Composable
private fun Header(detail: ContentDetailResponse) {
    Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        ContentThumb(detail.content, Modifier.width(120.dp), tall = true, showTitle = true)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            StageChip(detail.content.pipelineStage)
            Text(detail.content.name, style = MaterialTheme.typography.headlineSmall)
            Text(shortTime(detail.content.createdAt), style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
            detail.content.failureMessage?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error) }
        }
    }
}

@Composable
private fun Outputs(detail: ContentDetailResponse) {
    PaperCard {
        Text("Desain", style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(start = 16.dp, top = 14.dp, bottom = 4.dp))
        detail.outputs.forEachIndexed { index, output ->
            if (index > 0) HorizontalDivider(color = NgomtenTheme.colors.divider)
            OutputRow(output, detail.renderProgress[output.id])
        }
    }
}

@Composable
private fun OutputRow(output: OutputDto, progress: Int?) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(output.name.ifBlank { if (output.type == "video") "Reels" else "Carousel" }, style = MaterialTheme.typography.bodyMedium)
                Text(if (output.type == "video") "Video" else "Gambar", style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
            }
            Text(
                when (output.status) {
                    "rendering" -> "Render ${progress ?: 0}%"
                    "queued" -> "Antre"
                    "rendered" -> "Selesai"
                    "ready" -> "Siap dirender"
                    "failed" -> "Gagal"
                    else -> "Draf"
                },
                style = MaterialTheme.typography.labelMedium,
                color = if (output.status == "failed") MaterialTheme.colorScheme.error else NgomtenTheme.colors.mutedForeground,
            )
        }
        if (output.status == "rendering") LinearProgressIndicator(
            progress = { (progress ?: 0) / 100f },
            modifier = Modifier.fillMaxWidth(),
            trackColor = NgomtenTheme.colors.divider,
        )
    }
}

@Composable
private fun Captions(detail: ContentDetailResponse, onCopied: () -> Unit) {
    val clipboard = LocalClipboardManager.current
    // Newest first; the web shows the first caption as "Pilihan AI".
    val captions = detail.captions.sortedByDescending { it.createdAt }.take(3)
    var picked by remember(detail.content.id) { mutableIntStateOf(0) }
    PaperCard {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Caption", style = MaterialTheme.typography.titleMedium)
            if (captions.isEmpty()) {
                Text("Belum ada caption. Buat dari halaman web untuk sekarang.", style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
                return@Column
            }
            if (captions.size > 1) Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                captions.forEachIndexed { i, _ ->
                    FilterChip(
                        selected = picked == i,
                        onClick = { picked = i },
                        label = { Text(if (i == 0) "Terbaru" else "Pilihan ${i + 1}") },
                        shape = RoundedCornerShape(999.dp),
                        colors = FilterChipDefaults.filterChipColors(selectedContainerColor = MaterialTheme.colorScheme.primary, selectedLabelColor = MaterialTheme.colorScheme.onPrimary),
                    )
                }
            }
            val text = captions[picked.coerceIn(captions.indices)].renderedContent
            Text(text, style = MaterialTheme.typography.bodyMedium)
            HorizontalDivider(color = NgomtenTheme.colors.divider)
            TextButton(onClick = { clipboard.setText(AnnotatedString(text)); onCopied() }) {
                Icon(Icons.Outlined.ContentCopy, contentDescription = null, modifier = Modifier.padding(end = 6.dp))
                Text("Salin")
            }
        }
    }
}
