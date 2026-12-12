package com.swolo.feature.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import android.content.Intent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.swolo.core.ui.components.SwoloBackground
import com.swolo.core.ui.components.SwoloCard
import com.swolo.core.ui.components.SwoloField
import com.swolo.core.ui.components.SwoloHeader
import com.swolo.core.ui.components.SwoloLoading
import com.swolo.core.ui.components.SwoloNotice
import com.swolo.core.ui.components.SwoloPrimaryButton
import com.swolo.core.ui.components.SwoloSecondaryButton
import com.swolo.core.ui.components.SwoloSectionHeader
import com.swolo.core.ui.theme.SwoloColors
import com.swolo.core.ui.theme.SwoloRadius
import com.swolo.core.ui.theme.SwoloSpacing

@Composable
fun SettingsScreen(
    onSignedOut: () -> Unit,
    onOpenProducts: () -> Unit = {},
    viewModel: SettingsViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsState()
    val uriHandler = LocalUriHandler.current
    var showDelete by remember { mutableStateOf(false) }
    var showDeactivate by remember { mutableStateOf(false) }
    var showLegal by remember { mutableStateOf(false) }
    val context = LocalContext.current

    if (showLegal) {
        LegalScreen(onBack = { showLegal = false })
        return
    }

    SwoloBackground {
        if (ui.loading) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                SwoloLoading()
            }
        } else {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .imePadding()
                    .padding(horizontal = SwoloSpacing.Screen)
                    .padding(top = 12.dp, bottom = SwoloSpacing.BottomBarInset),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                SwoloHeader(title = "Account", eyebrow = "Settings")
                if (!ui.emailVerified) {
                    SwoloNotice(
                        text = "Your email is not verified yet. Verify it from the link we " +
                            "sent to unlock posting and messaging.",
                        isError = true,
                    )
                }

                SwoloCard {
                    SwoloSectionHeader("Sessions")
                    ui.sessions.forEach { session ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "${session.platform} · ${session.appVersion}" +
                                        if (session.current) " · this device" else "",
                                    style = MaterialTheme.typography.titleMedium,
                                    color = SwoloColors.TextPrimary,
                                )
                                Text(
                                    text = "Last used ${session.lastUsedAt.take(16).replace('T', ' ')}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = SwoloColors.TextTertiary,
                                )
                            }
                            if (!session.current) {
                                TextButton(onClick = { viewModel.revokeSession(session.id) }) {
                                    Text("Revoke", color = SwoloColors.Accent)
                                }
                            }
                        }
                    }
                }

                SwoloCard {
                    SwoloSectionHeader("Purchases")
                    Text(
                        text = "Buy trainer sessions and event places. Google Play confirms every purchase.",
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextSecondary,
                    )
                    SwoloPrimaryButton(
                        text = "Browse sessions & services",
                        onClick = onOpenProducts,
                    )
                }

                SwoloCard {
                    SwoloSectionHeader("Your data")
                    SwoloPrimaryButton(
                        text = "Request a data export",
                        onClick = { viewModel.requestExport() },
                        enabled = !ui.busy,
                    )
                    ui.exportStatus?.let { status ->
                        Text(
                            text = "State: ${status.state}",
                            style = MaterialTheme.typography.bodySmall,
                            color = SwoloColors.TextSecondary,
                        )
                        status.downloadUrl?.let {
                            TextButton(onClick = { uriHandler.openUri(it) }) {
                                Text("Download your export", color = SwoloColors.Accent)
                            }
                        }
                    }
                }

                SwoloCard {
                    SwoloSectionHeader("Notifications")
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            text = "Quiet hours",
                            style = MaterialTheme.typography.bodyLarge,
                            color = SwoloColors.TextPrimary,
                            modifier = Modifier.weight(1f),
                        )
                        Switch(
                            checked = ui.notifications.quietHours.enabled,
                            onCheckedChange = { viewModel.toggleQuietHours(it) },
                            colors = swoloSwitchColors(),
                        )
                    }
                    if (ui.notifications.quietHours.enabled) {
                        Text(
                            text = "Quiet hours use ${ui.notifications.quietHours.startLocalTime}–" +
                                "${ui.notifications.quietHours.endLocalTime} in your device timezone.",
                            style = MaterialTheme.typography.bodySmall,
                            color = SwoloColors.TextTertiary,
                        )
                    }
                    Text(
                        text = "Push / Email / In-app",
                        style = MaterialTheme.typography.labelMedium,
                        color = SwoloColors.TextTertiary,
                    )
                    ui.notifications.categories.forEach { category ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = category.category.replaceFirstChar { it.uppercase() },
                                    style = MaterialTheme.typography.bodyLarge,
                                    color = SwoloColors.TextPrimary,
                                )
                                TextButton(
                                    onClick = { viewModel.cycleCategoryFrequency(category.category) },
                                    contentPadding = androidx.compose.foundation.layout.PaddingValues(0.dp),
                                ) {
                                    Text(
                                        text = "Frequency: ${category.frequency}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = SwoloColors.TextSecondary,
                                    )
                                }
                            }
                            Checkbox(
                                checked = category.push,
                                onCheckedChange = {
                                    viewModel.setCategoryPreference(category.category, "push", it)
                                },
                                colors = swoloCheckboxColors(),
                            )
                            Checkbox(
                                checked = category.email,
                                onCheckedChange = {
                                    viewModel.setCategoryPreference(category.category, "email", it)
                                },
                                colors = swoloCheckboxColors(),
                            )
                            Checkbox(
                                checked = category.inApp,
                                onCheckedChange = {
                                    viewModel.setCategoryPreference(category.category, "in_app", it)
                                },
                                colors = swoloCheckboxColors(),
                            )
                        }
                    }
                    if (!ui.notificationPreferencesLoaded) {
                        SwoloNotice(
                            text = ui.notificationPreferencesError
                                ?: "Notification preferences are not loaded.",
                            isError = true,
                        )
                    }
                    SwoloSecondaryButton(
                        text = "Save notification preferences",
                        onClick = { viewModel.saveNotifications() },
                        enabled = !ui.busy && ui.notificationPreferencesLoaded,
                    )
                }

                SwoloCard {
                    SwoloSectionHeader("Consents")
                    listOf("marketing", "analytics", "location", "routine_learning", "health_data")
                        .forEach { type ->
                            val consent = ui.consents.firstOrNull { it.consentType == type }
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    text = type.replace('_', ' ')
                                        .replaceFirstChar { it.uppercase() },
                                    style = MaterialTheme.typography.bodyLarge,
                                    color = SwoloColors.TextPrimary,
                                    modifier = Modifier.weight(1f),
                                )
                                Switch(
                                    checked = consent?.granted == true,
                                    onCheckedChange = { granted ->
                                        viewModel.setConsent(type, granted)
                                    },
                                    colors = swoloSwitchColors(),
                                )
                            }
                        }
                    Text(
                        text = "Terms and privacy consent cannot be withdrawn while the account " +
                            "exists; delete your account to withdraw them.",
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextTertiary,
                    )
                }

                SwoloCard {
                    SwoloSectionHeader("Legal & support")
                    SwoloSecondaryButton(
                        text = "Terms, privacy, guidelines and support",
                        onClick = { showLegal = true },
                    )
                }

                SwoloCard {
                    SwoloSectionHeader("Invite a friend")
                    val invite = ui.invite
                    if (invite == null) {
                        Text(
                            text = "Create a code that a friend can use when they join SWOLO.",
                            style = MaterialTheme.typography.bodySmall,
                            color = SwoloColors.TextSecondary,
                        )
                        SwoloSecondaryButton(
                            text = "Create an invite code",
                            onClick = viewModel::createInvite,
                            enabled = !ui.busy,
                        )
                    } else {
                        Text(
                            text = "Code ${invite.code} · ${invite.remainingUses} of " +
                                "${invite.maxUses} uses left",
                            style = MaterialTheme.typography.bodyMedium,
                            color = SwoloColors.TextPrimary,
                        )
                        SwoloSecondaryButton(
                            text = "Share invite",
                            onClick = {
                                val message = "Join me on SWOLO. Use invite code " +
                                    "${invite.code}: ${invite.shareUrl}"
                                val intent = Intent(Intent.ACTION_SEND).apply {
                                    type = "text/plain"
                                    putExtra(Intent.EXTRA_TEXT, message)
                                }
                                context.startActivity(
                                    Intent.createChooser(intent, "Share invite"),
                                )
                            },
                        )
                    }
                }

                SwoloCard {
                    SwoloSectionHeader("Sign out")
                    SwoloSecondaryButton(
                        text = "Sign out on this device",
                        onClick = onSignedOut,
                    )
                }

                SwoloCard {
                    SwoloSectionHeader("Danger zone")
                    SwoloSecondaryButton(
                        text = "Deactivate account",
                        onClick = { showDeactivate = true },
                    )
                    DangerPill(
                        text = "Delete account permanently",
                        onClick = { showDelete = true },
                    )
                }

                ui.error?.let { SwoloNotice(text = it, isError = true) }
                ui.notice?.let { SwoloNotice(text = it) }
            }
        }
    }

    if (showDeactivate) {
        AlertDialog(
            onDismissRequest = { showDeactivate = false },
            title = { Text("Deactivate account?") },
            text = {
                Text(
                    "Your profile is hidden and every session is signed out. Sign in again " +
                        "to reactivate it.",
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    showDeactivate = false
                    viewModel.deactivate(onSignedOut)
                }) { Text("Deactivate") }
            },
            dismissButton = {
                TextButton(onClick = { showDeactivate = false }) { Text("Cancel") }
            },
        )
    }

    if (showDelete) {
        DeleteDialog(
            busy = ui.busy,
            onDismiss = { showDelete = false },
            onDelete = { credential, immediate ->
                showDelete = false
                viewModel.deleteAccount(credential, immediate, onSignedOut)
            },
        )
    }
}

