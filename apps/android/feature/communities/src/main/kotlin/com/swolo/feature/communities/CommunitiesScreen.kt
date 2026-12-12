package com.swolo.feature.communities

import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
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
import com.swolo.core.ui.components.SwoloSecondaryButton
import com.swolo.core.ui.components.SwoloStat
import com.swolo.core.ui.theme.SwoloColors
import com.swolo.core.ui.theme.SwoloRadius
import com.swolo.core.ui.theme.SwoloSpacing
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CommunitiesScreen(viewModel: CommunitiesViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsState()
    var showCreateClub by remember { mutableStateOf(false) }
    var showCreateCrew by remember { mutableStateOf(false) }
    var showEditCrew by remember { mutableStateOf(false) }
    var showCreatePost by remember { mutableStateOf(false) }
    var showCreateChannel by remember { mutableStateOf(false) }
    var showInvite by remember { mutableStateOf(false) }
    var showEditClub by remember { mutableStateOf(false) }
    var showPermissions by remember { mutableStateOf(false) }
    var buddyTarget by remember { mutableStateOf<ClubMemberDto?>(null) }

    SwoloBackground {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            item {
                Column(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
                    SwoloHeader(title = "Communities", eyebrow = "Clubs and crews")
                    Spacer(Modifier.height(8.dp))
                    Text(
                        "Clubs, crews and the people who train together.",
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextSecondary,
                    )
                    Spacer(Modifier.height(10.dp))
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        FilterChip(
                            selected = state.section == CommunitySection.CLUBS,
                            onClick = { viewModel.setSection(CommunitySection.CLUBS) },
                            label = { Text("Clubs") },
                        )
                        FilterChip(
                            selected = state.section == CommunitySection.CREWS,
                            onClick = { viewModel.setSection(CommunitySection.CREWS) },
                            label = { Text("Crews") },
                        )
                        FilterChip(
                            selected = state.section == CommunitySection.INVITES,
                            onClick = { viewModel.setSection(CommunitySection.INVITES) },
                            label = {
                                Text(
                                    "Invitations" +
                                        if (state.invitations.size + state.crewInvitations.size > 0) {
                                            " (${state.invitations.size + state.crewInvitations.size})"
                                        } else {
                                            ""
                                        },
                                )
                            },
                        )
                    }
                }
            }

            state.error?.let { message ->
                item {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = SwoloSpacing.Screen),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        SwoloNotice(
                            text = message,
                            isError = true,
                            modifier = Modifier.weight(1f),
                        )
                        TextButton(onClick = viewModel::clearMessage) { Text("Dismiss") }
                    }
                }
            }
            state.notice?.let { message ->
                item {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = SwoloSpacing.Screen),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        SwoloNotice(text = message, modifier = Modifier.weight(1f))
                        TextButton(onClick = viewModel::clearMessage) { Text("Dismiss") }
                    }
                }
            }

            when (state.section) {
                CommunitySection.CLUBS -> {
                    item {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = SwoloSpacing.Screen),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            SwoloField(
                                value = state.query,
                                onValueChange = viewModel::setQuery,
                                label = "Search clubs",
                                modifier = Modifier.weight(1f),
                            )
                            Button(onClick = { viewModel.loadClubs() }) { Text("Search") }
                        }
                    }
                    item {
                        Row(
                            modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            FilterChip(
                                selected = state.scope == "discover",
                                onClick = { viewModel.setScope("discover") },
                                label = { Text("Discover") },
                            )
                            FilterChip(
                                selected = state.scope == "mine",
                                onClick = { viewModel.setScope("mine") },
                                label = { Text("My clubs") },
                            )
                            OutlinedButton(onClick = { showCreateClub = true }) { Text("Create") }
                        }
                    }
                    if (state.loading && state.clubs.isEmpty()) {
                        item { CenteredProgress() }
                    } else if (state.clubs.isEmpty()) {
                        item {
                            SwoloEmpty(
                                title = "No clubs found",
                                message = "Try another search, or create a club.",
                                modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
                            )
                        }
                    }
                    items(state.clubs, key = { it.id }) { club ->
                        ClubCard(club, onOpen = { viewModel.openClub(club.id) })
                    }
                    if (state.clubsHasMore) {
                        item {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(16.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                OutlinedButton(onClick = { viewModel.loadClubs(true) }) {
                                    Text("Load more")
                                }
                            }
                        }
                    }
                }

                CommunitySection.CREWS -> {
                    item {
                        Row(
                            modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            FilterChip(
                                selected = state.scope == "discover",
                                onClick = { viewModel.setScope("discover") },
                                label = { Text("Discover") },
                            )
                            FilterChip(
                                selected = state.scope == "mine",
                                onClick = { viewModel.setScope("mine") },
                                label = { Text("My crews") },
                            )
                            OutlinedButton(onClick = { showCreateCrew = true }) { Text("Create") }
                        }
                    }
                    if (state.crews.isEmpty()) {
                        item {
                            SwoloEmpty(
                                title = "No crews yet",
                                message = "Crews are small groups from your clubs. Create one to train together.",
                                modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
                            )
                        }
                    }
                    items(state.crews, key = { it.id }) { crew ->
                        CrewCard(crew, onOpen = { viewModel.openCrew(crew.id) })
                    }
                }

                CommunitySection.INVITES -> {
                    item {
                        SectionTitle(
                            "Club invitations",
                            Modifier.padding(horizontal = SwoloSpacing.Screen),
                        )
                    }
                    if (state.invitations.isEmpty()) {
                        item {
                            SwoloEmpty(
                                title = "No club invitations",
                                message = "Invitations to clubs appear here.",
                                modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
                            )
                        }
                    }
                    items(state.invitations, key = { it.id }) { invitation ->
                        InvitationRow(
                            title = invitation.clubName.ifBlank { "Club" },
                            subtitle = invitation.inviter?.displayName?.let { "Invited by $it" }
                                ?: "Club invitation",
                            busy = state.busyAction != null,
                            onAccept = { viewModel.respondInvitation(invitation.id, true) },
                            onDecline = { viewModel.respondInvitation(invitation.id, false) },
                        )
                    }
                    item {
                        SectionTitle(
                            "Crew invitations",
                            Modifier.padding(horizontal = SwoloSpacing.Screen),
                        )
                    }
                    if (state.crewInvitations.isEmpty()) {
                        item {
                            SwoloEmpty(
                                title = "No crew invitations",
                                message = "Invitations to crews appear here.",
                                modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
                            )
                        }
                    }
                    items(state.crewInvitations, key = { it.id }) { invitation ->
                        InvitationRow(
                            title = invitation.crewName.ifBlank { "Crew" },
                            subtitle = invitation.inviter?.displayName?.let { "Invited by $it" }
                                ?: "Crew invitation",
                            busy = state.busyAction != null,
                            onAccept = { viewModel.respondCrewInvitation(invitation.id, true) },
                            onDecline = { viewModel.respondCrewInvitation(invitation.id, false) },
                        )
                    }
                }
            }
            item { Spacer(Modifier.height(SwoloSpacing.BottomBarInset)) }
        }
    }

    state.selectedClub?.let { club ->
        ClubDetailSheet(
            club = club,
            state = state,
            onDismiss = viewModel::closeClub,
            onTab = viewModel::setClubTab,
            onJoin = { viewModel.joinClub(club.id) },
            onLeave = { viewModel.leaveClub(club.id) },
            onCreatePost = { showCreatePost = true },
            onOpenPost = viewModel::openPost,
            onReact = { post, reacted -> viewModel.react(post.id, "like", reacted) },
            onOpenChannel = viewModel::openChannel,
            onCreateChannel = { showCreateChannel = true },
            onInvite = { showInvite = true },
            onEdit = { showEditClub = true },
            onArchive = { viewModel.archiveClub(club.id) },
            onPermissions = { showPermissions = true },
            onMemberAction = { member, action -> viewModel.memberAction(club.id, member.user?.userId.orEmpty(), action) },
            onSetRole = { member, role -> viewModel.setRole(club.id, member.user?.userId.orEmpty(), role) },
            onBuddy = { member -> buddyTarget = member },
            busy = state.busyAction != null,
        )
    }

    state.selectedCrew?.let { crew ->
        CrewDetailSheet(
            crew = crew,
            state = state,
            onDismiss = viewModel::closeCrew,
            onJoin = { viewModel.joinCrew(crew.id) },
            onLeave = { viewModel.leaveCrew(crew.id) },
            onAction = { member, action -> viewModel.crewMemberAction(crew.id, member.user?.userId.orEmpty(), action) },
            onInvite = { userId -> viewModel.inviteCrew(crew.id, userId) },
            onSaveAvailability = { windows -> viewModel.saveAvailability(crew.id, windows) },
            onOpenChannel = viewModel::openChannel,
            onEdit = { showEditCrew = true },
            busy = state.busyAction != null,
        )
    }

    state.selectedPost?.let { post ->
        CommentsSheet(
            post = post,
            comments = state.comments,
            onDismiss = viewModel::closePost,
            onComment = { body -> viewModel.addComment(post.id, body) },
            busy = state.busyAction != null,
        )
    }

    state.selectedChannel?.let { channel ->
        ChannelSheet(
            channel = channel,
            messages = state.messages,
            canPost = channel.kind != "announcements" ||
                state.selectedClub?.viewerRole in listOf("owner", "administrator", "organiser", "head_coach"),
            onDismiss = viewModel::closeChannel,
            onSend = { body -> viewModel.sendMessage(channel.id, body) },
            busy = state.busyAction != null,
        )
    }

    if (showCreateClub) {
        ClubCreateDialog(
            activities = state.taxonomy,
            onDismiss = { showCreateClub = false },
            onCreate = { draft ->
                viewModel.createClub(draft) { showCreateClub = false }
            },
        )
    }
    if (showCreateCrew) {
        CrewCreateDialog(
            activities = state.taxonomy,
            onDismiss = { showCreateCrew = false },
            onCreate = { draft ->
                viewModel.createCrew(draft) { showCreateCrew = false }
            },
        )
    }
    val crew = state.selectedCrew
    if (showEditCrew && crew != null) {
        CrewEditDialog(
            crew = crew,
            activities = state.taxonomy,
            onDismiss = { showEditCrew = false },
            onSave = { body ->
                viewModel.updateCrew(crew.id, body)
                showEditCrew = false
            },
        )
    }
    val club = state.selectedClub
    if (showCreatePost && club != null) {
        PostCreateDialog(
            onDismiss = { showCreatePost = false },
            onSubmit = { body, announcement, mediaId ->
                viewModel.createPost(club.id, body, announcement, mediaId)
                showCreatePost = false
            },
        )
    }
    if (showCreateChannel && club != null) {
        ChannelCreateDialog(
            activities = state.taxonomy,
            onDismiss = { showCreateChannel = false },
            onCreate = { body ->
                viewModel.createChannel(club.id, body)
                showCreateChannel = false
            },
        )
    }
    if (showInvite && club != null) {
        InviteDialog(
            title = "Invite to club",
            onDismiss = { showInvite = false },
            onSubmit = { userId ->
                viewModel.invite(club.id, userId, "member")
                showInvite = false
            },
        )
    }
    if (showEditClub && club != null) {
        ClubEditDialog(
            club = club,
            activities = state.taxonomy,
            onDismiss = { showEditClub = false },
            onSave = { body ->
                viewModel.updateClub(club.id, body)
                showEditClub = false
            },
        )
    }
    if (showPermissions && club != null) {
        PermissionsDialog(
            rows = state.permissions,
            onDismiss = { showPermissions = false },
            onSave = { rows ->
                viewModel.savePermissions(club.id, rows)
                showPermissions = false
            },
        )
    }
    buddyTarget?.let { member ->
        val club = state.selectedClub
        if (club != null) {
            BuddyDialog(
                member = member,
                candidates = state.members.filter {
                    it.user?.userId != member.user?.userId &&
                        it.role in listOf("owner", "administrator", "ambassador", "organiser")
                },
                onDismiss = { buddyTarget = null },
                onAssign = { buddyId ->
                    viewModel.setBuddy(club.id, member.user?.userId.orEmpty(), buddyId)
                    buddyTarget = null
                },
            )
        }
    }
}

