package com.ngomten.app.data

import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

/** The web app's API, signed in with the same session cookie a browser gets. */
interface NgomtenApi {
    @POST("api/auth/login")
    suspend fun login(@Body body: LoginRequest): LoginResponse

    @POST("api/auth/two-factor")
    suspend fun twoFactor(@Body body: TwoFactorRequest): TwoFactorResponse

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
    ): ContentListResponse

    @GET("api/content/{id}")
    suspend fun content(@Path("id") id: String): ContentDetailResponse

    @POST("api/content")
    suspend fun createFromLink(@Body body: CreateFromLinkRequest): CreateResponse

    /** Videos and (with IMAGE_RENDER_EXECUTOR=server) images render in the server's worker. */
    @POST("api/outputs/{id}/render")
    suspend fun startRender(@Path("id") outputId: String): RenderStartResponse

    @DELETE("api/outputs/{id}/render")
    suspend fun cancelRender(@Path("id") outputId: String): RenderCancelResponse
}
