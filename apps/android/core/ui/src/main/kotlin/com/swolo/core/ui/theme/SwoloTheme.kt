package com.swolo.core.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * The SWOLO visual language, taken from the owner-supplied reference images:
 * a near-black canvas, off-white surfaces, very large compressed display type,
 * 28 dp card radii, hairline strokes and one ice-mint accent used only for state.
 *
 * Screens draw from these tokens. They must not invent colours, radii or type.
 */
object SwoloColors {
    /** Base canvas; the references are near-black, not pure black. */
    val Ink = Color(0xFF09090B)
    val InkElevated = Color(0xFF121316)
    val InkRaised = Color(0xFF1B1D21)
    /** Inverse high-contrast surface for primary actions and stat tiles. */
    val Paper = Color(0xFFF4F4F1)
    val PaperMuted = Color(0xFFE3E3DF)

    val TextPrimary = Color(0xFFF6F6F4)
    val TextSecondary = Color(0xFF9BA0A6)
    val TextTertiary = Color(0xFF686E75)
    val TextInverse = Color(0xFF0B0B0D)

    val Accent = Color(0xFF7BEEE0)
    val Warning = Color(0xFFF5B942)
    val Danger = Color(0xFFFF5F56)

    val Hairline = Color(0x14FFFFFF)
    val Glass = Color(0x0DFFFFFF)
    val GlassStrong = Color(0x24FFFFFF)
}

object SwoloRadius {
    val Card = 26.dp
    val Control = 16.dp
    val Sheet = 30.dp
}

object SwoloSpacing {
    val Screen = 20.dp
    val Card = 18.dp
    val ControlHeight = 54.dp
    /** Space a screen reserves so the floating bar never covers content. */
    val BottomBarInset = 108.dp
}

private val Display = FontFamily.SansSerif

/** Large, tight, heavy display type — the references' poster voice. */
val SwoloDisplayStyle = TextStyle(
    fontFamily = Display,
    fontWeight = FontWeight.Black,
    fontSize = 42.sp,
    lineHeight = 42.sp,
    letterSpacing = (-1.8).sp,
)

val SwoloNumeralStyle = TextStyle(
    fontFamily = Display,
    fontWeight = FontWeight.Black,
    fontSize = 34.sp,
    lineHeight = 36.sp,
    letterSpacing = (-1.2).sp,
    fontFeatureSettings = "tnum",
)

val SwoloTypography = Typography(
    displayLarge = SwoloDisplayStyle,
    displayMedium = SwoloDisplayStyle.copy(fontSize = 34.sp, lineHeight = 36.sp),
    displaySmall = SwoloDisplayStyle.copy(fontSize = 28.sp, lineHeight = 30.sp),
    headlineLarge = TextStyle(
        fontFamily = Display,
        fontWeight = FontWeight.Bold,
        fontSize = 24.sp,
        lineHeight = 30.sp,
        letterSpacing = (-0.4).sp,
    ),
    headlineMedium = TextStyle(
        fontFamily = Display,
        fontWeight = FontWeight.Bold,
        fontSize = 20.sp,
        lineHeight = 26.sp,
    ),
    headlineSmall = TextStyle(
        fontFamily = Display,
        fontWeight = FontWeight.SemiBold,
        fontSize = 17.sp,
        lineHeight = 22.sp,
    ),
    titleLarge = TextStyle(
        fontFamily = Display,
        fontWeight = FontWeight.SemiBold,
        fontSize = 17.sp,
        lineHeight = 22.sp,
    ),
    titleMedium = TextStyle(
        fontFamily = Display,
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.sp,
        lineHeight = 20.sp,
    ),
    bodyLarge = TextStyle(
        fontFamily = Display,
        fontWeight = FontWeight.Normal,
        fontSize = 15.sp,
        lineHeight = 21.sp,
    ),
    bodyMedium = TextStyle(
        fontFamily = Display,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp,
    ),
    bodySmall = TextStyle(
        fontFamily = Display,
        fontWeight = FontWeight.Normal,
        fontSize = 12.sp,
        lineHeight = 17.sp,
    ),
    labelLarge = TextStyle(
        fontFamily = Display,
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.sp,
        lineHeight = 18.sp,
    ),
    labelMedium = TextStyle(
        fontFamily = Display,
        fontWeight = FontWeight.SemiBold,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        letterSpacing = 1.2.sp,
    ),
    labelSmall = TextStyle(
        fontFamily = Display,
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 14.sp,
    ),
)

val SwoloShapes = Shapes(
    extraSmall = RoundedCornerShape(10.dp),
    small = RoundedCornerShape(14.dp),
    medium = RoundedCornerShape(20.dp),
    large = RoundedCornerShape(SwoloRadius.Card),
    extraLarge = RoundedCornerShape(SwoloRadius.Sheet),
)

private val SwoloColorScheme = darkColorScheme(
    primary = SwoloColors.Paper,
    onPrimary = SwoloColors.TextInverse,
    primaryContainer = SwoloColors.PaperMuted,
    onPrimaryContainer = SwoloColors.TextInverse,
    secondary = SwoloColors.GlassStrong,
    onSecondary = SwoloColors.TextPrimary,
    secondaryContainer = SwoloColors.InkRaised,
    onSecondaryContainer = SwoloColors.TextPrimary,
    tertiary = SwoloColors.Accent,
    onTertiary = SwoloColors.TextInverse,
    background = SwoloColors.Ink,
    onBackground = SwoloColors.TextPrimary,
    surface = SwoloColors.InkElevated,
    onSurface = SwoloColors.TextPrimary,
    surfaceVariant = SwoloColors.InkRaised,
    onSurfaceVariant = SwoloColors.TextSecondary,
    surfaceContainer = SwoloColors.InkElevated,
    surfaceContainerHigh = SwoloColors.InkRaised,
    outline = SwoloColors.Hairline,
    outlineVariant = SwoloColors.Hairline,
    error = SwoloColors.Danger,
    onError = SwoloColors.TextInverse,
)

/**
 * SWOLO is a dark product on both platforms regardless of the device theme, so
 * the reference surface treatment is stable. [darkTheme] is kept for call-site
 * compatibility and documented rather than silently ignored.
 */
@Composable
fun SwoloTheme(
    darkTheme: Boolean = true,
    content: @Composable () -> Unit,
) {
    @Suppress("UNUSED_EXPRESSION")
    darkTheme
    MaterialTheme(
        colorScheme = SwoloColorScheme,
        typography = SwoloTypography,
        shapes = SwoloShapes,
        content = content,
    )
}
