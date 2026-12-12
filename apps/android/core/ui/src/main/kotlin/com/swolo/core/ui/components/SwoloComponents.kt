package com.swolo.core.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.swolo.core.ui.theme.SwoloColors
import com.swolo.core.ui.theme.SwoloDisplayStyle
import com.swolo.core.ui.theme.SwoloMetaStyle
import com.swolo.core.ui.theme.SwoloNumeralStyle
import com.swolo.core.ui.theme.SwoloRadius
import com.swolo.core.ui.theme.SwoloSpacing
import com.swolo.core.ui.theme.SwoloTypography

/** Flat warm-black canvas. Photography, not light, carries the screen. */
@Composable
fun SwoloBackground(
    modifier: Modifier = Modifier,
    content: @Composable BoxScope.() -> Unit,
) {
    Box(
        modifier = modifier
            .fillMaxSize()
            .background(SwoloColors.Ink),
        content = content,
    )
}

/** Mono eyebrow, serif masthead and the hairline that closes it. */
@Composable
fun SwoloHeader(
    title: String,
    modifier: Modifier = Modifier,
    eyebrow: String? = null,
    actions: @Composable RowScope.() -> Unit = {},
) {
    Column(modifier = modifier.fillMaxWidth()) {
        if (eyebrow != null) {
            Text(
                text = eyebrow.uppercase(),
                style = SwoloMetaStyle,
                color = SwoloColors.TextTertiary,
                letterSpacing = 1.2.sp,
            )
            Spacer(Modifier.height(6.dp))
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                text = title,
                style = SwoloDisplayStyle,
                color = SwoloColors.TextPrimary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Row(
                horizontalArrangement = Arrangement.spacedBy(4.dp),
                verticalAlignment = Alignment.CenterVertically,
                content = actions,
            )
        }
        Spacer(Modifier.height(10.dp))
        SwoloDivider()
    }
}

/** A full scrolling page with the editorial masthead and bottom-bar inset. */
@Composable
fun SwoloScreen(
    title: String,
    modifier: Modifier = Modifier,
    eyebrow: String? = null,
    actions: @Composable RowScope.() -> Unit = {},
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = SwoloSpacing.Screen)
            .padding(top = 10.dp, bottom = SwoloSpacing.BottomBarInset),
        verticalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        SwoloHeader(title = title, eyebrow = eyebrow, actions = actions)
        content()
    }
}

/** Flat panel with a hairline stroke. No shadow, no glow. */
@Composable
fun SwoloCard(
    modifier: Modifier = Modifier,
    padding: Dp = SwoloSpacing.Card,
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(SwoloRadius.Card))
            .background(SwoloColors.InkElevated)
            .border(1.dp, SwoloColors.Hairline, RoundedCornerShape(SwoloRadius.Card))
            .padding(padding),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        content = content,
    )
}

/** Cream print surface, used the way the reference uses paper tiles. */
@Composable
fun SwoloPaperCard(
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(SwoloRadius.Card))
            .background(SwoloColors.Paper)
            .padding(SwoloSpacing.Card),
        verticalArrangement = Arrangement.spacedBy(8.dp),
        content = content,
    )
}

/** Mono-caps section label with a rule and an optional text action. */
@Composable
fun SwoloSectionHeader(
    title: String,
    modifier: Modifier = Modifier,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
) {
    Row(
        modifier = modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = title.uppercase(),
            style = SwoloMetaStyle,
            color = SwoloColors.TextSecondary,
            letterSpacing = 1.1.sp,
        )
        SwoloDivider(
            modifier = Modifier
                .weight(1f)
                .padding(horizontal = 10.dp),
        )
        if (actionLabel != null && onAction != null) {
            Text(
                text = actionLabel,
                style = MaterialTheme.typography.labelLarge,
                color = SwoloColors.TextSecondary,
                modifier = Modifier
                    .clip(RoundedCornerShape(SwoloRadius.Chip))
                    .clickable(onClick = onAction)
                    .padding(horizontal = 8.dp, vertical = 4.dp),
            )
        }
    }
}

