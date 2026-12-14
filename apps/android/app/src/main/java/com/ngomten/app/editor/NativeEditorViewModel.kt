package com.ngomten.app.editor

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.ngomten.app.data.ApiError
import com.ngomten.app.data.EditorDataDto
import com.ngomten.app.data.Session
import com.ngomten.app.data.apiCall
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

enum class SaveState { Saved, Unsaved, Saving, Conflict, Failed }

/** Where the design sits in the preview (dp) and its tappable parts in design pixels (from the kit). */
data class PreviewLayout(val left: Float, val top: Float, val scale: Float, val width: Int, val height: Int, val parts: List<PreviewPart>)
data class PreviewPart(val task: String, val x: Int, val y: Int, val w: Int, val h: Int)

data class NativeEditorState(
    val loading: Boolean = true,
    val error: String? = null,
    val data: EditorDataDto? = null,
    val config: JsonObject = JsonObject(emptyMap()),
    val save: SaveState = SaveState.Saved,
    val saveError: String? = null,
    val canUndo: Boolean = false,
    val canRedo: Boolean = false,
    /** The part tapped in the preview (judul, kategori, sumber, logo, footer). */
    val selected: String? = null,
    val layout: PreviewLayout? = null,
)

/**
 * One design in the native editor: its config edited locally (undo/redo, one step per change),
 * saved by itself shortly after the last change with the version it started from, so a newer save
 * elsewhere is never overwritten (409 → Conflict, reload offered).
 */
class NativeEditorViewModel(private val session: Session, private val outputId: String) : ViewModel() {
    private val _state = MutableStateFlow(NativeEditorState())
    val state: StateFlow<NativeEditorState> = _state.asStateFlow()

    private val undo = ArrayDeque<JsonObject>()
    private val redo = ArrayDeque<JsonObject>()
    private var baseUpdatedAt: String? = null
    private var saveJob: Job? = null
    /** Typing in one field is one undo step, not one per letter. */
    private var lastEdit: Pair<String, Long>? = null

    init { load() }

    fun load() {
        _state.value = _state.value.copy(loading = true, error = null)
        viewModelScope.launch {
            apiCall { session.api().editorData(outputId) }
                .onSuccess { data ->
                    baseUpdatedAt = data.output.updatedAt
                    undo.clear(); redo.clear()
                    _state.value = NativeEditorState(loading = false, data = data, config = data.output.config)
                }
                .onFailure {
                    if (it is ApiError.Unauthorized) session.sessionExpired()
                    _state.value = _state.value.copy(loading = false, error = it.message)
                }
        }
    }

    fun text(path: String): String = ConfigPaths.text(_state.value.config, path)

    fun setText(path: String, value: String) = set(path, JsonPrimitive(value))

    fun set(path: String, value: JsonElement?) {
        val now = System.currentTimeMillis()
        val before = _state.value.config
        val sameField = lastEdit?.let { it.first == path && now - it.second < 1500 } == true
        if (!sameField) { undo.addLast(before); if (undo.size > 100) undo.removeFirst() }
        redo.clear()
        lastEdit = path to now
        change(ConfigPaths.set(before, path, value))
    }

    fun undo() {
        val previous = undo.removeLastOrNull() ?: return
        redo.addLast(_state.value.config)
        lastEdit = null
        change(previous)
    }

    fun redo() {
        val next = redo.removeLastOrNull() ?: return
        undo.addLast(_state.value.config)
        lastEdit = null
        change(next)
    }

    private fun change(config: JsonObject) {
        _state.value = _state.value.copy(config = config, save = SaveState.Unsaved, canUndo = undo.isNotEmpty(), canRedo = redo.isNotEmpty())
        saveJob?.cancel()
        saveJob = viewModelScope.launch { delay(800); save() }
    }

    suspend fun save() {
        if (_state.value.save == SaveState.Conflict) return
        val config = _state.value.config
        _state.value = _state.value.copy(save = SaveState.Saving)
        val body = buildJsonObject {
            put("config", config)
            baseUpdatedAt?.let { put("baseUpdatedAt", it) }
        }
        apiCall { session.api().patchOutput(outputId, body) }
            .onSuccess { answer ->
                baseUpdatedAt = runCatching { answer["output"]!!.jsonObject["updatedAt"]!!.jsonPrimitive.contentOrNull }.getOrNull() ?: baseUpdatedAt
                // Typing went on while saving: the next save follows.
                if (_state.value.config == config) _state.value = _state.value.copy(save = SaveState.Saved, saveError = null)
            }
            .onFailure { error ->
                if (error is ApiError.Unauthorized) session.sessionExpired()
                val conflict = (error as? ApiError.Http)?.status == 409
                _state.value = _state.value.copy(save = if (conflict) SaveState.Conflict else SaveState.Failed, saveError = error.message)
            }
    }

    /** Leaving: save what is pending first, then go. */
    fun close(onDone: () -> Unit) {
        val waiting = setOf(SaveState.Unsaved, SaveState.Failed, SaveState.Saving)
        if (_state.value.save !in waiting) return onDone()
        saveJob?.cancel()
        viewModelScope.launch {
            // A save on its way finishes first (leaving would cancel it), then what is still pending.
            while (_state.value.save == SaveState.Saving) delay(50)
            if (_state.value.save == SaveState.Unsaved || _state.value.save == SaveState.Failed) save()
            onDone()
        }
    }

    fun select(task: String?) { _state.value = _state.value.copy(selected = task) }

    fun setLayout(layout: PreviewLayout) { _state.value = _state.value.copy(layout = layout) }

    /** What the preview kit draws: the design with the current config. */
    fun payload(time: Double = 1.0): String {
        val s = _state.value
        val data = s.data ?: return "{}"
        return buildJsonObject {
            put("templateId", data.output.templateId)
            put("config", s.config)
            put("outputName", data.output.name)
            data.brand?.let { put("brand", it) }
            data.media?.let { put("mediaUrl", it.url); put("mediaType", it.type) }
            put("insertImages", JsonObject(data.insertImages.mapValues { JsonPrimitive(it.value) }))
            put("time", time)
        }.toString()
    }
}
