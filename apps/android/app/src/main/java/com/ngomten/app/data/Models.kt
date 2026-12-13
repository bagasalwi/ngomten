package com.ngomten.app.data

import kotlinx.serialization.Serializable

/** Request and response bodies of the web app's JSON API (apps/web/src/routes/api). Unknown keys are ignored. */

@Serializable
data class LoginRequest(val username: String, val password: String)

@Serializable
data class LoginResponse(
    val success: Boolean = false,
    val twoFactor: Boolean = false,
    val next: String? = null,
    val error: String? = null,
)

@Serializable
data class TwoFactorRequest(val code: String)

@Serializable
data class TwoFactorResponse(
    val success: Boolean = false,
    val next: String? = null,
    val error: String? = null,
    val expired: Boolean = false,
)

@Serializable
data class UserDto(
    val id: String,
    val username: String,
    val name: String,
    val email: String? = null,
    val role: String = "",
    val twoFactor: Boolean = false,
)

@Serializable
data class WorkspaceDto(
    val id: String,
    val name: String,
    val slug: String? = null,
    val role: String? = null,
)

@Serializable
data class MembershipDto(val workspaceId: String, val role: String)

/** GET /api/me */
@Serializable
data class MeResponse(
    val user: UserDto,
    val workspace: WorkspaceDto? = null,
    val membership: MembershipDto? = null,
    val workspaces: List<WorkspaceDto> = emptyList(),
)

@Serializable
data class ActiveWorkspaceRequest(val workspaceId: String)

@Serializable
data class ActiveWorkspaceResponse(val workspace: WorkspaceDto? = null)

/** One row of GET /api/content and the `content` of GET /api/content/:id. */
@Serializable
data class ContentDto(
    val id: String,
    val title: String? = null,
    val displayTitle: String? = null,
    val sourceUrl: String? = null,
    val sourceType: String? = null,
    val contentStatus: String? = null,
    /** ingesting → awaiting_caption → caption_ready → curated → rendered → downloaded → published, or failed. */
    val pipelineStage: String? = null,
    val failureMessage: String? = null,
    val outputCount: Int = 0,
    val renderedCount: Int = 0,
    val createdAt: String? = null,
    val updatedAt: String? = null,
) {
    val name: String get() = displayTitle ?: title ?: "Tanpa judul"
}

@Serializable
data class ContentListResponse(
    val contents: List<ContentDto> = emptyList(),
    val total: Int = 0,
    val hasMore: Boolean = false,
    val nextCursor: String? = null,
)

@Serializable
data class OutputDto(
    val id: String,
    /** "video" or "carousel" (a single image is a one-page carousel). */
    val type: String = "",
    val name: String = "",
    val status: String? = null,
    val templateId: String? = null,
)

@Serializable
data class CaptionDto(
    val id: String,
    val renderedContent: String = "",
    val createdAt: String? = null,
)

@Serializable
data class DownloadByDto(val name: String = "", val username: String? = null, val token: String? = null)

/** One recorded download (GET /api/content/:id → downloads[], newest first). */
@Serializable
data class DownloadDto(
    val id: String,
    val outputId: String? = null,
    val channel: String = "",
    val kind: String = "",
    val downloadedAt: String? = null,
    /** current | edited | rerendered | unknown */
    val freshness: String = "unknown",
    val by: DownloadByDto = DownloadByDto(),
)

@Serializable
data class ContentDetailResponse(
    val content: ContentDto,
    val outputs: List<OutputDto> = emptyList(),
    val renderProgress: Map<String, Int> = emptyMap(),
    val captions: List<CaptionDto> = emptyList(),
    val downloads: List<DownloadDto> = emptyList(),
)

/** POST /api/outputs/:id/render. mode "client" = the browser draws it (IMAGE_RENDER_EXECUTOR not "server"). */
@Serializable
data class RenderStartResponse(val mode: String = "server", val jobId: String? = null, val outputId: String? = null)

/** DELETE /api/outputs/:id/render */
@Serializable
data class RenderCancelResponse(val cancelled: String = "none", val status: String? = null)

/** POST /api/content with a link (docs/agent-api.md). */
@Serializable
data class CreateFromLinkRequest(
    val sourceUrl: String,
    /** news | reupload | fan */
    val contentType: String = "reupload",
)

@Serializable
data class CreateResponse(val content: ContentDto? = null)

/** The `{ error, message }` body the server sends with 4xx/5xx answers. */
@Serializable
data class ErrorBody(val error: String? = null, val message: String? = null, val contentId: String? = null)
