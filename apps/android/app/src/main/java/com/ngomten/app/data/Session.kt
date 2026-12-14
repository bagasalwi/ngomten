package com.ngomten.app.data

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient

/** Signed-in state for the whole app, plus the API client for the chosen server. */
class Session(
    private val servers: ServerStore,
    private val cookies: PersistentCookieJar,
) {
    sealed interface State {
        data object Checking : State
        data object SignedOut : State
        data class SignedIn(val me: MeResponse) : State
    }

    private val _state = MutableStateFlow<State>(State.Checking)
    val state: StateFlow<State> = _state.asStateFlow()

    /** For pictures (thumbnails): the same cookies, no API headers. */
    val imageClient: OkHttpClient by lazy { OkHttpClient.Builder().cookieJar(cookies).build() }

    private var apiServer: String? = null
    private var cachedHttp: OkHttpClient? = null
    private var cachedApi: NgomtenApi? = null

    /** The client for the chosen server, rebuilt when the server address changes. */
    suspend fun http(): OkHttpClient {
        val server = servers.current()
        cachedHttp?.takeIf { apiServer == server }?.let { return it }
        return createHttpClient(server, cookies).also { cachedHttp = it; cachedApi = null; apiServer = server }
    }

    suspend fun api(): NgomtenApi {
        val client = http()
        cachedApi?.let { return it }
        return createApi(servers.current(), client).also { cachedApi = it }
    }

    suspend fun server(): String = servers.current()

    /** "name=value; …" of this server's cookies, for a download the system makes (an APK update). */
    suspend fun cookieHeader(): String = servers.current().toHttpUrlOrNull()?.let { url -> cookies.loadForRequest(url).joinToString("; ") { "${it.name}=${it.value}" } }.orEmpty()

    /** The session for the in-app editor (WebView keeps its own cookies). */
    suspend fun cookieLines(): List<String> = servers.current().toHttpUrlOrNull()?.let(cookies::setCookieLines).orEmpty()

    /** On start: a stored session that the server still accepts → signed in. */
    suspend fun restore() {
        val result = apiCall { api().me() }
        _state.value = result.fold({ State.SignedIn(it) }, { State.SignedOut })
    }

    sealed interface LoginResult {
        data object Done : LoginResult
        data object NeedsCode : LoginResult
        /** The account must first set its own password or turn on two-step verification (on the web for now). */
        data class NeedsAccountSetup(val path: String) : LoginResult
        data class Failed(val message: String) : LoginResult
    }

    suspend fun login(server: String, username: String, password: String): LoginResult {
        servers.set(server)
        cookies.clear()
        val result = apiCall { api().login(LoginRequest(username.trim(), password)) }
        return result.fold(
            onSuccess = { answer ->
                when {
                    answer.twoFactor -> LoginResult.NeedsCode
                    answer.next != null -> LoginResult.NeedsAccountSetup(answer.next)
                    else -> finishSignIn()
                }
            },
            onFailure = { LoginResult.Failed(it.message ?: "Gagal masuk.") },
        )
    }

    /** Masuk di aplikasi: the server and one-time code from the web's QR code (or a ngomten://masuk link). */
    suspend fun loginWithCode(server: String, code: String): LoginResult {
        servers.set(server)
        cookies.clear()
        val result = apiCall { api().appLinkLogin(AppLinkRequest(code)) }
        return result.fold(
            onSuccess = { if (it.next != null) LoginResult.NeedsAccountSetup(it.next) else finishSignIn() },
            onFailure = { LoginResult.Failed(it.message ?: "Kode tidak berlaku. Buat kode baru di web.") },
        ).also { if (it !is LoginResult.Done && _state.value is State.SignedIn) _state.value = State.SignedOut }
    }

    suspend fun submitCode(code: String): LoginResult {
        val result = apiCall { api().twoFactor(TwoFactorRequest(code.trim())) }
        return result.fold(
            onSuccess = { if (it.next != null) LoginResult.NeedsAccountSetup(it.next) else finishSignIn() },
            onFailure = { LoginResult.Failed(it.message ?: "Kode tidak cocok.") },
        )
    }

    private suspend fun finishSignIn(): LoginResult = apiCall { api().me() }.fold(
        onSuccess = { _state.value = State.SignedIn(it); LoginResult.Done },
        onFailure = { LoginResult.Failed(it.message ?: "Gagal memuat akun.") },
    )

    suspend fun switchWorkspace(id: String): Result<Unit> = apiCall {
        api().setActiveWorkspace(ActiveWorkspaceRequest(id))
        _state.value = State.SignedIn(api().me())
    }

    suspend fun logout() {
        apiCall { api().logout() }
        cookies.clear()
        _state.value = State.SignedOut
    }

    /** Any call answered 401: the session ended on the server. */
    fun sessionExpired() {
        cookies.clear()
        _state.value = State.SignedOut
    }
}
