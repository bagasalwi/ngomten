package com.ngomten.app.ui.content

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.ngomten.app.data.ApiError
import com.ngomten.app.data.ContentDetailResponse
import com.ngomten.app.data.Session
import com.ngomten.app.data.apiCall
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
)

class ContentDetailViewModel(private val session: Session, private val id: String) : ViewModel() {
    private val _state = MutableStateFlow(ContentDetailState())
    val state: StateFlow<ContentDetailState> = _state.asStateFlow()

    init {
        viewModelScope.launch {
            load()
            // While the server is still fetching the source or rendering: check again every few seconds.
            while (isActive && busy()) {
                delay(4_000)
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
            .onSuccess { _state.value = ContentDetailState(loading = false, detail = it) }
            .onFailure {
                if (it is ApiError.Unauthorized) session.sessionExpired()
                _state.value = _state.value.copy(loading = false, error = it.message)
            }
    }

    fun reload() { viewModelScope.launch { load() } }

    suspend fun webUrl(): String = "${session.server()}/content/$id"
}