@Composable
private fun ClubCard(club: ClubDto, onOpen: () -> Unit) {
    SwoloCard(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    club.name,
                    style = MaterialTheme.typography.headlineSmall,
                    color = SwoloColors.TextPrimary,
                )
                Text(
                    buildString {
                        append(club.privacyMode.replace('_', ' '))
                        if (club.memberCount > 0) append(" · ${club.memberCount} members")
                        club.operatingCity?.let { append(" · $it") }
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextSecondary,
                )
            }
            if (club.viewerMembership == "active") {
                SwoloChip(text = "Member", selected = true, onClick = {})
            }
        }
        club.description?.takeIf { it.isNotBlank() }?.let {
            Text(
                it,
                style = MaterialTheme.typography.bodySmall,
                color = SwoloColors.TextSecondary,
            )
        }
        if (club.beginnerFriendly || club.allAbilitiesWelcome) {
            Text(
                listOfNotNull(
                    "Beginner friendly".takeIf { club.beginnerFriendly },
                    "All abilities welcome".takeIf { club.allAbilitiesWelcome },
                ).joinToString(" · "),
                style = MaterialTheme.typography.labelSmall,
                color = SwoloColors.Accent,
            )
        }
        if (club.activities.isNotEmpty()) {
            Text(
                club.activities.take(4).joinToString(", ") { it.name },
                style = MaterialTheme.typography.labelMedium,
                color = SwoloColors.TextTertiary,
            )
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.End,
        ) {
            SwoloChip(text = "Open club", selected = false, onClick = onOpen)
        }
    }
}

@Composable
private fun CrewCard(crew: CrewDto, onOpen: () -> Unit) {
    SwoloCard(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
        Text(
            crew.name,
            style = MaterialTheme.typography.headlineSmall,
            color = SwoloColors.TextPrimary,
        )
        Text(
            "${crew.activityName.ifBlank { "Activity" }} · ${crew.joinPolicy.replace('_', ' ')}",
            style = MaterialTheme.typography.bodySmall,
            color = SwoloColors.TextSecondary,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(24.dp)) {
            SwoloStat(value = crew.memberCount.toString(), label = "Members")
            SwoloStat(value = crew.eventCount.toString(), label = "Sessions")
        }
        crew.description?.takeIf { it.isNotBlank() }?.let {
            Text(
                it,
                style = MaterialTheme.typography.bodySmall,
                color = SwoloColors.TextSecondary,
            )
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.End,
        ) {
            SwoloChip(text = "Open crew", selected = false, onClick = onOpen)
        }
    }
}

