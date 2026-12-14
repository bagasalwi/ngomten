package com.ngomten.app.ui.create

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.border
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.material.icons.outlined.KeyboardArrowUp
import com.ngomten.app.ui.components.identityLabel
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AddPhotoAlternate
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material.icons.outlined.Movie
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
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
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.viewmodel.compose.viewModel
import coil.compose.AsyncImage
import com.ngomten.app.data.OutputFormatDto
import com.ngomten.app.firstLink
import com.ngomten.app.ui.LocalSession
import com.ngomten.app.ui.SharedFiles
import com.ngomten.app.ui.components.IdentityEditor
import com.ngomten.app.ui.components.PrimaryButton
import com.ngomten.app.ui.theme.NgomtenTheme
import com.ngomten.app.upload.PickedFile

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CreateScreen(initialLink: String?, sharedFiles: Boolean, onClose: () -> Unit, onCreated: (String) -> Unit, onUploading: () -> Unit) {
    val session = LocalSession.current
    val context = LocalContext.current
    val vm: CreateViewModel = viewModel(key = "create:$initialLink:$sharedFiles") {
        val shared = if (sharedFiles) SharedFiles.pending.also { SharedFiles.pending = emptyList() } else emptyList()
        CreateViewModel(session, context.applicationContext, initialLink, shared)
    }
    val state by vm.state.collectAsState()

    val pickMedia = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(10)) { uris -> if (uris.isNotEmpty()) vm.addFiles(uris) }
    val uploading = {
        Toast.makeText(context, "Mengunggah di latar belakang. Lihat notifikasi.", Toast.LENGTH_LONG).show()
        onUploading()
    }
    // Uploads report in a notification: ask once; it uploads either way.
    val askNotifications = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { vm.create(onCreated, uploading) }
    val submit = {
        val needAsk = state.mode == StartMode.Files && Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        if (needAsk) askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS) else vm.create(onCreated, uploading)
    }

    CreateContent(
        state = state,
        editor = vm,
        onClose = onClose,
        onPickFiles = { pickMedia.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageAndVideo)) },
        onSubmit = submit,
        onOpenExisting = onCreated,
    )
}

