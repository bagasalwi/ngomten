package com.ngomten.app.ui.editor

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Remove
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import com.ngomten.app.data.EditorFieldDto
import com.ngomten.app.editor.ConfigPaths
import com.ngomten.app.ui.theme.NgomtenTheme
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlin.math.roundToInt

/** Colours offered next to a colour field: paper-ink, the template's yellow, and strong basics. */
private val SWATCHES = listOf("#000000", "#FFFFFF", "#FFF6E5", "#F1FF32", "#FF7A45", "#DC2626", "#2563EB", "#10B981", "#7A3B52")

/** A panel's fields, grouped as the template's field list groups them (Judul, Badge, Logo, …). */
@Composable
fun FieldGroups(fields: List<EditorFieldDto>, config: JsonObject, onChange: (String, JsonElement) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(18.dp)) {
        fields.groupBy { it.group }.forEach { (group, items) ->
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(group, style = MaterialTheme.typography.titleSmall)
                items.forEach { field -> FieldControl(field, ConfigPaths.get(config, field.key) ?: field.default) { onChange(field.key, it) } }
            }
        }
    }
}

@Composable
fun FieldControl(field: EditorFieldDto, value: JsonElement?, onChange: (JsonElement) -> Unit) {
    when (field.type) {
        "number" -> NumberField(field, (value as? JsonPrimitive)?.contentOrNull?.toDoubleOrNull() ?: 0.0, onChange)
        "color" -> ColorField(field, (value as? JsonPrimitive)?.contentOrNull.orEmpty(), onChange)
        "select" -> SelectField(field, (value as? JsonPrimitive)?.contentOrNull.orEmpty(), onChange)
        "checkbox" -> SwitchField(field, (value as? JsonPrimitive)?.booleanOrNull ?: true, onChange)
    }
}

/** A slider with − / + for exact steps and the value. */
@Composable
private fun NumberField(field: EditorFieldDto, value: Double, onChange: (JsonElement) -> Unit) {
    val min = field.min ?: 0.0
    val max = field.max ?: 100.0
    val step = field.step ?: 1.0
    fun snap(v: Double) = (Math.round((v.coerceIn(min, max) - min) / step) * step + min).let { if (step >= 1) it.roundToInt().toDouble() else (it * 1000).roundToInt() / 1000.0 }
    Column {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(field.label, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
            IconButton(onClick = { onChange(JsonPrimitive(snap(value - step))) }) { Icon(Icons.Outlined.Remove, contentDescription = "Kurangi ${field.label}") }
            Text(format(value, step), style = MaterialTheme.typography.bodyMedium, modifier = Modifier.width(52.dp), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
            IconButton(onClick = { onChange(JsonPrimitive(snap(value + step))) }) { Icon(Icons.Outlined.Add, contentDescription = "Tambah ${field.label}") }
        }
        Slider(
            value = value.coerceIn(min, max).toFloat(),
            onValueChange = { onChange(JsonPrimitive(snap(it.toDouble()))) },
            valueRange = min.toFloat()..max.toFloat(),
            colors = SliderDefaults.colors(thumbColor = MaterialTheme.colorScheme.primary, activeTrackColor = MaterialTheme.colorScheme.primary, inactiveTrackColor = NgomtenTheme.colors.border),
        )
    }
}

private fun format(value: Double, step: Double): String = when {
    step >= 1 -> value.roundToInt().toString()
    step >= 0.1 -> "%.1f".format(value)
    else -> "%.2f".format(value)
}

/** Swatches plus the hex, which can be typed. */
@Composable
private fun ColorField(field: EditorFieldDto, value: String, onChange: (JsonElement) -> Unit) {
    var hex by remember(value) { mutableStateOf(value.removePrefix("#").uppercase()) }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(field.label, style = MaterialTheme.typography.bodyMedium)
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
            (listOf(value).filter { it.startsWith("#") && SWATCHES.none { s -> s.equals(it, true) } } + SWATCHES).forEach { swatch ->
                val selected = swatch.equals(value, ignoreCase = true)
                Box(
                    Modifier.size(40.dp).clip(CircleShape).background(parseColor(swatch))
                        .border(if (selected) 3.dp else 1.dp, if (selected) MaterialTheme.colorScheme.onSurface else NgomtenTheme.colors.border, CircleShape)
                        .clickable { onChange(JsonPrimitive(swatch)) },
                    contentAlignment = Alignment.Center,
                ) { if (selected) Icon(Icons.Outlined.Check, contentDescription = null, tint = if (luminance(swatch) > 0.6) Color.Black else Color.White, modifier = Modifier.size(18.dp)) }
            }
            OutlinedTextField(
                value = hex,
                onValueChange = { hex = it.removePrefix("#").take(6).uppercase() },
                prefix = { Text("#") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { if (Regex("[0-9A-F]{6}").matches(hex)) onChange(JsonPrimitive("#$hex")) }),
                shape = RoundedCornerShape(10.dp),
                colors = OutlinedTextFieldDefaults.colors(unfocusedBorderColor = NgomtenTheme.colors.border, focusedBorderColor = MaterialTheme.colorScheme.onSurface),
                modifier = Modifier.width(120.dp),
            )
        }
    }
}

/** Segments for up to three short choices, chips for more. */
@Composable
private fun SelectField(field: EditorFieldDto, value: String, onChange: (JsonElement) -> Unit) {
    val options = field.options.orEmpty()
    val labels = field.optionLabels?.takeIf { it.size == options.size } ?: options
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(field.label, style = MaterialTheme.typography.bodyMedium)
        if (options.size <= 3 && labels.all { it.length <= 14 }) {
            SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                options.forEachIndexed { i, option ->
                    SegmentedButton(
                        selected = option == value,
                        onClick = { onChange(JsonPrimitive(option)) },
                        shape = SegmentedButtonDefaults.itemShape(i, options.size),
                        colors = SegmentedButtonDefaults.colors(activeContainerColor = MaterialTheme.colorScheme.primary, activeContentColor = MaterialTheme.colorScheme.onPrimary, inactiveBorderColor = NgomtenTheme.colors.border, activeBorderColor = MaterialTheme.colorScheme.primary),
                        icon = {},
                    ) { Text(labels[i], maxLines = 1) }
                }
            }
        } else {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                options.forEachIndexed { i, option ->
                    FilterChip(
                        selected = option == value,
                        onClick = { onChange(JsonPrimitive(option)) },
                        label = { Text(labels[i]) },
                        shape = RoundedCornerShape(999.dp),
                        colors = FilterChipDefaults.filterChipColors(selectedContainerColor = MaterialTheme.colorScheme.primary, selectedLabelColor = MaterialTheme.colorScheme.onPrimary),
                    )
                }
            }
        }
    }
}

@Composable
private fun SwitchField(field: EditorFieldDto, value: Boolean, onChange: (JsonElement) -> Unit) {
    Row(Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(field.label, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
        Switch(
            checked = value,
            onCheckedChange = { onChange(JsonPrimitive(it)) },
            colors = SwitchDefaults.colors(checkedTrackColor = MaterialTheme.colorScheme.primary, checkedThumbColor = MaterialTheme.colorScheme.onPrimary),
        )
    }
}

private fun parseColor(hex: String): Color = runCatching { Color(android.graphics.Color.parseColor(hex)) }.getOrDefault(Color.Transparent)

private fun luminance(hex: String): Double = runCatching {
    val c = android.graphics.Color.parseColor(hex)
    (0.299 * android.graphics.Color.red(c) + 0.587 * android.graphics.Color.green(c) + 0.114 * android.graphics.Color.blue(c)) / 255.0
}.getOrDefault(1.0)

