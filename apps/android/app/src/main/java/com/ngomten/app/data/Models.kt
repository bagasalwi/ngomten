package com.ngomten.app.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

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

/** POST /api/auth/app-link: the one-time code from Masuk di aplikasi (QR). */
@Serializable
data class AppLinkRequest(val code: String)

/** GET /api/app/android: the newest APK on the server (Cek pembaruan). */
@Serializable
data class LatestApkDto(val version: String, val file: String, val size: Long = 0, val debug: Boolean = false, val addedAt: String? = null)

@Serializable
data class LatestApkResponse(val latest: LatestApkDto? = null)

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
    /** For /api/assets/<id>/thumbnail (null before the content has media). */
    val thumbAssetId: String? = null,
    /** Referensi: the notes given when it was made (the caption's starting point). */
    val context: String? = null,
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
    /** The parts: headline, hook, body, metadata, engagement, copyright[], hashtags[], disclaimer. */
    val structuredContent: JsonElement? = null,
    val createdAt: String? = null,
)

/** Identitas: what the content is about (shared/work-identity.ts). */
@Serializable
data class WorkIdentityDto(
    val title: String = "",
    /** anime | film | series | music | game | person | event | general */
    val entityType: String = "anime",
    /** "", Season 1–4, OVA, Movie, Short Anime (anime, film and series only) */
    val season: String = "",
)

/** PATCH /api/content/:id (only the fields sent change). */
@Serializable
data class UpdateContentRequest(val workIdentity: WorkIdentityDto? = null)

/** PATCH /api/content/:id/captions/:captionId: a new version with these parts replaced. */
@Serializable
data class CaptionPatchRequest(
    val headline: String? = null,
    val hook: String? = null,
    val body: String? = null,
    val engagement: String? = null,
    val hashtags: List<String>? = null,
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
    val workIdentity: WorkIdentityDto? = null,
)

/** POST /api/outputs/:id/render. mode "client" = the browser draws it (IMAGE_RENDER_EXECUTOR not "server"). */
@Serializable
data class RenderStartResponse(val mode: String = "server", val jobId: String? = null, val outputId: String? = null)

/** DELETE /api/outputs/:id/render */
@Serializable
data class RenderCancelResponse(val cancelled: String = "none", val status: String? = null)

/** One output to make: format video | carousel | single, and its template. */
@Serializable
data class OutputRequestDto(val format: String, val templateId: String)

/** POST /api/content as JSON: from a link ("url"), a text ("text") or a template alone ("template"). */
@Serializable
data class CreateContentRequest(
    val sourceType: String,
    /** Template start: the image design, single | carousel, and for a builder design its id. */
    val imageTemplateId: String? = null,
    val imageMode: String? = null,
    val layerTemplateId: String? = null,
    val workIdentity: WorkIdentityDto? = null,
    val sourceUrl: String? = null,
    val sourceText: String? = null,
    /** Referensi */
    val context: String? = null,
    /** news | reupload | fan */
    val contentType: String? = null,
    /** Left out: the server's default plan. */
    val outputs: List<OutputRequestDto>? = null,
)

@Serializable
data class TemplateChoiceDto(val id: String, val name: String, val frequent: Boolean = false)

@Serializable
data class OutputFormatDto(
    /** video | carousel | single */
    val id: String,
    val label: String,
    val hint: String = "",
    val defaultTemplateId: String? = null,
    val templates: List<TemplateChoiceDto> = emptyList(),
)

/** GET /api/content/new-options */
@Serializable
data class NewOptionsResponse(val formats: List<OutputFormatDto> = emptyList())

/** POST /api/uploads and its pieces (PUT /api/uploads/:id, POST to complete). */
@Serializable
data class UploadStartRequest(val name: String, val type: String, val size: Long)

@Serializable
data class UploadStatusDto(val id: String, val size: Long = 0, val received: Long = 0, val chunkSize: Long = 0, val complete: Boolean = false)

/** POST /api/content/:id/caption-jobs: mode berita | informatif | referensi, context = Referensi. */
@Serializable
data class CaptionJobRequest(val mode: String, val context: String? = null)