/** Buat konten from its state (previews and screenshots render this with a do-nothing editor). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CreateContent(
    state: CreateState,
    editor: CreateEditor,
    onClose: () -> Unit,
    onPickFiles: () -> Unit,
    onSubmit: () -> Unit,
    onOpenExisting: (String) -> Unit,
) {
    val clipboard = LocalClipboardManager.current
    var templatesFor by remember { mutableStateOf<OutputFormatDto?>(null) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Buat konten", style = MaterialTheme.typography.titleLarge) },
                navigationIcon = { IconButton(onClick = onClose) { Icon(Icons.Outlined.Close, contentDescription = "Tutup") } },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background),
            )
        },
        containerColor = MaterialTheme.colorScheme.background,
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).imePadding()) {
            Column(
                Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 4.dp),
                verticalArrangement = Arrangement.spacedBy(20.dp),
            ) {
                Section("Mulai dari") {
                    Segments(StartMode.entries, state.mode, { it.label }, editor::setMode)
                    when (state.mode) {
                        StartMode.Link -> {
                            Field(
                                value = state.link,
                                onChange = editor::setLink,
                                placeholder = "https://…",
                                leading = { Icon(Icons.Outlined.Link, contentDescription = null) },
                                trailing = { TextButton(onClick = { clipboard.getText()?.text?.let { editor.setLink(firstLink(it) ?: it) } }) { Text("Tempel") } },
                                keyboard = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Done),
                            )
                            Hint("Link post, video, atau artikel. Bisa juga: Bagikan di Instagram, TikTok, atau X, lalu pilih Ngomten.")
                        }
                        StartMode.Files -> {
                            if (state.files.isNotEmpty()) Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                state.files.forEach { file -> FileThumb(file, onRemove = { editor.removeFile(file) }) }
                            }
                            OutlinedButton(
                                onClick = onPickFiles,
                                modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
                                shape = RoundedCornerShape(14.dp),
                            ) {
                                Icon(Icons.Outlined.AddPhotoAlternate, contentDescription = null, modifier = Modifier.padding(end = 8.dp))
                                Text(if (state.files.isEmpty()) "Pilih foto atau video" else "Tambah file")
                            }
                            Hint("Sampai 10 file: gambar 20 MB, video 300 MB. Diunggah di latar belakang; boleh tutup aplikasi.")
                        }
                        StartMode.Text -> Field(
                            value = state.text,
                            onChange = editor::setText,
                            placeholder = "Tulis atau tempel teks: berita, thread, atau catatan",
                            minLines = 5,
                        )
                        StartMode.Template -> {
                            Hint("Desain kosong dari template, diisi sendiri di editor. Tanpa link atau file.")
                            val imageFormats = state.formats.filter { it.id == "single" || it.id == "carousel" }
                            if (imageFormats.isNotEmpty()) Segments(imageFormats, imageFormats.firstOrNull { it.id == state.templateFormat } ?: imageFormats.first(), { it.label }) { editor.setTemplateFormat(it.id) }
                            val format = imageFormats.firstOrNull { it.id == state.templateFormat }
                            if (format == null) Hint("Memuat template…")
                            else if (format.templates.isEmpty()) Hint("Belum ada template aktif untuk format ini.")
                            else Column {
                                format.templates.forEach { template ->
                                    val selected = state.templateId == template.id
                                    Row(
                                        Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                                            .background(if (selected) NgomtenTheme.colors.selected else Color.Transparent)
                                            .clickable { editor.setTemplateId(template.id) }.heightIn(min = 52.dp).padding(horizontal = 12.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Column(Modifier.weight(1f)) {
                                            Text(template.name, style = MaterialTheme.typography.bodyMedium)
                                            val note = if (template.frequent) "Sering dipakai" else if (template.id.startsWith("layer:")) "Template buatan" else null
                                            if (note != null) Text(note, style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
                                        }
                                        if (selected) Icon(Icons.Outlined.Check, contentDescription = "Dipilih")
                                    }
                                }
                            }
                        }
                    }
                }

                if (state.mode != StartMode.Template) {

                Section("Buat juga") {
                    if (state.formats.isEmpty()) Hint("Memuat template…")
                    state.formats.forEach { format ->
                        val on = state.plan.containsKey(format.id)
                        Column {
                            Row(
                                Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).clickable(enabled = format.templates.isNotEmpty()) { editor.toggleFormat(format) }.heightIn(min = 52.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Checkbox(checked = on, onCheckedChange = { editor.toggleFormat(format) }, enabled = format.templates.isNotEmpty(),
                                    colors = CheckboxDefaults.colors(checkedColor = MaterialTheme.colorScheme.primary, checkmarkColor = MaterialTheme.colorScheme.onPrimary))
                                Column(Modifier.weight(1f)) {
                                    Text(format.label, style = MaterialTheme.typography.bodyMedium)
                                    Text(if (format.templates.isEmpty()) "Belum ada template aktif" else format.hint, style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
                                }
                            }
                            if (on) {
                                val chosen = format.templates.firstOrNull { it.id == state.plan[format.id] }
                                // The chosen template as a picker under its format (opens the list).
                                Row(
                                    Modifier.padding(start = 48.dp).fillMaxWidth().clip(RoundedCornerShape(10.dp))
                                        .border(1.dp, NgomtenTheme.colors.border, RoundedCornerShape(10.dp))
                                        .clickable { templatesFor = format }.heightIn(min = 48.dp).padding(horizontal = 12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column(Modifier.weight(1f)) {
                                        Text("Template", style = MaterialTheme.typography.labelSmall, color = NgomtenTheme.colors.mutedForeground)
                                        Text(chosen?.name ?: "Pilih template", style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    }
                                    Icon(Icons.Outlined.KeyboardArrowDown, contentDescription = "Ganti template", tint = NgomtenTheme.colors.mutedForeground)
                                }
                            }
                        }
                    }
                    if (!state.planTouched) Hint("Pilihan bawaan sesuai sumbernya. Ubah kalau perlu.")
                }

                // Opsi lain, as on the web: closed unless something in it is filled in.
                var more by rememberSaveable { mutableStateOf(state.context.isNotBlank() || state.identity.title.isNotBlank()) }
                Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).border(1.dp, NgomtenTheme.colors.border, RoundedCornerShape(14.dp))) {
                    Row(
                        Modifier.fillMaxWidth().clickable { more = !more }.heightIn(min = 56.dp).padding(horizontal = 16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text("Opsi lain", style = MaterialTheme.typography.titleSmall)
                            Text(
                                listOfNotNull(state.kind.label, identityLabel(state.identity), if (state.context.isNotBlank()) "ada Referensi" else null).joinToString(" · "),
                                style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground, maxLines = 1, overflow = TextOverflow.Ellipsis,
                            )
                        }
                        Icon(if (more) Icons.Outlined.KeyboardArrowUp else Icons.Outlined.KeyboardArrowDown, contentDescription = if (more) "Tutup opsi lain" else "Buka opsi lain")
                    }
                    AnimatedVisibility(more) {
                        Column(Modifier.padding(start = 16.dp, end = 16.dp, bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
                        Section("Jenis sumber") { Segments(SourceKind.entries, state.kind, { it.label }, editor::setKind) }

                        Section("Identitas karya") {
                            IdentityEditor(state.identity, editor::setIdentity)
                            Hint("Untuk mencari fakta caption dan badge desain. Kosongkan kalau tidak tentang satu karya.")
                        }

                        Section("Referensi") {
                            Field(
                                value = state.context,
                                onChange = editor::setContext,
                                placeholder = "Catatan, contoh caption, atau \"Anime: Frieren\"",
                                minLines = 3,
                            )
                            Hint("Dipakai untuk caption pertama. Baris seperti \"Anime: …\" atau \"Game: …\" menyebut karyanya.")
                        }
                        }
                    }
                }
                }
                state.error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
                state.duplicateId?.let { id -> TextButton(onClick = { onOpenExisting(id) }) { Text("Buka konten yang sudah ada") } }
            }
            Column(Modifier.navigationBarsPadding().padding(16.dp)) {
                HorizontalDivider(color = NgomtenTheme.colors.border, modifier = Modifier.padding(bottom = 12.dp))
                state.preparing?.let { Hint("Menyiapkan file… ${(it * 100).toInt()}%", Modifier.padding(bottom = 8.dp)) }
                PrimaryButton(
                    when (state.mode) { StartMode.Files -> "Unggah dan buat"; StartMode.Template -> "Buat dari template"; else -> "Buat konten" },
                    onClick = onSubmit,
                    enabled = when (state.mode) {
                        StartMode.Link -> state.link.isNotBlank()
                        StartMode.Text -> state.text.isNotBlank()
                        StartMode.Files -> state.files.isNotEmpty()
                        StartMode.Template -> state.templateId != null
                    },
                    loading = state.busy,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }

    templatesFor?.let { format ->
        ModalBottomSheet(onDismissRequest = { templatesFor = null }, containerColor = MaterialTheme.colorScheme.background) {
            Column(Modifier.padding(bottom = 24.dp).verticalScroll(rememberScrollState())) {
                Text("Template ${format.label}", style = MaterialTheme.typography.headlineSmall, modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp))
                format.templates.forEach { template ->
                    val selected = state.plan[format.id] == template.id
                    Row(
                        Modifier.fillMaxWidth().clickable { editor.setTemplate(format.id, template.id); templatesFor = null }.heightIn(min = 56.dp).padding(horizontal = 16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(template.name, style = MaterialTheme.typography.bodyMedium)
                            if (template.frequent) Text("Sering dipakai", style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
                            else if (template.id.startsWith("layer:")) Text("Template buatan", style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
                        }
                        if (selected) Icon(Icons.Outlined.Check, contentDescription = "Dipilih")
                    }
                }
            }
        }
    }
}

@Composable
private fun Section(title: String, content: @Composable () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(title, style = MaterialTheme.typography.titleSmall)
        content()
    }
}

@Composable
private fun Hint(text: String, modifier: Modifier = Modifier) {
    Text(text, style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground, modifier = modifier)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun <T> Segments(items: List<T>, selected: T, label: (T) -> String, onSelect: (T) -> Unit) {
    SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
        items.forEachIndexed { i, item ->
            SegmentedButton(
                selected = selected == item,
                onClick = { onSelect(item) },
                shape = SegmentedButtonDefaults.itemShape(i, items.size),
                colors = SegmentedButtonDefaults.colors(
                    activeContainerColor = MaterialTheme.colorScheme.primary,
                    activeContentColor = MaterialTheme.colorScheme.onPrimary,
                    inactiveBorderColor = NgomtenTheme.colors.border,
                    activeBorderColor = MaterialTheme.colorScheme.primary,
                ),
                icon = {},
            ) { Text(label(item), maxLines = 1) }
        }
    }
}

@Composable
private fun Field(
    value: String,
    onChange: (String) -> Unit,
    placeholder: String,
    minLines: Int = 1,
    leading: (@Composable () -> Unit)? = null,
    trailing: (@Composable () -> Unit)? = null,
    keyboard: KeyboardOptions = KeyboardOptions.Default,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        placeholder = { Text(placeholder) },
        leadingIcon = leading,
        trailingIcon = trailing,
        singleLine = minLines == 1,
        minLines = minLines,
        maxLines = if (minLines == 1) 1 else 12,
        keyboardOptions = keyboard,
        shape = RoundedCornerShape(14.dp),
        colors = OutlinedTextFieldDefaults.colors(
            focusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
            unfocusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
            unfocusedBorderColor = NgomtenTheme.colors.border,
            focusedBorderColor = MaterialTheme.colorScheme.onSurface,
        ),
        modifier = Modifier.fillMaxWidth(),
    )
}

@Composable
private fun FileThumb(file: PickedFile, onRemove: () -> Unit) {
    Box(Modifier.size(88.dp).clip(RoundedCornerShape(12.dp)).background(Color(0xFF2A2622))) {
        if (file.isVideo) {
            Icon(Icons.Outlined.Movie, contentDescription = "Video", tint = Color(0xFFFFF6E5), modifier = Modifier.align(Alignment.Center))
        } else {
            AsyncImage(model = file.uri, contentDescription = file.name, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
        }
        Box(
            // 48dp to tap, a 28dp dot to see.
            Modifier.align(Alignment.TopEnd).size(48.dp).clickable(onClick = onRemove),
            contentAlignment = Alignment.Center,
        ) {
            Box(Modifier.size(28.dp).background(Color(0xCC1A1A1A), CircleShape), contentAlignment = Alignment.Center) {
                Icon(Icons.Outlined.Close, contentDescription = "Hapus ${file.name}", tint = Color.White, modifier = Modifier.size(16.dp))
            }
        }
    }
}
