package com.swolo.feature.discover

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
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
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.swolo.core.common.SwoloFormatting
import com.swolo.core.ui.components.SwoloAvatar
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
import com.swolo.core.ui.theme.SwoloNumeralStyle
import com.swolo.core.ui.theme.SwoloRadius
import com.swolo.core.ui.theme.SwoloSpacing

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
fun DiscoverScreen(
    onOpenMember: (String) -> Unit = {},
    viewModel: DiscoverViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsState()
    SwoloBackground {
        Column(modifier = Modifier.fillMaxSize()) {
            Column(
                modifier = Modifier
                    .padding(horizontal = SwoloSpacing.Screen)
                    .padding(top = 8.dp),
            ) {
                SwoloHeader(title = "Discover", eyebrow = "Find your people")
                Spacer(Modifier.height(14.dp))
                SwoloPillTabs(
                    items = TABS,
                    selectedIndex = state.tab,
                    onSelect = viewModel::selectTab,
                )
            }
            Spacer(Modifier.height(10.dp))
            state.error?.let { NoticeRow(it, isError = true, onDismiss = viewModel::clearNotice) }
            state.notice?.let { NoticeRow(it, isError = false, onDismiss = viewModel::clearNotice) }
            if (state.loading) {
                SwoloLoading()
            }
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
            ) {
                when (state.tab) {
                    0 -> PeopleTab(state, viewModel, onOpenMember)
                    1 -> PartnerTab(state, viewModel, onOpenMember)
                    2 -> GroupsTab(state, viewModel)
                    3 -> ConnectionsTab(state, viewModel)
                    4 -> InvitationsTab(state, viewModel)
                    5 -> PrivacyTab(state, viewModel)
                    else -> SearchTab(state, viewModel)
                }
            }
        }
        state.sharedContext?.let { context ->
            AlertDialog(
                onDismissRequest = viewModel::dismissSharedContext,
                containerColor = SwoloColors.InkElevated,
                titleContentColor = SwoloColors.TextPrimary,
                textContentColor = SwoloColors.TextSecondary,
                title = {
                    Text(
                        text = "Shared with ${state.sharedName}",
                        style = MaterialTheme.typography.headlineSmall,
                    )
                },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("${context.mutualConnectionCount} mutual connection(s)")
                        context.mutualConnections.take(5).forEach { Text("• ${it.displayName}") }
                        if (context.sharedClubs.isNotEmpty()) {
                            Text("Shared clubs: ${context.sharedClubs.joinToString { it.name }}")
                        }
                        if (context.sharedVenues.isNotEmpty()) {
                            Text("Shared venues: ${context.sharedVenues.joinToString { it.name }}")
                        }
                        if (context.mutualConnectionCount == 0 &&
                            context.sharedClubs.isEmpty() &&
                            context.sharedVenues.isEmpty()
                        ) {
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
}

@Composable
private fun NoticeRow(text: String, isError: Boolean, onDismiss: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = SwoloSpacing.Screen, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(modifier = Modifier.weight(1f)) {
            SwoloNotice(text = text, isError = isError)
        }
        TextButton(onClick = onDismiss) {
            Text("Dismiss", color = SwoloColors.TextSecondary)
        }
    }
}

/** Static pill for status text that is not an action. */
@Composable
private fun StatusPill(text: String, highlighted: Boolean = false) {
    Text(
        text = text,
        style = MaterialTheme.typography.labelMedium,
        color = if (highlighted) SwoloColors.TextInverse else SwoloColors.TextSecondary,
        modifier = Modifier
            .clip(RoundedCornerShape(SwoloRadius.Chip))
            .background(if (highlighted) SwoloColors.Paper else Color.Transparent)
            .border(
                width = 1.dp,
                color = if (highlighted) Color.Transparent else SwoloColors.HairlineStrong,
                shape = RoundedCornerShape(SwoloRadius.Chip),
            )
            .padding(horizontal = 10.dp, vertical = 6.dp),
    )
}

@Composable
private fun PeopleTab(
    state: DiscoverUiState,
    viewModel: DiscoverViewModel,
    onOpenMember: (String) -> Unit,
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = SwoloSpacing.Screen,
            end = SwoloSpacing.Screen,
            top = 8.dp,
            bottom = SwoloSpacing.BottomBarInset,
        ),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "Recommendations combine shared activities, venues, clubs, " +
                        "availability and coarse area. Scores and explanations are calculated " +
                        "on the server.",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextSecondary,
                )
                if (!state.viewerVisible) {
                    SwoloNotice(
                        text = "You are currently hidden from matching. You can change this " +
                            "in the Privacy tab.",
                        isError = true,
                    )
                }
            }
        }
        if (state.people.isEmpty()) {
            item {
                SwoloEmpty(
                    title = "No matches yet",
                    message = "Add activities, availability and a saved venue. SWOLO uses " +
                        "them to find people near you.",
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
                onOpen = { onOpenMember(recommendation.profile.username) },
            )
        }
        item {
            SwoloSecondaryButton(
                text = "Refresh recommendations",
                onClick = viewModel::loadPeople,
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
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
    onOpen: () -> Unit = {},
) {
    SwoloCard {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            SwoloAvatar(
                initials = recommendation.profile.displayName,
                size = 46.dp,
                modifier = Modifier.clickable(onClick = onOpen),
            )
            Column(
                modifier = Modifier
                    .weight(1f)
                    .clickable(onClick = onOpen),
            ) {
                Text(
                    text = recommendation.profile.displayName,
                    style = MaterialTheme.typography.headlineSmall,
                    color = SwoloColors.TextPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = "@${recommendation.profile.username}",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextSecondary,
                )
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(
                    text = "${(recommendation.score * 100).toInt()}%",
                    style = SwoloNumeralStyle,
                    color = SwoloColors.TextPrimary,
                )
                Text(
                    text = "match",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextTertiary,
                )
            }
        }
        if (recommendation.profile.verifiedProfessional) {
            StatusPill("Verified professional")
        }
        // Short reasons read as tags; long ones stay as lines. Falling back to lines
        // for the whole card keeps the server's reason order intact.
        if (recommendation.reasons.isNotEmpty() &&
            recommendation.reasons.all { it.length <= 40 }
        ) {
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                recommendation.reasons.forEach { reason -> ReasonChip(reason) }
            }
        } else {
            recommendation.reasons.forEach { reason ->
                Text(
                    text = reason,
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextSecondary,
                )
            }
        }
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            // The gradient marks the primary action; a followed member gets an
            // explicit, non-gradient "Unfollow" so the label states what a tap does.
            when {
                following -> SwoloChip(text = "Unfollow", selected = false, onClick = onFollow)
                // A request cannot be re-sent, so this is a static label, not a
                // disabled-looking button that still takes taps.
                pending -> ReasonChip(text = "Requested", modifier = Modifier.alpha(0.5f))
                else -> SwoloChip(text = "Follow", selected = true, onClick = onFollow)
            }
            SwoloChip(text = "Connect", selected = false, onClick = onConnect)
            SwoloChip(text = "Invite", selected = false, onClick = onInvite)
            SwoloChip(text = "Not for me", selected = false, onClick = onDismiss)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            TextButton(onClick = onMute) {
                Text("Mute", color = SwoloColors.TextSecondary)
            }
            TextButton(onClick = onBlock) {
                Text("Block", color = SwoloColors.Danger)
            }
        }
    }
}

