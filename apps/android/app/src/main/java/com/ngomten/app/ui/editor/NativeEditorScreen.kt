package com.ngomten.app.ui.editor

import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.JsonNull
import com.ngomten.app.editor.videoFrames
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.runtime.produceState
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.automirrored.outlined.Redo
import androidx.compose.material.icons.automirrored.outlined.Undo
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.FormatBold
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.outlined.Palette
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.Star
import androidx.compose.material.icons.outlined.TextFields
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.InputChip
import androidx.compose.material3.InputChipDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.ngomten.app.editor.NativeEditorState
import com.ngomten.app.editor.NativeEditorViewModel
import com.ngomten.app.editor.PreviewController
import com.ngomten.app.editor.PreviewSurface
import com.ngomten.app.editor.SaveState
import com.ngomten.app.notify.RenderAlerts
import com.ngomten.app.ui.LocalServer
import com.ngomten.app.ui.LocalSession
import com.ngomten.app.ui.components.LoadingBox
import com.ngomten.app.ui.components.MessageBox
import com.ngomten.app.ui.theme.NgomtenTheme

private val PART_LABEL = mapOf("judul" to "Judul", "kategori" to "Kategori", "sumber" to "Sumber", "logo" to "Logo", "footer" to "Footer", "kartu" to "Kartu", "media" to "Video", "teks" to "Subjudul")
private val TEXT_PARTS = setOf("judul", "kategori", "sumber")

/** The panels of the field lists' groups (kit.ts): Gaya, Logo, Media. */
private val TASK_GROUPS = mapOf(
    "gaya" to setOf("Judul", "Subjudul", "Badge", "Kredit", "Kartu", "Ukuran"),
    "logo" to setOf("Logo", "Footer"),
    "media" to setOf("Media"),
)
private val TASK_TITLE = mapOf("teks" to "Teks", "gaya" to "Gaya", "logo" to "Logo", "media" to "Media")

/** The panel a tapped part opens with "Edit". */
private fun taskOf(part: String?): String? = when (part) {
    in TEXT_PARTS -> "teks"
    "logo", "footer" -> "logo"
    "kartu", "teks" -> "gaya"
    "media" -> "media"
    else -> null
}

/**
 * The native editor (docs/android-editor-native.md, Tahap 2): the design drawn by the server's
 * preview kit on a neutral stage, tap a part (Judul, Kategori, Sumber) to edit it in the Teks panel
 * under the preview, play and scrub the video, undo/redo, saved by itself, Render. Settings not
 * here yet (Gaya, Logo, Media, Waktu) open in the web editor from Lainnya.
 */
