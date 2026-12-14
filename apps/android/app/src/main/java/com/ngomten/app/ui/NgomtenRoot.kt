package com.ngomten.app.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.toRoute
import com.ngomten.app.data.AppSettings
import com.ngomten.app.data.Session
import com.ngomten.app.data.ThemeChoice
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import com.ngomten.app.ui.components.LoadingBox
import com.ngomten.app.ui.content.ContentDetailScreen
import com.ngomten.app.ui.content.ContentListScreen
import com.ngomten.app.ui.create.CreateScreen
import com.ngomten.app.ui.home.HomeScreen
import com.ngomten.app.ui.login.LoginScreen
import com.ngomten.app.ui.more.DraftsScreen
import com.ngomten.app.ui.more.MoreScreen
import com.ngomten.app.ui.nav.BottomBar
import com.ngomten.app.ui.nav.CreateFab
import com.ngomten.app.ui.nav.SideRail
import com.ngomten.app.ui.nav.selectedTab
import com.ngomten.app.ui.nav.ContentDetailRoute
import com.ngomten.app.ui.nav.ContentsRoute
import com.ngomten.app.ui.nav.CreateRoute
import com.ngomten.app.ui.nav.DraftsRoute
import com.ngomten.app.ui.nav.EditorRoute
import com.ngomten.app.ui.nav.NativeEditorRoute
import com.ngomten.app.ui.editor.EditorScreen
import com.ngomten.app.ui.nav.HomeRoute
import com.ngomten.app.ui.nav.MoreRoute
import com.ngomten.app.ui.nav.SettingsRoute
import com.ngomten.app.ui.theme.NgomtenTheme
import kotlinx.coroutines.flow.StateFlow

val LocalSession = staticCompositionLocalOf<Session> { error("No session") }

/** The server address (for thumbnails and links), "" until known. */
val LocalServer = androidx.compose.runtime.compositionLocalOf { "" }

/** What arrives from outside the app: a shared link, shared photos/videos, or a tapped notification. */
sealed interface Incoming {
    data class Link(val url: String) : Incoming
    data class Files(val uris: List<android.net.Uri>) : Incoming
    data class OpenContent(val id: String) : Incoming
    data object OpenNotDownloaded : Incoming
    /** ngomten://masuk?server=…&code=… (Masuk di aplikasi on the web). */
    data class AppLink(val server: String, val code: String) : Incoming
}

/** Shared files for the next Buat konten (uris do not fit in a route). */
object SharedFiles {
    var pending: List<android.net.Uri> = emptyList()
}

@Composable
fun NgomtenRoot(session: Session, settings: AppSettings, incoming: StateFlow<Incoming?>, onIncomingUsed: () -> Unit) {
    val theme by settings.theme.collectAsState(initial = ThemeChoice.System)
    val dark = when (theme) { ThemeChoice.System -> isSystemInDarkTheme(); ThemeChoice.Light -> false; ThemeChoice.Dark -> true }
    // Status and navigation bar icons follow the app's theme, not only the phone's.
    val activity = LocalContext.current as? ComponentActivity
    LaunchedEffect(dark) {
        val transparent = android.graphics.Color.TRANSPARENT
        val style = if (dark) SystemBarStyle.dark(transparent) else SystemBarStyle.light(transparent, transparent)
        activity?.enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
    }
    NgomtenTheme(dark = dark) {
        val signedIn by session.state.collectAsState()
        val server by androidx.compose.runtime.produceState("", signedIn) { value = session.server() }
        CompositionLocalProvider(LocalSession provides session, LocalServer provides server) {
            val state by session.state.collectAsState()
            LaunchedEffect(Unit) { session.restore() }
            // ngomten://masuk from a QR code or a tap on the web: sign in with its code, signed in or not.
            val arrived by incoming.collectAsState()
            var linkError by remember { mutableStateOf<String?>(null) }
            LaunchedEffect(arrived) {
                val link = arrived as? Incoming.AppLink ?: return@LaunchedEffect
                onIncomingUsed()
                linkError = when (val result = session.loginWithCode(link.server, link.code)) {
                    is Session.LoginResult.Failed -> result.message
                    else -> null
                }
            }
            Box(Modifier.fillMaxSize()) {
                when (state) {
                    Session.State.Checking -> LoadingBox()
                    Session.State.SignedOut -> LoginScreen(linkError = linkError)
                    is Session.State.SignedIn -> SignedInApp(incoming, onIncomingUsed)
                }
            }
        }
    }
}

