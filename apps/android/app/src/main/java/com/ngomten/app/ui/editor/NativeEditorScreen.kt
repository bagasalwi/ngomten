package com.ngomten.app.ui.editor

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.Redo
import androidx.compose.material.icons.automirrored.outlined.Undo
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.ngomten.app.editor.NativeEditorViewModel
import com.ngomten.app.editor.PreviewSurface
import com.ngomten.app.editor.SaveState
import com.ngomten.app.ui.LocalServer
import com.ngomten.app.ui.LocalSession
import com.ngomten.app.ui.components.LoadingBox
import com.ngomten.app.ui.components.MessageBox
import com.ngomten.app.ui.components.PrimaryButton
import com.ngomten.app.ui.theme.NgomtenTheme

/**
 * The native editor (Tahap 1, uji coba): the design drawn by the server's preview kit, Judul,
 * Sumber and Kategori as native fields, tap a part to edit it, undo/redo, saved by itself.
 * Templates it does not draw yet open the web editor ([onWebEditor]).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NativeEditorScreen(outputId: String, onClose: () -> Unit, onWebEditor: () -> Unit) {
    val session = LocalSession.current
    val server = LocalServer.current
    val vm: NativeEditorViewModel = viewModel(key = "native:$outputId") { NativeEditorViewModel(session, outputId) }
    val state by vm.state.collectAsState()
    val close = { vm.close(onClose) }
    BackHandler(onBack = close)

    val focus = remember { mapOf("judul" to FocusRequester(), "sumber" to FocusRequester(), "kategori" to FocusRequester()) }
    LaunchedEffect(state.selected) { state.selected?.let { focus[it]?.runCatching { requestFocus() } } }

    Scaffold(
        topBar = {
            TopAppBar(
                navigationIcon = { IconButton(onClick = close) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "Kembali") } },
                title = {
                    Column {
                        Text(state.data?.output?.name ?: "Editor", style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        SaveLine(state.save)
                    }
                },
                actions = {
                    IconButton(onClick = vm::undo, enabled = state.canUndo) { Icon(Icons.AutoMirrored.Outlined.Undo, contentDescription = "Urungkan") }
                    IconButton(onClick = vm::redo, enabled = state.canRedo) { Icon(Icons.AutoMirrored.Outlined.Redo, contentDescription = "Ulangi") }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background),
            )
        },
        containerColor = MaterialTheme.colorScheme.background,
    ) { padding ->
        val data = state.data
        when {
            state.loading && data == null -> LoadingBox(Modifier.padding(padding))
            data == null -> MessageBox("Editor tidak bisa dibuka", state.error, "Coba lagi", vm::load, Modifier.padding(padding))
            !data.supported -> MessageBox("Belum di editor native", "Template ini masih diedit di editor web.", "Buka editor web", onWebEditor, Modifier.padding(padding))
            else -> Column(Modifier.fillMaxSize().padding(padding).imePadding()) {
                if (state.save == SaveState.Conflict) {
                    Row(Modifier.fillMaxWidth().background(NgomtenTheme.colors.warnContainer).padding(start = 16.dp, end = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(state.saveError ?: "Desain ini baru diubah di tempat lain.", style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.onWarn, modifier = Modifier.weight(1f).padding(vertical = 10.dp))
                        TextButton(onClick = vm::load) { Text("Muat ulang") }
                    }
                }
                // Neutral grey stage (DESIGN.md --canvas): the post's own colours read true.
                val stage = if (MaterialTheme.colorScheme.background.red < 0.5f) Color(0xFF3A3A3A) else Color(0xFFEFEFEF)
                PreviewSurface(
                    server = server,
                    kitUrl = data.kit.url,
                    payload = vm.payload(),
                    selected = state.selected,
                    stageColor = stage,
                    onLayout = vm::setLayout,
                    onTap = vm::select,
                    onError = { },
                    modifier = Modifier.weight(1f).fillMaxWidth().background(stage),
                )
                HorizontalDivider(color = NgomtenTheme.colors.border)
                Column(
                    Modifier.heightIn(max = 320.dp).verticalScroll(rememberScrollState()).navigationBarsPadding().padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Text("Teks", style = MaterialTheme.typography.titleMedium)
                    Field("Judul", vm.text("headline"), { vm.setText("headline", it) }, focus.getValue("judul"), lines = 3, hint = "Tebalkan dengan **dua bintang**.")
                    Field("Sumber", vm.text("source"), { vm.setText("source", it) }, focus.getValue("sumber"))
                    Field("Kategori", vm.text("category"), { vm.setText("category", it) }, focus.getValue("kategori"))
                    if (state.selected == "logo" || state.selected == "footer") {
                        Text("Logo dan footer diatur di Brand untuk sekarang.", style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
                    }
                    if (state.save == SaveState.Failed) PrimaryButton("Simpan lagi", onClick = { vm.close {} }, modifier = Modifier.fillMaxWidth())
                }
            }
        }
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
private fun Field(label: String, value: String, onChange: (String) -> Unit, focus: FocusRequester, lines: Int = 1, hint: String? = null) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        OutlinedTextField(
            value = value,
            onValueChange = onChange,
            label = { Text(label) },
            singleLine = lines == 1,
            minLines = lines,
            maxLines = if (lines == 1) 1 else 6,
            shape = RoundedCornerShape(12.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
                unfocusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
                unfocusedBorderColor = NgomtenTheme.colors.border,
                focusedBorderColor = MaterialTheme.colorScheme.onSurface,
            ),
            modifier = Modifier.fillMaxWidth().focusRequester(focus),
        )
        hint?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground) }
    }
}
