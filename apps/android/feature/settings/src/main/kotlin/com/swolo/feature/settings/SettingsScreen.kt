package com.swolo.feature.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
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
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel

@Composable
fun SettingsScreen(
    onSignedOut: () -> Unit,
    viewModel: SettingsViewModel = hiltViewModel(),
) {
    val ui by viewModel.ui.collectAsState()
    val uriHandler = LocalUriHandler.current
    var showDelete by remember { mutableStateOf(false) }
    var showDeactivate by remember { mutableStateOf(false) }

    Surface(modifier = Modifier.fillMaxSize()) {
        if (ui.loading) {
            Column(
                modifier = Modifier.fillMaxSize(),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                CircularProgressIndicator()
            }
            return@Surface
        }
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .imePadding()
                .padding(16.dp),
        ) {
            Text("Account", style = MaterialTheme.typography.headlineMedium)
            if (!ui.emailVerified) {
                Text(
                    "Your email is not verified yet. Verify it from the link we sent to " +
                        "unlock posting and messaging.",
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            Spacer(Modifier.height(16.dp))

            Section("Sessions")
            ui.sessions.forEach { session ->
                Card(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier.padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                "${session.platform} · ${session.appVersion}" +
                                    if (session.current) " · this device" else "",
                                style = MaterialTheme.typography.titleSmall,
                            )
                            Text(
                                "Last used ${session.lastUsedAt.take(16).replace('T', ' ')}",
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                        if (!session.current) {
                            TextButton(onClick = { viewModel.revokeSession(session.id) }) {
                                Text("Revoke")
                            }
                        }
                    }
                }
                Spacer(Modifier.height(6.dp))
            }

            Spacer(Modifier.height(16.dp))
            Section("Your data")
            Button(
                onClick = { viewModel.requestExport() },
                enabled = !ui.busy,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("Request a data export")
            }
            ui.exportStatus?.let { status ->
                Spacer(Modifier.height(8.dp))
                Text("State: ${status.state}", style = MaterialTheme.typography.bodySmall)
                status.downloadUrl?.let {
                    TextButton(onClick = { uriHandler.openUri(it) }) {
                        Text("Download your export")
                    }
                }
            }

            Spacer(Modifier.height(20.dp))
            Section("Notifications")
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Quiet hours", modifier = Modifier.weight(1f))
                Switch(
                    checked = ui.notifications.quietHours.enabled,
                    onCheckedChange = { viewModel.toggleQuietHours(it) },
                )
            }
            if (ui.notifications.quietHours.enabled) {
                Text(
                    "Quiet hours use ${ui.notifications.quietHours.startLocalTime}–" +
                        "${ui.notifications.quietHours.endLocalTime} in your device timezone.",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            Spacer(Modifier.height(8.dp))
            Text("Push / Email / In-app", style = MaterialTheme.typography.bodySmall)
            ui.notifications.categories.forEach { category ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            category.category.replaceFirstChar { it.uppercase() },
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        TextButton(
                            onClick = { viewModel.cycleCategoryFrequency(category.category) },
                        ) {
                            Text("Frequency: ${category.frequency}")
                        }
                    }
                    Checkbox(
                        checked = category.push,
                        onCheckedChange = {
                            viewModel.setCategoryPreference(category.category, "push", it)
                        },
                    )
                    Checkbox(
                        checked = category.email,
                        onCheckedChange = {
                            viewModel.setCategoryPreference(category.category, "email", it)
                        },
                    )
                    Checkbox(
                        checked = category.inApp,
                        onCheckedChange = {
                            viewModel.setCategoryPreference(category.category, "in_app", it)
                        },
                    )
                }
            }
            if (!ui.notificationPreferencesLoaded) {
                Spacer(Modifier.height(8.dp))
                Text(
                    ui.notificationPreferencesError
                        ?: "Notification preferences are not loaded.",
                    color = MaterialTheme.colorScheme.error,
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            Spacer(Modifier.height(8.dp))
            OutlinedButton(
                onClick = { viewModel.saveNotifications() },
                enabled = !ui.busy && ui.notificationPreferencesLoaded,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("Save notification preferences")
            }

            Spacer(Modifier.height(20.dp))
            Section("Consents")
            listOf("marketing", "analytics", "location", "routine_learning", "health_data")
                .forEach { type ->
                    val consent = ui.consents.firstOrNull { it.consentType == type }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            type.replace('_', ' ').replaceFirstChar { it.uppercase() },
                            modifier = Modifier.weight(1f),
                        )
                        Switch(
                            checked = consent?.granted == true,
                            onCheckedChange = { granted -> viewModel.setConsent(type, granted) },
                        )
                    }
                }
            Text(
                "Terms and privacy consent cannot be withdrawn while the account exists; " +
                    "delete your account to withdraw them.",
                style = MaterialTheme.typography.bodySmall,
            )

            Spacer(Modifier.height(24.dp))
            Section("Sign out")
            OutlinedButton(
                onClick = onSignedOut,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("Sign out on this device")
            }

            Spacer(Modifier.height(24.dp))
            Section("Danger zone")
            OutlinedButton(
                onClick = { showDeactivate = true },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("Deactivate account")
            }
            Spacer(Modifier.height(8.dp))
            Button(
                onClick = { showDelete = true },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("Delete account permanently")
            }

            ui.error?.let {
                Spacer(Modifier.height(12.dp))
                Text(it, color = MaterialTheme.colorScheme.error)
            }
            ui.notice?.let {
                Spacer(Modifier.height(12.dp))
                Text(it, color = MaterialTheme.colorScheme.primary)
            }
            Spacer(Modifier.height(24.dp))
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
            onDelete = { password, immediate ->
                showDelete = false
                viewModel.deleteAccount(password, immediate, onSignedOut)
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
    var password by remember { mutableStateOf("") }
    var immediate by remember { mutableStateOf(false) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Delete account permanently?") },
        text = {
            Column {
                Text(
                    "Access ends now. Profile, posts, media and social records are deleted " +
                        "either immediately or after the grace period; signing in again " +
                        "before then cancels a scheduled deletion.",
                )
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    value = password,
                    onValueChange = { password = it },
                    label = { Text("Password") },
                    visualTransformation = PasswordVisualTransformation(),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(checked = immediate, onCheckedChange = { immediate = it })
                    Text("Delete immediately instead of the grace period")
                }
            }
        },
        confirmButton = {
            TextButton(
                enabled = password.isNotBlank() && !busy,
                onClick = { onDelete(password, immediate) },
            ) { Text("Delete") }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Keep my account") }
        },
    )
}

@Composable
private fun Section(title: String) {
    Text(title, style = MaterialTheme.typography.titleLarge)
    Spacer(Modifier.height(8.dp))
}