@Composable
fun NativeEditorScreen(outputId: String, onClose: () -> Unit, onWebEditor: () -> Unit) {
    val session = LocalSession.current
    val server = LocalServer.current
    val context = LocalContext.current
    val vm: NativeEditorViewModel = viewModel(key = "native:$outputId") { NativeEditorViewModel(session, outputId) }
    val state by vm.state.collectAsState()
    val controller = remember { PreviewController() }
    val snackbar = remember { SnackbarHostState() }
    var task by rememberSaveable { mutableStateOf<String?>(null) }
    var more by remember { mutableStateOf(false) }
    val focusField = remember { mutableStateOf<String?>(null) }
    val close = { vm.close(onClose) }

    BackHandler { if (task != null) { task = null; vm.select(null) } else close() }
    LaunchedEffect(state.message) { state.message?.let { snackbar.showSnackbar(it); vm.messageShown() } }

    // A tap selects the part; with the Teks panel open it goes straight to that field.
    val openPart: (String?) -> Unit = { part ->
        vm.select(part)
        if (part in TEXT_PARTS && task == "teks") focusField.value = part
    }
    // The timeline follows the config and the video's length (the kit works it out once the preview is up).
    val sourceSeconds = (state.duration * 10).toInt()
    LaunchedEffect(state.config, sourceSeconds, state.layout != null) {
        if (state.data?.supported == true && state.layout != null) controller.timeline(vm.payload(), state.duration.takeIf { it > 0 } ?: state.data?.media?.duration ?: 0.0, vm::setTimeline)
    }
    // Stills for the Video row, once the video's length is known (only when the Waktu panel is opened).
    val mediaUrl = state.data?.media?.takeIf { it.type == "video" }?.url
    val frames by produceState(emptyList<ImageBitmap>(), mediaUrl, sourceSeconds > 0, task == "waktu" || task == null) {
        if (mediaUrl == null || sourceSeconds <= 0 || task != "waktu" || value.isNotEmpty()) return@produceState
        val absolute = if (mediaUrl.startsWith("http")) mediaUrl else server.trimEnd('/') + "/" + mediaUrl.trimStart('/')
        value = videoFrames(absolute, session.cookieHeader(), state.duration, count = 12).map { it.asImageBitmap() }
    }
    val editSelected: () -> Unit = {
        val part = state.selected
        taskOf(part)?.let { task = it; if (part in TEXT_PARTS) focusField.value = part }
    }

    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        Column(Modifier.fillMaxSize().statusBarsPadding()) {
            EditorHeader(state, onBack = close, onUndo = vm::undo, onRedo = vm::redo, onRender = {
                vm.render { contentId, title -> RenderAlerts.watch(context, contentId, outputId, title) }
            })
            val data = state.data
            when {
                state.loading && data == null -> LoadingBox()
                data == null -> MessageBox("Editor tidak bisa dibuka", state.error, "Coba lagi", vm::load)
                !data.supported -> MessageBox("Belum di editor aplikasi", "Template ini masih diedit di editor web.", "Buka editor web", onWebEditor)
                else -> {
                    if (state.save == SaveState.Conflict) ConflictBanner(state.saveError, vm::load)
                    // Neutral grey stage (DESIGN.md --canvas): the post's own colours read true.
                    val stage = if (MaterialTheme.colorScheme.background.red < 0.5f) Color(0xFF3A3A3A) else Color(0xFFEFEFEF)
                    Box(Modifier.weight(1f).fillMaxWidth().background(stage)) {
                        PreviewSurface(
                            server = server,
                            kitUrl = data.kit.url,
                            payload = vm.payload(),
                            selected = state.selected,
                            stageColor = stage,
                            onLayout = vm::setLayout,
                            onTap = openPart,
                            onError = { },
                            controller = controller,
                            onTime = vm::setTime,
                            draggable = data.drag.keys,
                            onDragMove = { part, dx, dy -> data.drag[part]?.let { controller.nudge(it.selector, dx, dy) } },
                            onDragEnd = { part, dx, dy ->
                                val reset = { data.drag[part]?.let { controller.nudge(it.selector, 0f, 0f) } }
                                if (dx == 0f && dy == 0f) reset()
                                else controller.dragPatch(vm.payload(), part, dx, dy) { patch -> if (!vm.applyDrag(patch)) reset() }
                            },
                            modifier = Modifier.fillMaxSize(),
                        )
                        val part = state.selected
                        if (part != null && task == null) SelectionChip(PART_LABEL[part] ?: part, onEdit = editSelected, modifier = Modifier.align(Alignment.TopCenter).padding(top = 8.dp))
                    }
                    val closePanel = { task = null; vm.select(null) }
                    when (val open = task) {
                        "teks" -> TeksPanel(vm, state, focusField, onDone = closePanel)
                        in TASK_GROUPS -> FieldsPanel(
                            title = TASK_TITLE[open] ?: "",
                            fields = data.fields.filter { it.group in TASK_GROUPS.getValue(open!!) },
                            hint = if (open == "media") (if ("media" in data.drag) "Geser video di kanvas untuk memindahkannya di bingkai." else null) else if (data.drag.isNotEmpty()) "Geser bagian desain langsung di kanvas." else null,
                            config = state.config,
                            onChange = vm::set,
                            onDone = closePanel,
                        )
                        "waktu" -> TimelinePanel(
                            state = state,
                            frames = frames,
                            onPlay = { controller.play(!state.playing) },
                            onSeek = { controller.seek(it) },
                            onTiming = { id, timing -> controller.timingPatch(vm.payload(), id, timing.start, timing.duration) { vm.applyDrag(it) } },
                            onTrim = { trim -> vm.setAll(mapOf("mediaTrimStart" to JsonPrimitive(trim.start), "mediaTrimEnd" to (trim.end?.let { JsonPrimitive(it) } ?: JsonNull))) },
                            onDone = closePanel,
                        )
                        else -> {
                            PlaybackRow(state, onPlay = { controller.play(!state.playing) }, onSeek = { controller.seek(it) })
                            TaskBar(
                                onTask = { picked ->
                                    task = picked
                                    if (picked == "teks") { if (state.selected !in TEXT_PARTS) vm.select("judul"); focusField.value = state.selected?.takeIf { it in TEXT_PARTS } ?: "judul" }
                                },
                                onMore = { more = true },
                                hasFields = { group -> data.fields.any { it.group in TASK_GROUPS.getValue(group) } },
                                hasTimeline = state.timeline?.let { it.trim || it.clips.isNotEmpty() } == true,
                            )
                        }
                    }
                }
            }
        }
        SnackbarHost(snackbar, Modifier.align(Alignment.BottomCenter).padding(bottom = 96.dp))
    }

    if (more) MoreSheet(onDismiss = { more = false }, onWebEditor = { more = false; vm.close(onWebEditor) })
}

