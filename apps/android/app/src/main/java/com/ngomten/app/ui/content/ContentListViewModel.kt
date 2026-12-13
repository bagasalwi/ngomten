package com.ngomten.app.ui.content

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.ngomten.app.data.ApiError
import com.ngomten.app.data.ContentDto
import com.ngomten.app.data.Session
import com.ngomten.app.data.apiCall
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** The web list's kind filter (content-list.ts KIND_FILTERS). */
enum class Kind(val label: String, val query: String?) {
    All("Semua", null), Reel("Reels", "reel"), Carousel("Carousel", "carousel"), Image("Gambar", "image")
}

data class ContentListState(
    val kind: Kind = Kind.All,
    val items: List<ContentDto> = emptyList(),
    val loading: Boolean = true,
    val loadingMore: Boolean = false,
    val nextCursor: String? = null,
    val error: String? = null,
)

class ContentListViewModel(private val session: Session) : ViewModel() {
    private val _state = MutableStateFlow(ContentListState())
    val state: StateFlow<ContentListState> = _state.asStateFlow()
    private var job: Job? = null

    init { load(Kind.All) }

    fun load(kind: Kind = _state.value.kind) {
        job?.cancel()
        _state.value = _state.value.copy(kind = kind, loading = true, error = null)
        job = viewModelScope.launch {
            apiCall { session.api().contents(kind = kind.query) }
                .onSuccess { _state.value = _state.value.copy(items = it.contents, nextCursor = it.nextCursor, loading = false) }
                .onFailure(::fail)
        }
    }

    fun loadMore() {
        val s = _state.value
        val cursor = s.nextCursor ?: return
        if (s.loadingMore || s.loading) return
        _state.value = s.copy(loadingMore = true)
        viewModelScope.launch {
            apiCall { session.api().contents(kind = s.kind.query, cursor = cursor) }
                .onSuccess { page ->
                    val known = _state.value.items.map { it.id }.toSet()
                    _state.value = _state.value.copy(items = _state.value.items + page.contents.filter { it.id !in known }, nextCursor = page.nextCursor, loadingMore = false)
                }
                .onFailure(::fail)
        }
    }

    private fun fail(error: Throwable) {
        if (error is ApiError.Unauthorized) session.sessionExpired()
        _state.value = _state.value.copy(loading = false, loadingMore = false, error = error.message)
    }
}
