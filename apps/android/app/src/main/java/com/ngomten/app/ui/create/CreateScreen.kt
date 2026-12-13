package com.ngomten.app.ui.create

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.ngomten.app.firstLink
import com.ngomten.app.ui.LocalSession
import com.ngomten.app.ui.components.PrimaryButton
import com.ngomten.app.ui.theme.NgomtenTheme

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CreateScreen(initialLink: String?, onClose: () -> Unit, onCreated: (String) -> Unit) {
    val session = LocalSession.current
    val vm: CreateViewModel = viewModel(key = "create:$initialLink") { CreateViewModel(session, initialLink) }
    val state by vm.state.collectAsState()
    val clipboard = LocalClipboardManager.current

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
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Link post, video, atau artikel", style = MaterialTheme.typography.titleSmall)
                    OutlinedTextField(
                        value = state.link,
                        onValueChange = vm::setLink,
                        placeholder = { Text("https://…") },
                        leadingIcon = { Icon(Icons.Outlined.Link, contentDescription = null) },
                        trailingIcon = {
                            TextButton(onClick = { clipboard.getText()?.text?.let { vm.setLink(firstLink(it) ?: it) } }) { Text("Tempel") }
                        },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Go),
                        shape = RoundedCornerShape(14.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
                            unfocusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
                            unfocusedBorderColor = NgomtenTheme.colors.border,
                            focusedBorderColor = MaterialTheme.colorScheme.onSurface,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Text(
                        "Bisa juga: tekan Bagikan di Instagram, TikTok, atau X, lalu pilih Ngomten.",
                        style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground,
                    )
                }

                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Jenis sumber", style = MaterialTheme.typography.titleSmall)
                    SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                        SourceKind.entries.forEachIndexed { i, kind ->
                            SegmentedButton(
                                selected = state.kind == kind,
                                onClick = { vm.setKind(kind) },
                                shape = SegmentedButtonDefaults.itemShape(i, SourceKind.entries.size),
                                colors = SegmentedButtonDefaults.colors(
                                    activeContainerColor = MaterialTheme.colorScheme.primary,
                                    activeContentColor = MaterialTheme.colorScheme.onPrimary,
                                    inactiveBorderColor = NgomtenTheme.colors.border,
                                    activeBorderColor = MaterialTheme.colorScheme.primary,
                                ),
                                icon = {},
                            ) { Text(kind.label) }
                        }
                    }
                }

                Row(
                    Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceVariant, RoundedCornerShape(14.dp)).padding(14.dp),
                ) {
                    Text(
                        "Template, file dari perangkat, dan Referensi caption menyusul di versi berikutnya. Untuk sekarang konten dibuat dengan desain bawaan workspace.",
                        style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground,
                    )
                }

                state.error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
                state.duplicateId?.let { id -> TextButton(onClick = { onCreated(id) }) { Text("Buka konten yang sudah ada") } }
            }
            Column(Modifier.navigationBarsPadding().padding(16.dp)) {
                HorizontalDivider(color = NgomtenTheme.colors.border, modifier = Modifier.padding(bottom = 12.dp))
                PrimaryButton(
                    "Buat konten",
                    onClick = { vm.create(onCreated) },
                    enabled = state.link.isNotBlank(),
                    loading = state.busy,
                    modifier = Modifier.fillMaxWidth().height(52.dp),
                )
            }
        }
    }
}
