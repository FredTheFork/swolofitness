package com.swolo.feature.discover

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.ScrollableTabRow
import androidx.compose.material3.Switch
import androidx.compose.material3.Tab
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.swolo.core.common.SwoloFormatting

private val TABS = listOf("People", "Partner", "Groups", "Connections", "Invites", "Privacy", "Search")
private val SEARCH_TYPES = listOf(
    "all", "people", "clubs", "crews", "events", "activities", "venues", "trainers", "posts", "hashtags",
)
private val SEARCH_AVAILABILITY = listOf(
    "any" to "Any time",
    "weekday_morning" to "Weekday morning",
    "weekday_evening" to "Weekday evening",
    "weekend" to "Weekend",
)
private val SEARCH_SORTS = listOf("relevance", "distance", "newest", "popular")
private val WEEKDAYS = listOf(
    "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
)

@Composable
fun DiscoverScreen(viewModel: DiscoverViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsState()
    Column(modifier = Modifier.fillMaxSize()) {
        Text(
            "Find your training people",
            style = MaterialTheme.typography.headlineSmall,
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
        )
        ScrollableTabRow(selectedTabIndex = state.tab) {
            TABS.forEachIndexed { index, label ->
                Tab(
                    selected = state.tab == index,
                    onClick = { viewModel.selectTab(index) },
                    text = { Text(label) },
                )
            }
        }
        state.error?.let { Message(it, isError = true, onDismiss = viewModel::clearNotice) }
        state.notice?.let { Message(it, isError = false, onDismiss = viewModel::clearNotice) }
        if (state.loading) {
            Box(modifier = Modifier.fillMaxWidth().padding(16.dp), contentAlignment = Alignment.Center) {
                CircularProgressIndicator()
            }
        }
        when (state.tab) {
            0 -> PeopleTab(state, viewModel)
            1 -> PartnerTab(state, viewModel)
            2 -> GroupsTab(state, viewModel)
            3 -> ConnectionsTab(state, viewModel)
            4 -> InvitationsTab(state, viewModel)
            5 -> PrivacyTab(state, viewModel)
            else -> SearchTab(state, viewModel)
        }
    }
    state.sharedContext?.let { context ->
        androidx.compose.material3.AlertDialog(
            onDismissRequest = viewModel::dismissSharedContext,
            title = { Text("Shared with ${state.sharedName}") },
            text = {
                Column {
                    Text("${context.mutualConnectionCount} mutual connection(s)")
                    context.mutualConnections.take(5).forEach { Text("• ${it.displayName}") }
                    if (context.sharedClubs.isNotEmpty()) {
                        Text("Shared clubs: ${context.sharedClubs.joinToString { it.name }}")
                    }
                    if (context.sharedVenues.isNotEmpty()) {
                        Text("Shared venues: ${context.sharedVenues.joinToString { it.name }}")
                    }
                    if (context.mutualConnectionCount == 0 && context.sharedClubs.isEmpty() && context.sharedVenues.isEmpty()) {
                        Text("No shared clubs, venues or connections yet.")
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = viewModel::dismissSharedContext) { Text("Close") }
            },
        )
    }
    state.inviteTarget?.let { target ->
        InviteDialog(
            target = target,
            startsAt = state.startsAt,
            onStartsAt = viewModel::setStartsAt,
            activityName = state.taxonomy.firstOrNull { it.id == state.activityId }?.name,
            onDismiss = viewModel::cancelInvite,
            onSend = viewModel::sendInvitation,
        )
    }
}

@Composable
private fun Message(text: String, isError: Boolean, onDismiss: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text,
            color = if (isError) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.weight(1f),
        )
        TextButton(onClick = onDismiss) { Text("Dismiss") }
    }
}

