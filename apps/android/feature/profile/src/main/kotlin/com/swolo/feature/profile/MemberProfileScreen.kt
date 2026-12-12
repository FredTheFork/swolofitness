package com.swolo.feature.profile

import android.content.Intent
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.swolo.core.ui.components.SwoloAvatar
import com.swolo.core.ui.components.SwoloBackground
import com.swolo.core.ui.components.SwoloCard
import com.swolo.core.ui.components.SwoloChip
import com.swolo.core.ui.components.SwoloEmpty
import com.swolo.core.ui.components.SwoloField
import com.swolo.core.ui.components.SwoloHeader
import com.swolo.core.ui.components.SwoloIconButton
import com.swolo.core.ui.components.SwoloLoading
import com.swolo.core.ui.components.SwoloNotice
import com.swolo.core.ui.components.SwoloPrimaryButton
import com.swolo.core.ui.components.SwoloSectionHeader
import com.swolo.core.ui.theme.SwoloColors
import com.swolo.core.ui.theme.SwoloNumeralStyle
import com.swolo.core.ui.theme.SwoloSpacing

/**
 * Another member's profile. Every action goes to the API; nothing is decided
 * here. A private profile returns 404 and this screen does not guess who it is.
 */
@Composable
fun MemberProfileScreen(
    username: String,
    onBack: () -> Unit,
    viewModel: MemberProfileViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsState()
    val context = LocalContext.current
    LaunchedEffect(username) { viewModel.load(username) }

    SwoloBackground {
        Column(modifier = Modifier.fillMaxSize()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = SwoloSpacing.Screen)
                    .padding(top = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                SwoloIconButton(
                    icon = Icons.AutoMirrored.Filled.ArrowBack,
                    contentDescription = "Back",
                    onClick = onBack,
                )
                Spacer(Modifier.width(8.dp))
                ui.profile?.let { profile ->
                    SwoloIconButton(
                        icon = Icons.Filled.Share,
                        contentDescription = "Share profile",
                        onClick = {
                            val text = "Find ${profile.displayName} on SWOLO as @${profile.username}"
                            val send = Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(Intent.EXTRA_TEXT, text)
                            }
                            context.startActivity(Intent.createChooser(send, "Share profile"))
                        },
                    )
                }
            }
            if (ui.loading) {
                SwoloLoading()
            }
            ui.error?.let { message ->
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(SwoloSpacing.Screen),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    SwoloNotice(text = message, isError = true)
                    SwoloPrimaryButton(text = "Try again", onClick = { viewModel.load(username) })
                }
            }
            ui.notice?.let { message ->
                Box(Modifier.padding(horizontal = SwoloSpacing.Screen)) {
                    SwoloNotice(text = message)
                }
            }
            val profile = ui.profile
            if (profile != null) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                        .padding(horizontal = SwoloSpacing.Screen)
                        .padding(top = 8.dp, bottom = SwoloSpacing.BottomBarInset),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    SwoloHeader(
                        title = profile.displayName,
                        eyebrow = "@${profile.username}",
                    )
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        SwoloAvatar(initials = profile.displayName, size = 64.dp)
                        Spacer(Modifier.width(16.dp))
                        Text(
                            text = listOfNotNull(profile.city, profile.region)
                                .joinToString(", ")
                                .ifBlank { "Location not shared" },
                            style = MaterialTheme.typography.bodyMedium,
                            color = SwoloColors.TextSecondary,
                        )
                    }
                    profile.bio?.takeIf { it.isNotBlank() }?.let { bio ->
                        SwoloCard { Text(bio, color = SwoloColors.TextPrimary) }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (ui.blocked) {
                            SwoloChip(
                                text = "Unblock",
                                selected = false,
                                onClick = viewModel::block,
                            )
                        } else {
                            when {
                                ui.relationship.following -> SwoloChip(
                                    text = "Following",
                                    selected = true,
                                    onClick = viewModel::toggleFollow,
                                )
                                ui.relationship.followRequested -> SwoloChip(
                                    text = "Requested",
                                    selected = false,
                                    onClick = {},
                                )
                                else -> SwoloChip(
                                    text = "Follow",
                                    selected = false,
                                    onClick = viewModel::toggleFollow,
                                )
                            }
                            if (!ui.relationship.connected && !ui.relationship.outgoingRequest) {
                                SwoloChip(
                                    text = "Connect",
                                    selected = false,
                                    onClick = viewModel::connect,
                                )
                            }
                            SwoloChip(
                                text = "Block",
                                selected = false,
                                onClick = viewModel::block,
                            )
                            SwoloChip(
                                text = "Report",
                                selected = false,
                                onClick = viewModel::openReport,
                            )
                        }
                    }

                    profile.sections?.let { sections ->
                        Row(horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                            Stat("Clubs", sections.clubs)
                            Stat("Crews", sections.crews)
                            Stat("Posts", sections.posts)
                            Stat("Connections", sections.connections)
                        }
                    }

                    if (profile.activities.isNotEmpty()) {
                        SwoloCard {
                            SwoloSectionHeader("Activities")
                            profile.activities.take(12).forEach { activity ->
                                Text(
                                    text = "${activity.slug ?: "Activity"} · " +
                                        activity.level.replace('_', ' ') +
                                        if (activity.favourite) " · favourite" else "",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = SwoloColors.TextPrimary,
                                )
                            }
                        }
                    }
                    if (ui.blocked) {
                        SwoloEmpty(
                            title = "This member is blocked",
                            message = "Unblock to see their content again. Blocking also " +
                                "cancels follows in both directions.",
                        )
                    }
                    if (ui.busy) {
                        SwoloLoading()
                    }
                }
            }
        }
    }

    if (ui.reportOpen) {
        ReportMemberDialog(
            onDismiss = viewModel::closeReport,
            onSubmit = viewModel::report,
        )
    }
}

@Composable
private fun Stat(label: String, value: Int) {
    Column(horizontalAlignment = Alignment.Start) {
        Text(value.toString(), style = SwoloNumeralStyle, color = SwoloColors.TextPrimary)
        Text(label, style = MaterialTheme.typography.bodySmall, color = SwoloColors.TextTertiary)
    }
}

@Composable
private fun ReportMemberDialog(
    onDismiss: () -> Unit,
    onSubmit: (String, String) -> Unit,
) {
    var reason by remember { mutableStateOf(MEMBER_REPORT_REASONS.first()) }
    var detail by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = SwoloColors.InkElevated,
        titleContentColor = SwoloColors.TextPrimary,
        textContentColor = SwoloColors.TextSecondary,
        title = { Text("Report this member") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                MEMBER_REPORT_REASONS.forEach { option ->
                    Text(
                        text = option.replace('_', ' '),
                        style = MaterialTheme.typography.bodyMedium,
                        color = if (reason == option) SwoloColors.Accent else SwoloColors.TextPrimary,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { reason = option }
                            .padding(vertical = 6.dp),
                    )
                }
                SwoloField(
                    value = detail,
                    onValueChange = { detail = it },
                    label = "What happened? (optional)",
                    singleLine = false,
                    minLines = 2,
                )
                Text(
                    text = "Staff review every report. The member is not told who reported them.",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextTertiary,
                )
            }
        },
        confirmButton = {
            TextButton(onClick = { onSubmit(reason, detail) }) {
                Text("Submit", color = SwoloColors.Danger)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        },
    )
}
