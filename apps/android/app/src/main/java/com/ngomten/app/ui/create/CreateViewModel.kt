package com.ngomten.app.ui.create

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.ngomten.app.data.ApiError
import com.ngomten.app.data.CreateFromLinkRequest
import com.ngomten.app.data.Session
import com.ngomten.app.data.apiCall
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** contentType of POST /api/content (docs/agent-api.md). */
enum class SourceKind(val label: String, val value: String) {
    Reupload("Repost", "reupload"), News("Berita", "news"), Fan("Karya fan", "fan")
}

data class CreateState(
    val link: String = "",
    val kind: SourceKind = SourceKind.Reupload,
    val busy: Boolean = false,
    val error: String? = null,
    /** The link was made into content before: its id, to open it instead. */
    val duplicateId: String? = null,
)

class CreateViewModel(private val session: Session, initialLink: String?) : ViewModel() {
    private val _state = MutableStateFlow(CreateState(link = initialLink.orEmpty()))
    val state: StateFlow<CreateState> = _state.asStateFlow()

    fun setLink(value: String) { _state.value = _state.value.copy(link = value, error = null, duplicateId = null) }
    fun setKind(value: SourceKind) { _state.value = _state.value.copy(kind = value) }

    fun create(onCreated: (String) -> Unit) {
        val s = _state.value
        val link = s.link.trim()
        if (!link.startsWith("http://") && !link.startsWith("https://")) {
            _state.value = s.copy(error = "Tempel link lengkap, mulai dengan https://")
            return
        }
        _state.value = s.copy(busy = true, error = null, duplicateId = null)
        viewModelScope.launch {
            apiCall { session.api().createFromLink(CreateFromLinkRequest(sourceUrl = link, contentType = s.kind.value)) }
                .onSuccess { answer ->
                    _state.value = _state.value.copy(busy = false)
                    answer.content?.id?.let(onCreated) ?: run { _state.value = _state.value.copy(error = "Server tidak mengirim konten baru.") }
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
}