@Composable
private fun PeopleTab(state: DiscoverUiState, viewModel: DiscoverViewModel) {
    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item {
            Column(modifier = Modifier.padding(horizontal = 16.dp)) {
                Text(
                    "Recommendations combine shared activities, venues, clubs, availability and coarse area. " +
                        "Scores and explanations are calculated on the server.",
                    style = MaterialTheme.typography.bodySmall,
                )
                if (!state.viewerVisible) {
                    Text(
                        "You are currently hidden from matching. You can change this in the Privacy tab.",
                        color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }
        }
        if (state.people.isEmpty()) {
            item {
                Text(
                    "No compatible people yet. Add activity interests, availability and a saved venue to improve matches.",
                    modifier = Modifier.padding(16.dp),
                )
            }
        }
        items(state.people, key = { it.id }) { recommendation ->
            RecommendationCard(
                recommendation = recommendation,
                following = recommendation.profile.userId in state.following,
                pending = recommendation.profile.userId in state.pendingFollows,
                onFollow = { viewModel.toggleFollow(recommendation.profile.userId) },
                onConnect = { viewModel.connect(recommendation.profile.userId) },
                onInvite = { viewModel.beginInvite(recommendation.profile) },
                onMute = { viewModel.mute(recommendation.profile.userId) },
                onBlock = { viewModel.block(recommendation.profile.userId) },
                onDismiss = { viewModel.dismissRecommendation(recommendation.id) },
            )
        }
        item {
            TextButton(onClick = viewModel::loadPeople, modifier = Modifier.padding(16.dp)) {
                Text("Refresh recommendations")
            }
        }
    }
}

@Composable
private fun RecommendationCard(
    recommendation: RecommendationDto,
    following: Boolean,
    pending: Boolean,
    onFollow: () -> Unit,
    onConnect: () -> Unit,
    onInvite: () -> Unit,
    onMute: () -> Unit,
    onBlock: () -> Unit,
    onDismiss: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp)
            .background(MaterialTheme.colorScheme.surfaceVariant, MaterialTheme.shapes.medium)
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(modifier = Modifier.weight(1f)) {
                Text(recommendation.profile.displayName, style = MaterialTheme.typography.titleMedium)
                Text("@${recommendation.profile.username}", style = MaterialTheme.typography.bodySmall)
            }
            Text("${(recommendation.score * 100).toInt()}% match", fontWeight = FontWeight.SemiBold)
        }
        if (recommendation.profile.verifiedProfessional) Text("Verified professional")
        recommendation.reasons.forEach { reason ->
            Text("• $reason", style = MaterialTheme.typography.bodySmall)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            TextButton(onClick = onFollow, enabled = !pending) {
                Text(
                    when {
                        following -> "Unfollow"
                        pending -> "Requested"
                        else -> "Follow"
                    },
                )
            }
            TextButton(onClick = onConnect) { Text("Connect") }
            TextButton(onClick = onInvite) { Text("Invite") }
            TextButton(onClick = onDismiss) { Text("Not for me") }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            TextButton(onClick = onMute) { Text("Mute") }
            TextButton(onClick = onBlock) { Text("Block", color = MaterialTheme.colorScheme.error) }
        }
    }
}

@Composable
private fun ActivityPicker(
    state: DiscoverUiState,
    viewModel: DiscoverViewModel,
    label: String = "Activity",
) {
    var expanded by remember { mutableStateOf(false) }
    Box {
        OutlinedButton(onClick = { expanded = true }) {
            Text(state.taxonomy.firstOrNull { it.id == state.activityId }?.name ?: label)
        }
        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            state.taxonomy.take(100).forEach { activity ->
                DropdownMenuItem(
                    text = { Text(activity.name) },
                    onClick = {
                        viewModel.setActivity(activity.id)
                        expanded = false
                    },
                )
            }
        }
    }
}

@Composable
private fun PartnerTab(state: DiscoverUiState, viewModel: DiscoverViewModel) {
    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    "Find a partner for a specific session. Enter an ISO-8601 time in UTC, for example 2026-12-11T18:00:00Z.",
                    style = MaterialTheme.typography.bodySmall,
                )
                ActivityPicker(state, viewModel)
                OutlinedTextField(
                    value = state.venueId,
                    onValueChange = viewModel::setVenue,
                    label = { Text("Venue ID (optional)") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = state.startsAt,
                    onValueChange = viewModel::setStartsAt,
                    label = { Text("Proposed start (UTC ISO-8601)") },
                    singleLine = true,
                )
                LevelPicker(state.level, viewModel::setLevel)
                Button(onClick = viewModel::searchPartner) { Text("Find compatible people") }
            }
        }
        items(state.partnerResults, key = { it.id }) { recommendation ->
            RecommendationCard(
                recommendation = recommendation,
                following = recommendation.profile.userId in state.following,
                pending = recommendation.profile.userId in state.pendingFollows,
                onFollow = { viewModel.toggleFollow(recommendation.profile.userId) },
                onConnect = { viewModel.connect(recommendation.profile.userId) },
                onInvite = { viewModel.beginInvite(recommendation.profile) },
                onMute = { viewModel.mute(recommendation.profile.userId) },
                onBlock = { viewModel.block(recommendation.profile.userId) },
                onDismiss = { viewModel.dismissRecommendation(recommendation.id) },
            )
        }
    }
}

