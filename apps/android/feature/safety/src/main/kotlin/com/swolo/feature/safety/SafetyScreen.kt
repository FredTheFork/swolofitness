package com.swolo.feature.safety

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.swolo.core.common.SwoloFormatting
import com.swolo.core.ui.components.SwoloBackground
import com.swolo.core.ui.components.SwoloCard
import com.swolo.core.ui.components.SwoloChip
import com.swolo.core.ui.components.SwoloEmpty
import com.swolo.core.ui.components.SwoloField
import com.swolo.core.ui.components.SwoloHeader
import com.swolo.core.ui.components.SwoloLoading
import com.swolo.core.ui.components.SwoloNotice
import com.swolo.core.ui.components.SwoloPillTabs
import com.swolo.core.ui.components.SwoloPrimaryButton
import com.swolo.core.ui.components.SwoloSecondaryButton
import com.swolo.core.ui.components.SwoloSectionHeader
import com.swolo.core.ui.theme.SwoloColors
import com.swolo.core.ui.theme.SwoloSpacing

private val SAFETY_TABS = listOf("Blocks", "Report", "Trusted", "Appeals", "Privacy")

@Composable
fun SafetyScreen(
    initialTargetType: String? = null,
    initialTargetId: String? = null,
    viewModel: SafetyViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsState()
    LaunchedEffect(initialTargetId) {
        if (!initialTargetId.isNullOrBlank()) {
            viewModel.prepareReport(initialTargetType ?: "user", initialTargetId)
        }
    }
    SwoloBackground {
        Column(modifier = Modifier.fillMaxSize()) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = SwoloSpacing.Screen)
                    .padding(top = 8.dp),
            ) {
                SwoloHeader(title = "Safety", eyebrow = "Safety centre")
                Spacer(Modifier.height(14.dp))
                SwoloPillTabs(
                    items = SAFETY_TABS,
                    selectedIndex = state.tab,
                    onSelect = { viewModel.selectTab(it) },
                )
                Spacer(Modifier.height(4.dp))
            }
            if (state.loading) {
                SwoloLoading()
            }
            state.error?.let { SafetyMessage(it, isError = true, onDismiss = viewModel::clearNotice) }
            state.notice?.let { SafetyMessage(it, isError = false, onDismiss = viewModel::clearNotice) }
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = SwoloSpacing.Screen)
                    .padding(top = 12.dp, bottom = SwoloSpacing.BottomBarInset),
                verticalArrangement = Arrangement.spacedBy(12.dp),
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
}

@Composable
private fun SafetyMessage(text: String, isError: Boolean, onDismiss: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = SwoloSpacing.Screen, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SwoloNotice(
            text = text,
            isError = isError,
            modifier = Modifier.weight(1f),
        )
        TextButton(onClick = onDismiss) { Text("Dismiss") }
    }
}

@Composable
private fun Guidance(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.bodySmall,
        color = SwoloColors.TextSecondary,
    )
}

@Composable
private fun BlocksTab(state: SafetyUiState, viewModel: SafetyViewModel) {
    SwoloCard {
        Text(
            "Blocked people cannot contact you, see restricted profile information, " +
                "appear in matching or interact with you in shared social features.",
            style = MaterialTheme.typography.bodySmall,
            color = SwoloColors.TextSecondary,
        )
    }
    if (state.blocked.isEmpty()) {
        SwoloEmpty(
            title = "You have not blocked anyone.",
            message = "Blocking is always available from a profile or a post menu.",
        )
    }
    state.blocked.forEach { blocked ->
        SwoloCard {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        blocked.profile.displayName,
                        style = MaterialTheme.typography.headlineSmall,
                        color = SwoloColors.TextPrimary,
                    )
                    Text(
                        "@${blocked.profile.username}",
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextSecondary,
                    )
                    Text(
                        "Blocked ${blocked.blockedAt.take(10)}",
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextTertiary,
                    )
                }
                SwoloChip(
                    text = "Unblock",
                    selected = false,
                    onClick = { if (!state.busy) viewModel.unblock(blocked.profile.userId) },
                    modifier = Modifier.alpha(if (state.busy) 0.4f else 1f),
                )
            }
        }
    }
    SwoloSecondaryButton(
        text = "Refresh blocks",
        onClick = viewModel::loadBlocked,
        enabled = !state.busy,
    )
}

