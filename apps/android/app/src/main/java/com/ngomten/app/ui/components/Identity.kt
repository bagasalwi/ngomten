package com.ngomten.app.ui.components

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.ngomten.app.data.WorkIdentityDto
import com.ngomten.app.ui.theme.NgomtenTheme

/** The kinds of Identitas (shared/work-identity.ts), with the caption engine's labels. */
val IDENTITY_KINDS = listOf(
    "anime" to "Anime", "film" to "Film", "series" to "Serial / drama", "music" to "Musik",
    "game" to "Game", "person" to "Tokoh", "event" to "Event", "general" to "Umum",
)
private val SEASON_KINDS = setOf("anime", "film", "series")
private val SEASONS = listOf("", "Season 1", "Season 2", "Season 3", "Season 4", "OVA", "Movie", "Short Anime")

fun identityLabel(identity: WorkIdentityDto?): String? {
    if (identity == null || identity.title.isBlank()) return null
    val kind = IDENTITY_KINDS.firstOrNull { it.first == identity.entityType }?.second ?: identity.entityType
    return listOf(kind, identity.title, identity.season).filter { it.isNotBlank() }.joinToString(" · ")
}

/** Season only means something for anime, film and series (the server drops it for the rest). */
fun WorkIdentityDto.cleaned(): WorkIdentityDto = copy(title = title.trim(), season = if (entityType in SEASON_KINDS && title.isNotBlank()) season else "")

/** Jenis, judul and (for anime, film, series) season: what the caption looks up facts for. */
@Composable
fun IdentityEditor(value: WorkIdentityDto, onChange: (WorkIdentityDto) -> Unit, modifier: Modifier = Modifier) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        ChipRow(IDENTITY_KINDS, value.entityType) { onChange(value.copy(entityType = it)) }
        OutlinedTextField(
            value = value.title,
            onValueChange = { onChange(value.copy(title = it)) },
            placeholder = { Text("Judul karya, nama tokoh, atau event") },
            singleLine = true,
            shape = RoundedCornerShape(14.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
                unfocusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
                unfocusedBorderColor = NgomtenTheme.colors.border,
                focusedBorderColor = MaterialTheme.colorScheme.onSurface,
            ),
            modifier = Modifier.fillMaxWidth(),
        )
        if (value.entityType in SEASON_KINDS && value.title.isNotBlank()) {
            ChipRow(SEASONS.map { it to it.ifEmpty { "Tanpa season" } }, value.season) { onChange(value.copy(season = it)) }
        }
    }
}

@Composable
private fun ChipRow(items: List<Pair<String, String>>, selected: String, onSelect: (String) -> Unit) {
    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        items.forEach { (id, label) ->
            FilterChip(
                selected = selected == id,
                onClick = { onSelect(id) },
                label = { Text(label) },
                shape = RoundedCornerShape(999.dp),
                colors = FilterChipDefaults.filterChipColors(selectedContainerColor = MaterialTheme.colorScheme.primary, selectedLabelColor = MaterialTheme.colorScheme.onPrimary),
                border = FilterChipDefaults.filterChipBorder(enabled = true, selected = selected == id, borderColor = NgomtenTheme.colors.border),
            )
        }
    }
}
