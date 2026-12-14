package com.ngomten.app.data

import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

/** The web app's API, signed in with the same session cookie a browser gets. */
interface NgomtenApi {
    @POST("api/auth/login")
    suspend fun login(@Body body: LoginRequest): LoginResponse

    @POST("api/auth/two-factor")
    suspend fun twoFactor(@Body body: TwoFactorRequest): TwoFactorResponse

    @POST("api/auth/app-link")
    suspend fun appLinkLogin(@Body body: AppLinkRequest): TwoFactorResponse

    @GET("api/app/android")
    suspend fun latestApk(): LatestApkResponse

    @POST("api/auth/logout")
    suspend fun logout()

    @GET("api/me")
    suspend fun me(): MeResponse

    @POST("api/workspaces/active")
    suspend fun setActiveWorkspace(@Body body: ActiveWorkspaceRequest): ActiveWorkspaceResponse

    @GET("api/content")
    suspend fun contents(
        @Query("kind") kind: String? = null,
        @Query("limit") limit: Int = 24,
        @Query("cursor") cursor: String? = null,
        @Query("downloaded") downloaded: String? = null,
        @Query("pipelineStage") pipelineStage: String? = null,
        /** today | yesterday | 7d | 30d | YYYY-MM-DD (WIB days) */
        @Query("date") date: String? = null,
        /** created | rendered | downloaded */
        @Query("dateBy") dateBy: String? = null,
    ): ContentListResponse

    @GET("api/content/{id}")
    suspend fun content(@Path("id") id: String): ContentDetailResponse

    @POST("api/content")
    suspend fun createContent(@Body body: CreateContentRequest): CreateResponse

    @PATCH("api/content/{id}")
    suspend fun updateContent(@Path("id") id: String, @Body body: UpdateContentRequest): kotlinx.serialization.json.JsonElement

    @PATCH("api/content/{id}/captions/{captionId}")
    suspend fun patchCaption(@Path("id") id: String, @Path("captionId") captionId: String, @Body body: CaptionPatchRequest): kotlinx.serialization.json.JsonElement

    @GET("api/app/editor/{outputId}")
    suspend fun editorData(@Path("outputId") outputId: String): EditorDataDto

    @GET("api/content/{id}/assets/{assetId}/waveform")
    suspend fun waveform(@Path("id") contentId: String, @Path("assetId") assetId: String): WaveformDto

    /** { config, baseUpdatedAt }: 409 when the design was saved elsewhere since baseUpdatedAt. */
    @PATCH("api/outputs/{id}")
    suspend fun patchOutput(@Path("id") outputId: String, @Body body: kotlinx.serialization.json.JsonObject): kotlinx.serialization.json.JsonObject

    @POST("api/outputs/{id}/title-ideas")
    suspend fun titleIdeas(@Path("id") outputId: String, @Body body: Map<String, String>): TitleIdeasResponse

    @GET("api/content/new-options")
    suspend fun newOptions(): NewOptionsResponse

    @POST("api/uploads")
    suspend fun startUpload(@Body body: UploadStartRequest): UploadStatusDto

    @POST("api/uploads/{id}")
    suspend fun completeUpload(@Path("id") id: String): UploadStatusDto

    @GET("api/content/{id}/caption-jobs")
    suspend fun captionJobs(@Path("id") contentId: String): CaptionJobsResponse

    /** Three options, written by the worker; poll [captionJob] until "ready". */
    @POST("api/content/{id}/caption-jobs")
    suspend fun startCaptionJob(@Path("id") contentId: String, @Body body: CaptionJobRequest): CaptionJobResponse

    @GET("api/content/{id}/caption-jobs/{jobId}")
    suspend fun captionJob(@Path("id") contentId: String, @Path("jobId") jobId: String): CaptionJobResponse

    /** n from 1: the option becomes the content's caption (a new version). */
    @POST("api/content/{id}/caption-jobs/{jobId}/options/{n}/apply")
    suspend fun applyCaptionOption(@Path("id") contentId: String, @Path("jobId") jobId: String, @Path("n") n: Int, @Body body: Map<String, String> = emptyMap())

    /** Videos and (with IMAGE_RENDER_EXECUTOR=server) images render in the server's worker. */
    @POST("api/outputs/{id}/render")
    suspend fun startRender(@Path("id") outputId: String): RenderStartResponse

    @DELETE("api/outputs/{id}/render")
    suspend fun cancelRender(@Path("id") outputId: String): RenderCancelResponse
}