@Composable
private fun ReportTab(state: SafetyUiState, viewModel: SafetyViewModel) {
    SwoloCard {
        Guidance(
            "Reports are reviewed by authorised staff. You can report profiles, posts, " +
                "comments, messages, clubs, crews, events, trainers, venues and reviews.",
        )
    }
    if (state.targetId.isBlank()) {
        // A member never types an internal identifier. Reporting starts from the
        // content itself, which passes the target to this screen.
        SwoloEmpty(
            title = "Report from the content",
            message = "Open the profile, post, comment, message, club, crew or event " +
                "and choose Report. SWOLO fills in what you are reporting, so there is " +
                "no ID to type.",
        )
        return
    }
    SwoloCard {
        SwoloSectionHeader("Reporting ${state.targetType.replace('_', ' ')}")
        Text(
            text = "The content is already selected. Choose the reason that fits best.",
            style = MaterialTheme.typography.bodySmall,
            color = SwoloColors.TextSecondary,
        )
        TextButton(onClick = viewModel::clearReportTarget) {
            Text("Report something else", color = SwoloColors.TextTertiary)
        }
    }
    SwoloCard {
        SwoloSectionHeader("Reason")
        ChoiceRow(REPORT_REASONS, state.reason, viewModel::setReason)
        SwoloField(
            value = state.detail,
            onValueChange = viewModel::setDetail,
            label = "What happened? (optional, up to 2000 characters)",
            singleLine = false,
            minLines = 3,
        )
        SwoloPrimaryButton(
            text = "Submit report",
            onClick = viewModel::submitReport,
            enabled = !state.busy,
        )
    }
}

@Composable
private fun ContactsTab(state: SafetyUiState, viewModel: SafetyViewModel) {
    SwoloCard {
        Guidance(
            "A trusted contact can receive the event time, venue and organiser details you " +
                "explicitly share. Your live location is never shared.",
        )
    }
    if (state.contacts.isEmpty()) {
        SwoloEmpty(
            title = "No trusted contacts yet.",
            message = "Add someone you trust below. They are only contacted when you share.",
        )
    }
    state.contacts.forEach { contact ->
        SwoloCard {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        contact.name,
                        style = MaterialTheme.typography.headlineSmall,
                        color = SwoloColors.TextPrimary,
                    )
                    contact.relationship?.let {
                        Text(
                            it,
                            style = MaterialTheme.typography.bodySmall,
                            color = SwoloColors.TextSecondary,
                        )
                    }
                    contact.email?.let {
                        Text(
                            it,
                            style = MaterialTheme.typography.bodySmall,
                            color = SwoloColors.TextSecondary,
                        )
                    }
                    contact.phone?.let {
                        Text(
                            it,
                            style = MaterialTheme.typography.bodySmall,
                            color = SwoloColors.TextSecondary,
                        )
                    }
                    Text(
                        if (contact.consentConfirmed) "Consent confirmed" else "Consent not confirmed",
                        style = MaterialTheme.typography.bodySmall,
                        color = if (contact.consentConfirmed) {
                            SwoloColors.Accent
                        } else {
                            SwoloColors.TextTertiary
                        },
                    )
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SwoloChip(
                    text = if (state.selectedContact == contact.id) "Selected" else "Select",
                    selected = state.selectedContact == contact.id,
                    onClick = { viewModel.setSelectedContact(contact.id) },
                )
                SwoloChip(
                    text = "Remove",
                    selected = false,
                    onClick = { if (!state.busy) viewModel.deleteContact(contact.id) },
                    modifier = Modifier.alpha(if (state.busy) 0.4f else 1f),
                )
            }
        }
    }
    SwoloCard {
        SwoloSectionHeader("Add a trusted contact")
        SwoloField(
            value = state.contactName,
            onValueChange = viewModel::setContactName,
            label = "Name",
        )
        SwoloField(
            value = state.contactRelationship,
            onValueChange = viewModel::setContactRelationship,
            label = "Relationship (optional)",
        )
        SwoloField(
            value = state.contactEmail,
            onValueChange = viewModel::setContactEmail,
            label = "Email (or phone)",
        )
        SwoloField(
            value = state.contactPhone,
            onValueChange = viewModel::setContactPhone,
            label = "Phone (optional)",
        )
        SwoloPrimaryButton(
            text = "Save trusted contact",
            onClick = viewModel::addContact,
            enabled = !state.busy,
        )
    }
    SwoloCard {
        SwoloSectionHeader("Share an event")
        SwoloField(
            value = state.eventId,
            onValueChange = viewModel::setEventId,
            label = "Event ID for safety sharing",
        )
        SwoloPrimaryButton(
            text = "Share event",
            onClick = viewModel::shareEvent,
            enabled = !state.busy,
        )
        SwoloSecondaryButton(
            text = "Revoke share",
            onClick = viewModel::revokeShare,
            enabled = !state.busy,
        )
    }
}

