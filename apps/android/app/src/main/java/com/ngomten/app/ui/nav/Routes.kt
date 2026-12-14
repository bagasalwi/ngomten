package com.ngomten.app.ui.nav

import kotlinx.serialization.Serializable

@Serializable data object HomeRoute
/** notDownloaded: rendered and not downloaded yet (?downloaded=ready). */
@Serializable data class ContentsRoute(val notDownloaded: Boolean = false)
@Serializable data class ContentDetailRoute(val id: String)
/** sharedFiles: take SharedFiles.pending (photos/videos shared to Ngomten). */
@Serializable data class CreateRoute(val link: String? = null, val sharedFiles: Boolean = false)
@Serializable data object DraftsRoute
@Serializable data object MoreRoute
@Serializable data object SettingsRoute
/** The native editor of one design (Tahap 1, uji coba; Pengaturan → Editor native). */
@Serializable data class NativeEditorRoute(val contentId: String, val outputId: String)

/** The web editor of one content in the app; outputId opens that design. */
@Serializable data class EditorRoute(val contentId: String, val outputId: String? = null)
