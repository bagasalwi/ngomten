package com.ngomten.app.ui.nav

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Dashboard
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.Menu
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import androidx.navigation.NavDestination
import androidx.navigation.NavDestination.Companion.hasRoute
import com.ngomten.app.ui.theme.NgomtenTheme

private data class Tab(val label: String, val icon: ImageVector, val route: Any, val matches: (NavDestination) -> Boolean)

private val tabs = listOf(
    Tab("Dashboard", Icons.Outlined.Dashboard, HomeRoute, { it.hasRoute<HomeRoute>() }),
    Tab("Konten", Icons.Outlined.GridView, ContentsRoute(), { it.hasRoute<ContentsRoute>() }),
    Tab("Draft", Icons.Outlined.Inbox, DraftsRoute, { it.hasRoute<DraftsRoute>() }),
    Tab("Lainnya", Icons.Outlined.Menu, MoreRoute, { it.hasRoute<MoreRoute>() }),
)

/** Dashboard · Konten · Buat · Draft · Lainnya, Buat as the ink button in the middle. */
@Composable
fun BottomBar(destination: NavDestination?, onNavigate: (Any) -> Unit, onCreate: () -> Unit) {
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
            tabs.forEachIndexed { index, tab ->
                if (index == 2) {
                    NavigationBarItem(
                        selected = false,
                        onClick = onCreate,
                        icon = {
                            Surface(shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.primary, contentColor = MaterialTheme.colorScheme.onPrimary) {
                                Box(Modifier.size(width = 56.dp, height = 44.dp), contentAlignment = Alignment.Center) {
                                    Icon(Icons.Rounded.Add, contentDescription = "Buat konten")
                                }
                            }
                        },
                        colors = NavigationBarItemDefaults.colors(indicatorColor = MaterialTheme.colorScheme.background),
                    )
                }
                NavigationBarItem(
                    selected = destination?.let(tab.matches) == true,
                    onClick = { onNavigate(tab.route) },
                    icon = { Icon(tab.icon, contentDescription = null) },
                    label = { Text(tab.label, style = MaterialTheme.typography.labelMedium) },
                    colors = colors,
                )
            }
        }
    }
}
