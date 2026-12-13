package com.ngomten.app.ui.nav

import kotlinx.serialization.Serializable

@Serializable data object HomeRoute
@Serializable data object ContentsRoute
@Serializable data class ContentDetailRoute(val id: String)
@Serializable data class CreateRoute(val link: String? = null)
@Serializable data object DraftsRoute
@Serializable data object MoreRoute