@Composable
private fun AppealsTab(state: SafetyUiState, viewModel: SafetyViewModel) {
    SwoloCard {
        Guidance(
            "If a moderation decision affected your account, submit an appeal. " +
                "An independent reviewer examines the evidence.",
        )
    }
    state.appeals.forEach { appeal ->
        SwoloCard {
            Text(
                "Appeal ${appeal.id.take(8)} · ${appeal.state}",
                style = MaterialTheme.typography.headlineSmall,
                color = SwoloColors.TextPrimary,
            )
            Text(
                appeal.body,
                style = MaterialTheme.typography.bodySmall,
                color = SwoloColors.TextSecondary,
            )
            appeal.resolutionNote?.let {
                Text(
                    it,
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextTertiary,
                )
            }
        }
    }
    SwoloCard {
        SwoloSectionHeader("New appeal")
        SwoloField(
            value = state.appealDecisionId,
            onValueChange = viewModel::setAppealDecision,
            label = "Decision ID from the moderation notice",
        )
        SwoloField(
            value = state.appealBody,
            onValueChange = viewModel::setAppealBody,
            label = "Why should this be reviewed?",
            singleLine = false,
            minLines = 3,
        )
        SwoloPrimaryButton(
            text = "Submit appeal",
            onClick = viewModel::createAppeal,
            enabled = !state.busy,
        )
    }
}

@Composable
private fun PrivacyTab(state: SafetyUiState, viewModel: SafetyViewModel) {
    SwoloCard {
        Guidance(
            "Request access, correction, export, erasure, restriction, objection or raise a " +
                "privacy complaint. Statutory requests are handled through the documented " +
                "privacy process.",
        )
    }
    state.privacyRequests.forEach { request ->
        SwoloCard {
            Text(
                "${request.kind} · ${request.state}",
                style = MaterialTheme.typography.headlineSmall,
                color = SwoloColors.TextPrimary,
            )
            Text(
                request.body,
                style = MaterialTheme.typography.bodySmall,
                color = SwoloColors.TextSecondary,
            )
            Text(
                SwoloFormatting.date(request.createdAt),
                style = MaterialTheme.typography.bodySmall,
                color = SwoloColors.TextTertiary,
            )
        }
    }
    SwoloCard {
        SwoloSectionHeader("New privacy request")
        ChoiceRow(PRIVACY_KINDS, state.privacyKind, viewModel::setPrivacyKind)
        SwoloField(
            value = state.privacyBody,
            onValueChange = viewModel::setPrivacyBody,
            label = "Describe your request",
            singleLine = false,
            minLines = 3,
        )
        SwoloPrimaryButton(
            text = "Submit privacy request",
            onClick = viewModel::createPrivacyRequest,
            enabled = !state.busy,
        )
        SwoloSecondaryButton(
            text = "Refresh requests",
            onClick = viewModel::loadPrivacy,
        )
    }
}

@Composable
private fun ChoiceRow(values: List<String>, selected: String, onSelect: (String) -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        values.forEach { value ->
            SwoloChip(
                text = value.replace('_', ' '),
                selected = selected == value,
                onClick = { onSelect(value) },
            )
        }
    }
}
