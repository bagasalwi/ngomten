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
import com.ngomten.app.data.Session
import com.ngomten.app.ui.components.LoadingBox
import com.ngomten.app.ui.content.ContentDetailScreen
import com.ngomten.app.ui.content.ContentListScreen
import com.ngomten.app.ui.create.CreateScreen
import com.ngomten.app.ui.home.HomeScreen
import com.ngomten.app.ui.login.LoginScreen
import com.ngomten.app.ui.more.DraftsScreen
import com.ngomten.app.ui.more.MoreScreen
import com.ngomten.app.ui.nav.BottomBar
import com.ngomten.app.ui.nav.ContentDetailRoute
import com.ngomten.app.ui.nav.ContentsRoute
import com.ngomten.app.ui.nav.CreateRoute
import com.ngomten.app.ui.nav.DraftsRoute
import com.ngomten.app.ui.nav.EditorRoute
import com.ngomten.app.ui.editor.EditorScreen
import com.ngomten.app.ui.nav.HomeRoute
import com.ngomten.app.ui.nav.MoreRoute
import com.ngomten.app.ui.theme.NgomtenTheme
import kotlinx.coroutines.flow.StateFlow

val LocalSession = staticCompositionLocalOf<Session> { error("No session") }

/** What arrives from outside the app: a shared link, shared photos/videos, or a tapped notification. */
sealed interface Incoming {
    data class Link(val url: String) : Incoming
    data class Files(val uris: List<android.net.Uri>) : Incoming
    data class OpenContent(val id: String) : Incoming
    data object OpenNotDownloaded : Incoming
}

/** Shared files for the next Buat konten (uris do not fit in a route). */
object SharedFiles {
    var pending: List<android.net.Uri> = emptyList()
}

@Composable
fun NgomtenRoot(session: Session, incoming: StateFlow<Incoming?>, onIncomingUsed: () -> Unit) {
    NgomtenTheme {
        CompositionLocalProvider(LocalSession provides session) {
            val state by session.state.collectAsState()
            LaunchedEffect(Unit) { session.restore() }
            Box(Modifier.fillMaxSize()) {
                when (state) {
                    Session.State.Checking -> LoadingBox()
                    Session.State.SignedOut -> LoginScreen()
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
    val appContext = androidx.compose.ui.platform.LocalContext.current.applicationContext
    LaunchedEffect(Unit) { com.ngomten.app.notify.RenderAlerts.startChecks(appContext) }

    LaunchedEffect(arrived) {
        when (val item = arrived ?: return@LaunchedEffect) {
            is Incoming.Link -> nav.navigate(CreateRoute(link = item.url))
            is Incoming.Files -> { SharedFiles.pending = item.uris; nav.navigate(CreateRoute(sharedFiles = true)) }
            is Incoming.OpenContent -> nav.navigate(ContentDetailRoute(item.id))
            Incoming.OpenNotDownloaded -> nav.navigate(ContentsRoute(notDownloaded = true)) { popUpTo(nav.graph.startDestinationId); launchSingleTop = true }
        }
        onIncomingUsed()
    }

    // The bar shows on the five top-level screens, not on detail or Buat konten.
    val showBar = destination != null &&
        (destination.hasRoute<HomeRoute>() || destination.hasRoute<ContentsRoute>() || destination.hasRoute<DraftsRoute>() || destination.hasRoute<MoreRoute>())

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        bottomBar = { if (showBar) BottomBar(destination, onNavigate = { route -> nav.navigateTopLevel(route) }, onCreate = { nav.navigate(CreateRoute()) }) },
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
                ContentDetailScreen(id = id, onBack = { nav.popBackStack() }, onEdit = { outputId -> nav.navigate(EditorRoute(id, outputId)) })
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
            composable<MoreRoute> { MoreScreen() }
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