@Composable
private fun InvitationRow(
    title: String,
    subtitle: String,
    busy: Boolean,
    onAccept: () -> Unit,
    onDecline: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = SwoloSpacing.Screen)
            .clip(RoundedCornerShape(SwoloRadius.Card))
            .background(SwoloColors.InkElevated)
            .border(1.dp, SwoloColors.Hairline, RoundedCornerShape(SwoloRadius.Card))
            .padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                title,
                style = MaterialTheme.typography.headlineSmall,
                color = SwoloColors.TextPrimary,
            )
            Text(
                subtitle,
                style = MaterialTheme.typography.bodySmall,
                color = SwoloColors.TextSecondary,
            )
        }
        Button(onClick = onAccept, enabled = !busy) { Text("Accept") }
        TextButton(onClick = onDecline, enabled = !busy) {
            Text("Decline", color = SwoloColors.TextTertiary)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ClubDetailSheet(
    club: ClubDto,
    state: CommunitiesUiState,
    onDismiss: () -> Unit,
    onTab: (Int) -> Unit,
    onJoin: () -> Unit,
    onLeave: () -> Unit,
    onCreatePost: () -> Unit,
    onOpenPost: (ClubPostDto) -> Unit,
    onReact: (ClubPostDto, Boolean) -> Unit,
    onOpenChannel: (ChannelDto) -> Unit,
    onCreateChannel: () -> Unit,
    onInvite: () -> Unit,
    onEdit: () -> Unit,
    onArchive: () -> Unit,
    onPermissions: () -> Unit,
    onMemberAction: (ClubMemberDto, String) -> Unit,
    onSetRole: (ClubMemberDto, String) -> Unit,
    onBuddy: (ClubMemberDto) -> Unit,
    busy: Boolean,
) {
    val canManageMembers = club.viewerPermissions.contains("club.members.manage")
    val canCreateChannel = club.viewerPermissions.contains("club.channels.create")
    val canManageClub = club.viewerPermissions.contains("club.manage")
    val canManageRoles = club.viewerPermissions.contains("club.roles.manage")
    val canPublish = club.viewerPermissions.contains("club.content.publish")
    var confirmArchive by remember { mutableStateOf(false) }
    if (confirmArchive) {
        AlertDialog(
            onDismissRequest = { confirmArchive = false },
            title = { Text("Archive this club?") },
            text = { Text("Members lose access immediately. The club and its history are retained but hidden.") },
            confirmButton = {
                TextButton(
                    onClick = {
                        confirmArchive = false
                        onArchive()
                    },
                ) { Text("Archive") }
            },
            dismissButton = {
                TextButton(onClick = { confirmArchive = false }) { Text("Cancel") }
            },
        )
    }
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = SwoloColors.Ink,
        contentColor = SwoloColors.TextPrimary,
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(horizontal = 20.dp)) {
                Text(
                    club.name,
                    style = MaterialTheme.typography.displaySmall,
                    color = SwoloColors.TextPrimary,
                )
                Text(
                    "${club.privacyMode.replace('_', ' ')} · ${club.memberCount} members" +
                        (club.viewerRole?.let { " · your role: ${it.replace('_', ' ')}" } ?: ""),
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextSecondary,
                )
                club.description?.let {
                    Text(
                        it,
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextSecondary,
                    )
                }
                if (club.beginnerFriendly || club.allAbilitiesWelcome) {
                    Text(
                        listOfNotNull(
                            "Beginner friendly".takeIf { club.beginnerFriendly },
                            "All abilities welcome".takeIf { club.allAbilitiesWelcome },
                        ).joinToString(" · "),
                        style = MaterialTheme.typography.labelSmall,
                    )
                }
                Row(
                    modifier = Modifier
                        .horizontalScroll(rememberScrollState())
                        .padding(vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    when (club.viewerMembership) {
                        "active" -> OutlinedButton(onClick = onLeave, enabled = !busy) {
                            Text("Leave club")
                        }
                        "requested" -> AssistChip(onClick = {}, label = { Text("Request pending") })
                        "banned" -> AssistChip(onClick = {}, label = { Text("Banned") })
                        "suspended" -> AssistChip(onClick = {}, label = { Text("Suspended") })
                        else -> Button(onClick = onJoin, enabled = !busy) { Text("Join club") }
                    }
                    if (club.viewerMembership == "active" && canManageMembers) {
                        OutlinedButton(onClick = onInvite, enabled = !busy) { Text("Invite") }
                    }
                    if (canCreateChannel) {
                        OutlinedButton(onClick = onCreateChannel, enabled = !busy) {
                            Text("New channel")
                        }
                    }
                    if (canManageClub) {
                        OutlinedButton(onClick = onEdit) { Text("Edit") }
                        OutlinedButton(onClick = { confirmArchive = true }, enabled = !busy) {
                            Text("Archive")
                        }
                    }
                    if (canManageRoles) {
                        OutlinedButton(onClick = onPermissions) { Text("Permissions") }
                    }
                }
            }
            SwoloPillTabs(
                items = listOf("Feed", "Members", "Channels", "About", "Milestones"),
                selectedIndex = state.clubTab,
                onSelect = onTab,
                modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp),
            )
            LazyColumn(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(520.dp)
                    .padding(horizontal = 20.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                when (state.clubTab) {
                    0 -> {
                        if (canPublish) {
                            item {
                                Button(onClick = onCreatePost, enabled = !busy) { Text("New post") }
                            }
                        }
                        if (state.posts.isEmpty()) item { SwoloEmpty(title = "No posts yet", message = "Start the conversation with the first post.") }
                        items(state.posts, key = { it.id }) { post ->
                            PostCard(
                                post = post,
                                onOpen = { onOpenPost(post) },
                                onReact = { onReact(post, post.viewerReacted) },
                            )
                        }
                    }
                    1 -> {
                        if (state.memberRequests.isNotEmpty()) {
                            item { SectionTitle("Requests") }
                            items(state.memberRequests, key = { "request-${it.user?.userId}" }) { member ->
                                MemberRow(
                                    member = member,
                                    canManage = canManageMembers,
                                    canTransferOwnership = state.selectedClub?.viewerRole == "owner",
                                    requestMode = true,
                                    busy = busy,
                                    onAction = { action -> onMemberAction(member, action) },
                                    onRole = { role -> onSetRole(member, role) },
                                    onBuddy = { onBuddy(member) },
                                )
                            }
                        }
                        item { SectionTitle("Members") }
                        if (state.members.isEmpty()) item { SwoloEmpty(title = "Members are private", message = "Only members of this club can see the list.") }
                        items(state.members, key = { it.user?.userId ?: it.hashCode().toString() }) { member ->
                            MemberRow(
                                member = member,
                                canManage = canManageMembers && member.role != "owner",
                                canTransferOwnership = state.selectedClub?.viewerRole == "owner",
                                requestMode = false,
                                busy = busy,
                                onAction = { action -> onMemberAction(member, action) },
                                onRole = { role -> onSetRole(member, role) },
                                onBuddy = { onBuddy(member) },
                            )
                        }
                    }
                    2 -> {
                        if (state.channels.isEmpty()) item { SwoloEmpty(title = "No channels yet", message = "A channel appears when the club creates one.") }
                        items(state.channels, key = { it.id }) { channel ->
                            SwoloCard {
                                Text("# ${channel.name}", fontWeight = FontWeight.SemiBold)
                                Text(
                                    "${channel.kind.replace('_', ' ')} · ${channel.visibility.replace('_', ' ')}",
                                    style = MaterialTheme.typography.bodySmall,
                                )
                                channel.description?.let {
                                    Text(it, style = MaterialTheme.typography.bodySmall)
                                }
                                TextButton(onClick = { onOpenChannel(channel) }) { Text("Open") }
                            }
                        }
                    }
                    3 -> {
                        item {
                            InfoLine("Privacy", club.privacyMode.replace('_', ' '))
                            club.operatingArea?.let { InfoLine("Area", it) }
                            club.operatingCity?.let { InfoLine("City", it) }
                            club.contactEmail?.let { InfoLine("Contact", it) }
                            club.websiteUrl?.let { InfoLine("Website", it) }
                            club.organiser?.let { InfoLine("Organiser", it.displayName) }
                            club.rules?.body?.takeIf { it.isNotBlank() }?.let {
                                SectionTitle("Club rules")
                                Text(it)
                            }
                            club.welcomeMessage?.takeIf { it.isNotBlank() }?.let {
                                SectionTitle("Welcome")
                                Text(it)
                            }
                            if (club.venues.isNotEmpty()) {
                                SectionTitle("Venues")
                                Text(club.venues.joinToString(", ") { it.name })
                            }
                            if (club.trainers.isNotEmpty()) {
                                SectionTitle("Trainers")
                                Text(club.trainers.joinToString(", ") { it.displayName })
                            }
                            if (club.viewerPermissions.isNotEmpty()) {
                                SectionTitle("Your permissions")
                                Text(club.viewerPermissions.joinToString(", "))
                            }
                        }
                    }
                    else -> {
                        if (state.milestones.isEmpty()) {
                            item { SwoloEmpty(title = "No milestones yet", message = "Milestones appear as the club grows.") }
                        }
                        items(state.milestones, key = { it.id }) { milestone ->
                            SwoloCard {
                                Text(
                                    milestone.title ?: milestone.kind.replace('_', ' '),
                                    fontWeight = FontWeight.SemiBold,
                                )
                                milestone.description?.let {
                                    Text(it, style = MaterialTheme.typography.bodySmall)
                                }
                                milestone.achievedAt?.let {
                                    Text(it.take(10), style = MaterialTheme.typography.labelSmall)
                                }
                            }
                        }
                    }
                }
                item { Spacer(Modifier.height(24.dp)) }
            }
        }
    }
}