/** Static reason tag: the shared token look without a click target. */
@Composable
private fun ReasonChip(text: String, modifier: Modifier = Modifier) {
    Text(
        text = text,
        style = MaterialTheme.typography.bodySmall,
        color = SwoloColors.TextSecondary,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
        modifier = modifier
            .clip(CircleShape)
            .background(SwoloColors.Glass)
            .border(1.dp, SwoloColors.Hairline, CircleShape)
            .padding(horizontal = 10.dp, vertical = 6.dp),
    )
}

@Composable
private fun ActivityPicker(
    state: DiscoverUiState,
    viewModel: DiscoverViewModel,
    label: String = "Activity",
) {
    var expanded by remember { mutableStateOf(false) }
    Box {
        SwoloChip(
            text = state.taxonomy.firstOrNull { it.id == state.activityId }?.name ?: label,
            selected = state.activityId != null,
            onClick = { expanded = true },
        )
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
private fun PartnerTab(
    state: DiscoverUiState,
    viewModel: DiscoverViewModel,
    onOpenMember: (String) -> Unit,
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = SwoloSpacing.Screen,
            end = SwoloSpacing.Screen,
            top = 8.dp,
            bottom = SwoloSpacing.BottomBarInset,
        ),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            SwoloCard {
                SwoloSectionHeader("Find a partner")
                Text(
                    text = "Find a partner for a specific session. Enter an ISO-8601 time in " +
                        "UTC, for example 2026-12-11T18:00:00Z.",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextSecondary,
                )
                Row {
                    ActivityPicker(state, viewModel)
                }
                SwoloField(
                    value = state.venueId,
                    onValueChange = viewModel::setVenue,
                    label = "Venue ID (optional)",
                )
                SwoloField(
                    value = state.startsAt,
                    onValueChange = viewModel::setStartsAt,
                    label = "Proposed start (UTC ISO-8601)",
                )
                LevelPicker(state.level, viewModel::setLevel)
                SwoloPrimaryButton(
                    text = "Find compatible people",
                    onClick = viewModel::searchPartner,
                )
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
                onOpen = { onOpenMember(recommendation.profile.username) },
            )
        }
    }
}