@Composable
private fun LevelPicker(level: String, onSelect: (String) -> Unit) {
    var expanded by remember { mutableStateOf(false) }
    Box {
        OutlinedButton(onClick = { expanded = true }) { Text("Level: $level") }
        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            listOf("any", "beginner", "intermediate", "advanced").forEach { value ->
                DropdownMenuItem(
                    text = { Text(value) },
                    onClick = {
                        onSelect(value)
                        expanded = false
                    },
                )
            }
        }
    }
}

@Composable
private fun GroupsTab(state: DiscoverUiState, viewModel: DiscoverViewModel) {
    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    "Small groups of 3–8 people. Every member is interested in the chosen activity and passes the same privacy rules.",
                    style = MaterialTheme.typography.bodySmall,
                )
                ActivityPicker(state, viewModel)
                OutlinedTextField(
                    value = state.venueId,
                    onValueChange = viewModel::setVenue,
                    label = { Text("Venue ID (optional)") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = state.startsAt,
                    onValueChange = viewModel::setStartsAt,
                    label = { Text("Start time (UTC ISO-8601, optional)") },
                    singleLine = true,
                )
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Group size: ${state.groupSize}", modifier = Modifier.weight(1f))
                    OutlinedButton(
                        onClick = { viewModel.setGroupSize(state.groupSize - 1) },
                        enabled = state.groupSize > 3,
                    ) { Text("−") }
                    OutlinedButton(
                        onClick = { viewModel.setGroupSize(state.groupSize + 1) },
                        enabled = state.groupSize < 8,
                    ) { Text("+") }
                }
                Button(onClick = viewModel::findGroups) { Text("Find a group") }
            }
        }
        items(state.groups) { group ->
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp)
                    .background(MaterialTheme.colorScheme.surfaceVariant, MaterialTheme.shapes.medium)
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text("${group.activity.name} · ${(group.score * 100).toInt()}% group fit")
                group.reasons.forEach { Text("• $it", style = MaterialTheme.typography.bodySmall) }
                Text(
                    group.members.joinToString(", ") { it.displayName },
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
        }
    }
}

@Composable
private fun ConnectionsTab(state: DiscoverUiState, viewModel: DiscoverViewModel) {
    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    "Connections are mutual. Follows are one-way. Blocked members never appear in matching or requests.",
                    style = MaterialTheme.typography.bodySmall,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = state.connectionDirection == "incoming",
                        onClick = { viewModel.setConnectionDirection("incoming") },
                        label = { Text("Incoming") },
                    )
                    FilterChip(
                        selected = state.connectionDirection == "outgoing",
                        onClick = { viewModel.setConnectionDirection("outgoing") },
                        label = { Text("Outgoing") },
                    )
                }
            }
        }
        if (state.connectionRequests.isEmpty()) {
            item { Text("No connection requests.", modifier = Modifier.padding(horizontal = 16.dp)) }
        }
        if (state.followRequests.isNotEmpty()) {
            item {
                Text(
                    "Follow requests",
                    style = MaterialTheme.typography.titleMedium,
                    modifier = Modifier.padding(horizontal = 16.dp),
                )
            }
            items(state.followRequests, key = { "follow-${it.id}" }) { request ->
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(request.requester?.displayName ?: "Member")
                        request.requester?.let {
                            Text("@${it.username}", style = MaterialTheme.typography.bodySmall)
                        }
                    }
                    TextButton(onClick = { viewModel.respondFollowRequest(request.id, true) }) {
                        Text("Accept")
                    }
                    TextButton(onClick = { viewModel.respondFollowRequest(request.id, false) }) {
                        Text("Decline")
                    }
                }
            }
            item { HorizontalDivider(modifier = Modifier.padding(vertical = 8.dp)) }
        }
        items(state.connectionRequests, key = { it.id }) { request ->
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp)
                    .background(MaterialTheme.colorScheme.surfaceVariant, MaterialTheme.shapes.medium)
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(request.profile?.displayName ?: "Member", style = MaterialTheme.typography.titleMedium)
                request.profile?.let { Text("@${it.username}", style = MaterialTheme.typography.bodySmall) }
                if (!request.message.isNullOrBlank()) Text(request.message)
                Text("Status: ${request.status}", style = MaterialTheme.typography.bodySmall)
                if (request.status == "pending" && state.connectionDirection == "incoming") {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        TextButton(onClick = { viewModel.respondConnectionRequest(request.id, true) }) {
                            Text("Accept")
                        }
                        TextButton(onClick = { viewModel.respondConnectionRequest(request.id, false) }) {
                            Text("Decline")
                        }
                    }
                }
            }
        }
        item {
            HorizontalDivider(modifier = Modifier.padding(vertical = 8.dp))
            Text(
                "Your connections",
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.padding(horizontal = 16.dp),
            )
        }
        if (state.connections.isEmpty()) {
            item { Text("No connections yet.", modifier = Modifier.padding(horizontal = 16.dp)) }
        }
        items(state.connections, key = { it.profile?.userId ?: it.connectedAt ?: "connection" }) { connection ->
            val profile = connection.profile ?: return@items
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(profile.displayName, style = MaterialTheme.typography.titleMedium)
                    Text("@${profile.username}", style = MaterialTheme.typography.bodySmall)
                    TextButton(
                        onClick = { viewModel.openSharedContext(profile.userId, profile.displayName) },
                    ) { Text("Shared context") }
                }
                TextButton(onClick = { viewModel.removeConnection(profile.userId) }) {
                    Text("Remove")
                }
            }
        }
        item {
            TextButton(onClick = viewModel::loadConnections, modifier = Modifier.padding(16.dp)) {
                Text("Refresh connections")
            }
        }
    }
}