@Composable
private fun PostCard(post: ClubPostDto, onOpen: () -> Unit, onReact: () -> Unit) {
    SwoloCard {
        Row(verticalAlignment = Alignment.CenterVertically) {
            SwoloAvatar(initials = post.author?.displayName ?: "Member", size = 36.dp)
            Spacer(Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    post.author?.displayName ?: "Member",
                    style = MaterialTheme.typography.titleMedium,
                    color = SwoloColors.TextPrimary,
                )
                if (post.kind == "announcement") {
                    Text(
                        "Announcement",
                        style = MaterialTheme.typography.labelMedium,
                        color = SwoloColors.Accent,
                    )
                }
            }
        }
        if (post.media.isNotEmpty()) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                post.media.forEach { item ->
                    NetworkPhoto(item.url, Modifier.size(96.dp))
                }
            }
        }
        Text(
            post.body,
            style = MaterialTheme.typography.bodyLarge,
            color = SwoloColors.TextPrimary,
        )
        Text(
            "${post.commentCount} comments · ${post.reactionCount} reactions",
            style = MaterialTheme.typography.labelSmall,
            color = SwoloColors.TextTertiary,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            SwoloChip(
                text = if (post.viewerReacted) "Reacted" else "React",
                selected = post.viewerReacted,
                onClick = onReact,
            )
            SwoloChip(text = "Comments", selected = false, onClick = onOpen)
        }
    }
}

