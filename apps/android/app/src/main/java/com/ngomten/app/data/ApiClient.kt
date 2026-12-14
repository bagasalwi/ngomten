package com.ngomten.app.data

import com.ngomten.app.BuildConfig
import kotlinx.serialization.json.Json
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.HttpException
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import java.io.IOException
import java.util.concurrent.TimeUnit

val ApiJson = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    coerceInputValues = true
}

/** "Ngomten-Android/0.6.0 (Android 14; Pixel 7)": the sign-in history names it "Aplikasi Ngomten · Android". */
private val USER_AGENT = "Ngomten-Android/${BuildConfig.VERSION_NAME} (Android ${android.os.Build.VERSION.RELEASE}; ${android.os.Build.MODEL})"
    .replace(Regex("[^\\x20-\\x7E]"), "")

/** The HTTP client for one server: its cookies, its Origin. Also used for file downloads. */
fun createHttpClient(server: String, cookieJar: PersistentCookieJar): OkHttpClient {
    // The server checks Origin on changes made with a session (isSameOrigin): send the server's own.
    val origin = Interceptor { chain ->
        chain.proceed(chain.request().newBuilder().header("Origin", server).header("User-Agent", USER_AGENT).build())
    }
    return OkHttpClient.Builder()
        .cookieJar(cookieJar)
        .addInterceptor(origin)
        .apply {
            if (BuildConfig.DEBUG) addInterceptor(HttpLoggingInterceptor().apply { level = HttpLoggingInterceptor.Level.BASIC })
        }
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        // Upload pieces are up to a few MB: give slow mobile connections time.
        .writeTimeout(120, TimeUnit.SECONDS)
        .build()
}

/** A Retrofit client for one server; build a new one when the server changes. */
fun createApi(server: String, client: OkHttpClient): NgomtenApi =
    Retrofit.Builder()
        .baseUrl("$server/")
        // API calls ask for JSON (error pages too); file downloads use the plain client.
        .client(client.newBuilder().addInterceptor { chain -> chain.proceed(chain.request().newBuilder().header("Accept", "application/json").build()) }.build())
        .addConverterFactory(ApiJson.asConverterFactory("application/json".toMediaType()))
        .build()
        .create(NgomtenApi::class.java)

/** What went wrong, in words for the screen. */
sealed class ApiError(message: String) : Exception(message) {
    class Unauthorized(message: String) : ApiError(message)
    class Http(val status: Int, val code: String?, message: String, val contentId: String? = null) : ApiError(message)
    class Network(message: String) : ApiError(message)
}

fun Throwable.toApiError(): ApiError = when (this) {
    is ApiError -> this
    is HttpException -> {
        val body = response()?.errorBody()?.string()
        val parsed = body?.let { runCatching { ApiJson.decodeFromString(ErrorBody.serializer(), it) }.getOrNull() }
        val loginError = body?.let { runCatching { ApiJson.decodeFromString(LoginResponse.serializer(), it) }.getOrNull()?.error }
        val text = parsed?.message ?: loginError ?: parsed?.error ?: "Server menjawab ${code()}."
        if (code() == 401) ApiError.Unauthorized(text) else ApiError.Http(code(), parsed?.error, text, parsed?.contentId)
    }
    is IOException -> ApiError.Network("Tidak bisa menghubungi server. Cek koneksi atau alamat server.")
    else -> ApiError.Network(message ?: "Terjadi kesalahan.")
}

/** Runs an API call and turns failures into [ApiError]. */
suspend fun <T> apiCall(block: suspend () -> T): Result<T> = try {
    Result.success(block())
} catch (e: kotlin.coroutines.cancellation.CancellationException) {
    throw e
} catch (e: Throwable) {
    Result.failure(e.toApiError())
}
