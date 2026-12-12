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
 * The SWOLO visual language, taken from the approved editorial club profile:
 * a warm near-black canvas, cream paper, one tan accent, wine as the only
 * saturated colour, serif display type, monospaced metadata and hairline rules
 * instead of shadows.
 *
 * Screens draw from these tokens. They must not invent colours, radii or type.
 */
object SwoloColors {
    /** Base canvas. Warm near-black, never pure black. */
    val Ink = Color(0xFF0A0A0B)
    val InkElevated = Color(0xFF111112)
    val InkRaised = Color(0xFF17171A)
    /** The cream paper surface: primary actions and print tiles. */
    val Paper = Color(0xFFECE8DF)
    val PaperMuted = Color(0xFFDED9CF)

    /** Warm accent for state, focus and the verified mark. */
    val Tan = Color(0xFFC2B39A)
    val TanInk = Color(0xFF191610)
    /** The one saturated colour, for live marks and print tiles. */
    val Wine = Color(0xFF4B1B1E)

    val TextPrimary = Color(0xFFF2F0EA)
    val TextSecondary = Color(0xFFB9B8BD)
    val TextTertiary = Color(0xFF85848A)
    val TextInverse = Color(0xFF17150F)

    val Accent = Tan
    val Warning = Color(0xFFD8A15C)
    val Danger = Color(0xFFB4473F)
    val Live = Color(0xFFB4473F)

    val Hairline = Color(0x17FFFFFF)
    val HairlineStrong = Color(0x29FFFFFF)
    val Glass = Color(0x0AFFFFFF)
    val GlassStrong = Color(0x1AFFFFFF)
}

object SwoloRadius {
    val Card = 14.dp
    val Control = 9.dp
    val Chip = 6.dp
    val Sheet = 24.dp
}

object SwoloSpacing {
    val Screen = 18.dp
    val Card = 16.dp
    val ControlHeight = 44.dp
    /**
     * Space a screen reserves so the fixed bottom bar never covers content:
     * bar (59) plus the largest system navigation inset (48) with headroom.
     */
    val BottomBarInset = 116.dp
}

private val Sans = FontFamily.SansSerif
private val Serif = FontFamily.Serif
private val Mono = FontFamily.Monospace

/** Serif display voice, as in the reference masthead. */
val SwoloDisplayStyle = TextStyle(
    fontFamily = Serif,
    fontWeight = FontWeight.Normal,
    fontSize = 38.sp,
    lineHeight = 42.sp,
    letterSpacing = (-0.5).sp,
)

/** Sans numerals for counts: large enough to lead, quiet enough to sit in a row. */
val SwoloNumeralStyle = TextStyle(
    fontFamily = Sans,
    fontWeight = FontWeight.SemiBold,
    fontSize = 19.sp,
    lineHeight = 24.sp,
    letterSpacing = (-0.3).sp,
    fontFeatureSettings = "tnum",
)

/** Uppercase monospaced metadata. */
val SwoloMetaStyle = TextStyle(
    fontFamily = Mono,
    fontWeight = FontWeight.Medium,
    fontSize = 10.sp,
    lineHeight = 14.sp,
    letterSpacing = 1.1.sp,
)

val SwoloTypography = Typography(
    displayLarge = SwoloDisplayStyle,
    displayMedium = SwoloDisplayStyle.copy(fontSize = 34.sp, lineHeight = 38.sp),
    displaySmall = SwoloDisplayStyle.copy(fontSize = 28.sp, lineHeight = 32.sp),
    headlineLarge = TextStyle(
        fontFamily = Serif,
        fontWeight = FontWeight.Normal,
        fontSize = 23.sp,
        lineHeight = 28.sp,
        letterSpacing = (-0.3).sp,
    ),
    headlineMedium = TextStyle(
        fontFamily = Serif,
        fontWeight = FontWeight.Normal,
        fontSize = 20.sp,
        lineHeight = 25.sp,
    ),
    headlineSmall = TextStyle(
        fontFamily = Sans,
        fontWeight = FontWeight.SemiBold,
        fontSize = 16.sp,
        lineHeight = 21.sp,
    ),
    titleLarge = TextStyle(
        fontFamily = Sans,
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.sp,
        lineHeight = 20.sp,
    ),
    titleMedium = TextStyle(
        fontFamily = Sans,
        fontWeight = FontWeight.Medium,
        fontSize = 14.sp,
        lineHeight = 19.sp,
    ),
    bodyLarge = TextStyle(
        fontFamily = Sans,
        fontWeight = FontWeight.Normal,
        fontSize = 15.sp,
        lineHeight = 21.sp,
    ),
    bodyMedium = TextStyle(
        fontFamily = Sans,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp,
    ),
    bodySmall = TextStyle(
        fontFamily = Sans,
        fontWeight = FontWeight.Normal,
        fontSize = 12.sp,
        lineHeight = 17.sp,
    ),
    labelLarge = TextStyle(
        fontFamily = Sans,
        fontWeight = FontWeight.SemiBold,
        fontSize = 13.sp,
        lineHeight = 17.sp,
    ),
    labelMedium = SwoloMetaStyle,
    labelSmall = SwoloMetaStyle.copy(fontSize = 9.sp, letterSpacing = 0.9.sp),
)

val SwoloShapes = Shapes(
    extraSmall = RoundedCornerShape(6.dp),
    small = RoundedCornerShape(SwoloRadius.Control),
    medium = RoundedCornerShape(12.dp),
    large = RoundedCornerShape(SwoloRadius.Card),
    extraLarge = RoundedCornerShape(SwoloRadius.Sheet),
)

private val SwoloColorScheme = darkColorScheme(
    primary = SwoloColors.Paper,
    onPrimary = SwoloColors.TextInverse,
    primaryContainer = SwoloColors.PaperMuted,
    onPrimaryContainer = SwoloColors.TextInverse,
    secondary = SwoloColors.HairlineStrong,
    onSecondary = SwoloColors.TextPrimary,
    secondaryContainer = SwoloColors.InkRaised,
    onSecondaryContainer = SwoloColors.TextPrimary,
    tertiary = SwoloColors.Tan,
    onTertiary = SwoloColors.TanInk,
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