@Composable
private fun LevelPicker(level: String, onSelect: (String) -> Unit) {
    var expanded by remember { mutableStateOf(false) }
    Box {
        SwoloChip(
            text = "Level: $level",
            selected = level != "any",
            onClick = { expanded = true },
        )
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
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = SwoloSpacing.Screen,
            end = SwoloSpacing.Screen,
            top = 8.dp,
            bottom = SwoloSpacing.BottomBarInset,
        ),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            SwoloCard {
                SwoloSectionHeader("Find a group")
                Text(
                    text = "Small groups of 3–8 people. Every member is interested in the " +
                        "chosen activity and passes the same privacy rules.",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextSecondary,
                )
                Row {
                    ActivityPicker(state, viewModel)
                }
                SwoloField(
                    value = state.venueId,
                    onValueChange = viewModel::setVenue,
                    label = "Venue ID (optional)",
                )
                SwoloField(
                    value = state.startsAt,
                    onValueChange = viewModel::setStartsAt,
                    label = "Start time (UTC ISO-8601, optional)",
                )
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = "Group size: ${state.groupSize}",
                        style = MaterialTheme.typography.titleMedium,
                        color = SwoloColors.TextPrimary,
                        modifier = Modifier.weight(1f),
                    )
                    SwoloChip(
                        text = "−",
                        selected = false,
                        onClick = { if (state.groupSize > 3) viewModel.setGroupSize(state.groupSize - 1) },
                        modifier = Modifier.alpha(if (state.groupSize > 3) 1f else 0.4f),
                    )
                    Spacer(Modifier.width(8.dp))
                    SwoloChip(
                        text = "+",
                        selected = false,
                        onClick = { if (state.groupSize < 8) viewModel.setGroupSize(state.groupSize + 1) },
                        modifier = Modifier.alpha(if (state.groupSize < 8) 1f else 0.4f),
                    )
                }
                SwoloPrimaryButton(text = "Find a group", onClick = viewModel::findGroups)
            }
        }
        items(state.groups) { group ->
            SwoloCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = group.activity.name,
                        style = MaterialTheme.typography.headlineSmall,
                        color = SwoloColors.TextPrimary,
                        modifier = Modifier.weight(1f),
                    )
                    Text(
                        text = "${(group.score * 100).toInt()}%",
                        style = SwoloNumeralStyle,
                        color = SwoloColors.TextPrimary,
                    )
                }
                group.reasons.forEach {
                    Text(
                        text = "• $it",
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextSecondary,
                    )
                }
                Text(
                    text = group.members.joinToString(", ") { it.displayName },
                    style = MaterialTheme.typography.bodyMedium,
                    color = SwoloColors.TextPrimary,
                )
            }
        }
    }
}

