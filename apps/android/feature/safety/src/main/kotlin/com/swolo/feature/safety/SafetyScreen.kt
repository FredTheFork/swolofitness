package com.swolo.feature.safety

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.horizontalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.ScrollableTabRow
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.swolo.core.common.SwoloFormatting

private val SAFETY_TABS = listOf("Blocks", "Report", "Trusted", "Appeals", "Privacy")

@Composable
fun SafetyScreen(viewModel: SafetyViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsState()
    Column(modifier = Modifier.fillMaxSize()) {
        Text(
            "Safety centre",
            style = MaterialTheme.typography.headlineSmall,
            modifier = Modifier.padding(16.dp),
        )
        ScrollableTabRow(selectedTabIndex = state.tab) {
            SAFETY_TABS.forEachIndexed { index, label ->
                Tab(
                    selected = state.tab == index,
                    onClick = { viewModel.selectTab(index) },
                    text = { Text(label) },
                )
            }
        }
        if (state.loading) {
            CircularProgressIndicator(modifier = Modifier.padding(16.dp))
        }
        state.error?.let { SafetyMessage(it, isError = true, onDismiss = viewModel::clearNotice) }
        state.notice?.let { SafetyMessage(it, isError = false, onDismiss = viewModel::clearNotice) }
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            when (state.tab) {
                0 -> BlocksTab(state, viewModel)
                1 -> ReportTab(state, viewModel)
                2 -> ContactsTab(state, viewModel)
                3 -> AppealsTab(state, viewModel)
                else -> PrivacyTab(state, viewModel)
            }
        }
    }
}

@Composable
private fun SafetyMessage(text: String, isError: Boolean, onDismiss: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(
            text,
            color = if (isError) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary,
            modifier = Modifier.weight(1f),
        )
        TextButton(onClick = onDismiss) { Text("Dismiss") }
    }
}

@Composable
private fun BlocksTab(state: SafetyUiState, viewModel: SafetyViewModel) {
    Text(
        "Blocked people cannot contact you, see restricted profile information, appear in matching or interact with you in shared social features.",
        style = MaterialTheme.typography.bodySmall,
    )
    if (state.blocked.isEmpty()) {
        Text("You have not blocked anyone.", style = MaterialTheme.typography.bodyMedium)
    }
    state.blocked.forEach { blocked ->
        Card(modifier = Modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier.padding(12.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(blocked.profile.displayName, style = MaterialTheme.typography.titleSmall)
                    Text("@${blocked.profile.username}", style = MaterialTheme.typography.bodySmall)
                    Text(
                        "Blocked ${blocked.blockedAt.take(10)}",
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
                OutlinedButton(
                    onClick = { viewModel.unblock(blocked.profile.userId) },
                    enabled = !state.busy,
                ) { Text("Unblock") }
            }
        }
    }
    Button(onClick = viewModel::loadBlocked, enabled = !state.busy) { Text("Refresh blocks") }
}

@Composable
private fun ReportTab(state: SafetyUiState, viewModel: SafetyViewModel) {
    Text(
        "Reports are reviewed by authorised staff. You can report profiles, posts, comments, messages, clubs, crews, events, trainers, venues and reviews.",
        style = MaterialTheme.typography.bodySmall,
    )
    Text("What are you reporting?", style = MaterialTheme.typography.titleSmall)
    ChoiceRow(REPORT_TARGET_TYPES, state.targetType, viewModel::setTargetType)
    OutlinedTextField(
        value = state.targetId,
        onValueChange = viewModel::setTargetId,
        label = { Text("Target ID (UUID)") },
        singleLine = true,
        modifier = Modifier.fillMaxWidth(),
    )
    Text("Reason", style = MaterialTheme.typography.titleSmall)
    ChoiceRow(REPORT_REASONS, state.reason, viewModel::setReason)
    OutlinedTextField(
        value = state.detail,
        onValueChange = viewModel::setDetail,
        label = { Text("What happened? (optional, up to 2000 characters)") },
        minLines = 3,
        modifier = Modifier.fillMaxWidth(),
    )
    Button(onClick = viewModel::submitReport, enabled = !state.busy) { Text("Submit report") }
}

@Composable
private fun ContactsTab(state: SafetyUiState, viewModel: SafetyViewModel) {
    Text(
        "A trusted contact can receive the event time, venue and organiser details you explicitly share. Your live location is never shared.",
        style = MaterialTheme.typography.bodySmall,
    )
    state.contacts.forEach { contact ->
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp)) {
                Text(contact.name, style = MaterialTheme.typography.titleSmall)
                contact.relationship?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
                contact.email?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
                contact.phone?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
                Text(
                    if (contact.consentConfirmed) "Consent confirmed" else "Consent not confirmed",
                    style = MaterialTheme.typography.bodySmall,
                )
                Row {
                    TextButton(
                        onClick = { viewModel.setSelectedContact(contact.id) },
                    ) { Text(if (state.selectedContact == contact.id) "Selected" else "Select") }
                    TextButton(
                        onClick = { viewModel.deleteContact(contact.id) },
                        enabled = !state.busy,
                    ) { Text("Remove") }
                }
            }
        }
    }
    OutlinedTextField(
        value = state.contactName,
        onValueChange = viewModel::setContactName,
        label = { Text("Name") },
        singleLine = true,
        modifier = Modifier.fillMaxWidth(),
    )
    OutlinedTextField(
        value = state.contactRelationship,
        onValueChange = viewModel::setContactRelationship,
        label = { Text("Relationship (optional)") },
        singleLine = true,
        modifier = Modifier.fillMaxWidth(),
    )
    OutlinedTextField(
        value = state.contactEmail,
        onValueChange = viewModel::setContactEmail,
        label = { Text("Email (or phone)") },
        singleLine = true,
        modifier = Modifier.fillMaxWidth(),
    )
    OutlinedTextField(
        value = state.contactPhone,
        onValueChange = viewModel::setContactPhone,
        label = { Text("Phone (optional)") },
        singleLine = true,
        modifier = Modifier.fillMaxWidth(),
    )
    Button(onClick = viewModel::addContact, enabled = !state.busy) {
        Text("Save trusted contact")
    }
    OutlinedTextField(
        value = state.eventId,
        onValueChange = viewModel::setEventId,
        label = { Text("Event ID for safety sharing") },
        singleLine = true,
        modifier = Modifier.fillMaxWidth(),
    )
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Button(onClick = viewModel::shareEvent, enabled = !state.busy) { Text("Share event") }
        OutlinedButton(onClick = viewModel::revokeShare, enabled = !state.busy) {
            Text("Revoke share")
        }
    }
}

