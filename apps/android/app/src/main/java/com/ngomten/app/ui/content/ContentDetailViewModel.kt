package com.ngomten.app.ui.content

import android.content.Context
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.ngomten.app.data.ApiError
import com.ngomten.app.data.CaptionJobDto
import com.ngomten.app.data.CaptionJobRequest
import com.ngomten.app.data.CaptionPatchRequest
import com.ngomten.app.data.UpdateContentRequest
import com.ngomten.app.data.WorkIdentityDto
import com.ngomten.app.data.ContentDetailResponse
import com.ngomten.app.data.OutputDto
import com.ngomten.app.data.Session
import com.ngomten.app.data.apiCall
import com.ngomten.app.download.Downloads
import com.ngomten.app.download.SaveState
import com.ngomten.app.notify.RenderAlerts
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

data class ContentDetailState(
    val loading: Boolean = true,
    val detail: ContentDetailResponse? = null,
    val error: String? = null,
    /** Outputs with a render or cancel request on its way. */
    val pending: Set<String> = emptySet(),
    /** Gallery saves by output id. */
    val saves: Map<String, SaveState> = emptyMap(),
    /** One-time message for the snackbar. */
    val message: String? = null,
    /** A caption run (Buat 3 pilihan) still writing, or ready and not chosen yet. */
    val captionJob: CaptionJobDto? = null,
    /** Starting a run or applying an option. */
    val captionBusy: Boolean = false,
)