@Composable
private fun ConnectionsTab(state: DiscoverUiState, viewModel: DiscoverViewModel) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = SwoloSpacing.Screen,
            end = SwoloSpacing.Screen,
            top = 8.dp,
            bottom = SwoloSpacing.BottomBarInset,
        ),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "Connections are mutual. Follows are one-way. Blocked members " +
                        "never appear in matching or requests.",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextSecondary,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SwoloChip(
                        text = "Incoming",
                        selected = state.connectionDirection == "incoming",
                        onClick = { viewModel.setConnectionDirection("incoming") },
                    )
                    SwoloChip(
                        text = "Outgoing",
                        selected = state.connectionDirection == "outgoing",
                        onClick = { viewModel.setConnectionDirection("outgoing") },
                    )
                }
            }
        }
        if (state.connectionRequests.isEmpty()) {
            item {
                Text(
                    text = "No connection requests.",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextSecondary,
                )
            }
        }
        if (state.followRequests.isNotEmpty()) {
            item { SwoloSectionHeader("Follow requests") }
            items(state.followRequests, key = { "follow-${it.id}" }) { request ->
                SwoloCard {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        SwoloAvatar(initials = request.requester?.displayName ?: "S", size = 40.dp)
                        Spacer(Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = request.requester?.displayName ?: "Member",
                                style = MaterialTheme.typography.titleLarge,
                                color = SwoloColors.TextPrimary,
                            )
                            request.requester?.let {
                                Text(
                                    text = "@${it.username}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = SwoloColors.TextSecondary,
                                )
                            }
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        SwoloChip(
                            text = "Accept",
                            selected = true,
                            onClick = { viewModel.respondFollowRequest(request.id, true) },
                        )
                        SwoloChip(
                            text = "Decline",
                            selected = false,
                            onClick = { viewModel.respondFollowRequest(request.id, false) },
                        )
                    }
                }
            }
        }
        items(state.connectionRequests, key = { it.id }) { request ->
            SwoloCard {
                Text(
                    text = request.profile?.displayName ?: "Member",
                    style = MaterialTheme.typography.titleLarge,
                    color = SwoloColors.TextPrimary,
                )
                request.profile?.let {
                    Text(
                        text = "@${it.username}",
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextSecondary,
                    )
                }
                if (!request.message.isNullOrBlank()) {
                    Text(
                        text = request.message,
                        style = MaterialTheme.typography.bodyMedium,
                        color = SwoloColors.TextPrimary,
                    )
                }
                StatusPill("Status: ${request.status}")
                if (request.status == "pending" && state.connectionDirection == "incoming") {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        SwoloChip(
                            text = "Accept",
                            selected = true,
                            onClick = { viewModel.respondConnectionRequest(request.id, true) },
                        )
                        SwoloChip(
                            text = "Decline",
                            selected = false,
                            onClick = { viewModel.respondConnectionRequest(request.id, false) },
                        )
                    }
                }
            }
        }
        item { SwoloSectionHeader("Your connections") }
        if (state.connections.isEmpty()) {
            item {
                Text(
                    text = "No connections yet.",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextSecondary,
                )
            }
        }
        items(
            state.connections,
            key = { it.profile?.userId ?: it.connectedAt ?: "connection" },
        ) { connection ->
            val profile = connection.profile ?: return@items
            SwoloCard {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SwoloAvatar(initials = profile.displayName, size = 40.dp)
                    Spacer(Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = profile.displayName,
                            style = MaterialTheme.typography.titleLarge,
                            color = SwoloColors.TextPrimary,
                        )
                        Text(
                            text = "@${profile.username}",
                            style = MaterialTheme.typography.bodySmall,
                            color = SwoloColors.TextSecondary,
                        )
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SwoloChip(
                        text = "Shared context",
                        selected = false,
                        onClick = {
                            viewModel.openSharedContext(profile.userId, profile.displayName)
                        },
                    )
                    SwoloChip(
                        text = "Remove",
                        selected = false,
                        onClick = { viewModel.removeConnection(profile.userId) },
                    )
                }
            }
        }
        item {
            SwoloSecondaryButton(
                text = "Refresh connections",
                onClick = viewModel::loadConnections,
            )
        }
    }
}

