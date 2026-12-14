package com.ngomten.app.ui.create

import android.content.Context
import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.ngomten.app.data.ApiError
import com.ngomten.app.data.ApiJson
import com.ngomten.app.data.CreateContentRequest
import com.ngomten.app.data.OutputFormatDto
import com.ngomten.app.data.OutputRequestDto
import com.ngomten.app.data.Session
import com.ngomten.app.data.WorkIdentityDto
import com.ngomten.app.ui.components.cleaned
import com.ngomten.app.data.apiCall
import com.ngomten.app.upload.PickedFile
import com.ngomten.app.upload.PickedFiles
import com.ngomten.app.upload.UploadSpec
import com.ngomten.app.upload.UploadWorker
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.builtins.ListSerializer

/** contentType of POST /api/content (docs/agent-api.md). */
enum class SourceKind(val label: String, val value: String) {
    Reupload("Repost", "reupload"), News("Berita", "news"), Fan("Karya fan", "fan")
}

/** Mulai dari: a link, files from the phone, a text, or a design alone (as on /content/new). */
enum class StartMode(val label: String) { Link("Link"), Files("File"), Text("Teks"), Template("Template") }

data class CreateState(
    val mode: StartMode = StartMode.Link,
    val link: String = "",
    val text: String = "",
    val files: List<PickedFile> = emptyList(),
    val kind: SourceKind = SourceKind.Reupload,
    /** Mulai dari template: single | carousel and the chosen design. */
    val templateFormat: String = "single",
    val templateId: String? = null,
    /** Identitas karya (optional): what the caption looks up facts for. */
    val identity: WorkIdentityDto = WorkIdentityDto(),
    /** Referensi: notes and an example caption; "Anime: …" lines name the work. */
    val context: String = "",
    /** Output formats offered by the workspace (GET /api/content/new-options). */
    val formats: List<OutputFormatDto> = emptyList(),
    /** Chosen outputs: format id → template id. */
    val plan: Map<String, String> = emptyMap(),
    /** The plan was changed by hand: send it; else the server picks as on the web. */
    val planTouched: Boolean = false,
    val busy: Boolean = false,
    /** Copying the files before the upload starts (0–1). */
    val preparing: Float? = null,
    val error: String? = null,
    val duplicateId: String? = null,
)