@Composable
private fun SignedInApp(incoming: StateFlow<Incoming?>, onIncomingUsed: () -> Unit) {
    val nav = rememberNavController()
    val entry by nav.currentBackStackEntryAsState()
    val destination = entry?.destination
    val arrived by incoming.collectAsState()
    val nativeEditor by (androidx.compose.ui.platform.LocalContext.current.applicationContext as com.ngomten.app.NgomtenApp).settings.nativeEditor.collectAsState(initial = false)
    val appContext = androidx.compose.ui.platform.LocalContext.current.applicationContext
    LaunchedEffect(Unit) { com.ngomten.app.notify.RenderAlerts.startChecks(appContext) }

    LaunchedEffect(arrived) {
        when (val item = arrived ?: return@LaunchedEffect) {
            is Incoming.Link -> nav.navigate(CreateRoute(link = item.url))
            is Incoming.Files -> { SharedFiles.pending = item.uris; nav.navigate(CreateRoute(sharedFiles = true)) }
            is Incoming.OpenContent -> nav.navigate(ContentDetailRoute(item.id))
            Incoming.OpenNotDownloaded -> nav.navigate(ContentsRoute(notDownloaded = true)) { popUpTo(nav.graph.startDestinationId); launchSingleTop = true }
            // Handled by NgomtenRoot (signs in again with the code).
            is Incoming.AppLink -> return@LaunchedEffect
        }
        onIncomingUsed()
    }

    // The bar shows on the five top-level screens, not on detail or Buat konten.
    val showBar = destination != null &&
        (destination.hasRoute<HomeRoute>() || destination.hasRoute<ContentsRoute>() || destination.hasRoute<DraftsRoute>() || destination.hasRoute<MoreRoute>())

    // Wide windows (tablets, unfolded, landscape): a rail instead of the bottom bar.
    val wide = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp >= 600
    val tab = selectedTab(destination)
    val showFab = !wide && (destination?.hasRoute<HomeRoute>() == true || destination?.hasRoute<ContentsRoute>() == true)

    androidx.compose.foundation.layout.Row(Modifier.fillMaxSize()) {
    if (wide && showBar) SideRail(tab, onNavigate = { route -> nav.navigateTopLevel(route) }, onCreate = { nav.navigate(CreateRoute()) })
    Scaffold(
        modifier = Modifier.weight(1f),
        containerColor = MaterialTheme.colorScheme.background,
        bottomBar = { if (showBar && !wide) BottomBar(destination, onNavigate = { route -> nav.navigateTopLevel(route) }) },
        floatingActionButton = { if (showFab) CreateFab(onCreate = { nav.navigate(CreateRoute()) }) },
    ) { padding ->
        NavHost(nav, startDestination = HomeRoute, modifier = Modifier.padding(padding)) {
            composable<HomeRoute> {
                HomeScreen(
                    onOpenContent = { nav.navigate(ContentDetailRoute(it)) },
                    onOpenContents = { nav.navigateTopLevel(ContentsRoute()) },
                    onOpenNotDownloaded = { nav.navigate(ContentsRoute(notDownloaded = true)) { popUpTo(nav.graph.startDestinationId); launchSingleTop = true } },
                    onOpenDrafts = { nav.navigateTopLevel(DraftsRoute) },
                    onOpenMore = { nav.navigateTopLevel(MoreRoute) },
                )
            }
            composable<ContentsRoute> {
                ContentListScreen(notDownloaded = it.toRoute<ContentsRoute>().notDownloaded, onOpen = { id -> nav.navigate(ContentDetailRoute(id)) })
            }
            composable<ContentDetailRoute> {
                val id = it.toRoute<ContentDetailRoute>().id
                ContentDetailScreen(id = id, onBack = { nav.popBackStack() }, onEdit = { outputId ->
                    if (nativeEditor && outputId != null) nav.navigate(NativeEditorRoute(id, outputId)) else nav.navigate(EditorRoute(id, outputId))
                })
            }
            composable<NativeEditorRoute> {
                val route = it.toRoute<NativeEditorRoute>()
                com.ngomten.app.ui.editor.NativeEditorScreen(
                    outputId = route.outputId,
                    onClose = { nav.popBackStack() },
                    onWebEditor = { nav.navigate(EditorRoute(route.contentId, route.outputId)) { popUpTo<NativeEditorRoute> { inclusive = true } } },
                )
            }
            composable<EditorRoute> {
                val route = it.toRoute<EditorRoute>()
                EditorScreen(contentId = route.contentId, outputId = route.outputId, onClose = { nav.popBackStack() })
            }
            composable<CreateRoute> {
                val route = it.toRoute<CreateRoute>()
                CreateScreen(
                    initialLink = route.link,
                    sharedFiles = route.sharedFiles,
                    onClose = { nav.popBackStack() },
                    onCreated = { id -> nav.navigate(ContentDetailRoute(id)) { popUpTo<CreateRoute> { inclusive = true } } },
                    onUploading = { nav.popBackStack() },
                )
            }
            composable<DraftsRoute> { DraftsScreen() }
            composable<MoreRoute> { MoreScreen(onOpenSettings = { nav.navigate(SettingsRoute) }) }
            composable<SettingsRoute> { com.ngomten.app.ui.settings.SettingsScreen(onBack = { nav.popBackStack() }) }
        }
    }
    }
}

private fun androidx.navigation.NavController.navigateTopLevel(route: Any) {
    navigate(route) {
        popUpTo(graph.startDestinationId) { saveState = true }
        launchSingleTop = true
        restoreState = true
    }
}