@Composable
private fun InvitationsTab(state: DiscoverUiState, viewModel: DiscoverViewModel) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = SwoloSpacing.Screen,
            end = SwoloSpacing.Screen,
            top = 8.dp,
            bottom = SwoloSpacing.BottomBarInset,
        ),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                SwoloChip(
                    text = "Incoming",
                    selected = state.invitationDirection == "incoming",
                    onClick = { viewModel.setInvitationDirection("incoming") },
                )
                SwoloChip(
                    text = "Outgoing",
                    selected = state.invitationDirection == "outgoing",
                    onClick = { viewModel.setInvitationDirection("outgoing") },
                )
                SwoloChip(
                    text = "Refresh",
                    selected = false,
                    onClick = viewModel::loadInvitations,
                )
            }
        }
        if (state.invitations.isEmpty()) {
            item {
                SwoloEmpty(
                    title = "No invitations",
                    message = "Invitations you send or receive appear here.",
                )
            }
        }
        items(state.invitations, key = { it.id }) { invitation ->
            SwoloCard {
                val counterpart = invitation.profile ?: invitation.sender ?: invitation.recipient
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SwoloAvatar(initials = counterpart?.displayName ?: "S", size = 40.dp)
                    Spacer(Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = counterpart?.displayName ?: "Member",
                            style = MaterialTheme.typography.titleLarge,
                            color = SwoloColors.TextPrimary,
                        )
                        Text(
                            text = "${invitation.activity.name} · ${invitation.startsAt}",
                            style = MaterialTheme.typography.bodySmall,
                            color = SwoloColors.TextSecondary,
                        )
                    }
                }
                invitation.note?.let {
                    Text(
                        text = it,
                        style = MaterialTheme.typography.bodyMedium,
                        color = SwoloColors.TextPrimary,
                    )
                }
                StatusPill("Status: ${invitation.status}")
                if (invitation.status == "pending") {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (state.invitationDirection == "incoming") {
                            SwoloChip(
                                text = "Accept",
                                selected = true,
                                onClick = { viewModel.respondInvitation(invitation.id, true) },
                            )
                            SwoloChip(
                                text = "Decline",
                                selected = false,
                                onClick = { viewModel.respondInvitation(invitation.id, false) },
                            )
                        } else {
                            SwoloChip(
                                text = "Withdraw",
                                selected = false,
                                onClick = { viewModel.withdrawInvitation(invitation.id) },
                            )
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
            .padding(horizontal = SwoloSpacing.Screen)
            .padding(top = 8.dp, bottom = SwoloSpacing.BottomBarInset),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        SwoloCard {
            SwoloSectionHeader("Discoverability")
            ToggleRow(
                label = "Appear in discovery",
                detail = "When off, your profile is hidden from search and matching. " +
                    "Existing connections remain.",
                checked = state.privacy.discoverable,
                onCheckedChange = viewModel::setDiscoverable,
            )
            ToggleRow(
                label = "Hide me from matching",
                detail = "When on, you are not ranked in anyone's recommendations. " +
                    "Connections can still invite you.",
                checked = state.privacy.matchingOptOut,
                onCheckedChange = viewModel::setMatchingOptOut,
            )
        }

        SwoloCard {
            SwoloSectionHeader("Home area")
            Text(
                text = "Only a town and a coarsened point are stored. Other people see a " +
                    "distance band, never your coordinates.",
                style = MaterialTheme.typography.bodySmall,
                color = SwoloColors.TextSecondary,
            )
            SwoloField(
                value = state.city,
                onValueChange = viewModel::setCity,
                label = "Town or city",
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SwoloChip(text = "Save area", selected = true, onClick = viewModel::saveCity)
                SwoloChip(text = "Remove", selected = false, onClick = viewModel::clearCity)
            }
            if (state.location.hasCoordinates) {
                Text(
                    text = "Saved with coordinates (accuracy " +
                        "${state.location.accuracyMetres ?: 2000} m).",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextTertiary,
                )
            }
        }

        SwoloCard {
            SwoloSectionHeader("Weekly availability")
            Text(
                text = "Set the windows when you are usually free. Times use your device time " +
                    "zone and are converted on the server for each date and DST change.",
                style = MaterialTheme.typography.bodySmall,
                color = SwoloColors.TextSecondary,
            )
            state.availability.forEachIndexed { index, window ->
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 4.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        SwoloChip(
                            text = window.weekday.replaceFirstChar { it.uppercase() },
                            selected = false,
                            onClick = {
                                val position = WEEKDAYS.indexOf(window.weekday).coerceAtLeast(0)
                                val next = WEEKDAYS[(position + 1) % WEEKDAYS.size]
                                viewModel.updateAvailability(index, window.copy(weekday = next))
                            },
                        )
                        SwoloChip(
                            text = "Remove",
                            selected = false,
                            onClick = { viewModel.removeAvailability(index) },
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        SwoloField(
                            value = window.startLocalTime,
                            onValueChange = {
                                viewModel.updateAvailability(
                                    index,
                                    window.copy(startLocalTime = it),
                                )
                            },
                            label = "From",
                            modifier = Modifier.weight(1f),
                        )
                        SwoloField(
                            value = window.endLocalTime,
                            onValueChange = {
                                viewModel.updateAvailability(
                                    index,
                                    window.copy(endLocalTime = it),
                                )
                            },
                            label = "To",
                            modifier = Modifier.weight(1f),
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        SwoloChip(
                            text = if (window.kind == "override") "Make recurring" else "Make one-off",
                            selected = window.kind == "override",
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
                        )
                        if (window.kind == "override") {
                            SwoloField(
                                value = window.validFrom.orEmpty(),
                                onValueChange = {
                                    viewModel.updateAvailability(
                                        index,
                                        window.copy(validFrom = it.ifBlank { null }),
                                    )
                                },
                                label = "From date (YYYY-MM-DD)",
                                modifier = Modifier.weight(1f),
                            )
                            SwoloField(
                                value = window.validTo.orEmpty(),
                                onValueChange = {
                                    viewModel.updateAvailability(
                                        index,
                                        window.copy(validTo = it.ifBlank { null }),
                                    )
                                },
                                label = "To date (YYYY-MM-DD)",
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SwoloChip(text = "Add window", selected = false, onClick = viewModel::addAvailability)
            }
            SwoloPrimaryButton(text = "Save availability", onClick = viewModel::saveAvailability)
        }

        SwoloCard {
            SwoloSectionHeader("Routine learning")
            Text(
                text = "Optional. Derived only from check-ins and events you created or " +
                    "attended. Minimum ${state.routine.sampleThreshold} samples. No background GPS.",
                style = MaterialTheme.typography.bodySmall,
                color = SwoloColors.TextSecondary,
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
                onCheckedChange = {
                    viewModel.setRoutineVisibility(if (it) "connections" else "nobody")
                },
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SwoloChip(
                    text = "Reset derived routine",
                    selected = false,
                    onClick = viewModel::resetRoutine,
                )
            }
            state.routine.data.forEach { signal ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = "${signal.kind.replace('_', ' ')}: ${signal.value} " +
                            "(${signal.sampleSize} samples)",
                        modifier = Modifier.weight(1f),
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextSecondary,
                    )
                    SwoloChip(
                        text = "Remove",
                        selected = false,
                        onClick = { viewModel.removeSignal(signal.id) },
                    )
                }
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
            Text(
                text = label,
                style = MaterialTheme.typography.titleMedium,
                color = SwoloColors.TextPrimary,
            )
            Text(
                text = detail,
                style = MaterialTheme.typography.bodySmall,
                color = SwoloColors.TextSecondary,
            )
        }
        Spacer(Modifier.width(8.dp))
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = SwoloColors.TextInverse,
                checkedTrackColor = SwoloColors.Accent,
                checkedBorderColor = SwoloColors.Accent,
                uncheckedThumbColor = SwoloColors.TextSecondary,
                uncheckedTrackColor = SwoloColors.InkRaised,
                uncheckedBorderColor = SwoloColors.Hairline,
            ),
        )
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
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = SwoloColors.InkElevated,
        titleContentColor = SwoloColors.TextPrimary,
        textContentColor = SwoloColors.TextSecondary,
        title = {
            Text(
                text = "Invite ${target.displayName}",
                style = MaterialTheme.typography.headlineSmall,
            )
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "Activity: ${activityName ?: "choose one in the tab behind"}. " +
                        "The invitation expires at the start time.",
                    style = MaterialTheme.typography.bodySmall,
                )
                SwoloField(
                    value = startsAt,
                    onValueChange = onStartsAt,
                    label = "Start time (UTC ISO-8601)",
                )
                SwoloField(
                    value = note,
                    onValueChange = { note = it },
                    label = "Note (optional)",
                    singleLine = false,
                    minLines = 2,
                )
            }
        },
        confirmButton = {
            TextButton(onClick = { onSend(note) }) { Text("Send") }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        },
    )
}