@Composable
private fun DeleteDialog(
    busy: Boolean,
    onDismiss: () -> Unit,
    onDelete: (String, Boolean) -> Unit,
) {
    var credential by remember { mutableStateOf("") }
    var immediate by remember { mutableStateOf(false) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Delete account permanently?") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    "Access ends now. Profile, posts, media and social records are deleted " +
                        "either immediately or after the grace period; signing in again " +
                        "before then cancels a scheduled deletion.",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextSecondary,
                )
                SwoloField(
                    value = credential,
                    onValueChange = { credential = it },
                    label = "Password, or your username if you have no password",
                    visualTransformation = PasswordVisualTransformation(),
                )
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(
                        checked = immediate,
                        onCheckedChange = { immediate = it },
                        colors = swoloCheckboxColors(),
                    )
                    Text(
                        text = "Delete immediately instead of the grace period",
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextSecondary,
                    )
                }
            }
        },
        confirmButton = {
            TextButton(
                enabled = credential.isNotBlank() && !busy,
                onClick = { onDelete(credential, immediate) },
            ) { Text("Delete", color = SwoloColors.Danger) }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Keep my account") }
        },
    )
}

/** Destructive action in the shared control shape, using only token colours. */
@Composable
private fun DangerPill(text: String, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(SwoloSpacing.ControlHeight)
            .clip(RoundedCornerShape(SwoloRadius.Control))
            .background(SwoloColors.Danger.copy(alpha = 0.14f))
            .border(
                1.dp,
                SwoloColors.Danger.copy(alpha = 0.45f),
                RoundedCornerShape(SwoloRadius.Control),
            )
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.labelLarge,
            color = SwoloColors.Danger,
        )
    }
}

@Composable
private fun swoloSwitchColors() = SwitchDefaults.colors(
    checkedThumbColor = SwoloColors.TextInverse,
    checkedTrackColor = SwoloColors.Accent,
    uncheckedThumbColor = SwoloColors.TextSecondary,
    uncheckedTrackColor = SwoloColors.InkRaised,
    uncheckedBorderColor = SwoloColors.Hairline,
)

@Composable
private fun swoloCheckboxColors() = CheckboxDefaults.colors(
    checkedColor = SwoloColors.Accent,
    uncheckedColor = SwoloColors.TextSecondary,
    checkmarkColor = SwoloColors.TextInverse,
)

/** Kept for call sites that still reference the old helper. */
@Composable
private fun Section(title: String) {
    Text(title, style = MaterialTheme.typography.titleLarge, color = SwoloColors.TextPrimary)
    Spacer(Modifier.height(8.dp))
}