@Composable
private fun InvitationsTab(state: DiscoverUiState, viewModel: DiscoverViewModel) {
    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item {
            Row(
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                FilterChip(
                    selected = state.invitationDirection == "incoming",
                    onClick = { viewModel.setInvitationDirection("incoming") },
                    label = { Text("Incoming") },
                )
                FilterChip(
                    selected = state.invitationDirection == "outgoing",
                    onClick = { viewModel.setInvitationDirection("outgoing") },
                    label = { Text("Outgoing") },
                )
                TextButton(onClick = viewModel::loadInvitations) { Text("Refresh") }
            }
        }
        if (state.invitations.isEmpty()) {
            item { Text("No invitations yet.", modifier = Modifier.padding(16.dp)) }
        }
        items(state.invitations, key = { it.id }) { invitation ->
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp)
                    .background(MaterialTheme.colorScheme.surfaceVariant, MaterialTheme.shapes.medium)
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                val counterpart = invitation.profile ?: invitation.sender ?: invitation.recipient
                Text(counterpart?.displayName ?: "Member")
                Text("${invitation.activity.name} · ${invitation.startsAt}")
                invitation.note?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
                Text("Status: ${invitation.status}", style = MaterialTheme.typography.bodySmall)
                if (invitation.status == "pending") {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        if (state.invitationDirection == "incoming") {
                            TextButton(onClick = { viewModel.respondInvitation(invitation.id, true) }) {
                                Text("Accept")
                            }
                            TextButton(onClick = { viewModel.respondInvitation(invitation.id, false) }) {
                                Text("Decline")
                            }
                        } else {
                            TextButton(onClick = { viewModel.withdrawInvitation(invitation.id) }) {
                                Text("Withdraw")
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun PrivacyTab(state: DiscoverUiState, viewModel: DiscoverViewModel) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text("Discoverability", style = MaterialTheme.typography.titleMedium)
        ToggleRow(
            label = "Appear in discovery",
            detail = "When off, your profile is hidden from search and matching. Existing connections remain.",
            checked = state.privacy.discoverable,
            onCheckedChange = viewModel::setDiscoverable,
        )
        ToggleRow(
            label = "Hide me from matching",
            detail = "When on, you are not ranked in anyone's recommendations. Connections can still invite you.",
            checked = state.privacy.matchingOptOut,
            onCheckedChange = viewModel::setMatchingOptOut,
        )
        HorizontalDivider()
        Text("Home area", style = MaterialTheme.typography.titleMedium)
        Text(
            "Only a town and a coarsened point are stored. Other people see a distance band, never your coordinates.",
            style = MaterialTheme.typography.bodySmall,
        )
        OutlinedTextField(
            value = state.city,
            onValueChange = viewModel::setCity,
            label = { Text("Town or city") },
            singleLine = true,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(onClick = viewModel::saveCity) { Text("Save area") }
            OutlinedButton(onClick = viewModel::clearCity) { Text("Remove") }
        }
        if (state.location.hasCoordinates) {
            Text(
                "Saved with coordinates (accuracy ${state.location.accuracyMetres ?: 2000} m).",
                style = MaterialTheme.typography.bodySmall,
            )
        }
        HorizontalDivider()
        Text("Weekly availability", style = MaterialTheme.typography.titleMedium)
        Text(
            "Set the windows when you are usually free. Times use your device time zone and are converted on the server for each date and DST change.",
            style = MaterialTheme.typography.bodySmall,
        )
        state.availability.forEachIndexed { index, window ->
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    OutlinedButton(
                        onClick = {
                            val position = WEEKDAYS.indexOf(window.weekday).coerceAtLeast(0)
                            val next = WEEKDAYS[(position + 1) % WEEKDAYS.size]
                            viewModel.updateAvailability(index, window.copy(weekday = next))
                        },
                    ) { Text(window.weekday.replaceFirstChar { it.uppercase() }) }
                    OutlinedTextField(
                        value = window.startLocalTime,
                        onValueChange = {
                            viewModel.updateAvailability(index, window.copy(startLocalTime = it))
                        },
                        label = { Text("From") },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                    )
                    OutlinedTextField(
                        value = window.endLocalTime,
                        onValueChange = {
                            viewModel.updateAvailability(index, window.copy(endLocalTime = it))
                        },
                        label = { Text("To") },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(onClick = { viewModel.removeAvailability(index) }) { Text("Remove") }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    TextButton(
                        onClick = {
                            viewModel.updateAvailability(
                                index,
                                if (window.kind == "override") {
                                    window.copy(kind = "recurring", validFrom = null, validTo = null)
                                } else {
                                    window.copy(kind = "override")
                                },
                            )
                        },
                    ) { Text(if (window.kind == "override") "Make recurring" else "Make one-off") }
                    if (window.kind == "override") {
                        OutlinedTextField(
                            value = window.validFrom.orEmpty(),
                            onValueChange = {
                                viewModel.updateAvailability(index, window.copy(validFrom = it.ifBlank { null }))
                            },
                            label = { Text("From date") },
                            placeholder = { Text("YYYY-MM-DD") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = window.validTo.orEmpty(),
                            onValueChange = {
                                viewModel.updateAvailability(index, window.copy(validTo = it.ifBlank { null }))
                            },
                            label = { Text("To date") },
                            placeholder = { Text("YYYY-MM-DD") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = viewModel::addAvailability) { Text("Add window") }
            Button(onClick = viewModel::saveAvailability) { Text("Save availability") }
        }
        HorizontalDivider()
        Text("Routine learning", style = MaterialTheme.typography.titleMedium)
        Text(
            "Optional. Derived only from check-ins and events you created or attended. Minimum ${state.routine.sampleThreshold} samples. No background GPS.",
            style = MaterialTheme.typography.bodySmall,
        )
        ToggleRow(
            label = "Enable routine learning",
            detail = "Lets SWOLO derive common days, time windows, venues and activities.",
            checked = state.routine.enabled,
            onCheckedChange = viewModel::setRoutineEnabled,
        )
        ToggleRow(
            label = "Use routine in matching",
            detail = "Adds derived weekday and venue signals to compatibility scoring.",
            checked = state.routine.matchingEnabled,
            onCheckedChange = viewModel::setRoutineMatching,
        )
        ToggleRow(
            label = "Let connections see my routine",
            detail = "Detailed schedule signals are never shown to strangers.",
            checked = state.routine.visibility == "connections",
            onCheckedChange = { viewModel.setRoutineVisibility(if (it) "connections" else "nobody") },
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = viewModel::resetRoutine) { Text("Reset derived routine") }
        }
        state.routine.data.forEach { signal ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    "${signal.kind.replace('_', ' ')}: ${signal.value} " +
                        "(${signal.sampleSize} samples)",
                    modifier = Modifier.weight(1f),
                    style = MaterialTheme.typography.bodySmall,
                )
                TextButton(onClick = { viewModel.removeSignal(signal.id) }) { Text("Remove") }
            }
        }
    }
}

@Composable
private fun ToggleRow(
    label: String,
    detail: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Column(modifier = Modifier.weight(1f)) {
            Text(label, fontWeight = FontWeight.SemiBold)
            Text(detail, style = MaterialTheme.typography.bodySmall)
        }
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}

@Composable
private fun InviteDialog(
    target: ProfileSummaryDto,
    startsAt: String,
    onStartsAt: (String) -> Unit,
    activityName: String?,
    onDismiss: () -> Unit,
    onSend: (String) -> Unit,
) {
    var note by remember { mutableStateOf("") }
    androidx.compose.material3.AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Invite ${target.displayName}") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    "Activity: ${activityName ?: "choose one in the tab behind"}. " +
                        "The invitation expires at the start time.",
                    style = MaterialTheme.typography.bodySmall,
                )
                OutlinedTextField(
                    value = startsAt,
                    onValueChange = onStartsAt,
                    label = { Text("Start time (UTC ISO-8601)") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = note,
                    onValueChange = { note = it },
                    label = { Text("Note (optional)") },
                )
            }
        },
        confirmButton = { Button(onClick = { onSend(note) }) { Text("Send") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun SearchTab(state: DiscoverUiState, viewModel: DiscoverViewModel) {
    Text(
        "Search every public part of SWOLO. Results respect blocks, privacy, age rules and your location settings.",
        style = MaterialTheme.typography.bodySmall,
    )
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        OutlinedTextField(
            value = state.searchQuery,
            onValueChange = viewModel::setSearchQuery,
            label = { Text("People, clubs, events, venues, posts…") },
            singleLine = true,
            modifier = Modifier.weight(1f),
        )
        Button(onClick = viewModel::runSearch) { Text("Search") }
    }
    OutlinedTextField(
        value = state.searchCity,
        onValueChange = viewModel::setSearchCity,
        label = { Text("Filter by city (optional)") },
        singleLine = true,
        modifier = Modifier.fillMaxWidth(),
    )
    Row(
        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        SEARCH_TYPES.forEach { type ->
            FilterChip(
                selected = state.searchType == type,
                onClick = { viewModel.setSearchType(type) },
                label = { Text(type) },
            )
        }
    }
    Text("Availability", style = MaterialTheme.typography.titleSmall)
    Row(
        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        SEARCH_AVAILABILITY.forEach { (value, label) ->
            FilterChip(
                selected = state.searchAvailability == value,
                onClick = { viewModel.setSearchAvailability(value) },
                label = { Text(label) },
            )
        }
    }
    Text("Sort", style = MaterialTheme.typography.titleSmall)
    Row(
        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        SEARCH_SORTS.forEach { value ->
            FilterChip(
                selected = state.searchSort == value,
                onClick = { viewModel.setSearchSort(value) },
                label = { Text(value) },
            )
        }
    }
    if (state.activityResults.isNotEmpty()) {
        Text("Matching activities", style = MaterialTheme.typography.titleSmall)
        Row(
            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            state.activityResults.take(12).forEach { activity ->
                FilterChip(
                    selected = state.searchActivityId == activity.id,
                    onClick = {
                        viewModel.setSearchActivity(
                            if (state.searchActivityId == activity.id) null else activity.id,
                        )
                    },
                    label = { Text(activity.name) },
                )
            }
        }
    }
    if (state.searchQuery.isNotBlank() && state.searchResults.isEmpty() && !state.loading) {
        Text("No results. Try a different word or filter.", style = MaterialTheme.typography.bodyMedium)
    }
    state.searchResults.forEach { item ->
        Card(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    "${item.type.replaceFirstChar { it.uppercase() }} · ${item.title}",
                    style = MaterialTheme.typography.titleSmall,
                )
                item.subtitle?.takeIf { it.isNotBlank() }?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall)
                }
                val place = listOfNotNull(item.city, item.countryCode).joinToString(", ")
                if (place.isNotBlank()) Text(place, style = MaterialTheme.typography.bodySmall)
                item.distanceKm?.let {
                    Text("${String.format("%.1f", it)} km away", style = MaterialTheme.typography.bodySmall)
                }
                item.startsAt?.let {
                    Text("Starts ${SwoloFormatting.dateTime(it)}", style = MaterialTheme.typography.bodySmall)
                }
                Text(item.deepLink, style = MaterialTheme.typography.labelSmall)
                item.profile?.let { profile ->
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick = { viewModel.beginInvite(profile) }) {
                            Text("Invite")
                        }
                        OutlinedButton(onClick = { viewModel.block(profile.userId) }) {
                            Text("Block")
                        }
                    }
                }
            }
        }
    }
    TextButton(onClick = viewModel::runSearch) { Text("Refresh search") }
}
