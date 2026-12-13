package com.ngomten.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

private val LightScheme = lightColorScheme(
    primary = Paper.Foreground,
    onPrimary = Paper.Cream,
    primaryContainer = Paper.Selected,
    onPrimaryContainer = Paper.Foreground,
    secondary = Paper.Foreground,
    onSecondary = Paper.Cream,
    secondaryContainer = Paper.Selected,
    onSecondaryContainer = Paper.Foreground,
    background = Paper.Background,
    onBackground = Paper.Foreground,
    surface = Paper.Background,
    onSurface = Paper.Foreground,
    surfaceVariant = Paper.Muted,
    onSurfaceVariant = Paper.MutedForeground,
    surfaceContainerLowest = Paper.Card,
    surfaceContainerLow = Paper.Card,
    surfaceContainer = Paper.Background,
    surfaceContainerHigh = Paper.Background,
    surfaceContainerHighest = Paper.Muted,
    outline = Paper.Border,
    outlineVariant = Paper.Divider,
    error = Color(0xFFA1300A),
    onError = Paper.Cream,
)

private val DarkScheme = darkColorScheme(
    primary = Ink.Foreground,
    onPrimary = Paper.Foreground,
    primaryContainer = Ink.Selected,
    onPrimaryContainer = Ink.Foreground,
    secondary = Ink.Foreground,
    onSecondary = Paper.Foreground,
    secondaryContainer = Ink.Selected,
    onSecondaryContainer = Ink.Foreground,
    background = Ink.Background,
    onBackground = Ink.Foreground,
    surface = Ink.Background,
    onSurface = Ink.Foreground,
    surfaceVariant = Ink.Muted,
    onSurfaceVariant = Ink.MutedForeground,
    surfaceContainerLowest = Ink.Card,
    surfaceContainerLow = Ink.Card,
    surfaceContainer = Ink.Card,
    surfaceContainerHigh = Ink.Card,
    surfaceContainerHighest = Ink.Muted,
    outline = Ink.Border,
    outlineVariant = Ink.Divider,
    error = Color(0xFFFF8A65),
    onError = Paper.Foreground,
)

private val NgomtenShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(14.dp),
    large = RoundedCornerShape(18.dp),
    extraLarge = RoundedCornerShape(28.dp),
)

/**
 * Paper-ink theme. [dark] follows the system; editors pass dark = true so the video stands out
 * (as in the mockup).
 */
@Composable
fun NgomtenTheme(dark: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalNgomtenColors provides if (dark) DarkExtra else LightExtra) {
        MaterialTheme(
            colorScheme = if (dark) DarkScheme else LightScheme,
            typography = NgomtenTypography,
            shapes = NgomtenShapes,
            content = content,
        )
    }
}

object NgomtenTheme {
    val colors: NgomtenColors
        @Composable @ReadOnlyComposable get() = LocalNgomtenColors.current
}