@Composable
private fun MemberRow(
    member: ClubMemberDto,
    canManage: Boolean,
    canTransferOwnership: Boolean,
    requestMode: Boolean,
    busy: Boolean,
    onAction: (String) -> Unit,
    onRole: (String) -> Unit,
    onBuddy: () -> Unit,
) {
    var menu by remember { mutableStateOf(false) }
    var roleMenu by remember { mutableStateOf(false) }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(SwoloRadius.Card))
            .background(SwoloColors.InkElevated)
            .border(1.dp, SwoloColors.Hairline, RoundedCornerShape(SwoloRadius.Card))
            .padding(14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SwoloAvatar(initials = member.user?.displayName ?: "Member", size = 36.dp)
        Spacer(Modifier.width(10.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                member.user?.displayName ?: "Member",
                style = MaterialTheme.typography.titleMedium,
                color = SwoloColors.TextPrimary,
            )
            Text(
                "@${member.user?.username.orEmpty()} · ${member.role.replace('_', ' ')}" +
                    if (member.isNewcomer) " · newcomer" else "",
                style = MaterialTheme.typography.bodySmall,
                color = SwoloColors.TextSecondary,
            )
            member.newcomerBuddy?.let {
                Text("Buddy: ${it.displayName}", style = MaterialTheme.typography.labelSmall)
            }
        }
        if (requestMode && canManage) {
            TextButton(onClick = { onAction("accept") }, enabled = !busy) { Text("Accept") }
            TextButton(onClick = { onAction("reject") }, enabled = !busy) { Text("Reject") }
        } else if (canManage && member.role != "owner") {
            Box {
                TextButton(onClick = { menu = true }, enabled = !busy) { Text("Manage") }
                DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                    DropdownMenuItem(
                        text = { Text("Change role") },
                        onClick = {
                            menu = false.also { roleMenu = true }
                        },
                    )
                    DropdownMenuItem(
                        text = { Text("Assign newcomer buddy") },
                        onClick = {
                            menu = false
                            onBuddy()
                        },
                    )
                    DropdownMenuItem(
                        text = { Text("Suspend") },
                        onClick = {
                            menu = false
                            onAction("suspend")
                        },
                    )
                    DropdownMenuItem(
                        text = { Text("Ban") },
                        onClick = {
                            menu = false
                            onAction("ban")
                        },
                    )
                    DropdownMenuItem(
                        text = { Text("Reinstate") },
                        onClick = {
                            menu = false
                            onAction("reinstate")
                        },
                    )
                    DropdownMenuItem(
                        text = { Text("Remove") },
                        onClick = {
                            menu = false
                            onAction("remove")
                        },
                    )
                }
                DropdownMenu(expanded = roleMenu, onDismissRequest = { roleMenu = false }) {
                    (listOf("administrator", "organiser", "head_coach", "moderator", "ambassador", "member") +
                        if (canTransferOwnership) listOf("owner") else emptyList())
                        .forEach { role ->
                            DropdownMenuItem(
                                text = { Text(role.replace('_', ' ')) },
                                onClick = {
                                    roleMenu = false
                                    onRole(role)
                                },
                            )
                        }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CrewDetailSheet(
    crew: CrewDto,
    state: CommunitiesUiState,
    onDismiss: () -> Unit,
    onJoin: () -> Unit,
    onLeave: () -> Unit,
    onAction: (CrewMemberDto, String) -> Unit,
    onInvite: (String) -> Unit,
    onSaveAvailability: (List<CrewAvailabilityDto>) -> Unit,
    onOpenChannel: (ChannelDto) -> Unit,
    onEdit: () -> Unit,
    busy: Boolean,
) {
    var showInvite by remember { mutableStateOf(false) }
    var windows by remember(crew.id, state.crewAvailability) {
        mutableStateOf(state.crewAvailability)
    }
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = SwoloColors.Ink,
        contentColor = SwoloColors.TextPrimary,
    ) {
        LazyColumn(
            modifier = Modifier
                .fillMaxWidth()
                .height(620.dp)
                .padding(horizontal = 20.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            item {
                Text(
                    crew.name,
                    style = MaterialTheme.typography.displaySmall,
                    color = SwoloColors.TextPrimary,
                )
                Text(
                    "${crew.activityName} · ${crew.joinPolicy.replace('_', ' ')}",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextSecondary,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                    SwoloStat(value = crew.memberCount.toString(), label = "Members")
                    SwoloStat(value = crew.eventCount.toString(), label = "Sessions")
                }
                crew.description?.let {
                    Text(
                        it,
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextSecondary,
                    )
                }
                if (crew.beginnerFriendly || crew.allAbilitiesWelcome) {
                    Text(
                        listOfNotNull(
                            "Beginner friendly".takeIf { crew.beginnerFriendly },
                            "All abilities welcome".takeIf { crew.allAbilitiesWelcome },
                        ).joinToString(" · "),
                        style = MaterialTheme.typography.labelSmall,
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    when (crew.viewerStatus) {
                        "active" -> OutlinedButton(onClick = onLeave, enabled = !busy) {
                            Text("Leave crew")
                        }
                        "requested" -> AssistChip(onClick = {}, label = { Text("Request pending") })
                        else -> Button(onClick = onJoin, enabled = !busy) { Text("Join crew") }
                    }
                    if (crew.viewerRole == "leader") {
                        SwoloSecondaryButton(
                            text = "Invite",
                            onClick = { showInvite = true },
                            enabled = !busy,
                            modifier = Modifier.weight(1f),
                        )
                        SwoloSecondaryButton(
                            text = "Edit",
                            onClick = onEdit,
                            enabled = !busy,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
            item { SectionTitle("Members") }
            if (state.crewMembers.isEmpty()) item { SwoloEmpty(title = "No members yet", message = "Invite people from your connections.") }
            items(state.crewMembers, key = { it.user?.userId ?: it.hashCode().toString() }) { member ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(member.user?.displayName ?: "Member", fontWeight = FontWeight.SemiBold)
                        Text(member.role, style = MaterialTheme.typography.bodySmall)
                    }
                    if (crew.viewerRole == "leader" && member.role != "leader") {
                        TextButton(onClick = { onAction(member, "remove") }) { Text("Remove") }
                    }
                }
            }
            if (state.crewRequests.isNotEmpty()) {
                item { SectionTitle("Join requests") }
                items(state.crewRequests, key = { "req-${it.user?.userId}" }) { member ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            member.user?.displayName ?: "Member",
                            modifier = Modifier.weight(1f),
                        )
                        TextButton(onClick = { onAction(member, "accept") }) { Text("Accept") }
                        TextButton(onClick = { onAction(member, "reject") }) { Text("Reject") }
                    }
                }
            }
            item { SectionTitle("Channels") }
            if (state.crewChannels.isEmpty()) item { SwoloEmpty(title = "No channels yet", message = "Channels appear when the crew creates one.") }
            items(state.crewChannels, key = { it.id }) { channel ->
                TextButton(onClick = { onOpenChannel(channel) }) {
                    Text("# ${channel.name}")
                }
            }
            item {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SectionTitle("Recurring availability", modifier = Modifier.weight(1f))
                    if (crew.viewerRole == "leader") {
                        TextButton(onClick = {
                            windows = windows + CrewAvailabilityDto(weekday = 1)
                        }) { Text("Add") }
                    }
                }
            }
            if (windows.isEmpty()) item { SwoloEmpty(title = "No availability yet", message = "Add a window so the crew knows when you usually train.") }
            itemsIndexed(windows) { index, window ->
                SwoloCard {
                    if (crew.viewerRole == "leader") {
                        DropdownPicker(
                            options = (0..6).map { it.toString() to weekdayName(it) },
                            selected = window.weekday.toString(),
                            onSelect = { value ->
                                windows = windows.toMutableList().also {
                                    it[index] = window.copy(weekday = value.toInt())
                                }
                            },
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            OutlinedTextField(
                                value = window.startLocalTime,
                                onValueChange = { value ->
                                    windows = windows.toMutableList().also {
                                        it[index] = window.copy(startLocalTime = value)
                                    }
                                },
                                label = { Text("Start") },
                                singleLine = true,
                                modifier = Modifier.weight(1f),
                            )
                            OutlinedTextField(
                                value = window.endLocalTime,
                                onValueChange = { value ->
                                    windows = windows.toMutableList().also {
                                        it[index] = window.copy(endLocalTime = value)
                                    }
                                },
                                label = { Text("End") },
                                singleLine = true,
                                modifier = Modifier.weight(1f),
                            )
                        }
                        OutlinedTextField(
                            value = window.timezone,
                            onValueChange = { value ->
                                windows = windows.toMutableList().also {
                                    it[index] = window.copy(timezone = value)
                                }
                            },
                            label = { Text("Time zone") },
                            singleLine = true,
                        )
                        TextButton(onClick = {
                            windows = windows.filterIndexed { i, _ -> i != index }
                        }) { Text("Remove") }
                    } else {
                        Text(
                            "${weekdayName(window.weekday)} ${window.startLocalTime}–${window.endLocalTime} · ${window.timezone}",
                        )
                    }
                }
            }
            if (crew.viewerRole == "leader") {
                item {
                    Button(onClick = { onSaveAvailability(windows) }, enabled = !busy) {
                        Text("Save availability")
                    }
                }
            }
            item { Spacer(Modifier.height(24.dp)) }
        }
    }
    if (showInvite) {
        InviteDialog(
            title = "Invite to crew",
            onDismiss = { showInvite = false },
            onSubmit = { userId ->
                onInvite(userId)
                showInvite = false
            },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CommentsSheet(
    post: ClubPostDto,
    comments: List<CommentDto>,
    onDismiss: () -> Unit,
    onComment: (String) -> Unit,
    busy: Boolean,
) {
    var body by remember { mutableStateOf("") }
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = SwoloColors.Ink,
        contentColor = SwoloColors.TextPrimary,
    ) {
        Column(modifier = Modifier.padding(horizontal = 20.dp)) {
            Text(
                post.author?.displayName ?: "Post",
                style = MaterialTheme.typography.headlineSmall,
                color = SwoloColors.TextPrimary,
            )
            Text(post.body)
            HorizontalDivider(
                modifier = Modifier.padding(vertical = 8.dp),
                color = SwoloColors.Hairline,
            )
            LazyColumn(modifier = Modifier.height(320.dp)) {
                if (comments.isEmpty()) item { SwoloEmpty(title = "No comments yet", message = "Be the first to reply.") }
                items(comments, key = { it.id }) { comment ->
                    Column(modifier = Modifier.padding(vertical = 4.dp)) {
                        Text(comment.author?.displayName ?: "Member", fontWeight = FontWeight.SemiBold)
                        Text(comment.body)
                    }
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                SwoloField(
                    value = body,
                    onValueChange = { body = it },
                    label = "Add a comment",
                    modifier = Modifier.weight(1f),
                )
                TextButton(
                    onClick = {
                        if (body.isNotBlank()) {
                            onComment(body)
                            body = ""
                        }
                    },
                    enabled = !busy && body.isNotBlank(),
                ) { Text("Send") }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ChannelSheet(
    channel: ChannelDto,
    messages: List<MessageDto>,
    canPost: Boolean,
    onDismiss: () -> Unit,
    onSend: (String) -> Unit,
    busy: Boolean,
) {
    var body by remember { mutableStateOf("") }
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = SwoloColors.Ink,
        contentColor = SwoloColors.TextPrimary,
    ) {
        Column(modifier = Modifier.padding(horizontal = 20.dp)) {
            Text(
                "# ${channel.name}",
                style = MaterialTheme.typography.displaySmall,
                color = SwoloColors.TextPrimary,
            )
            channel.description?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
            LazyColumn(modifier = Modifier.height(420.dp)) {
                if (messages.isEmpty()) item { SwoloEmpty(title = "No messages yet", message = "Start the conversation.") }
                items(messages, key = { it.id }) { message ->
                    Column(modifier = Modifier.padding(vertical = 4.dp)) {
                        Text(
                            message.sender?.displayName ?: "Member",
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text(message.body.orEmpty())
                    }
                }
            }
            if (canPost) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SwoloField(
                        value = body,
                        onValueChange = { body = it },
                        label = "Message",
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(
                        onClick = {
                            if (body.isNotBlank()) {
                                onSend(body)
                                body = ""
                            }
                        },
                        enabled = !busy && body.isNotBlank(),
                    ) { Text("Send") }
                }
            } else {
                Text(
                    "Only club leaders can post in announcements.",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }
    }
}

@Composable
private fun ClubCreateDialog(
    activities: List<ActivityDto>,
    onDismiss: () -> Unit,
    onCreate: (ClubDraft) -> Unit,
) {
    var name by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }
    var privacy by remember { mutableStateOf("public") }
    var activityId by remember { mutableStateOf<String?>(null) }
    var city by remember { mutableStateOf("") }
    var area by remember { mutableStateOf("") }
    var rules by remember { mutableStateOf("") }
    var welcome by remember { mutableStateOf("") }
    var venueIds by remember { mutableStateOf("") }
    var trainerIds by remember { mutableStateOf("") }
    var avatarMediaId by remember { mutableStateOf("") }
    var beginner by remember { mutableStateOf(true) }
    var allAbilities by remember { mutableStateOf(true) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Create a club") },
        text = {
            Column(
                modifier = Modifier
                    .heightIn(max = 480.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Club name") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = description,
                    onValueChange = { description = it },
                    label = { Text("Description") },
                    minLines = 2,
                )
                ActivityPicker(
                    activities = activities,
                    selected = activityId,
                    onSelect = { activityId = it },
                )
                Text("Privacy", style = MaterialTheme.typography.labelMedium)
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    listOf(
                        "public" to "Public",
                        "private" to "Private",
                        "invite_only" to "Invite only",
                        "approval_required" to "Approval",
                    ).forEach { (value, label) ->
                        FilterChip(
                            selected = privacy == value,
                            onClick = { privacy = value },
                            label = { Text(label) },
                        )
                    }
                }
                OutlinedTextField(
                    value = city,
                    onValueChange = { city = it },
                    label = { Text("City (optional)") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = area,
                    onValueChange = { area = it },
                    label = { Text("Operating area (optional)") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = rules,
                    onValueChange = { rules = it },
                    label = { Text("Club rules (optional)") },
                    minLines = 2,
                )
                OutlinedTextField(
                    value = welcome,
                    onValueChange = { welcome = it },
                    label = { Text("New member welcome (optional)") },
                    minLines = 2,
                )
                OutlinedTextField(
                    value = venueIds,
                    onValueChange = { venueIds = it },
                    label = { Text("Venue IDs, comma separated (optional)") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = trainerIds,
                    onValueChange = { trainerIds = it },
                    label = { Text("Trainer user IDs, comma separated (optional)") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = avatarMediaId,
                    onValueChange = { avatarMediaId = it },
                    label = { Text("Ready profile image media ID (optional)") },
                    singleLine = true,
                )
                LabelToggle("Beginner friendly", beginner) { beginner = it }
                LabelToggle("All abilities welcome", allAbilities) { allAbilities = it }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    onCreate(
                        ClubDraft(
                            name = name,
                            description = description,
                            privacyMode = privacy,
                            activityNodeId = activityId,
                            city = city,
                            operatingArea = area,
                            rules = rules,
                            welcomeMessage = welcome,
                            beginnerFriendly = beginner,
                            allAbilitiesWelcome = allAbilities,
                            venueIds = venueIds,
                            trainerUserIds = trainerIds,
                            avatarMediaId = avatarMediaId,
                        ),
                    )
                },
                enabled = name.isNotBlank() && description.isNotBlank() && activityId != null,
            ) { Text("Create") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun ClubEditDialog(
    club: ClubDto,
    activities: List<ActivityDto>,
    onDismiss: () -> Unit,
    onSave: (ClubUpdateBody) -> Unit,
) {
    var name by remember { mutableStateOf(club.name) }
    var description by remember { mutableStateOf(club.description.orEmpty()) }
    var privacy by remember { mutableStateOf(club.privacyMode) }
    var activityId by remember { mutableStateOf(club.activities.firstOrNull()?.id) }
    var city by remember { mutableStateOf(club.operatingCity.orEmpty()) }
    var area by remember { mutableStateOf(club.operatingArea.orEmpty()) }
    var rules by remember { mutableStateOf(club.rules?.body.orEmpty()) }
    var welcome by remember { mutableStateOf(club.welcomeMessage.orEmpty()) }
    var beginner by remember { mutableStateOf(club.beginnerFriendly) }
    var allAbilities by remember { mutableStateOf(club.allAbilitiesWelcome) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Edit club") },
        text = {
            Column(
                modifier = Modifier
                    .heightIn(max = 480.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Name") })
                OutlinedTextField(
                    value = description,
                    onValueChange = { description = it },
                    label = { Text("Description") },
                    minLines = 2,
                )
                ActivityPicker(activities, activityId) { activityId = it }
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    listOf("public", "private", "invite_only", "approval_required").forEach {
                        FilterChip(
                            selected = privacy == it,
                            onClick = { privacy = it },
                            label = { Text(it.replace('_', ' ')) },
                        )
                    }
                }
                OutlinedTextField(value = city, onValueChange = { city = it }, label = { Text("City") })
                OutlinedTextField(
                    value = area,
                    onValueChange = { area = it },
                    label = { Text("Operating area") },
                )
                OutlinedTextField(
                    value = rules,
                    onValueChange = { rules = it },
                    label = { Text("Rules") },
                    minLines = 2,
                )
                OutlinedTextField(
                    value = welcome,
                    onValueChange = { welcome = it },
                    label = { Text("Welcome message") },
                    minLines = 2,
                )
                LabelToggle("Beginner friendly", beginner) { beginner = it }
                LabelToggle("All abilities welcome", allAbilities) { allAbilities = it }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    onSave(
                        ClubUpdateBody(
                            name = name.trim(),
                            description = description.trim(),
                            privacyMode = privacy,
                            activityNodeIds = listOfNotNull(activityId),
                            city = city.trim().ifBlank { null },
                            operatingArea = area.trim().ifBlank { null },
                            rules = rules.trim().ifBlank { null },
                            welcomeMessage = welcome.trim().ifBlank { null },
                            beginnerFriendly = beginner,
                            allAbilitiesWelcome = allAbilities,
                        ),
                    )
                },
                enabled = name.isNotBlank() && description.isNotBlank() && activityId != null,
            ) { Text("Save") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun CrewCreateDialog(
    activities: List<ActivityDto>,
    onDismiss: () -> Unit,
    onCreate: (CrewDraft) -> Unit,
) {
    var name by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }
    var activityId by remember { mutableStateOf<String?>(null) }
    var clubId by remember { mutableStateOf("") }
    var policy by remember { mutableStateOf("request") }
    var beginner by remember { mutableStateOf(true) }
    var allAbilities by remember { mutableStateOf(true) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Create a crew") },
        text = {
            Column(
                modifier = Modifier
                    .heightIn(max = 480.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Crew name") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = description,
                    onValueChange = { description = it },
                    label = { Text("Description") },
                    minLines = 2,
                )
                ActivityPicker(activities, activityId) { activityId = it }
                OutlinedTextField(
                    value = clubId,
                    onValueChange = { clubId = it },
                    label = { Text("Club ID (optional)") },
                    singleLine = true,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    FilterChip(
                        selected = policy == "request",
                        onClick = { policy = "request" },
                        label = { Text("Request to join") },
                    )
                    FilterChip(
                        selected = policy == "invite_only",
                        onClick = { policy = "invite_only" },
                        label = { Text("Invite only") },
                    )
                }
                LabelToggle("Beginner friendly", beginner) { beginner = it }
                LabelToggle("All abilities welcome", allAbilities) { allAbilities = it }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    onCreate(
                        CrewDraft(
                            name = name,
                            description = description,
                            activityNodeId = activityId,
                            clubId = clubId,
                            joinPolicy = policy,
                            beginnerFriendly = beginner,
                            allAbilitiesWelcome = allAbilities,
                        ),
                    )
                },
                enabled = name.isNotBlank() && activityId != null,
            ) { Text("Create") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun CrewEditDialog(
    crew: CrewDto,
    activities: List<ActivityDto>,
    onDismiss: () -> Unit,
    onSave: (CrewUpdateBody) -> Unit,
) {
    var name by remember { mutableStateOf(crew.name) }
    var description by remember { mutableStateOf(crew.description.orEmpty()) }
    var activityId by remember { mutableStateOf(crew.activityNodeId.ifBlank { null }) }
    var clubId by remember { mutableStateOf(crew.clubId.orEmpty()) }
    var policy by remember { mutableStateOf(crew.joinPolicy) }
    var welcome by remember { mutableStateOf(crew.welcomeMessage.orEmpty()) }
    var beginner by remember { mutableStateOf(crew.beginnerFriendly) }
    var allAbilities by remember { mutableStateOf(crew.allAbilitiesWelcome) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Edit crew") },
        text = {
            Column(
                modifier = Modifier
                    .heightIn(max = 480.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Name") })
                OutlinedTextField(
                    value = description,
                    onValueChange = { description = it },
                    label = { Text("Description") },
                    minLines = 2,
                )
                ActivityPicker(activities, activityId) { activityId = it }
                OutlinedTextField(
                    value = clubId,
                    onValueChange = { clubId = it },
                    label = { Text("Club ID (optional)") },
                    singleLine = true,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    FilterChip(
                        selected = policy == "request",
                        onClick = { policy = "request" },
                        label = { Text("Request to join") },
                    )
                    FilterChip(
                        selected = policy == "invite_only",
                        onClick = { policy = "invite_only" },
                        label = { Text("Invite only") },
                    )
                }
                OutlinedTextField(
                    value = welcome,
                    onValueChange = { welcome = it },
                    label = { Text("Welcome message") },
                    minLines = 2,
                )
                LabelToggle("Beginner friendly", beginner) { beginner = it }
                LabelToggle("All abilities welcome", allAbilities) { allAbilities = it }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    onSave(
                        CrewUpdateBody(
                            name = name.trim(),
                            description = description.trim(),
                            activityNodeId = activityId,
                            clubId = clubId.trim().ifBlank { null },
                            joinPolicy = policy,
                            welcomeMessage = welcome.trim().ifBlank { null },
                            beginnerFriendly = beginner,
                            allAbilitiesWelcome = allAbilities,
                        ),
                    )
                },
                enabled = name.isNotBlank(),
            ) { Text("Save") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun ChannelCreateDialog(
    activities: List<ActivityDto>,
    onDismiss: () -> Unit,
    onCreate: (ChannelCreateBody) -> Unit,
) {
    var name by remember { mutableStateOf("") }
    var kind by remember { mutableStateOf("member_created") }
    var description by remember { mutableStateOf("") }
    var visibility by remember { mutableStateOf("members") }
    var activityId by remember { mutableStateOf<String?>(null) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Create a channel") },
        text = {
            Column(
                modifier = Modifier
                    .heightIn(max = 480.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Channel name") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = description,
                    onValueChange = { description = it },
                    label = { Text("Description") },
                    minLines = 2,
                )
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    listOf(
                        "member_created" to "Member",
                        "activity" to "Activity",
                        "event" to "Event",
                        "introductions" to "Introductions",
                        "organisers" to "Organisers",
                    ).forEach { (value, label) ->
                        FilterChip(
                            selected = kind == value,
                            onClick = { kind = value },
                            label = { Text(label) },
                        )
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    FilterChip(
                        selected = visibility == "members",
                        onClick = { visibility = "members" },
                        label = { Text("All members") },
                    )
                    FilterChip(
                        selected = visibility == "role_restricted",
                        onClick = { visibility = "role_restricted" },
                        label = { Text("Role restricted") },
                    )
                }
                if (kind == "activity") {
                    ActivityPicker(activities, activityId) { activityId = it }
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    onCreate(
                        ChannelCreateBody(
                            name = name.trim(),
                            kind = kind,
                            visibility = visibility,
                            description = description.trim().ifBlank { null },
                            activityNodeId = activityId,
                        ),
                    )
                },
                enabled = name.isNotBlank() && (kind != "activity" || activityId != null),
            ) { Text("Create") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun PermissionsDialog(
    rows: List<ClubPermissionDto>,
    onDismiss: () -> Unit,
    onSave: (List<ClubPermissionDto>) -> Unit,
) {
    var editable by remember(rows) { mutableStateOf(rows) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Role permissions") },
        text = {
            if (editable.isEmpty()) {
                Text("Permissions are available to club leaders.")
            } else {
                LazyColumn(modifier = Modifier.height(420.dp)) {
                    itemsIndexed(editable) { index, row ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(row.permissionKey, style = MaterialTheme.typography.bodySmall)
                                Text(row.role, style = MaterialTheme.typography.labelSmall)
                            }
                            Switch(
                                checked = row.allowed,
                                onCheckedChange = { allowed ->
                                    editable = editable.toMutableList().also {
                                        it[index] = row.copy(allowed = allowed)
                                    }
                                },
                            )
                        }
                    }
                }
            }
        },
        confirmButton = {
            Button(onClick = { onSave(editable) }, enabled = editable.isNotEmpty()) {
                Text("Save")
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun BuddyDialog(
    member: ClubMemberDto,
    candidates: List<ClubMemberDto>,
    onDismiss: () -> Unit,
    onAssign: (String) -> Unit,
) {
    var selected by remember { mutableStateOf(candidates.firstOrNull()?.user?.userId) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Buddy for ${member.user?.displayName ?: "newcomer"}") },
        text = {
            if (candidates.isEmpty()) {
                Text("No eligible ambassadors or organisers are loaded.")
            } else {
                Column {
                    Text("Choose an existing member to welcome this newcomer.")
                    DropdownPicker(
                        options = candidates.mapNotNull { it.user }.map { it.userId to it.displayName },
                        selected = selected,
                        onSelect = { selected = it },
                    )
                }
            }
        },
        confirmButton = {
            Button(
                onClick = { selected?.let(onAssign) },
                enabled = selected != null,
            ) { Text("Assign") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun InviteDialog(
    title: String,
    onDismiss: () -> Unit,
    onSubmit: (String) -> Unit,
) {
    var userId by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Enter the member's SWOLO user ID.")
                OutlinedTextField(
                    value = userId,
                    onValueChange = { userId = it },
                    label = { Text("User ID (UUID)") },
                    singleLine = true,
                )
            }
        },
        confirmButton = {
            Button(
                onClick = { onSubmit(userId.trim()) },
                enabled = userId.trim().length == 36,
            ) { Text("Invite") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun PostCreateDialog(
    onDismiss: () -> Unit,
    onSubmit: (String, Boolean, String?) -> Unit,
) {
    var body by remember { mutableStateOf("") }
    var announcement by remember { mutableStateOf(false) }
    var mediaId by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("New club post") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = body,
                    onValueChange = { body = it },
                    label = { Text("What do you want to share?") },
                    minLines = 4,
                )
                LabelToggle("Announcement", announcement) { announcement = it }
                OutlinedTextField(
                    value = mediaId,
                    onValueChange = { mediaId = it },
                    label = { Text("Photo media ID (optional) ") },
                    singleLine = true,
                )
            }
        },
        confirmButton = {
            Button(
                onClick = { onSubmit(body.trim(), announcement, mediaId.trim().ifBlank { null }) },
                enabled = body.isNotBlank(),
            ) { Text("Publish") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun ActivityPicker(
    activities: List<ActivityDto>,
    selected: String?,
    onSelect: (String) -> Unit,
) {
    var open by remember { mutableStateOf(false) }
    Box {
        OutlinedButton(onClick = { open = true }, modifier = Modifier.fillMaxWidth()) {
            Text(
                activities.firstOrNull { it.id == selected }?.name
                    ?: if (activities.isEmpty()) "Loading activities…" else "Choose activity",
            )
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            activities.take(100).forEach { activity ->
                DropdownMenuItem(
                    text = { Text(activity.name) },
                    onClick = {
                        onSelect(activity.id)
                        open = false
                    },
                )
            }
        }
    }
}

@Composable
private fun DropdownPicker(
    options: List<Pair<String, String>>,
    selected: String?,
    onSelect: (String) -> Unit,
) {
    var open by remember { mutableStateOf(false) }
    Box {
        OutlinedButton(onClick = { open = true }, modifier = Modifier.fillMaxWidth()) {
            Text(options.firstOrNull { it.first == selected }?.second ?: "Choose")
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            options.forEach { (value, label) ->
                DropdownMenuItem(
                    text = { Text(label) },
                    onClick = {
                        onSelect(value)
                        open = false
                    },
                )
            }
        }
    }
}

@Composable
private fun LabelToggle(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(label, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodySmall)
        Switch(checked = checked, onCheckedChange = onChange)
    }
}

@Composable
private fun NetworkPhoto(url: String?, modifier: Modifier = Modifier) {
    var bitmap by remember(url) { mutableStateOf<android.graphics.Bitmap?>(null) }
    androidx.compose.runtime.LaunchedEffect(url) {
        bitmap = url?.let { source ->
            withContext(Dispatchers.IO) {
                runCatching { URL(source).openStream().use(BitmapFactory::decodeStream) }.getOrNull()
            }
        }
    }
    val image = bitmap
    if (image != null) {
        Image(
            bitmap = image.asImageBitmap(),
            contentDescription = "Club photo",
            contentScale = ContentScale.Crop,
            modifier = modifier,
        )
    } else {
        Box(
            modifier = modifier
                .clip(RoundedCornerShape(SwoloRadius.Control))
                .background(SwoloColors.InkRaised),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                "Photo",
                style = MaterialTheme.typography.labelSmall,
                color = SwoloColors.TextTertiary,
            )
        }
    }
}

@Composable
private fun SectionTitle(text: String, modifier: Modifier = Modifier) {
    Text(
        text = text,
        style = MaterialTheme.typography.headlineSmall,
        color = SwoloColors.TextPrimary,
        modifier = modifier,
    )
}

@Composable
private fun InfoLine(label: String, value: String) {
    Row(modifier = Modifier.fillMaxWidth()) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = SwoloColors.TextTertiary,
            modifier = Modifier.weight(1f),
        )
        Text(
            text = value,
            style = MaterialTheme.typography.bodySmall,
            color = SwoloColors.TextPrimary,
        )
    }
}

@Composable
private fun CenteredProgress() {
    SwoloLoading()
}

/**
 * SWOLO pill rendering of the Material filter chip. The call sites keep the
 * Material signature, so every filter keeps its exact state and click handler;
 * only the surface treatment belongs to the design system.
 */
@Composable
private fun FilterChip(
    selected: Boolean,
    onClick: () -> Unit,
    label: @Composable () -> Unit,
) {
    Row(
        modifier = Modifier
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
        CompositionLocalProvider(
            LocalContentColor provides if (selected) {
                SwoloColors.TextInverse
            } else {
                SwoloColors.TextSecondary
            },
        ) {
            label()
        }
    }
}

/** SWOLO pill rendering of the Material assist chip; status labels only. */
@Composable
private fun AssistChip(
    onClick: () -> Unit,
    label: @Composable () -> Unit,
) {
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(SwoloRadius.Chip))
            .background(SwoloColors.GlassStrong)
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        CompositionLocalProvider(LocalContentColor provides SwoloColors.TextPrimary) {
            label()
        }
    }
}

private fun weekdayName(day: Int): String = when (day) {
    0 -> "Sun"
    1 -> "Mon"
    2 -> "Tue"
    3 -> "Wed"
    4 -> "Thu"
    5 -> "Fri"
    else -> "Sat"
}
