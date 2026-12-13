package com.ngomten.app.ui.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.ngomten.app.data.ApiError
import com.ngomten.app.data.ContentDto
import com.ngomten.app.data.Session
import com.ngomten.app.data.apiCall
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

data class HomeState(
    val loading: Boolean = true,
    val error: String? = null,
    /** Rendered, not downloaded yet (?downloaded=ready). */
    val readyToDownload: Int = 0,
    val withoutCaption: Int = 0,
    val processing: List<ContentDto> = emptyList(),
    val recent: List<ContentDto> = emptyList(),
)

class HomeViewModel(private val session: Session) : ViewModel() {
    private val _state = MutableStateFlow(HomeState())
    val state: StateFlow<HomeState> = _state.asStateFlow()

    init { refresh() }

    fun refresh() {
        viewModelScope.launch {
            _state.value = _state.value.copy(loading = true, error = null)
            val api = session.api()
            val ready = async { apiCall { api.contents(downloaded = "ready", limit = 1) } }
            val noCaption = async { apiCall { api.contents(pipelineStage = "awaiting_caption", limit = 1) } }
            val processing = async { apiCall { api.contents(pipelineStage = "ingesting", limit = 3) } }
            val recent = async { apiCall { api.contents(limit = 10) } }
            val results = listOf(ready.await(), noCaption.await(), processing.await(), recent.await())
            val failure = results.firstNotNullOfOrNull { it.exceptionOrNull() }
            if (failure is ApiError.Unauthorized) return@launch session.sessionExpired()
            _state.value = HomeState(
                loading = false,
                error = failure?.message,
                readyToDownload = results[0].getOrNull()?.total ?: 0,
                withoutCaption = results[1].getOrNull()?.total ?: 0,
                processing = results[2].getOrNull()?.contents.orEmpty(),
                recent = results[3].getOrNull()?.contents.orEmpty(),
            )
        }
    }

    fun switchWorkspace(id: String) {
        viewModelScope.launch {
            session.switchWorkspace(id).onSuccess { refresh() }
                .onFailure { _state.value = _state.value.copy(error = it.message) }
        }
    }
}