@Composable
private fun SearchTab(state: DiscoverUiState, viewModel: DiscoverViewModel) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = SwoloSpacing.Screen)
            .padding(top = 8.dp, bottom = SwoloSpacing.BottomBarInset),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(
            text = "Search every public part of SWOLO. Results respect blocks, privacy, " +
                "age rules and your location settings.",
            style = MaterialTheme.typography.bodySmall,
            color = SwoloColors.TextSecondary,
        )
        SwoloField(
            value = state.searchQuery,
            onValueChange = viewModel::setSearchQuery,
            label = "People, clubs, events, venues, posts…",
        )
        SwoloPrimaryButton(text = "Search", onClick = viewModel::runSearch)
        SwoloField(
            value = state.searchCity,
            onValueChange = viewModel::setSearchCity,
            label = "Filter by city (optional)",
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            SEARCH_TYPES.forEach { type ->
                SwoloChip(
                    text = type.replaceFirstChar { it.uppercase() },
                    selected = state.searchType == type,
                    onClick = { viewModel.setSearchType(type) },
                )
            }
        }
        SwoloSectionHeader("Availability")
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            SEARCH_AVAILABILITY.forEach { (value, label) ->
                SwoloChip(
                    text = label,
                    selected = state.searchAvailability == value,
                    onClick = { viewModel.setSearchAvailability(value) },
                )
            }
        }
        SwoloSectionHeader("Sort")
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            SEARCH_SORTS.forEach { value ->
                SwoloChip(
                    text = value.replaceFirstChar { it.uppercase() },
                    selected = state.searchSort == value,
                    onClick = { viewModel.setSearchSort(value) },
                )
            }
        }
        if (state.activityResults.isNotEmpty()) {
            SwoloSectionHeader("Matching activities")
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                state.activityResults.take(12).forEach { activity ->
                    SwoloChip(
                        text = activity.name,
                        selected = state.searchActivityId == activity.id,
                        onClick = {
                            viewModel.setSearchActivity(
                                if (state.searchActivityId == activity.id) null else activity.id,
                            )
                        },
                    )
                }
            }
        }
        if (state.searchQuery.isNotBlank() && state.searchResults.isEmpty() && !state.loading) {
            SwoloEmpty(
                title = "No results",
                message = "Try a different word or filter.",
            )
        }
        state.searchResults.forEach { item ->
            SwoloCard {
                Text(
                    text = "${item.type.replaceFirstChar { it.uppercase() }} · ${item.title}",
                    style = MaterialTheme.typography.headlineSmall,
                    color = SwoloColors.TextPrimary,
                )
                item.subtitle?.takeIf { it.isNotBlank() }?.let {
                    Text(
                        text = it,
                        style = MaterialTheme.typography.bodyMedium,
                        color = SwoloColors.TextPrimary,
                    )
                }
                val place = listOfNotNull(item.city, item.countryCode).joinToString(", ")
                if (place.isNotBlank()) {
                    Text(
                        text = place,
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextSecondary,
                    )
                }
                item.distanceKm?.let {
                    Text(
                        text = "${String.format("%.1f", it)} km away",
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextSecondary,
                    )
                }
                item.startsAt?.let {
                    Text(
                        text = "Starts ${SwoloFormatting.dateTime(it)}",
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextSecondary,
                    )
                }
                Text(
                    text = item.deepLink,
                    style = MaterialTheme.typography.labelSmall,
                    color = SwoloColors.TextTertiary,
                )
                item.profile?.let { profile ->
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        SwoloChip(
                            text = "Invite",
                            selected = false,
                            onClick = { viewModel.beginInvite(profile) },
                        )
                        SwoloChip(
                            text = "Block",
                            selected = false,
                            onClick = { viewModel.block(profile.userId) },
                        )
                    }
                }
            }
        }
        SwoloSecondaryButton(text = "Refresh search", onClick = viewModel::runSearch)
    }
}
