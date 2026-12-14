package com.ngomten.app.ui.content

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.dp
import com.ngomten.app.data.CaptionDto
import com.ngomten.app.data.CaptionPatchRequest
import com.ngomten.app.data.WorkIdentityDto
import com.ngomten.app.ui.components.IdentityEditor
import com.ngomten.app.ui.components.cleaned
import com.ngomten.app.ui.components.identityLabel
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import com.ngomten.app.data.CaptionJobDto
import com.ngomten.app.ui.components.PaperCard
import com.ngomten.app.ui.components.PrimaryButton
import com.ngomten.app.ui.theme.NgomtenTheme

/** The three caption modes of the web's caption form (caption-engine modes.ts). */
enum class CaptionMode(val id: String, val label: String, val hint: String) {
    Berita("berita", "Berita", "Kabar singkat dan informatif."),
    Informatif("informatif", "Informatif", "Menjelaskan apa yang terjadi, santai dan singkat."),
    Referensi("referensi", "Ikuti referensi", "Mengikuti isi, nada, dan panjang Referensi."),
}

/** Stage labels and progress, as the web shows them (CAPTION_GENERATION_STAGES). */
private fun stageOf(job: CaptionJobDto): Pair<String, Float> = when (job.stage) {
    "retry" -> "AI belum menjawab, mencoba lagi otomatis…" to 0.15f
    "facts" -> "Mencari fakta…" to 0.30f
    "writing" -> "Menulis 3 pilihan…" to 0.65f
    "checking" -> "Memeriksa fakta…" to 0.90f
    else -> "Menunggu giliran…" to 0.10f
}

/**
 * Caption on Detail konten: the active caption (Salin), "Buat caption" (mode + Referensi →
 * three options written on the server), the run's progress, then the options to pick from.
 */