@Composable
private fun AppealsTab(state: SafetyUiState, viewModel: SafetyViewModel) {
    Text(
        "If a moderation decision affected your account, submit an appeal. An independent reviewer examines the evidence.",
        style = MaterialTheme.typography.bodySmall,
    )
    state.appeals.forEach { appeal ->
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp)) {
                Text("Appeal ${appeal.id.take(8)} · ${appeal.state}", style = MaterialTheme.typography.titleSmall)
                Text(appeal.body, style = MaterialTheme.typography.bodySmall)
                appeal.resolutionNote?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
            }
        }
    }
    OutlinedTextField(
        value = state.appealDecisionId,
        onValueChange = viewModel::setAppealDecision,
        label = { Text("Decision ID from the moderation notice") },
        singleLine = true,
        modifier = Modifier.fillMaxWidth(),
    )
    OutlinedTextField(
        value = state.appealBody,
        onValueChange = viewModel::setAppealBody,
        label = { Text("Why should this be reviewed?") },
        minLines = 3,
        modifier = Modifier.fillMaxWidth(),
    )
    Button(onClick = viewModel::createAppeal, enabled = !state.busy) { Text("Submit appeal") }
}

@Composable
private fun PrivacyTab(state: SafetyUiState, viewModel: SafetyViewModel) {
    Text(
        "Request access, correction, export, erasure, restriction, objection or raise a privacy complaint. Statutory requests are handled through the documented privacy process.",
        style = MaterialTheme.typography.bodySmall,
    )
    state.privacyRequests.forEach { request ->
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp)) {
                Text(
                    "${request.kind} · ${request.state}",
                    style = MaterialTheme.typography.titleSmall,
                )
                Text(request.body, style = MaterialTheme.typography.bodySmall)
                Text(SwoloFormatting.date(request.createdAt), style = MaterialTheme.typography.bodySmall)
            }
        }
    }
    ChoiceRow(PRIVACY_KINDS, state.privacyKind, viewModel::setPrivacyKind)
    OutlinedTextField(
        value = state.privacyBody,
        onValueChange = viewModel::setPrivacyBody,
        label = { Text("Describe your request") },
        minLines = 3,
        modifier = Modifier.fillMaxWidth(),
    )
    Button(onClick = viewModel::createPrivacyRequest, enabled = !state.busy) {
        Text("Submit privacy request")
    }
    TextButton(onClick = viewModel::loadPrivacy) { Text("Refresh requests") }
}

@Composable
private fun ChoiceRow(values: List<String>, selected: String, onSelect: (String) -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        values.forEach { value ->
            FilterChip(
                selected = selected == value,
                onClick = { onSelect(value) },
                label = { Text(value.replace('_', ' ')) },
            )
        }
    }
}
