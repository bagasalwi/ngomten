package com.ngomten.app.editor

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.ngomten.app.data.ApiError
import com.ngomten.app.data.EditorDataDto
import com.ngomten.app.data.Session
import com.ngomten.app.data.TimelineDto
import com.ngomten.app.data.WaveformDto
import com.ngomten.app.data.apiCall
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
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
    /** The preview's video: where it is, how long, playing or not. */
    val time: Double = 0.0,
    val duration: Double = 0.0,
    val playing: Boolean = false,
    /** Saran AI for Judul: loading, the three titles, or why there are none. */
    val ideasLoading: Boolean = false,
    val ideas: List<String> = emptyList(),
    val ideasMessage: String? = null,
    val rendering: Boolean = false,
    /** The timeline (kit's clips and kept part) and the video's audio wave. */
    val timeline: TimelineDto? = null,
    val wave: WaveformDto? = null,
    /** One-time message for the snackbar. */
    val message: String? = null,
)

/**
 * One design in the native editor: its config edited locally (undo/redo, one step per change),
 * saved by itself shortly after the last change with the version it started from, so a newer save
 * elsewhere is never overwritten (409 → Conflict, reload offered).
 */
private val lenientJson = Json { ignoreUnknownKeys = true }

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
                    loadWave(data)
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

    /** Several keys in one step (a finished drag moves x and y together). */
    fun setAll(values: Map<String, JsonElement?>) {
        val before = _state.value.config
        undo.addLast(before); if (undo.size > 100) undo.removeFirst()
        redo.clear()
        lastEdit = null
        change(values.entries.fold(before) { config, (path, value) -> ConfigPaths.set(config, path, value) })
    }

    /**
     * A finished drag of a part: the values the kit worked out for it (`dragPatch`, inside the
     * template's limits), as one step to undo. Returns false when nothing changed.
     */
    fun applyDrag(patchJson: String?): Boolean {
        val patch = runCatching { Json.parseToJsonElement(patchJson ?: "").jsonObject }.getOrNull() ?: return false
        if (patch.isEmpty() || patch.all { (key, value) -> ConfigPaths.get(_state.value.config, key) == value }) return false
        setAll(patch)
        return true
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

    /** The Video row's audio wave, once per editor; none for a silent video or a picture. */
    private fun loadWave(data: EditorDataDto) {
        val assetId = data.media?.assetId ?: return
        if (data.media.type != "video") return
        viewModelScope.launch {
            apiCall { session.api().waveform(data.output.contentId, assetId) }.onSuccess { _state.value = _state.value.copy(wave = it) }
        }
    }

    fun setTimeline(json: String?) {
        val parsed = json?.let { runCatching { lenientJson.decodeFromString<TimelineDto>(it) }.getOrNull() } ?: return
        _state.value = _state.value.copy(timeline = parsed)
    }

    fun select(task: String?) { _state.value = _state.value.copy(selected = task) }

    fun setLayout(layout: PreviewLayout) { _state.value = _state.value.copy(layout = layout) }

    fun setTime(current: Double, duration: Double, playing: Boolean) {
        _state.value = _state.value.copy(time = current, duration = duration, playing = playing)
    }

    /** Saran AI: three titles from the content's material, to pick one (nothing is saved until then). */
    fun suggestTitles() {
        _state.value = _state.value.copy(ideasLoading = true, ideas = emptyList(), ideasMessage = null)
        viewModelScope.launch {
            apiCall { session.api().titleIdeas(outputId, mapOf("current" to text("headline"))) }
                .onSuccess { _state.value = _state.value.copy(ideasLoading = false, ideas = it.titles, ideasMessage = if (it.titles.isEmpty()) it.message ?: "Belum ada saran." else null) }
                .onFailure { _state.value = _state.value.copy(ideasLoading = false, ideasMessage = it.message) }
        }
    }

    fun clearIdeas() { _state.value = _state.value.copy(ideas = emptyList(), ideasMessage = null) }

    /** Render: what is pending is saved first, then the server renders (and the app tells when done). */
    fun render(onStarted: (contentId: String, title: String) -> Unit) {
        val data = _state.value.data ?: return
        _state.value = _state.value.copy(rendering = true)
        viewModelScope.launch {
            saveJob?.cancel()
            while (_state.value.save == SaveState.Saving) delay(50)
            if (_state.value.save == SaveState.Unsaved || _state.value.save == SaveState.Failed) save()
            if (_state.value.save != SaveState.Saved) {
                _state.value = _state.value.copy(rendering = false, message = "Simpan dulu sebelum merender.")
                return@launch
            }
            apiCall { session.api().startRender(outputId) }
                .onSuccess {
                    _state.value = _state.value.copy(rendering = false, message = "Render dimulai. Kabar masuk saat selesai.")
                    onStarted(data.output.contentId, data.output.name)
                }
                .onFailure { _state.value = _state.value.copy(rendering = false, message = it.message) }
        }
    }

    fun messageShown() { _state.value = _state.value.copy(message = null) }

    fun showMessage(text: String) { _state.value = _state.value.copy(message = text) }

    /** What the preview kit draws: the design with the current config (the time is the scrubber's, not here). */
    fun payload(): String {
        val s = _state.value
        val data = s.data ?: return "{}"
        return buildJsonObject {
            put("templateId", data.output.templateId)
            put("config", s.config)
            put("outputName", data.output.name)
            data.brand?.let { put("brand", it) }
            data.media?.let { put("mediaUrl", it.url); put("mediaType", it.type) }
            put("insertImages", JsonObject(data.insertImages.mapValues { JsonPrimitive(it.value) }))
        }.toString()
    }
}
