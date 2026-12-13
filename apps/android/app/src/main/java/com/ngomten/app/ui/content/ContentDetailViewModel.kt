package com.ngomten.app.ui.content

import android.content.Context
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.ngomten.app.data.ApiError
import com.ngomten.app.data.ContentDetailResponse
import com.ngomten.app.data.OutputDto
import com.ngomten.app.data.Session
import com.ngomten.app.data.apiCall
import com.ngomten.app.download.Downloads
import com.ngomten.app.download.SaveState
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
)

class ContentDetailViewModel(
    private val session: Session,
    private val id: String,
    private val appContext: Context,
) : ViewModel() {
    private val _state = MutableStateFlow(ContentDetailState())
    val state: StateFlow<ContentDetailState> = _state.asStateFlow()
    private var polling: Job? = null

    init {
        poll()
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
        if (started.mode == "client") "Desain gambar ini dirender di browser. Buka di web untuk merender." else null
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

    fun messageShown() { _state.value = _state.value.copy(message = null) }

    suspend fun webUrl(): String = "${session.server()}/content/$id"
}
