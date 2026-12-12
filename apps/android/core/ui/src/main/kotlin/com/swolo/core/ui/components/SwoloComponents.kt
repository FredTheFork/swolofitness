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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.swolo.core.ui.theme.SwoloColors
import com.swolo.core.ui.theme.SwoloDisplayStyle
import com.swolo.core.ui.theme.SwoloNumeralStyle
import com.swolo.core.ui.theme.SwoloRadius
import com.swolo.core.ui.theme.SwoloSpacing
import com.swolo.core.ui.theme.SwoloTypography

/**
 * The app canvas. The references are flat near-black with no decorative light
 * source, so the canvas stays flat and the photography carries the screen.
 */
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

/** Eyebrow + compressed display heading. Mirrors the reference page headers. */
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
                style = MaterialTheme.typography.labelMedium,
                color = SwoloColors.TextTertiary,
                letterSpacing = 1.4.sp,
            )
            Spacer(Modifier.height(8.dp))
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
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
                content = actions,
            )
        }
    }
}

/** A full scrolling page with the reference header and generous bottom inset. */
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
            .padding(top = 8.dp, bottom = SwoloSpacing.BottomBarInset),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        SwoloHeader(title = title, eyebrow = eyebrow, actions = actions)
        content()
    }
}

/** Rounded dark card with a hairline stroke. */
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

/** High-contrast card, used the way the references use white tiles on black. */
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
            text = title,
            style = MaterialTheme.typography.headlineLarge,
            color = SwoloColors.TextPrimary,
            modifier = Modifier.weight(1f),
        )
        if (actionLabel != null && onAction != null) {
            Text(
                text = actionLabel,
                style = MaterialTheme.typography.labelLarge,
                color = SwoloColors.TextSecondary,
                modifier = Modifier
                    .clip(CircleShape)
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
            .clip(CircleShape)
            .background(SwoloColors.Paper)
            .clickable(enabled = enabled && !loading, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (loading) {
                CircularProgressIndicator(
                    modifier = Modifier.size(16.dp),
                    strokeWidth = 2.dp,
                    color = SwoloColors.TextInverse,
                )
                Spacer(Modifier.width(8.dp))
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
            .clip(CircleShape)
            .background(SwoloColors.Glass)
            .border(1.dp, SwoloColors.Hairline, CircleShape)
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (icon != null) {
                Icon(icon, contentDescription = null, tint = SwoloColors.TextPrimary)
                Spacer(Modifier.width(8.dp))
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
            .clip(CircleShape)
            .background(SwoloColors.Glass)
            .border(1.dp, SwoloColors.Hairline, CircleShape)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, contentDescription = contentDescription, tint = SwoloColors.TextPrimary)
    }
}

/** Tag or filter chip. Selection inverts to the paper surface. */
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
            .clip(CircleShape)
            .background(if (selected) SwoloColors.Paper else SwoloColors.Glass)
            .border(1.dp, if (selected) Color.Transparent else SwoloColors.Hairline, CircleShape)
            .clickable(onClick = onClick)
            .semantics { this.selected = selected }
            .padding(horizontal = 14.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            Icon(
                icon,
                contentDescription = null,
                tint = if (selected) SwoloColors.TextInverse else SwoloColors.TextSecondary,
                modifier = Modifier.size(13.dp),
            )
            Spacer(Modifier.width(6.dp))
        }
        Text(
            text = text,
            style = MaterialTheme.typography.titleMedium,
            color = if (selected) SwoloColors.TextInverse else SwoloColors.TextSecondary,
        )
    }
}

/** Horizontal single-choice pill row ("For you / Art / Sport"). */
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
        horizontalArrangement = Arrangement.spacedBy(8.dp),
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
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = if (inverse) {
                SwoloColors.TextInverse.copy(alpha = 0.6f)
            } else {
                SwoloColors.TextSecondary
            },
        )
    }
}

/** Avatar circle. SWOLO's image loader is not in this module, so initials stand in
 *  until a real URL is rendered by the feature. */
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
            .border(1.dp, SwoloColors.Hairline, CircleShape),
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
                .size(6.dp)
                .clip(CircleShape)
                .background(if (isError) SwoloColors.Danger else SwoloColors.Accent),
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
            .padding(vertical = 28.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(title, style = MaterialTheme.typography.headlineSmall, color = SwoloColors.TextPrimary)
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
        CircularProgressIndicator(color = SwoloColors.Accent, strokeWidth = 2.dp)
    }
}

data class SwoloTabItem(val label: String, val icon: ImageVector)

/**
 * The reference navigation: one floating capsule with five icon-only
 * destinations. The active destination sits on a raised tile so its state is
 * visible without a label. Every other destination is reachable from inside one
 * of these five screens.
 */
@Composable
fun SwoloBottomBar(
    items: List<SwoloTabItem>,
    selectedIndex: Int,
    onSelect: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(horizontal = 40.dp, vertical = 10.dp)
            .clip(CircleShape)
            .background(SwoloColors.InkElevated)
            .border(1.dp, SwoloColors.Hairline, CircleShape)
            .padding(horizontal = 6.dp, vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        items.forEachIndexed { index, item ->
            val active = index == selectedIndex
            Box(
                modifier = Modifier
                    .weight(1f)
                    .height(52.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .background(if (active) SwoloColors.InkRaised else Color.Transparent)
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
                Icon(
                    imageVector = item.icon,
                    contentDescription = null,
                    tint = if (active) SwoloColors.TextPrimary else SwoloColors.TextTertiary,
                    modifier = Modifier.size(22.dp),
                )
            }
        }
    }
}

/**
 * A settings destination: label, optional value, chevron. The reference account
 * screen is a single column of these rows inside one surface.
 */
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
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 12.dp, horizontal = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = SwoloColors.TextSecondary,
                modifier = Modifier.size(18.dp),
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
                text = value,
                style = MaterialTheme.typography.bodySmall,
                color = SwoloColors.TextTertiary,
            )
        }
        Spacer(Modifier.width(8.dp))
        Text(
            text = "\u203A",
            style = MaterialTheme.typography.headlineSmall,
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