@Composable
fun CaptionSection(
    captions: List<CaptionDto>,
    job: CaptionJobDto?,
    busy: Boolean,
    initialContext: String?,
    onStart: (mode: String, context: String) -> Unit,
    onApply: (n: Int) -> Unit,
    onDismiss: () -> Unit,
    onSaveParts: (captionId: String, patch: CaptionPatchRequest) -> Unit,
    onCopied: () -> Unit,
) {
    val clipboard = LocalClipboardManager.current
    val active = captions.maxByOrNull { it.createdAt.orEmpty() }
    var sheet by remember { mutableStateOf(false) }
    var editing by remember { mutableStateOf(false) }
    val running = job != null && (job.status == "queued" || job.status == "running")

    PaperCard {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row {
                Text("Caption", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                if (captions.size > 1) Text("${captions.size} versi", style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
            }

            when {
                job != null && running -> {
                    val (label, progress) = stageOf(job)
                    Text(label, style = MaterialTheme.typography.bodyMedium)
                    LinearProgressIndicator(progress = { progress }, modifier = Modifier.fillMaxWidth(), trackColor = NgomtenTheme.colors.divider)
                    val wait = listOfNotNull(
                        job.queue?.takeIf { it.position > 0 }?.let { "Antrean ${it.position} dari ${it.total}" },
                        job.etaSeconds?.takeIf { it > 0 }?.let { "sekitar ${if (it < 60) "$it detik" else "${(it + 30) / 60} menit"}" },
                    ).joinToString(" · ")
                    if (wait.isNotEmpty()) Text(wait, style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
                    Text("Boleh tinggalkan halaman ini; pilihannya tetap ada saat kembali.", style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
                }
                job != null && job.status == "ready" && job.previews.isNotEmpty() -> Options(job, busy, onApply, onDismiss)
                job != null && job.status == "failed" -> {
                    Text(job.error ?: "Caption gagal dibuat.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                    Row {
                        TextButton(onClick = { sheet = true }) { Text("Coba lagi") }
                        TextButton(onClick = onDismiss) { Text("Tutup") }
                    }
                }
            }

            if (!running && job?.status != "ready") {
                if (active == null) {
                    Text("Belum ada caption.", style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
                } else {
                    Text(active.renderedContent, style = MaterialTheme.typography.bodyMedium)
                }
                HorizontalDivider(color = NgomtenTheme.colors.divider)
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    if (active != null) TextButton(onClick = { clipboard.setText(AnnotatedString(active.renderedContent)); onCopied() }) {
                        Icon(Icons.Outlined.ContentCopy, contentDescription = null, modifier = Modifier.padding(end = 6.dp).size(18.dp))
                        Text("Salin")
                    }
                    if (active != null && active.structuredContent != null) TextButton(onClick = { editing = true }, enabled = !busy) {
                        Icon(Icons.Outlined.Edit, contentDescription = null, modifier = Modifier.padding(end = 6.dp).size(18.dp))
                        Text("Edit")
                    }
                    TextButton(onClick = { sheet = true }, enabled = !busy) {
                        Icon(Icons.Outlined.AutoAwesome, contentDescription = null, modifier = Modifier.padding(end = 6.dp).size(18.dp))
                        Text(if (active == null) "Buat caption" else "Buat baru")
                    }
                }
            }
        }
    }

    if (editing && active != null) EditPartsSheet(
        caption = active,
        busy = busy,
        onDismiss = { editing = false },
        onSave = { patch -> editing = false; onSaveParts(active.id, patch) },
    )

    if (sheet) CaptionSheet(
        initialContext = initialContext.orEmpty(),
        busy = busy,
        onDismiss = { sheet = false },
        onStart = { mode, context -> sheet = false; onStart(mode, context) },
    )
}

@Composable
private fun Options(job: CaptionJobDto, busy: Boolean, onApply: (Int) -> Unit, onDismiss: () -> Unit) {
    var picked by remember(job.id) { mutableIntStateOf(0) }
    Text(
        if (job.usedAI == false) "AI tidak menjawab: ini pilihan dari template. Periksa dulu sebelum dipakai." else "3 pilihan baru. Pilih satu untuk dipakai.",
        style = MaterialTheme.typography.bodySmall,
        color = if (job.usedAI == false) NgomtenTheme.colors.onWarn else NgomtenTheme.colors.mutedForeground,
    )
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        job.previews.forEachIndexed { i, _ ->
            FilterChip(
                selected = picked == i,
                onClick = { picked = i },
                label = { Text("Pilihan ${i + 1}") },
                shape = RoundedCornerShape(999.dp),
                colors = FilterChipDefaults.filterChipColors(selectedContainerColor = MaterialTheme.colorScheme.primary, selectedLabelColor = MaterialTheme.colorScheme.onPrimary),
            )
        }
    }
    Text(
        job.previews[picked.coerceIn(job.previews.indices)],
        style = MaterialTheme.typography.bodyMedium,
        modifier = Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceVariant, RoundedCornerShape(12.dp)).padding(12.dp),
    )
    PrimaryButton("Pakai pilihan ${picked + 1}", onClick = { onApply(picked + 1) }, loading = busy, modifier = Modifier.fillMaxWidth())
    TextButton(onClick = onDismiss) { Text("Tetap pakai caption sekarang") }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CaptionSheet(initialContext: String, busy: Boolean, onDismiss: () -> Unit, onStart: (String, String) -> Unit) {
    var mode by rememberSaveable { mutableStateOf(if (initialContext.isNotBlank()) CaptionMode.Referensi else CaptionMode.Berita) }
    var context by rememberSaveable { mutableStateOf(initialContext) }
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = MaterialTheme.colorScheme.background) {
        Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp).navigationBarsPadding(), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Text("Buat caption", style = MaterialTheme.typography.headlineSmall)
            SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                CaptionMode.entries.forEachIndexed { i, item ->
                    SegmentedButton(
                        selected = mode == item,
                        onClick = { mode = item },
                        shape = SegmentedButtonDefaults.itemShape(i, CaptionMode.entries.size),
                        colors = SegmentedButtonDefaults.colors(
                            activeContainerColor = MaterialTheme.colorScheme.primary,
                            activeContentColor = MaterialTheme.colorScheme.onPrimary,
                            inactiveBorderColor = NgomtenTheme.colors.border,
                            activeBorderColor = MaterialTheme.colorScheme.primary,
                        ),
                        icon = {},
                    ) { Text(item.label, maxLines = 1) }
                }
            }
            Text(mode.hint, style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
            OutlinedTextField(
                value = context,
                onValueChange = { context = it },
                label = { Text(if (mode == CaptionMode.Referensi) "Referensi" else "Referensi (opsional)") },
                placeholder = { Text("Contoh caption, catatan, atau \"Anime: Frieren\"") },
                minLines = 4,
                maxLines = 10,
                shape = RoundedCornerShape(14.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
                    unfocusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
                    unfocusedBorderColor = NgomtenTheme.colors.border,
                    focusedBorderColor = MaterialTheme.colorScheme.onSurface,
                ),
                modifier = Modifier.fillMaxWidth().heightIn(min = 120.dp),
            )
            Text("Baris seperti \"Anime: Frieren\" atau \"Game: …\" dipakai untuk mencari fakta karyanya.", style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
            PrimaryButton(
                "Buat 3 pilihan",
                onClick = { onStart(mode.id, context) },
                enabled = mode != CaptionMode.Referensi || context.isNotBlank(),
                loading = busy,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

/** Judul, Pembuka, Isi, Ajakan and Hashtag of a caption (caption-engine CAPTION_PARTS). */
private data class Parts(val headline: String, val hook: String, val body: String, val engagement: String, val hashtags: String)

private fun partsOf(caption: CaptionDto): Parts {
    val obj = caption.structuredContent as? JsonObject
    fun text(key: String) = (obj?.get(key) as? JsonPrimitive)?.contentOrNull.orEmpty()
    val tags = (obj?.get("hashtags") as? JsonArray)?.mapNotNull { (it as? JsonPrimitive)?.contentOrNull }.orEmpty()
    return Parts(text("headline"), text("hook"), text("body"), text("engagement"), tags.joinToString(" "))
}

/** "anime  #OnePiece rilis" → ["#anime", "#onepiece", "#rilis"]: lower case, one # each, no repeats. */
private fun hashtagList(text: String): List<String> =
    text.split(Regex("[\\s,]+")).map { it.trim().trimStart('#') }.filter { it.isNotEmpty() }.map { "#" + it.lowercase() }.distinct()

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun EditPartsSheet(caption: CaptionDto, busy: Boolean, onDismiss: () -> Unit, onSave: (CaptionPatchRequest) -> Unit) {
    val before = remember(caption.id) { partsOf(caption) }
    var headline by rememberSaveable(caption.id) { mutableStateOf(before.headline) }
    var hook by rememberSaveable(caption.id) { mutableStateOf(before.hook) }
    var body by rememberSaveable(caption.id) { mutableStateOf(before.body) }
    var engagement by rememberSaveable(caption.id) { mutableStateOf(before.engagement) }
    var hashtags by rememberSaveable(caption.id) { mutableStateOf(before.hashtags) }
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = MaterialTheme.colorScheme.background) {
        Column(
            Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp).navigationBarsPadding().verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("Edit caption", style = MaterialTheme.typography.headlineSmall)
            Text("Disimpan sebagai versi baru; versi sekarang tetap ada.", style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
            PartField("Judul", "Jadi judul konten dan desain; tidak ikut di teks unggahan.", headline, { headline = it }, lines = 1)
            PartField("Pembuka", "Paragraf pertama, yang terbaca di feed.", hook, { hook = it })
            PartField("Isi", "Penjelasan singkat, boleh 1–2 paragraf.", body, { body = it }, lines = 4)
            PartField("Ajakan", "Pertanyaan untuk pembaca.", engagement, { engagement = it })
            PartField("Hashtag", "Tepat 5, huruf kecil, dipisah spasi.", hashtags, { hashtags = it })
            val tagCount = hashtagList(hashtags).size
            if (tagCount != 5) Text("Sekarang $tagCount hashtag.", style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.onWarn)
            PrimaryButton(
                "Simpan",
                onClick = {
                    // Only the parts that changed.
                    onSave(CaptionPatchRequest(
                        headline = headline.trim().takeIf { it != before.headline },
                        hook = hook.trim().takeIf { it != before.hook },
                        body = body.trim().takeIf { it != before.body },
                        engagement = engagement.trim().takeIf { it != before.engagement },
                        hashtags = hashtagList(hashtags).takeIf { it != hashtagList(before.hashtags) },
                    ))
                },
                enabled = listOf(headline != before.headline, hook != before.hook, body != before.body, engagement != before.engagement, hashtags != before.hashtags).any { it },
                loading = busy,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@Composable
private fun PartField(label: String, hint: String, value: String, onChange: (String) -> Unit, lines: Int = 2) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        OutlinedTextField(
            value = value,
            onValueChange = onChange,
            label = { Text(label) },
            singleLine = lines == 1,
            minLines = lines,
            maxLines = if (lines == 1) 1 else 12,
            shape = RoundedCornerShape(14.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
                unfocusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
                unfocusedBorderColor = NgomtenTheme.colors.border,
                focusedBorderColor = MaterialTheme.colorScheme.onSurface,
            ),
            modifier = Modifier.fillMaxWidth(),
        )
        Text(hint, style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
    }
}

/** Identitas on Detail konten: what the caption is about, with Ubah. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun IdentityCard(identity: WorkIdentityDto?, busy: Boolean, onSave: (WorkIdentityDto) -> Unit) {
    var editing by remember { mutableStateOf(false) }
    PaperCard {
        Row(Modifier.padding(start = 16.dp, end = 4.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Identitas", style = MaterialTheme.typography.titleSmall)
                Text(identityLabel(identity) ?: "Belum diisi", style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
            }
            TextButton(onClick = { editing = true }, enabled = !busy) { Text(if (identityLabel(identity) == null) "Isi" else "Ubah") }
        }
    }
    if (editing) {
        var value by remember { mutableStateOf(identity ?: WorkIdentityDto()) }
        ModalBottomSheet(onDismissRequest = { editing = false }, containerColor = MaterialTheme.colorScheme.background) {
            Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp).navigationBarsPadding(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Identitas", style = MaterialTheme.typography.headlineSmall)
                Text("Untuk mencari fakta caption dan badge desain. Berlaku untuk caption berikutnya.", style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
                IdentityEditor(value, { value = it })
                PrimaryButton("Simpan", onClick = { editing = false; onSave(value.cleaned()) }, loading = busy, modifier = Modifier.fillMaxWidth())
            }
        }
    }
}