@Composable
fun SwoloPrimaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    loading: Boolean = false,
) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(SwoloSpacing.ControlHeight)
            .clip(RoundedCornerShape(SwoloRadius.Control))
            .background(SwoloColors.Paper)
            .clickable(enabled = enabled && !loading, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (loading) {
                CircularProgressIndicator(
                    modifier = Modifier.size(14.dp),
                    strokeWidth = 2.dp,
                    color = SwoloColors.TextInverse,
                )
                Spacer(Modifier.width(7.dp))
            }
            Text(
                text = text,
                style = MaterialTheme.typography.labelLarge,
                color = SwoloColors.TextInverse.copy(alpha = if (enabled) 1f else 0.45f),
            )
        }
    }
}

@Composable
fun SwoloSecondaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    icon: ImageVector? = null,
) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(SwoloSpacing.ControlHeight)
            .clip(RoundedCornerShape(SwoloRadius.Control))
            .background(Color.Transparent)
            .border(
                1.dp,
                SwoloColors.HairlineStrong,
                RoundedCornerShape(SwoloRadius.Control),
            )
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (icon != null) {
                Icon(
                    icon,
                    contentDescription = null,
                    tint = SwoloColors.TextPrimary,
                    modifier = Modifier.size(15.dp),
                )
                Spacer(Modifier.width(7.dp))
            }
            Text(
                text = text,
                style = MaterialTheme.typography.labelLarge,
                color = SwoloColors.TextPrimary.copy(alpha = if (enabled) 1f else 0.45f),
            )
        }
    }
}

@Composable
fun SwoloIconButton(
    icon: ImageVector,
    contentDescription: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier = modifier
            .size(44.dp)
            .clip(RoundedCornerShape(SwoloRadius.Control))
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            icon,
            contentDescription = contentDescription,
            tint = SwoloColors.TextPrimary,
            modifier = Modifier.size(21.dp),
        )
    }
}

/** Mono tag. Selection inverts to paper. */
@Composable
fun SwoloChip(
    text: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
) {
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(SwoloRadius.Chip))
            .background(if (selected) SwoloColors.Paper else Color.Transparent)
            .border(
                1.dp,
                if (selected) Color.Transparent else SwoloColors.HairlineStrong,
                RoundedCornerShape(SwoloRadius.Chip),
            )
            .clickable(onClick = onClick)
            .semantics { this.selected = selected }
            .padding(horizontal = 10.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            Icon(
                icon,
                contentDescription = null,
                tint = if (selected) SwoloColors.TextInverse else SwoloColors.TextSecondary,
                modifier = Modifier.size(12.dp),
            )
            Spacer(Modifier.width(5.dp))
        }
        Text(
            text = text.uppercase(),
            style = SwoloMetaStyle,
            color = if (selected) SwoloColors.TextInverse else SwoloColors.TextSecondary,
        )
    }
}

/** Horizontal single-choice chip row. */
@Composable
fun SwoloPillTabs(
    items: List<String>,
    selectedIndex: Int,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        items.forEachIndexed { index, item ->
            SwoloChip(
                text = item,
                selected = index == selectedIndex,
                onClick = { onSelect(index) },
            )
        }
    }
}