class ContentDetailViewModel(
    private val session: Session,
    private val id: String,
    private val appContext: Context,
) : ViewModel() {
    private val _state = MutableStateFlow(ContentDetailState())
    val state: StateFlow<ContentDetailState> = _state.asStateFlow()
    private var polling: Job? = null
    private var captionPolling: Job? = null

    init {
        poll()
        resumeCaptionJob()
        viewModelScope.launch {
            var before: Map<String, SaveState> = emptyMap()
            Downloads.states(appContext).collect { saves ->
                _state.value = _state.value.copy(saves = saves)
                // A save just finished: the server recorded the download, show it.
                if (saves.any { (output, save) -> save is SaveState.Done && before[output] is SaveState.Running }) load()
                before = saves
            }
        }
    }

    /** Loads now, then again every few seconds while the server fetches the source or renders. */
    private fun poll() {
        polling?.cancel()
        polling = viewModelScope.launch {
            load()
            while (isActive && busy()) {
                delay(3_000)
                load()
            }
        }
    }

    private fun busy(): Boolean {
        val d = _state.value.detail ?: return false
        return d.content.pipelineStage == "ingesting" || d.outputs.any { it.status == "rendering" || it.status == "queued" }
    }

    suspend fun load() {
        apiCall { session.api().content(id) }
            .onSuccess { _state.value = _state.value.copy(loading = false, detail = it, error = null) }
            .onFailure {
                if (it is ApiError.Unauthorized) session.sessionExpired()
                _state.value = _state.value.copy(loading = false, error = it.message)
            }
    }

    fun reload() = poll()

    fun render(output: OutputDto) = request(output.id) {
        val started = session.api().startRender(output.id)
        if (started.mode == "client") "Desain gambar ini dirender di browser. Buka di web untuk merender."
        else {
            // "Render selesai" on the phone even when the app is closed meanwhile.
            RenderAlerts.watch(appContext, id, output.id, _state.value.detail?.content?.name ?: "Ngomten")
            null
        }
    }

    fun cancel(output: OutputDto) = request(output.id) {
        val answer = session.api().cancelRender(output.id)
        if (answer.cancelled == "none") "Tidak ada render yang berjalan." else "Render dibatalkan."
    }

    private fun request(outputId: String, block: suspend () -> String?) {
        _state.value = _state.value.copy(pending = _state.value.pending + outputId)
        viewModelScope.launch {
            val result = apiCall { block() }
            _state.value = _state.value.copy(
                pending = _state.value.pending - outputId,
                message = result.fold({ it }, { it.message }),
            )
            if (result.exceptionOrNull() is ApiError.Unauthorized) session.sessionExpired()
            poll()
        }
    }

    fun save(output: OutputDto) {
        val title = _state.value.detail?.content?.name ?: "Ngomten"
        Downloads.save(appContext, output.id, title)
    }

    /** A run left open (from this phone or the web): show its progress or its options again. */
    private fun resumeCaptionJob() {
        viewModelScope.launch {
            apiCall { session.api().captionJobs(id) }.onSuccess { answer ->
                val open = answer.jobs.firstOrNull { job ->
                    job.status == "queued" || job.status == "running" || (job.status == "ready" && job.chosenIndex == null && !job.auto)
                }
                if (open != null) followCaptionJob(open)
            }
        }
    }

    /** Buat 3 pilihan: mode berita | informatif | referensi, Referensi as the context. */
    fun startCaption(mode: String, context: String) {
        _state.value = _state.value.copy(captionBusy = true)
        viewModelScope.launch {
            apiCall { session.api().startCaptionJob(id, CaptionJobRequest(mode = mode, context = context.trim().ifEmpty { null })) }
                .onSuccess { _state.value = _state.value.copy(captionBusy = false); followCaptionJob(it.job) }
                .onFailure {
                    if (it is ApiError.Unauthorized) session.sessionExpired()
                    _state.value = _state.value.copy(captionBusy = false, message = it.message)
                }
        }
    }

    private fun followCaptionJob(job: CaptionJobDto) {
        _state.value = _state.value.copy(captionJob = job)
        captionPolling?.cancel()
        captionPolling = viewModelScope.launch {
            var current = job
            while (isActive && (current.status == "queued" || current.status == "running")) {
                delay(2_500)
                apiCall { session.api().captionJob(id, current.id) }.onSuccess {
                    current = it.job
                    _state.value = _state.value.copy(captionJob = current)
                }
            }
        }
    }

    /** n from 1: the option becomes the caption (a new version; the old one stays). */
    fun applyCaption(n: Int) {
        val job = _state.value.captionJob ?: return
        _state.value = _state.value.copy(captionBusy = true)
        viewModelScope.launch {
            apiCall { session.api().applyCaptionOption(id, job.id, n) }
                .onSuccess {
                    _state.value = _state.value.copy(captionBusy = false, captionJob = null, message = "Caption diganti")
                    load()
                }
                .onFailure {
                    if (it is ApiError.Unauthorized) session.sessionExpired()
                    _state.value = _state.value.copy(captionBusy = false, message = it.message)
                }
        }
    }

    /** Hides the options here; the run stays on the server (the web can still use it). */
    fun dismissCaptionJob() {
        captionPolling?.cancel()
        _state.value = _state.value.copy(captionJob = null)
    }

    /** Identitas: PATCH the content, then read it again (the caption uses it from now on). */
    fun saveIdentity(identity: WorkIdentityDto) = update("Identitas disimpan") { session.api().updateContent(id, UpdateContentRequest(workIdentity = identity)) }

    /** Edited parts become a new caption version (the old one stays). */
    fun saveCaption(captionId: String, patch: CaptionPatchRequest) = update("Caption disimpan sebagai versi baru") { session.api().patchCaption(id, captionId, patch) }

    private fun update(done: String, block: suspend () -> Unit) {
        _state.value = _state.value.copy(captionBusy = true)
        viewModelScope.launch {
            apiCall { block() }
                .onSuccess { _state.value = _state.value.copy(captionBusy = false, message = done); load() }
                .onFailure {
                    if (it is ApiError.Unauthorized) session.sessionExpired()
                    _state.value = _state.value.copy(captionBusy = false, message = it.message)
                }
        }
    }

    fun messageShown() { _state.value = _state.value.copy(message = null) }

    suspend fun webUrl(): String = "${session.server()}/content/$id"
}
