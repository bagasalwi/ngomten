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
import com.ngomten.app.ui.nav.HomeRoute
import com.ngomten.app.ui.nav.MoreRoute
import com.ngomten.app.ui.theme.NgomtenTheme
import kotlinx.coroutines.flow.StateFlow

val LocalSession = staticCompositionLocalOf<Session> { error("No session") }

@Composable
fun NgomtenRoot(session: Session, sharedLink: StateFlow<String?>, onSharedLinkUsed: () -> Unit) {
    NgomtenTheme {
        CompositionLocalProvider(LocalSession provides session) {
            val state by session.state.collectAsState()
            LaunchedEffect(Unit) { session.restore() }
            Box(Modifier.fillMaxSize()) {
                when (state) {
                    Session.State.Checking -> LoadingBox()
                    Session.State.SignedOut -> LoginScreen()
                    is Session.State.SignedIn -> SignedInApp(sharedLink, onSharedLinkUsed)
                }
            }
        }
    }
}

@Composable
private fun SignedInApp(sharedLink: StateFlow<String?>, onSharedLinkUsed: () -> Unit) {
    val nav = rememberNavController()
    val entry by nav.currentBackStackEntryAsState()
    val destination = entry?.destination
    val link by sharedLink.collectAsState()

    LaunchedEffect(link) {
        val shared = link ?: return@LaunchedEffect
        nav.navigate(CreateRoute(shared)) { launchSingleTop = true }
        onSharedLinkUsed()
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
            composable<ContentDetailRoute> { ContentDetailScreen(id = it.toRoute<ContentDetailRoute>().id, onBack = { nav.popBackStack() }) }
            composable<CreateRoute> {
                CreateScreen(
                    initialLink = it.toRoute<CreateRoute>().link,
                    onClose = { nav.popBackStack() },
                    onCreated = { id -> nav.navigate(ContentDetailRoute(id)) { popUpTo<CreateRoute> { inclusive = true } } },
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
