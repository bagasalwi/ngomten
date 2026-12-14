package com.ngomten.app.ui.content

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material.icons.outlined.OpenInBrowser
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.viewmodel.compose.viewModel
import com.ngomten.app.data.ContentDetailResponse
import com.ngomten.app.data.CaptionPatchRequest
import com.ngomten.app.data.DownloadDto
import com.ngomten.app.data.WorkIdentityDto
import com.ngomten.app.data.OutputDto
import com.ngomten.app.download.SaveState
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
fun ContentDetailScreen(id: String, onBack: () -> Unit, onEdit: (outputId: String?) -> Unit) {
    val session = LocalSession.current
    val context = LocalContext.current
    val vm: ContentDetailViewModel = viewModel(key = id) { ContentDetailViewModel(session, id, context.applicationContext) }
    val state by vm.state.collectAsState()
    val scope = rememberCoroutineScope()
    val snackbar = remember { SnackbarHostState() }

    // Back from the editor (or the app): the design and caption may have changed.
    var resumedOnce by remember { mutableStateOf(false) }
    LifecycleResumeEffect(Unit) {
        if (resumedOnce) vm.reload() else resumedOnce = true
        onPauseOrDispose { }
    }

    LaunchedEffect(state.message) {
        state.message?.let { snackbar.showSnackbar(it); vm.messageShown() }
    }

    // Saving asks once for notifications (progress, "Tersimpan di galeri"); it saves either way.
    var waitingSave by remember { mutableStateOf<OutputDto?>(null) }
    val askNotifications = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        waitingSave?.let(vm::save)
        waitingSave = null
    }
    val save: (OutputDto) -> Unit = { output ->
        val granted = Build.VERSION.SDK_INT < 33 ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        if (granted) vm.save(output) else { waitingSave = output; askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS) }
    }
    val openWeb: () -> Unit = { scope.launch { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(vm.webUrl()))) } }

    ContentDetailContent(state, snackbar, DetailActions(
        back = onBack,
        edit = onEdit,
        openWeb = openWeb,
        reload = vm::reload,
        render = vm::render,
        cancel = vm::cancel,
        save = save,
        saveIdentity = vm::saveIdentity,
        startCaption = vm::startCaption,
        applyCaption = vm::applyCaption,
        dismissCaptionJob = vm::dismissCaptionJob,
        saveCaption = vm::saveCaption,
        copied = { scope.launch { snackbar.showSnackbar("Caption disalin") } },
    ))
}

/** What Detail konten can do; the screen wires them to the view model, previews to nothing. */
class DetailActions(
    val back: () -> Unit = {},
    val edit: (outputId: String?) -> Unit = {},
    val openWeb: () -> Unit = {},
    val reload: () -> Unit = {},
    val render: (OutputDto) -> Unit = {},
    val cancel: (OutputDto) -> Unit = {},
    val save: (OutputDto) -> Unit = {},
    val saveIdentity: (WorkIdentityDto) -> Unit = {},
    val startCaption: (mode: String, context: String) -> Unit = { _, _ -> },
    val applyCaption: (Int) -> Unit = {},
    val dismissCaptionJob: () -> Unit = {},
    val saveCaption: (captionId: String, patch: CaptionPatchRequest) -> Unit = { _, _ -> },
    val copied: () -> Unit = {},
)