@Composable
private fun EditorHeader(state: NativeEditorState, onBack: () -> Unit, onUndo: () -> Unit, onRedo: () -> Unit, onRender: () -> Unit) {
    Column {
        Row(Modifier.fillMaxWidth().heightIn(min = 60.dp).padding(start = 4.dp, end = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "Kembali") }
            Column(Modifier.weight(1f)) {
                Text(state.data?.output?.name ?: "Editor", style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                SaveLine(state.save)
            }
            IconButton(onClick = onUndo, enabled = state.canUndo) { Icon(Icons.AutoMirrored.Outlined.Undo, contentDescription = "Urungkan") }
            IconButton(onClick = onRedo, enabled = state.canRedo) { Icon(Icons.AutoMirrored.Outlined.Redo, contentDescription = "Ulangi") }
            Button(
                onClick = onRender,
                enabled = state.data?.supported == true && !state.rendering,
                shape = RoundedCornerShape(999.dp),
                contentPadding = ButtonDefaults.ContentPadding,
                modifier = Modifier.height(40.dp),
            ) {
                if (state.rendering) CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp, color = MaterialTheme.colorScheme.onPrimary)
                else Text("Render", style = MaterialTheme.typography.labelLarge)
            }
        }
        HorizontalDivider(color = NgomtenTheme.colors.border)
    }
}

@Composable
private fun SaveLine(save: SaveState) {
    val colors = NgomtenTheme.colors
    val (label, dot) = when (save) {
        SaveState.Saved -> "Tersimpan" to colors.statusSuccess
        SaveState.Unsaved, SaveState.Saving -> "Menyimpan…" to colors.statusWarning
        SaveState.Conflict -> "Bentrok dengan perubahan lain" to colors.statusDanger
        SaveState.Failed -> "Belum tersimpan" to colors.statusDanger
    }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Box(Modifier.size(7.dp).background(dot, CircleShape))
        Text(label, style = MaterialTheme.typography.bodySmall, color = colors.mutedForeground)
    }
}