@Composable
fun SwoloStat(
    value: String,
    label: String,
    modifier: Modifier = Modifier,
    inverse: Boolean = false,
) {
    Column(modifier = modifier) {
        Text(
            text = value,
            style = SwoloNumeralStyle,
            color = if (inverse) SwoloColors.TextInverse else SwoloColors.TextPrimary,
            maxLines = 1,
        )
        Text(
            text = label.uppercase(),
            style = SwoloMetaStyle.copy(fontSize = 9.sp, letterSpacing = 0.9.sp),
            color = if (inverse) {
                SwoloColors.TextInverse.copy(alpha = 0.6f)
            } else {
                SwoloColors.TextTertiary
            },
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/** Avatar circle. The image loader lives in features, so initials stand in. */
@Composable
fun SwoloAvatar(
    initials: String,
    modifier: Modifier = Modifier,
    size: Dp = 44.dp,
) {
    Box(
        modifier = modifier
            .size(size)
            .clip(CircleShape)
            .background(SwoloColors.InkRaised)
            .border(1.dp, SwoloColors.HairlineStrong, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = initials.take(2).uppercase(),
            style = if (size >= 56.dp) {
                MaterialTheme.typography.headlineMedium
            } else {
                MaterialTheme.typography.titleMedium
            },
            color = SwoloColors.TextSecondary,
        )
    }
}

/**
 * The reference avatar: a hairline tan ring around the portrait, or a serif
 * initial when the member has no photo.
 */
@Composable
fun SwoloCrestAvatar(
    initials: String,
    modifier: Modifier = Modifier,
    size: Dp = 96.dp,
) {
    Box(
        modifier = modifier
            .size(size + 8.dp)
            .clip(CircleShape)
            .border(1.dp, SwoloColors.Hairline, CircleShape)
            .padding(4.dp)
            .border(1.dp, SwoloColors.Tan.copy(alpha = 0.6f), CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = initials.take(2).uppercase().take(1),
            style = MaterialTheme.typography.displayMedium.copy(
                fontSize = (size.value * 0.44f).sp,
                lineHeight = (size.value * 0.5f).sp,
                fontFamily = SerifFamily,
            ),
            color = SwoloColors.TextPrimary,
        )
    }
}

private val SerifFamily = androidx.compose.ui.text.font.FontFamily.Serif

@Composable
fun SwoloNotice(
    text: String,
    modifier: Modifier = Modifier,
    isError: Boolean = false,
) {
    Row(
        modifier = modifier.fillMaxWidth(),
        verticalAlignment = Alignment.Top,
    ) {
        Box(
            modifier = Modifier
                .padding(top = 6.dp)
                .size(5.dp)
                .clip(CircleShape)
                .background(if (isError) SwoloColors.Danger else SwoloColors.Tan),
        )
        Spacer(Modifier.width(8.dp))
        Text(
            text = text,
            style = MaterialTheme.typography.bodySmall,
            color = if (isError) SwoloColors.Danger else SwoloColors.TextSecondary,
        )
    }
}

@Composable
fun SwoloEmpty(
    title: String,
    message: String,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(vertical = 30.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(
            title,
            style = MaterialTheme.typography.headlineLarge,
            color = SwoloColors.TextPrimary,
        )
        Text(
            message,
            style = MaterialTheme.typography.bodySmall,
            color = SwoloColors.TextSecondary,
        )
    }
}

@Composable
fun SwoloLoading(modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(88.dp),
        contentAlignment = Alignment.Center,
    ) {
        CircularProgressIndicator(color = SwoloColors.Tan, strokeWidth = 2.dp)
    }
}

/**
 * Print tones taken from the reference grid. Wine is the one place the design
 * allows a saturated colour.
 */
enum class SwoloPosterTone(
    val background: Color,
    val foreground: Color,
    val meta: Color,
) {
    Ink(Color(0xFF0D0D0E), Color(0xFFEFEDE6), Color(0xFF85848A)),
    Tan(SwoloColors.Tan, SwoloColors.TanInk, Color(0xFF4C4436)),
    Paper(SwoloColors.Paper, SwoloColors.TextInverse, Color(0xFF6A6458)),
    Wine(SwoloColors.Wine, Color(0xFFF0E5DC), Color(0xFFC9A49C)),
}

/** A print tile: mono eyebrow, serif line, mono footnote, optional numeral. */
@Composable
fun SwoloPosterTile(
    title: String,
    modifier: Modifier = Modifier,
    tone: SwoloPosterTone = SwoloPosterTone.Ink,
    eyebrow: String? = null,
    footnote: String? = null,
    metric: String? = null,
    unit: String? = null,
) {
    Column(
        modifier = modifier
            .background(tone.background)
            .padding(12.dp),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        if (eyebrow != null) {
            Text(
                text = eyebrow.uppercase(),
                style = SwoloMetaStyle.copy(fontSize = 8.sp, letterSpacing = 1.sp),
                color = tone.meta,
            )
        }
        if (metric != null) {
            Row(verticalAlignment = Alignment.Bottom) {
                Text(
                    text = metric,
                    style = MaterialTheme.typography.headlineLarge.copy(
                        fontFamily = SansFamily,
                        fontWeight = FontWeight.Bold,
                        fontSize = 30.sp,
                        lineHeight = 30.sp,
                        letterSpacing = (-1.4).sp,
                    ),
                    color = tone.foreground,
                )
                if (unit != null) {
                    Spacer(Modifier.width(3.dp))
                    Text(
                        text = unit.uppercase(),
                        style = SwoloMetaStyle.copy(fontSize = 8.sp),
                        color = tone.meta,
                    )
                }
            }
        }
        if (title.isNotEmpty()) {
            Text(
                text = title,
                style = MaterialTheme.typography.headlineMedium,
                color = tone.foreground,
            )
        }
        if (footnote != null) {
            Text(
                text = footnote.uppercase(),
                style = SwoloMetaStyle.copy(fontSize = 8.sp, letterSpacing = 0.9.sp),
                color = tone.meta,
            )
        }
    }
}

private val SansFamily = androidx.compose.ui.text.font.FontFamily.SansSerif

data class SwoloTabItem(val label: String, val icon: ImageVector)

/**
 * The fixed bottom bar: five icon targets on the canvas, separated by one
 * hairline. The middle target sits in a small outlined square, as the
 * reference's create control does.
 */
@Composable
fun SwoloBottomBar(
    items: List<SwoloTabItem>,
    selectedIndex: Int,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
    emphasizedIndex: Int = 2,
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .background(SwoloColors.Ink.copy(alpha = 0.97f)),
    ) {
        SwoloDivider()
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 8.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(0.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            items.forEachIndexed { index, item ->
                val active = index == selectedIndex
                val emphasized = index == emphasizedIndex
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .height(46.dp)
                        .clip(RoundedCornerShape(SwoloRadius.Control))
                        .selectable(selected = active, role = Role.Tab, onClick = { onSelect(index) })
                        .clearAndSetSemantics {
                            contentDescription = item.label
                            role = Role.Tab
                            this.selected = active
                            onClick(label = item.label) {
                                onSelect(index)
                                true
                            }
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    if (emphasized) {
                        Box(
                            modifier = Modifier
                                .size(36.dp)
                                .border(
                                    1.dp,
                                    SwoloColors.HairlineStrong,
                                    RoundedCornerShape(SwoloRadius.Control),
                                ),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = item.icon,
                                contentDescription = null,
                                tint = if (active) {
                                    SwoloColors.TextPrimary
                                } else {
                                    SwoloColors.TextTertiary
                                },
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    } else {
                        Icon(
                            imageVector = item.icon,
                            contentDescription = null,
                            tint = if (active) {
                                SwoloColors.TextPrimary
                            } else {
                                SwoloColors.TextTertiary
                            },
                            modifier = Modifier.size(21.dp),
                        )
                    }
                }
            }
        }
    }
}

/** A settings destination: label, optional value, chevron. */
@Composable
fun SwoloListRow(
    title: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    value: String? = null,
    caption: String? = null,
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(SwoloRadius.Control))
            .clickable(onClick = onClick)
            .padding(vertical = 12.dp, horizontal = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = SwoloColors.TextSecondary,
                modifier = Modifier.size(17.dp),
            )
            Spacer(Modifier.width(12.dp))
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.bodyLarge,
                color = SwoloColors.TextPrimary,
            )
            if (caption != null) {
                Text(
                    text = caption,
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextTertiary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        if (value != null) {
            Text(
                text = value.uppercase(),
                style = SwoloMetaStyle.copy(fontSize = 9.sp, letterSpacing = 0.8.sp),
                color = SwoloColors.TextTertiary,
            )
        }
        Spacer(Modifier.width(8.dp))
        Text(
            text = "\u203A",
            style = MaterialTheme.typography.bodyLarge,
            color = SwoloColors.TextTertiary,
        )
    }
}

/** Hairline divider for list groups. */
@Composable
fun SwoloDivider(modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(1.dp)
            .background(SwoloColors.Hairline),
    )
}
