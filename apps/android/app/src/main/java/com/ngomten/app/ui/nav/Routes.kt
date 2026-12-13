package com.ngomten.app.ui.nav

import kotlinx.serialization.Serializable

@Serializable data object HomeRoute
/** notDownloaded: rendered and not downloaded yet (?downloaded=ready). */
@Serializable data class ContentsRoute(val notDownloaded: Boolean = false)
@Serializable data class ContentDetailRoute(val id: String)
@Serializable data class CreateRoute(val link: String? = null)
@Serializable data object DraftsRoute
@Serializable data object MoreRoute
