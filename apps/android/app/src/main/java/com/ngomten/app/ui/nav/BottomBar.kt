package com.ngomten.app.ui.nav

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Dashboard
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.Menu
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.NavigationRailItemDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import androidx.navigation.NavDestination
import androidx.navigation.NavDestination.Companion.hasRoute
import com.ngomten.app.ui.theme.NgomtenTheme

private data class Tab(val label: String, val icon: ImageVector, val route: Any, val matches: (NavDestination) -> Boolean)

/** The four places (Material: 3–5 destinations); Buat konten is the screen's FAB, not a tab. */
private val tabs = listOf(
    Tab("Dashboard", Icons.Outlined.Dashboard, HomeRoute, { it.hasRoute<HomeRoute>() }),
    Tab("Konten", Icons.Outlined.GridView, ContentsRoute(), { it.hasRoute<ContentsRoute>() }),
    Tab("Draft", Icons.Outlined.Inbox, DraftsRoute, { it.hasRoute<DraftsRoute>() }),
    Tab("Lainnya", Icons.Outlined.Menu, MoreRoute, { it.hasRoute<MoreRoute>() }),
)

fun selectedTab(destination: NavDestination?): String? = tabs.firstOrNull { destination?.let(it.matches) == true }?.label

@Composable
fun BottomBar(destination: NavDestination?, onNavigate: (Any) -> Unit) {
    BottomBarContent(selectedLabel = selectedTab(destination), onNavigate = onNavigate)
}

/** Phones: the navigation bar with one tab marked by its label (previews pass it directly). */
@Composable
fun BottomBarContent(selectedLabel: String?, onNavigate: (Any) -> Unit) {
    Column {
        HorizontalDivider(color = NgomtenTheme.colors.border)
        NavigationBar(containerColor = MaterialTheme.colorScheme.background, tonalElevation = 0.dp) {
            val colors = NavigationBarItemDefaults.colors(
                indicatorColor = NgomtenTheme.colors.selected,
                selectedIconColor = MaterialTheme.colorScheme.onSurface,
                selectedTextColor = MaterialTheme.colorScheme.onSurface,
                unselectedIconColor = NgomtenTheme.colors.mutedForeground,
                unselectedTextColor = NgomtenTheme.colors.mutedForeground,
            )
            tabs.forEach { tab ->
                NavigationBarItem(
                    selected = tab.label == selectedLabel,
                    onClick = { onNavigate(tab.route) },
                    icon = { Icon(tab.icon, contentDescription = null) },
                    label = { Text(tab.label, style = MaterialTheme.typography.labelMedium) },
                    colors = colors,
                )
            }
        }
    }
}

/** Tablets and wide windows: the same places as a rail, Buat konten as its FAB. */
@Composable
fun SideRail(selectedLabel: String?, onNavigate: (Any) -> Unit, onCreate: () -> Unit) {
    NavigationRail(
        containerColor = MaterialTheme.colorScheme.background,
        header = {
            FloatingActionButton(onClick = onCreate, containerColor = MaterialTheme.colorScheme.primary, contentColor = MaterialTheme.colorScheme.onPrimary) {
                Icon(Icons.Rounded.Add, contentDescription = "Buat konten")
            }
            Spacer(Modifier.height(8.dp))
        },
    ) {
        val colors = NavigationRailItemDefaults.colors(
            indicatorColor = NgomtenTheme.colors.selected,
            selectedIconColor = MaterialTheme.colorScheme.onSurface,
            selectedTextColor = MaterialTheme.colorScheme.onSurface,
            unselectedIconColor = NgomtenTheme.colors.mutedForeground,
            unselectedTextColor = NgomtenTheme.colors.mutedForeground,
        )
        tabs.forEach { tab ->
            NavigationRailItem(
                selected = tab.label == selectedLabel,
                onClick = { onNavigate(tab.route) },
                icon = { Icon(tab.icon, contentDescription = null) },
                label = { Text(tab.label, style = MaterialTheme.typography.labelMedium) },
                colors = colors,
            )
        }
    }
}

/** Buat konten on Dashboard and Konten: the one primary action, as an extended FAB. */
@Composable
fun CreateFab(onCreate: () -> Unit, expanded: Boolean = true) {
    ExtendedFloatingActionButton(
        onClick = onCreate,
        expanded = expanded,
        icon = { Icon(Icons.Rounded.Add, contentDescription = null) },
        text = { Text("Buat konten") },
        containerColor = MaterialTheme.colorScheme.primary,
        contentColor = MaterialTheme.colorScheme.onPrimary,
    )
}