class CreateViewModel(
    private val session: Session,
    private val appContext: Context,
    initialLink: String?,
    sharedFiles: List<Uri>,
) : ViewModel(), CreateEditor {
    private val _state = MutableStateFlow(CreateState(link = initialLink.orEmpty()))
    val state: StateFlow<CreateState> = _state.asStateFlow()

    init {
        viewModelScope.launch {
            apiCall { session.api().newOptions() }.onSuccess {
                _state.value = _state.value.copy(formats = it.formats)
                resetPlan()
                setTemplateFormat(_state.value.templateFormat)
            }
        }
        if (sharedFiles.isNotEmpty()) addFiles(sharedFiles)
    }

    override fun setMode(mode: StartMode) { _state.value = _state.value.copy(mode = mode, error = null); resetPlan() }
    override fun setLink(value: String) { _state.value = _state.value.copy(link = value, error = null, duplicateId = null) }
    override fun setText(value: String) { _state.value = _state.value.copy(text = value, error = null) }
    override fun setKind(value: SourceKind) { _state.value = _state.value.copy(kind = value) }
    override fun setContext(value: String) { _state.value = _state.value.copy(context = value) }
    override fun setIdentity(value: WorkIdentityDto) { _state.value = _state.value.copy(identity = value) }

    override fun setTemplateFormat(format: String) {
        val first = _state.value.formats.firstOrNull { it.id == format }?.let { it.defaultTemplateId ?: it.templates.firstOrNull()?.id }
        _state.value = _state.value.copy(templateFormat = format, templateId = first)
    }
    override fun setTemplateId(id: String) { _state.value = _state.value.copy(templateId = id, error = null) }

    /** Sent only when a title was given. */
    private fun identity(): WorkIdentityDto? = _state.value.identity.cleaned().takeIf { it.title.isNotBlank() }

    override fun addFiles(uris: List<Uri>) {
        viewModelScope.launch {
            val picked = PickedFiles.describe(appContext, uris)
            val files = (_state.value.files + picked).distinctBy { it.uri }.take(10)
            _state.value = _state.value.copy(mode = StartMode.Files, files = files, error = PickedFiles.limitError(files))
            resetPlan()
        }
    }

    override fun removeFile(file: PickedFile) {
        val files = _state.value.files - file
        _state.value = _state.value.copy(files = files, error = PickedFiles.limitError(files))
        resetPlan()
    }

    /** Turns a format on (with its default template) or off. */
    override fun toggleFormat(format: OutputFormatDto) {
        val plan = _state.value.plan.toMutableMap()
        if (plan.containsKey(format.id)) plan.remove(format.id)
        else (format.defaultTemplateId ?: format.templates.firstOrNull()?.id)?.let { plan[format.id] = it }
        _state.value = _state.value.copy(plan = plan, planTouched = true)
    }

    override fun setTemplate(formatId: String, templateId: String) {
        _state.value = _state.value.copy(plan = _state.value.plan + (formatId to templateId), planTouched = true)
    }

    /** The plan the web starts with for this source: a video makes a reel, pictures a carousel or one image. */
    private fun resetPlan() {
        val s = _state.value
        if (s.planTouched) return
        val wanted = when (s.mode) {
            StartMode.Link -> "video"
            StartMode.Files -> when {
                s.files.isEmpty() -> null
                s.files.any { it.isVideo } -> "video"
                s.files.size > 1 -> "carousel"
                else -> "single"
            }
            StartMode.Text, StartMode.Template -> null
        }
        val format = s.formats.firstOrNull { it.id == wanted }
        val template = format?.defaultTemplateId ?: format?.templates?.firstOrNull()?.id
        _state.value = s.copy(plan = if (format != null && template != null) mapOf(format.id to template) else emptyMap())
    }

    private fun outputs(): List<OutputRequestDto>? {
        val s = _state.value
        if (!s.planTouched) return null
        // Video first, then carousel, then single image, as the web orders them.
        val order = listOf("video", "carousel", "single")
        return s.plan.entries.sortedBy { order.indexOf(it.key) }.map { OutputRequestDto(it.key, it.value) }
    }

    /** Link and text: made right away. Files: copied, then uploaded in the background ([onUploading]). */
    fun create(onCreated: (String) -> Unit, onUploading: () -> Unit) {
        val s = _state.value
        when (s.mode) {
            StartMode.Link -> {
                val link = s.link.trim()
                if (!link.startsWith("http://") && !link.startsWith("https://")) return fail("Tempel link lengkap, mulai dengan https://")
                send(CreateContentRequest(sourceType = "url", sourceUrl = link, context = s.context.trim().ifEmpty { null }, contentType = s.kind.value, outputs = outputs(), workIdentity = identity()), onCreated)
            }
            StartMode.Text -> {
                if (s.text.isBlank()) return fail("Tulis atau tempel teks yang ingin dijadikan konten.")
                send(CreateContentRequest(sourceType = "text", sourceText = s.text.trim(), context = s.context.trim().ifEmpty { null }, contentType = s.kind.value, outputs = outputs(), workIdentity = identity()), onCreated)
            }
            StartMode.Template -> {
                val template = s.templateId ?: return fail("Pilih template terlebih dahulu.")
                // A builder design goes as tmpl_layers + its id, as the web sends it.
                val body = if (template.startsWith("layer:")) CreateContentRequest(sourceType = "template", imageTemplateId = LAYERS_TEMPLATE_ID, layerTemplateId = template.removePrefix("layer:"), imageMode = s.templateFormat)
                else CreateContentRequest(sourceType = "template", imageTemplateId = template, imageMode = s.templateFormat)
                send(body, onCreated)
            }
            StartMode.Files -> {
                if (s.files.isEmpty()) return fail("Pilih foto atau video dulu.")
                PickedFiles.limitError(s.files)?.let { return fail(it) }
                upload(onUploading)
            }
        }
    }

    private fun send(body: CreateContentRequest, onCreated: (String) -> Unit) {
        _state.value = _state.value.copy(busy = true, error = null, duplicateId = null)
        viewModelScope.launch {
            apiCall { session.api().createContent(body) }
                .onSuccess { answer ->
                    _state.value = _state.value.copy(busy = false)
                    answer.content?.id?.let(onCreated) ?: fail("Server tidak mengirim konten baru.")
                }
                .onFailure { error ->
                    if (error is ApiError.Unauthorized) session.sessionExpired()
                    val duplicate = (error as? ApiError.Http)?.takeIf { it.status == 409 }
                    _state.value = _state.value.copy(
                        busy = false,
                        error = if (duplicate != null) "Link ini sudah pernah dibuat jadi konten." else error.message,
                        duplicateId = duplicate?.contentId,
                    )
                }
        }
    }

    private fun upload(onUploading: () -> Unit) {
        val s = _state.value
        _state.value = s.copy(busy = true, preparing = 0f, error = null)
        viewModelScope.launch {
            runCatching {
                PickedFiles.copyToCache(appContext, s.files) { _state.value = _state.value.copy(preparing = it) }
            }.onSuccess { copies ->
                val outputs = outputs()?.let { ApiJson.encodeToString(ListSerializer(OutputRequestDto.serializer()), it) }
                UploadWorker.enqueue(appContext, UploadSpec(
                    paths = copies.map { it.absolutePath },
                    names = s.files.map { it.name },
                    types = s.files.map { it.mime },
                    title = if (s.files.size == 1) s.files[0].name else "${s.files.size} file",
                    context = s.context.trim(),
                    contentType = s.kind.value,
                    // Pictures only: one image or a carousel (the web's imageMode).
                    imageMode = if (s.files.none { it.isVideo }) (if (s.files.size > 1) "carousel" else "single") else null,
                    outputs = outputs,
                    workIdentity = identity()?.let { ApiJson.encodeToString(WorkIdentityDto.serializer(), it) },
                ))
                _state.value = _state.value.copy(busy = false, preparing = null)
                onUploading()
            }.onFailure {
                _state.value = _state.value.copy(busy = false, preparing = null, error = it.message ?: "File tidak bisa dibaca.")
            }
        }
    }

    private fun fail(message: String) { _state.value = _state.value.copy(error = message, busy = false) }
}

/** template-engine layers.ts: the image template that draws a builder design. */
private const val LAYERS_TEMPLATE_ID = "tmpl_layers"

/** The changes Buat konten makes to its form (the view model; a do-nothing one for previews). */
interface CreateEditor {
    fun setMode(mode: StartMode) {}
    fun setLink(value: String) {}
    fun setText(value: String) {}
    fun setKind(value: SourceKind) {}
    fun setContext(value: String) {}
    fun setIdentity(value: WorkIdentityDto) {}
    fun setTemplateFormat(format: String) {}
    fun setTemplateId(id: String) {}
    fun addFiles(uris: List<Uri>) {}
    fun removeFile(file: PickedFile) {}
    fun toggleFormat(format: OutputFormatDto) {}
    fun setTemplate(formatId: String, templateId: String) {}
}