@Serializable
data class CaptionQueueDto(val position: Int = 0, val total: Int = 0)

@Serializable
data class CaptionJobDto(
    val id: String,
    /** queued | running | ready | failed | chosen | discarded */
    val status: String,
    /** queued | retry | facts | writing | checking */
    val stage: String? = null,
    val error: String? = null,
    /** The options as finished caption text. */
    val previews: List<String> = emptyList(),
    val usedAI: Boolean? = null,
    val chosenIndex: Int? = null,
    val createdAt: String? = null,
    val queue: CaptionQueueDto? = null,
    val etaSeconds: Int? = null,
    /** The first caption, written while the content was made. */
    val auto: Boolean = false,
)

@Serializable
data class CaptionJobResponse(val job: CaptionJobDto)

@Serializable
data class CaptionJobsResponse(val jobs: List<CaptionJobDto> = emptyList())

@Serializable
data class CreateResponse(val content: ContentDto? = null)

/** GET /api/app/editor/:outputId: what the native editor needs for one design. */
@Serializable
data class EditorOutputDto(
    val id: String,
    val contentId: String,
    val name: String = "",
    val type: String = "",
    val status: String? = null,
    val templateId: String = "",
    val config: kotlinx.serialization.json.JsonObject = kotlinx.serialization.json.JsonObject(emptyMap()),
    /** The version edited: sent back as baseUpdatedAt so a save never overwrites a newer one. */
    val updatedAt: String? = null,
)

@Serializable
data class EditorMediaDto(val url: String, val type: String = "video", val assetId: String? = null, val duration: Double? = null)

/** The audio peaks of a video (0–1 per [step] seconds) for the timeline's Video row. */
@Serializable
data class WaveformDto(val step: Double = 0.05, val duration: Double = 0.0, val peaks: List<Double> = emptyList())

/** The kit's timeline of a design (kit.ts `timeline`): its timed clips and the kept part of the video. */
@Serializable
data class TimelineDto(val clips: List<TimelineClipDto> = emptyList(), val range: TimeRangeDto? = null, val trim: Boolean = false)

@Serializable
data class TimelineClipDto(
    val id: String,
    val kind: String,
    val label: String,
    val start: Double,
    val end: Double,
    val openEnd: Boolean = false,
    val part: String? = null,
    val thumb: String? = null,
)

@Serializable
data class TimeRangeDto(val start: Double, val end: Double)

@Serializable
data class PreviewKitDto(val version: String, val url: String)

/** One control of a panel (kit.ts EditorField): a config key, its kind and range. */
@Serializable
data class EditorFieldDto(
    val key: String,
    val label: String,
    val group: String,
    /** number | color | select | checkbox */
    val type: String,
    val default: JsonElement? = null,
    val min: Double? = null,
    val max: Double? = null,
    val step: Double? = null,
    val options: List<String>? = null,
    val optionLabels: List<String>? = null,
)

/** What a drag on a part changes (kit.ts DragRule). */
@Serializable
data class DragRuleDto(val x: String, val y: String, val invertY: Boolean = false, val selector: String)

@Serializable
data class EditorDataDto(
    val output: EditorOutputDto,
    /** The native editor draws this template (else: the web editor). */
    val supported: Boolean = false,
    /** The workspace brand, passed through to the preview kit as it is. */
    val brand: JsonElement? = null,
    val media: EditorMediaDto? = null,
    val insertImages: Map<String, String> = emptyMap(),
    val fields: List<EditorFieldDto> = emptyList(),
    val drag: Map<String, DragRuleDto> = emptyMap(),
    val kit: PreviewKitDto,
)

/** POST /api/outputs/:id/title-ideas: three titles from the content's material (nothing saved). */
@Serializable
data class TitleIdeasResponse(val titles: List<String> = emptyList(), val message: String? = null)

/** The `{ error, message }` body the server sends with 4xx/5xx answers. */
@Serializable
data class ErrorBody(val error: String? = null, val message: String? = null, val contentId: String? = null)