@Composable
private fun ConflictBanner(message: String?, onReload: () -> Unit) {
    Row(Modifier.fillMaxWidth().background(NgomtenTheme.colors.warnContainer).padding(start = 16.dp, end = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(message ?: "Desain ini baru diubah di tempat lain.", style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.onWarn, modifier = Modifier.weight(1f).padding(vertical = 10.dp))
        TextButton(onClick = onReload) { Text("Muat ulang") }
    }
}

/** "Judul · Edit" over the selected part, as in the mockup. */
@Composable
private fun SelectionChip(label: String, onEdit: () -> Unit, modifier: Modifier = Modifier) {
    Surface(shape = RoundedCornerShape(999.dp), color = MaterialTheme.colorScheme.primary, contentColor = MaterialTheme.colorScheme.onPrimary, shadowElevation = 3.dp, modifier = modifier) {
        Row(Modifier.clickable(onClick = onEdit).heightIn(min = 40.dp).padding(start = 16.dp, end = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(label, style = MaterialTheme.typography.labelLarge)
            Box(Modifier.background(MaterialTheme.colorScheme.onPrimary, RoundedCornerShape(999.dp)).padding(horizontal = 12.dp, vertical = 5.dp)) {
                Text("Edit", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
            }
        }
    }
}

@Composable
private fun PlaybackRow(state: NativeEditorState, onPlay: () -> Unit, onSeek: (Double) -> Unit) {
    Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        FilledIconButton(onClick = onPlay, enabled = state.data?.media?.type == "video", colors = IconButtonDefaults.filledIconButtonColors(containerColor = MaterialTheme.colorScheme.primary)) {
            Icon(if (state.playing) Icons.Rounded.Pause else Icons.Rounded.PlayArrow, contentDescription = if (state.playing) "Jeda" else "Putar")
        }
        Text("${clock(state.time)} / ${clock(state.duration)}", style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
        Slider(
            value = if (state.duration > 0) (state.time / state.duration).toFloat().coerceIn(0f, 1f) else 0f,
            onValueChange = { if (state.duration > 0) onSeek(it * state.duration) },
            enabled = state.duration > 0,
            colors = SliderDefaults.colors(thumbColor = MaterialTheme.colorScheme.primary, activeTrackColor = MaterialTheme.colorScheme.primary, inactiveTrackColor = NgomtenTheme.colors.border),
            modifier = Modifier.weight(1f),
        )
    }
}

private fun clock(seconds: Double): String {
    val s = seconds.coerceAtLeast(0.0).toInt()
    return "%d:%02d".format(s / 60, s % 60)
}

/** Teks · Gaya · Logo · Media (the panels this template has) · Lainnya (the rest, in the web editor). */
@Composable
private fun TaskBar(onTask: (String) -> Unit, onMore: () -> Unit, hasFields: (String) -> Boolean, hasTimeline: Boolean) {
    Column {
        HorizontalDivider(color = NgomtenTheme.colors.border)
        Row(Modifier.fillMaxWidth().navigationBarsPadding().heightIn(min = 72.dp), verticalAlignment = Alignment.CenterVertically) {
            TaskItem(Icons.Outlined.TextFields, "Teks", { onTask("teks") }, Modifier.weight(1f))
            if (hasFields("gaya")) TaskItem(Icons.Outlined.Palette, "Gaya", { onTask("gaya") }, Modifier.weight(1f))
            if (hasFields("logo")) TaskItem(Icons.Outlined.Star, "Logo", { onTask("logo") }, Modifier.weight(1f))
            if (hasFields("media")) TaskItem(Icons.Outlined.Image, "Media", { onTask("media") }, Modifier.weight(1f))
            if (hasTimeline) TaskItem(Icons.Outlined.Schedule, "Waktu", { onTask("waktu") }, Modifier.weight(1f))
            TaskItem(Icons.Outlined.MoreHoriz, "Lainnya", onMore, Modifier.weight(1f))
        }
    }
}

/** A panel of the template's fields under the preview (Gaya, Logo, Media). */
@Composable
private fun FieldsPanel(title: String, fields: List<com.ngomten.app.data.EditorFieldDto>, hint: String?, config: kotlinx.serialization.json.JsonObject, onChange: (String, kotlinx.serialization.json.JsonElement?) -> Unit, onDone: () -> Unit) {
    Surface(color = MaterialTheme.colorScheme.surfaceContainerLowest, shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp), shadowElevation = 6.dp) {
        Column(Modifier.fillMaxWidth().heightIn(max = 440.dp).navigationBarsPadding()) {
            Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 12.dp, top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(title, style = MaterialTheme.typography.headlineSmall, modifier = Modifier.weight(1f))
                TextButton(onClick = onDone) { Text("Selesai") }
            }
            Column(Modifier.verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                hint?.let { Hint(it) }
                FieldGroups(fields, config) { key, value -> onChange(key, value) }
            }
        }
    }
}

@Composable
private fun TaskItem(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, onClick: () -> Unit, modifier: Modifier) {
    Column(modifier.clip(RoundedCornerShape(12.dp)).clickable(onClick = onClick).padding(vertical = 8.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Icon(icon, contentDescription = null)
        Text(label, style = MaterialTheme.typography.labelMedium)
    }
}

/**
 * The Teks panel under the preview (the preview stays visible): Judul with Tebal and Saran AI,
 * Sumber, Kategori as chips. Every change shows in the preview at once and saves by itself.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun TeksPanel(vm: NativeEditorViewModel, state: NativeEditorState, focusField: androidx.compose.runtime.MutableState<String?>, onDone: () -> Unit) {
    val headline = vm.text("headline")
    var judul by remember { mutableStateOf(TextFieldValue(headline, TextRange(headline.length))) }
    // Undo/redo (or a reload) changes the text from outside the field.
    LaunchedEffect(headline) { if (judul.text != headline) judul = TextFieldValue(headline, TextRange(headline.length)) }
    val focus = remember { mapOf("judul" to FocusRequester(), "sumber" to FocusRequester(), "kategori" to FocusRequester()) }
    LaunchedEffect(focusField.value) { focusField.value?.let { runCatching { focus[it]?.requestFocus() } } }

    Surface(color = MaterialTheme.colorScheme.surfaceContainerLowest, shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp), shadowElevation = 6.dp) {
        Column(Modifier.fillMaxWidth().heightIn(max = 460.dp).imePadding().navigationBarsPadding()) {
            Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 12.dp, top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("Teks", style = MaterialTheme.typography.headlineSmall, modifier = Modifier.weight(1f))
                TextButton(onClick = onDone) { Text("Selesai") }
            }
            Column(Modifier.verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Section("Judul") {
                    OutlinedTextField(
                        value = judul,
                        onValueChange = { judul = it; if (it.text != headline) vm.setText("headline", it.text) },
                        minLines = 3,
                        maxLines = 6,
                        shape = RoundedCornerShape(12.dp),
                        colors = fieldColors(),
                        modifier = Modifier.fillMaxWidth().focusRequester(focus.getValue("judul")),
                    )
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick = { judul = toggleBold(judul); vm.setText("headline", judul.text) }, shape = RoundedCornerShape(10.dp), contentPadding = ButtonDefaults.TextButtonContentPadding) {
                            Icon(Icons.Outlined.FormatBold, contentDescription = null, modifier = Modifier.size(18.dp))
                            Text("Tebal", modifier = Modifier.padding(start = 4.dp))
                        }
                        OutlinedButton(onClick = vm::suggestTitles, enabled = !state.ideasLoading, shape = RoundedCornerShape(10.dp), contentPadding = ButtonDefaults.TextButtonContentPadding) {
                            if (state.ideasLoading) CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp)
                            else Icon(Icons.Outlined.AutoAwesome, contentDescription = null, modifier = Modifier.size(18.dp))
                            Text("Saran AI", modifier = Modifier.padding(start = 4.dp))
                        }
                        Box(Modifier.weight(1f))
                        val words = judul.text.replace("**", "").split(Regex("\\s+")).count { it.isNotBlank() }
                        Text("$words kata", style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
                    }
                    Hint("Pilih kata lalu tekan Tebal (jadi **teks**).")
                    if (state.ideas.isNotEmpty() || state.ideasMessage != null) Ideas(state, onPick = { vm.setText("headline", it); vm.clearIdeas() }, onClose = vm::clearIdeas)
                }
                Section("Sumber") {
                    OutlinedTextField(
                        value = vm.text("source"),
                        onValueChange = { vm.setText("source", it) },
                        singleLine = true,
                        placeholder = { Text("Pemilik karya atau akun asal") },
                        shape = RoundedCornerShape(12.dp),
                        colors = fieldColors(),
                        modifier = Modifier.fillMaxWidth().focusRequester(focus.getValue("sumber")),
                    )
                }
                Section("Kategori") {
                    val categories = splitCategories(vm.text("category"))
                    if (categories.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        categories.forEach { name ->
                            InputChip(
                                selected = false,
                                onClick = { vm.setText("category", (categories - name).joinToString(", ")) },
                                label = { Text(name) },
                                trailingIcon = { Icon(Icons.Outlined.Close, contentDescription = "Hapus $name", modifier = Modifier.size(16.dp)) },
                                shape = RoundedCornerShape(999.dp),
                                colors = InputChipDefaults.inputChipColors(),
                            )
                        }
                    }
                    var adding by remember { mutableStateOf("") }
                    OutlinedTextField(
                        value = adding,
                        onValueChange = { adding = it.replace(",", "") },
                        singleLine = true,
                        placeholder = { Text("Tambah kategori") },
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                        keyboardActions = KeyboardActions(onDone = {
                            if (adding.isNotBlank()) { vm.setText("category", (categories + adding.trim()).joinToString(", ")); adding = "" }
                        }),
                        shape = RoundedCornerShape(12.dp),
                        colors = fieldColors(),
                        modifier = Modifier.fillMaxWidth().focusRequester(focus.getValue("kategori")),
                    )
                    Hint("Setiap kategori jadi satu badge di desain.")
                }
            }
        }
    }
}

@Composable
private fun Ideas(state: NativeEditorState, onPick: (String) -> Unit, onClose: () -> Unit) {
    Column(Modifier.fillMaxWidth().border(1.dp, NgomtenTheme.colors.border, RoundedCornerShape(12.dp)).padding(4.dp)) {
        Row(Modifier.padding(start = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Saran AI", style = MaterialTheme.typography.labelLarge, modifier = Modifier.weight(1f))
            IconButton(onClick = onClose) { Icon(Icons.Outlined.Close, contentDescription = "Tutup saran") }
        }
        state.ideasMessage?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground, modifier = Modifier.padding(start = 10.dp, end = 10.dp, bottom = 10.dp)) }
        state.ideas.forEach { idea ->
            Text(
                idea.replace("**", ""),
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).clickable { onPick(idea) }.padding(horizontal = 10.dp, vertical = 12.dp),
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MoreSheet(onDismiss: () -> Unit, onWebEditor: () -> Unit) {
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = MaterialTheme.colorScheme.background) {
        Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 24.dp).navigationBarsPadding(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Lainnya", style = MaterialTheme.typography.headlineSmall)
            Text("Sisipan gambar baru, subtitle, dan ganti media menyusul di editor aplikasi. Untuk sekarang diatur di editor web; perubahan di sini sudah tersimpan.", style = MaterialTheme.typography.bodyMedium, color = NgomtenTheme.colors.mutedForeground)
            OutlinedButton(onClick = onWebEditor, modifier = Modifier.fillMaxWidth().height(52.dp), shape = RoundedCornerShape(999.dp)) {
                Icon(Icons.AutoMirrored.Outlined.OpenInNew, contentDescription = null, modifier = Modifier.size(18.dp))
                Text("Buka di editor web", modifier = Modifier.padding(start = 8.dp))
            }
        }
    }
}

@Composable
private fun Section(title: String, content: @Composable ColumnScope.() -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(title, style = MaterialTheme.typography.titleSmall)
        content()
    }
}

@Composable
private fun Hint(text: String) {
    Text(text, style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
}

@Composable
private fun fieldColors() = OutlinedTextFieldDefaults.colors(
    focusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
    unfocusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
    unfocusedBorderColor = NgomtenTheme.colors.border,
    focusedBorderColor = MaterialTheme.colorScheme.onSurface,
)

/** "Esports, PMGC 2026" → badges, split as the renderers do (comma or slash). */
fun splitCategories(text: String): List<String> = text.split(Regex("[,/]")).map { it.trim() }.filter { it.isNotEmpty() }

/** **…** around the selected words, or taken off when they already have it. */
fun toggleBold(value: TextFieldValue): TextFieldValue {
    val text = value.text
    val start = minOf(value.selection.start, value.selection.end)
    val end = maxOf(value.selection.start, value.selection.end)
    if (start == end) return value
    val wrapped = start >= 2 && end + 2 <= text.length && text.substring(start - 2, start) == "**" && text.substring(end, end + 2) == "**"
    return if (wrapped) {
        TextFieldValue(text.removeRange(end, end + 2).removeRange(start - 2, start), TextRange(start - 2, end - 2))
    } else {
        TextFieldValue(text.substring(0, start) + "**" + text.substring(start, end) + "**" + text.substring(end), TextRange(start + 2, end + 2))
    }
}