/** Detail konten from its state (previews and screenshots render this). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ContentDetailContent(state: ContentDetailState, snackbar: SnackbarHostState, actions: DetailActions) {
    Scaffold(
        topBar = {
            TopAppBar(
                title = {},
                navigationIcon = { IconButton(onClick = actions.back) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "Kembali") } },
                actions = { IconButton(onClick = actions.openWeb) { Icon(Icons.Outlined.OpenInBrowser, contentDescription = "Buka di web") } },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background),
            )
        },
        snackbarHost = { SnackbarHost(snackbar) },
        containerColor = MaterialTheme.colorScheme.background,
    ) { padding ->
        val detail = state.detail
        when {
            detail == null && state.loading -> LoadingBox(Modifier.padding(padding))
            detail == null -> MessageBox("Gagal memuat", state.error, "Coba lagi", actions.reload, Modifier.padding(padding))
            else -> Column(Modifier.fillMaxSize().padding(padding)) {
                Column(
                    Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    Header(detail)
                    if (detail.outputs.isNotEmpty()) Outputs(
                        detail = detail,
                        pending = state.pending,
                        saves = state.saves,
                        onRender = actions.render,
                        onCancel = actions.cancel,
                        onSave = actions.save,
                        onEdit = { actions.edit(it.id) },
                    )
                    IdentityCard(detail.workIdentity, busy = state.captionBusy, onSave = actions.saveIdentity)
                    CaptionSection(
                        captions = detail.captions,
                        job = state.captionJob,
                        busy = state.captionBusy,
                        initialContext = detail.content.context,
                        onStart = actions.startCaption,
                        onApply = actions.applyCaption,
                        onDismiss = actions.dismissCaptionJob,
                        onSaveParts = actions.saveCaption,
                        onCopied = { actions.copied() },
                    )
                }
                Column(Modifier.navigationBarsPadding().padding(16.dp)) {
                    HorizontalDivider(color = NgomtenTheme.colors.border, modifier = Modifier.padding(bottom = 12.dp))
                    // Editing and publishing come to the app in later stages; until then the web page does them.
                    val ready = detail.outputs.filter { it.status == "rendered" }
                    if (ready.isNotEmpty() && ready.none { state.saves[it.id] is SaveState.Running }) {
                        PrimaryButton(
                            if (ready.size == 1) "Simpan ke galeri" else "Simpan semua ke galeri",
                            onClick = { ready.forEach(actions.save) },
                            modifier = Modifier.fillMaxWidth(),
                        )
                    } else {
                        OutlinedButton(onClick = { actions.edit(null) }, modifier = Modifier.fillMaxWidth().height(52.dp), shape = RoundedCornerShape(999.dp)) { Text("Edit desain") }
                    }
                }
            }
        }
    }
}

@Composable
private fun Header(detail: ContentDetailResponse) {
    Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.Top) {
        ContentThumb(detail.content, Modifier.width(96.dp), corner = 12.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(detail.content.name, style = MaterialTheme.typography.headlineSmall, maxLines = 3, overflow = TextOverflow.Ellipsis)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                StageChip(detail.content.pipelineStage)
                Text(shortTime(detail.content.createdAt), style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
            }
            detail.content.failureMessage?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error) }
        }
    }
}

@Composable
private fun Outputs(
    detail: ContentDetailResponse,
    pending: Set<String>,
    saves: Map<String, SaveState>,
    onRender: (OutputDto) -> Unit,
    onCancel: (OutputDto) -> Unit,
    onSave: (OutputDto) -> Unit,
    onEdit: (OutputDto) -> Unit,
) {
    PaperCard {
        Text("Desain", style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(start = 16.dp, top = 14.dp, bottom = 4.dp))
        detail.outputs.forEachIndexed { index, output ->
            if (index > 0) HorizontalDivider(color = NgomtenTheme.colors.divider)
            OutputRow(
                output = output,
                progress = detail.renderProgress[output.id],
                lastDownload = detail.downloads.firstOrNull { it.outputId == output.id },
                busy = output.id in pending,
                save = saves[output.id],
                onRender = { onRender(output) },
                onCancel = { onCancel(output) },
                onSave = { onSave(output) },
                onEdit = { onEdit(output) },
            )
        }
    }
}

@Composable
private fun OutputRow(
    output: OutputDto,
    progress: Int?,
    lastDownload: DownloadDto?,
    busy: Boolean,
    save: SaveState?,
    onRender: () -> Unit,
    onCancel: () -> Unit,
    onSave: () -> Unit,
    onEdit: () -> Unit,
) {
    val muted = NgomtenTheme.colors.mutedForeground
    Column(Modifier.fillMaxWidth().padding(start = 16.dp, end = 8.dp, top = 12.dp, bottom = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(output.name.ifBlank { if (output.type == "video") "Reels" else "Carousel" }, style = MaterialTheme.typography.bodyMedium)
                Text(
                    when (output.status) {
                        "rendering" -> "Merender… ${progress ?: 0}%"
                        "queued" -> "Antre di server"
                        "rendered" -> if (output.type == "video") "Video siap" else "Gambar siap"
                        "failed" -> "Render gagal"
                        "ready" -> "Belum dirender"
                        else -> "Draf"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = if (output.status == "failed") MaterialTheme.colorScheme.error else muted,
                )
            }
            when {
                busy -> CircularProgressIndicator(Modifier.padding(12.dp).size(20.dp), strokeWidth = 2.dp)
                output.status == "rendering" || output.status == "queued" -> TextButton(onClick = onCancel) { Text("Batalkan") }
                output.status != "rendered" -> Row {
                    TextButton(onClick = onEdit) { Text("Edit") }
                    TextButton(onClick = onRender) { Text("Render") }
                }
                else -> Row {
                    TextButton(onClick = onEdit) { Text("Edit") }
                    TextButton(onClick = onRender) { Text("Render ulang") }
                }
            }
        }
        if (output.status == "rendering") LinearProgressIndicator(
            progress = { (progress ?: 0) / 100f },
            modifier = Modifier.fillMaxWidth().padding(end = 8.dp),
            trackColor = NgomtenTheme.colors.divider,
        )
        if (output.status == "queued") LinearProgressIndicator(Modifier.fillMaxWidth().padding(end = 8.dp), trackColor = NgomtenTheme.colors.divider)

        // The gallery save (this phone) and the last recorded download (anyone, anywhere).
        when (save) {
            is SaveState.Running -> Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                val percent = save.percent
                if (percent != null) CircularProgressIndicator(progress = { percent / 100f }, modifier = Modifier.size(16.dp), strokeWidth = 2.dp, trackColor = NgomtenTheme.colors.divider)
                else CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp)
                Text(save.percent?.let { "Menyimpan ke galeri… $it%" } ?: "Menyimpan ke galeri…", style = MaterialTheme.typography.bodySmall, color = muted)
            }
            is SaveState.Failed -> Row(verticalAlignment = Alignment.CenterVertically) {
                Text(save.message, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error, modifier = Modifier.weight(1f))
                if (output.status == "rendered") TextButton(onClick = onSave) { Text("Coba lagi") }
            }
            else -> lastDownload?.let { download ->
                Text(
                    buildString {
                        append(if (download.channel == "manual") "Ditandai diunduh " else "Diunduh ")
                        append(shortTime(download.downloadedAt))
                        if (download.by.name.isNotBlank()) append(" oleh ${download.by.name}")
                        when (download.freshness) {
                            "edited" -> append(" · desain diubah sesudahnya")
                            "rerendered" -> append(" · sudah dirender ulang")
                        }
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = if (download.freshness == "current") NgomtenTheme.colors.onOk else muted,
                )
            }
        }
        if (output.status == "rendered" && save !is SaveState.Running && save !is SaveState.Failed) {
            TextButton(onClick = onSave, contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 0.dp)) {
                Icon(Icons.Outlined.Download, contentDescription = null, modifier = Modifier.padding(end = 6.dp).size(18.dp))
                Text(if (lastDownload != null || save is SaveState.Done) "Simpan lagi ke galeri" else "Simpan ke galeri")
            }
        }
    }
}
