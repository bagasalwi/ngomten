package com.ngomten.app.ui.theme

import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color

/** Paper and ink, the same tokens as apps/web/src/app.css (light and .dark). */
object Paper {
    val Background = Color(0xFFFFFBF3)
    val Foreground = Color(0xFF1A1A1A)
    val Card = Color(0xFFFFFFFF)
    val Muted = Color(0xFFF6EEE0)
    val MutedForeground = Color(0xFF5E554A)
    val Border = Color(0xFFEADFCB)
    val Divider = Color(0xFFF3EAD9)
    val Selected = Color(0xFFF0E4CF)
    val Cream = Color(0xFFFFF6E5)
}

object Ink {
    val Background = Color(0xFF121212)
    val Foreground = Color(0xFFFFF6E5)
    val Card = Color(0xFF1E1C1A)
    val Muted = Color(0xFF27241F)
    val MutedForeground = Color(0xFFC9BEAD)
    val Border = Color(0xFF332E28)
    val Divider = Color(0xFF2A2622)
    val Selected = Color(0xFF332E28)
}

/** Colours Material's scheme has no slot for: borders, status chips, the brand's warm accents. */
@Immutable
data class NgomtenColors(
    val border: Color,
    val divider: Color,
    val mutedForeground: Color,
    val selected: Color,
    val okContainer: Color,
    val onOk: Color,
    val warnContainer: Color,
    val onWarn: Color,
    val notice: Color,
    /** Status dots (DESIGN.md §2): the only hues in the chrome, always with a label. */
    val statusInfo: Color = Color(0xFF3B82F6),
    val statusSuccess: Color = Color(0xFF10B981),
    val statusWarning: Color = Color(0xFFF59E0B),
    val statusDanger: Color = Color(0xFFEF4444),
    val statusNeutral: Color = Color(0xFF9C9083),
    /** The editor highlight (selected element, playhead). */
    val highlight: Color = Color(0xFFF0B429),
)

val LightExtra = NgomtenColors(
    border = Paper.Border, divider = Paper.Divider, mutedForeground = Paper.MutedForeground, selected = Paper.Selected,
    okContainer = Color(0xFFE3EFDC), onOk = Color(0xFF2F5A26),
    warnContainer = Color(0xFFF8E7C4), onWarn = Color(0xFF7A4A00),
    notice = Color(0xFFC2410C),
)

val DarkExtra = NgomtenColors(
    border = Ink.Border, divider = Ink.Divider, mutedForeground = Ink.MutedForeground, selected = Ink.Selected,
    okContainer = Color(0xFF263A22), onOk = Color(0xFFB9DDA9),
    warnContainer = Color(0xFF3D2E12), onWarn = Color(0xFFF3CF85),
    notice = Color(0xFFFB923C),
)

val LocalNgomtenColors = staticCompositionLocalOf { LightExtra }
