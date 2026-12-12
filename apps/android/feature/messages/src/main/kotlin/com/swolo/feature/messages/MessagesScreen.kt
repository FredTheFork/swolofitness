package com.swolo.feature.messages

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.style.TextOverflow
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
import com.swolo.core.ui.theme.SwoloRadius
import com.swolo.core.ui.theme.SwoloSpacing
import java.util.UUID

@Composable
fun MessagesScreen(
    realtimeUrl: String,
    viewModel: MessagesViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsState()
    val context = LocalContext.current
    var draft by remember { mutableStateOf("") }
    var replyTo by remember { mutableStateOf<MessageDto?>(null) }
    var reportTarget by remember { mutableStateOf<MessageDto?>(null) }
    var menuMessage by remember { mutableStateOf<MessageDto?>(null) }
    var showGroup by remember { mutableStateOf(false) }
    var showDirect by remember { mutableStateOf(false) }
    var showMembers by remember { mutableStateOf(false) }
    var editingMessage by remember { mutableStateOf<MessageDto?>(null) }
    var editDraft by remember { mutableStateOf("") }

    LaunchedEffect(realtimeUrl) { viewModel.start(realtimeUrl) }
    DisposableEffect(Unit) { onDispose { viewModel.stop() } }
    BackHandler(enabled = state.selected != null) { viewModel.closeConversation() }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) {
            val payload = readPayload(context, uri)
            if (payload != null) viewModel.sendImage(payload.first, payload.second)
        }
    }

    val selected = state.selected
    if (selected == null) {
        ConversationInbox(
            state = state,
            onOpen = { viewModel.open(it) },
            onArchive = { viewModel.archive(it) },
            onMute = { viewModel.mute(it) },
            onAcceptInvite = { viewModel.acceptInvite(it) },
            onDeclineInvite = { viewModel.declineInvite(it) },
            onShowRequests = { viewModel.showRequests(true) },
            onShowDirect = { showDirect = true },
            onShowGroup = { showGroup = true },
            onDismissNotice = viewModel::clearNotice,
        )
    } else {
        val listState = rememberLazyListState()
        LaunchedEffect(state.messages.size) {
            if (state.messages.isNotEmpty()) {
                listState.animateScrollToItem(state.messages.lastIndex)
            }
        }
        MessageThread(
            conversation = selected,
            state = state,
            listState = listState,
            draft = draft,
            replyTo = replyTo,
            onDraftChange = { draft = it },
            onTypingChange = viewModel::onTypingChanged,
            onClearReply = { replyTo = null },
            onSend = {
                val text = draft
                val reply = replyTo?.id
                draft = ""
                replyTo = null
                viewModel.send(text, reply)
            },
            onPickMedia = { picker.launch("*/*") },
            onBack = viewModel::closeConversation,
            onMute = { viewModel.mute(selected) },
            onLeave = { viewModel.leave(selected) },
            onShowMembers = { showMembers = true },
            onLoadOlder = viewModel::loadOlder,
            onReply = { replyTo = it },
            onMenu = { menuMessage = it },
            onDismissNotice = viewModel::clearNotice,
        )
    }

    if (state.showRequests) {
        AlertDialog(
            onDismissRequest = { viewModel.showRequests(false) },
            title = { DialogTitle("Message requests") },
            text = {
                if (state.requests.isEmpty()) {
                    Text(
                        "No pending requests.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = SwoloColors.TextSecondary,
                    )
                } else {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(state.requests, key = { it.id }) { request ->
                            Column {
                                Text(
                                    request.requester?.displayName ?: "Member",
                                    style = MaterialTheme.typography.headlineSmall,
                                    color = SwoloColors.TextPrimary,
                                )
                                Text(
                                    request.preview ?: "Wants to message you",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = SwoloColors.TextSecondary,
                                )
                                Spacer(Modifier.height(6.dp))
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    SwoloChip(
                                        text = "Accept",
                                        selected = true,
                                        onClick = { viewModel.acceptRequest(request) },
                                    )
                                    SwoloChip(
                                        text = "Decline",
                                        selected = false,
                                        onClick = { viewModel.declineRequest(request) },
                                    )
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { viewModel.showRequests(false) }) {
                    Text("Close", color = SwoloColors.TextPrimary)
                }
            },
        )
    }

    if (showDirect) {
        DirectDialog(
            onDismiss = { showDirect = false },
            onStart = { id ->
                showDirect = false
                viewModel.startDirect(id)
            },
        )
    }

    if (showMembers && selected != null) {
        GroupMembersDialog(
            conversation = selected,
            onDismiss = { showMembers = false },
            onAdd = viewModel::addMember,
            onInvite = viewModel::inviteMember,
            onRole = viewModel::setRole,
            onRemove = viewModel::removeMember,
            onRename = viewModel::renameGroup,
        )
    }

    if (showGroup) {
        GroupDialog(
            onDismiss = { showGroup = false },
            onCreate = { subject, ids -> viewModel.createGroup(subject, ids) },
        )
    }

    reportTarget?.let { target ->
        AlertDialog(
            onDismissRequest = { reportTarget = null },
            title = { DialogTitle("Report message") },
            text = {
                Text(
                    "Reports go to the safety team. The other member is not told who reported them.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = SwoloColors.TextSecondary,
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    viewModel.report(target)
                    reportTarget = null
                }) { Text("Report", color = SwoloColors.Danger) }
            },
            dismissButton = {
                TextButton(onClick = { reportTarget = null }) {
                    Text("Cancel", color = SwoloColors.TextSecondary)
                }
            },
        )
    }

    editingMessage?.let { message ->
        AlertDialog(
            onDismissRequest = { editingMessage = null },
            title = { DialogTitle("Edit message") },
            text = {
                SwoloField(
                    value = editDraft,
                    onValueChange = { editDraft = it },
                    label = "Message",
                    singleLine = false,
                    minLines = 2,
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        viewModel.edit(message, editDraft)
                        editingMessage = null
                    },
                    enabled = editDraft.isNotBlank(),
                ) { Text("Save", color = SwoloColors.TextPrimary) }
            },
            dismissButton = {
                TextButton(onClick = { editingMessage = null }) {
                    Text("Cancel", color = SwoloColors.TextSecondary)
                }
            },
        )
    }

    menuMessage?.let { message ->
        val conversation = state.selected
        AlertDialog(
            onDismissRequest = { menuMessage = null },
            title = { DialogTitle("Message") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    DialogAction("Reply") {
                        replyTo = message
                        menuMessage = null
                    }
                    DialogAction("React") {
                        viewModel.react(message)
                        menuMessage = null
                    }
                    if (message.sender?.userId == conversation?.viewer) {
                        DialogAction("Edit") {
                            editingMessage = message
                            editDraft = message.body.orEmpty()
                            menuMessage = null
                        }
                        DialogAction("Delete") {
                            viewModel.delete(message)
                            menuMessage = null
                        }
                    } else {
                        DialogAction("Report") {
                            reportTarget = message
                            menuMessage = null
                        }
                        message.sender?.let { sender ->
                            DialogAction("Block ${sender.displayName}") {
                                viewModel.block(sender)
                                menuMessage = null
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { menuMessage = null }) {
                    Text("Close", color = SwoloColors.TextPrimary)
                }
            },
        )
    }
}

// MARK: - Inbox

@Composable
private fun ConversationInbox(
    state: MessagesUiState,
    onOpen: (ConversationDto) -> Unit,
    onArchive: (ConversationDto) -> Unit,
    onMute: (ConversationDto) -> Unit,
    onAcceptInvite: (InviteDto) -> Unit,
    onDeclineInvite: (InviteDto) -> Unit,
    onShowRequests: () -> Unit,
    onShowDirect: () -> Unit,
    onShowGroup: () -> Unit,
    onDismissNotice: () -> Unit,
) {
    SwoloBackground {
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
                SwoloHeader(title = "Messages", eyebrow = "Inbox") {
                    SwoloIconButton(
                        icon = Icons.Filled.Add,
                        contentDescription = "New message",
                        onClick = onShowDirect,
                    )
                }
            }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SwoloChip(
                        text = "Requests (${state.requests.size})",
                        selected = state.requests.isNotEmpty(),
                        onClick = onShowRequests,
                    )
                    SwoloChip(
                        text = "New group",
                        selected = false,
                        onClick = onShowGroup,
                    )
                }
            }
            state.error?.let { message ->
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(Modifier.weight(1f)) {
                            SwoloNotice(text = message, isError = true)
                        }
                        TextButton(onClick = onDismissNotice) {
                            Text("Dismiss", color = SwoloColors.TextSecondary)
                        }
                    }
                }
            }
            state.notice?.let { message ->
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(Modifier.weight(1f)) {
                            SwoloNotice(text = message)
                        }
                        TextButton(onClick = onDismissNotice) {
                            Text("Dismiss", color = SwoloColors.TextSecondary)
                        }
                    }
                }
            }
            if (state.invites.isNotEmpty()) {
                item { SwoloSectionHeader("Invitations") }
                items(state.invites, key = { "invite-${it.id}" }) { invite ->
                    InviteCard(
                        invite = invite,
                        onAccept = { onAcceptInvite(invite) },
                        onDecline = { onDeclineInvite(invite) },
                    )
                }
            }
            if (state.loading && state.conversations.isEmpty()) {
                item { SwoloLoading() }
            }
            if (!state.loading && state.conversations.isEmpty() && state.archived.isEmpty()) {
                item {
                    SwoloEmpty(
                        title = "No conversations yet",
                        message = "Start a private conversation from a member profile or create a group.",
                    )
                }
            }
            if (state.conversations.isNotEmpty()) {
                item { SwoloSectionHeader("Recent") }
            }
            items(state.conversations, key = { it.id }) { conversation ->
                ConversationCard(
                    conversation = conversation,
                    onOpen = { onOpen(conversation) },
                    onArchive = { onArchive(conversation) },
                    onMute = { onMute(conversation) },
                )
            }
            if (state.archived.isNotEmpty()) {
                item { SwoloSectionHeader("Archived") }
                items(state.archived, key = { "archived-${it.id}" }) { conversation ->
                    ConversationCard(
                        conversation = conversation,
                        onOpen = { onOpen(conversation) },
                        onArchive = { onArchive(conversation) },
                        onMute = { onMute(conversation) },
                    )
                }
            }
        }
    }
}

@Composable
private fun ConversationCard(
    conversation: ConversationDto,
    onOpen: () -> Unit,
    onArchive: () -> Unit,
    onMute: () -> Unit,
) {
    SwoloCard(
        modifier = Modifier.clickable(onClick = onOpen),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            SwoloAvatar(
                initials = conversation.displayTitle,
                size = 46.dp,
            )
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = conversation.displayTitle,
                        style = MaterialTheme.typography.headlineSmall,
                        color = SwoloColors.TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    if (conversation.mutedUntil != null) {
                        Spacer(Modifier.width(6.dp))
                        Text(
                            text = "MUTED",
                            style = MaterialTheme.typography.labelSmall,
                            color = SwoloColors.TextTertiary,
                        )
                    }
                }
                Text(
                    text = conversation.lastMessagePreview ?: "No messages yet",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextSecondary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            if (conversation.unreadCount > 0) {
                Spacer(Modifier.width(8.dp))
                Box(
                    modifier = Modifier
                        .size(26.dp)
                        .clip(CircleShape)
                        .background(SwoloColors.Paper),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = conversation.unreadCount.toString(),
                        style = MaterialTheme.typography.labelSmall,
                        color = SwoloColors.TextInverse,
                    )
                }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            SwoloChip(text = "Open", selected = true, onClick = onOpen)
            SwoloChip(
                text = if (conversation.archived) "Unarchive" else "Archive",
                selected = false,
                onClick = onArchive,
            )
            SwoloChip(
                text = if (conversation.mutedUntil == null) "Mute" else "Unmute",
                selected = false,
                onClick = onMute,
            )
        }
    }
}

@Composable
private fun InviteCard(
    invite: InviteDto,
    onAccept: () -> Unit,
    onDecline: () -> Unit,
) {
    SwoloCard {
        Text(
            text = invite.title ?: "Group invitation",
            style = MaterialTheme.typography.headlineSmall,
            color = SwoloColors.TextPrimary,
        )
        Text(
            text = invite.inviter?.displayName ?: "A member invited you",
            style = MaterialTheme.typography.bodySmall,
            color = SwoloColors.TextSecondary,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            SwoloChip(text = "Accept", selected = true, onClick = onAccept)
            SwoloChip(text = "Decline", selected = false, onClick = onDecline)
        }
    }
}

// MARK: - Thread

@Composable
private fun MessageThread(
    conversation: ConversationDto,
    state: MessagesUiState,
    listState: androidx.compose.foundation.lazy.LazyListState,
    draft: String,
    replyTo: MessageDto?,
    onDraftChange: (String) -> Unit,
    onTypingChange: (String) -> Unit,
    onClearReply: () -> Unit,
    onSend: () -> Unit,
    onPickMedia: () -> Unit,
    onBack: () -> Unit,
    onMute: () -> Unit,
    onLeave: () -> Unit,
    onShowMembers: () -> Unit,
    onLoadOlder: () -> Unit,
    onReply: (MessageDto) -> Unit,
    onMenu: (MessageDto) -> Unit,
    onDismissNotice: () -> Unit,
) {
    SwoloBackground {
        Column(Modifier.fillMaxSize().imePadding()) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = SwoloSpacing.Screen)
                    .padding(top = 8.dp, bottom = 10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SwoloIconButton(
                        icon = Icons.AutoMirrored.Filled.ArrowBack,
                        contentDescription = "Back to conversations",
                        onClick = onBack,
                    )
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(
                            text = conversation.displayTitle,
                            style = MaterialTheme.typography.displaySmall,
                            color = SwoloColors.TextPrimary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            text = "${conversation.memberCount} members · " +
                                conversation.kind.replace('_', ' '),
                            style = MaterialTheme.typography.bodySmall,
                            color = SwoloColors.TextSecondary,
                        )
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    SwoloChip(
                        text = if (conversation.mutedUntil == null) "Mute" else "Unmute",
                        selected = conversation.mutedUntil != null,
                        onClick = onMute,
                    )
                    if (conversation.isGroup) {
                        SwoloChip(
                            text = "Members",
                            selected = false,
                            onClick = onShowMembers,
                        )
                        SwoloChip(
                            text = "Leave",
                            selected = false,
                            onClick = onLeave,
                        )
                    }
                }
            }

            state.error?.let { message ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = SwoloSpacing.Screen),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(Modifier.weight(1f)) {
                        SwoloNotice(text = message, isError = true)
                    }
                    TextButton(onClick = onDismissNotice) {
                        Text("Dismiss", color = SwoloColors.TextSecondary)
                    }
                }
            }

            LazyColumn(
                state = listState,
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .padding(horizontal = SwoloSpacing.Screen),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (state.hasMore) {
                    item {
                        TextButton(
                            onClick = onLoadOlder,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text("Load earlier messages", color = SwoloColors.TextSecondary)
                        }
                    }
                }
                items(state.messages, key = { it.id }) { message ->
                    MessageBubble(
                        message = message,
                        mine = message.sender?.userId == conversation.viewer,
                        onReply = { onReply(message) },
                        onMenu = { onMenu(message) },
                    )
                }
            }

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(topStart = SwoloRadius.Card, topEnd = SwoloRadius.Card))
                    .background(SwoloColors.InkElevated)
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                replyTo?.let { reply ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(SwoloRadius.Control))
                            .background(SwoloColors.InkRaised)
                            .padding(horizontal = 12.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "Replying to ${reply.sender?.displayName ?: "message"}",
                            style = MaterialTheme.typography.bodySmall,
                            color = SwoloColors.TextSecondary,
                            modifier = Modifier.weight(1f),
                        )
                        TextButton(onClick = onClearReply) {
                            Text("Cancel", color = SwoloColors.TextSecondary)
                        }
                    }
                }
                state.typingConversationId?.let {
                    Text(
                        text = "Someone is typing…",
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextSecondary,
                    )
                }
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    SwoloIconButton(
                        icon = Icons.Filled.Add,
                        contentDescription = "Attach media",
                        onClick = onPickMedia,
                    )
                    Box(Modifier.weight(1f)) {
                        SwoloField(
                            value = draft,
                            onValueChange = {
                                onDraftChange(it)
                                onTypingChange(it)
                            },
                            label = "Message",
                            singleLine = false,
                            minLines = 1,
                        )
                    }
                    SwoloPrimaryButton(
                        text = if (state.sending) "…" else "Send",
                        onClick = onSend,
                        enabled = !state.sending && draft.isNotBlank(),
                        loading = state.sending,
                        modifier = Modifier.width(104.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun MessageBubble(
    message: MessageDto,
    mine: Boolean,
    onReply: () -> Unit,
    onMenu: () -> Unit,
) {
    Column(
        Modifier.fillMaxWidth(),
        horizontalAlignment = if (mine) Alignment.End else Alignment.Start,
    ) {
        if (message.kind == "system") {
            Text(
                text = message.body.orEmpty(),
                style = MaterialTheme.typography.labelSmall,
                color = SwoloColors.TextTertiary,
                modifier = Modifier
                    .clip(RoundedCornerShape(SwoloRadius.Chip))
                    .background(SwoloColors.Glass)
                    .padding(horizontal = 10.dp, vertical = 6.dp),
            )
            return@Column
        }
        if (!mine) {
            message.sender?.displayName?.takeIf { it.isNotBlank() }?.let { name ->
                Text(
                    text = name,
                    style = MaterialTheme.typography.labelSmall,
                    color = SwoloColors.TextTertiary,
                    modifier = Modifier.padding(start = 6.dp, bottom = 3.dp),
                )
            }
        }
        message.body?.takeIf { it.isNotBlank() }?.let { body ->
            Text(
                text = body,
                style = MaterialTheme.typography.bodyLarge,
                color = if (mine) SwoloColors.TextInverse else SwoloColors.TextPrimary,
                modifier = Modifier
                    .clip(RoundedCornerShape(SwoloRadius.Control))
                    .background(if (mine) SwoloColors.Paper else SwoloColors.InkRaised)
                    .then(
                        if (mine) Modifier else Modifier.border(
                            1.dp,
                            SwoloColors.Hairline,
                            RoundedCornerShape(SwoloRadius.Control),
                        ),
                    )
                    .padding(horizontal = 14.dp, vertical = 10.dp),
            )
        }
        if (message.reactions.isNotEmpty()) {
            Row(
                modifier = Modifier.padding(top = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    text = message.reactions.joinToString("  ") { "${it.reaction} ${it.count}" },
                    style = MaterialTheme.typography.labelSmall,
                    color = SwoloColors.Accent,
                    modifier = Modifier
                        .clip(RoundedCornerShape(SwoloRadius.Chip))
                        .background(SwoloColors.Glass)
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                )
            }
        }
        message.attachments.forEach { attachment ->
            val url = attachment.url
            if (url != null) {
                val uriHandler = LocalUriHandler.current
                SwoloChip(
                    text = if (attachment.isVideo) "Play video" else "View image",
                    selected = false,
                    onClick = { uriHandler.openUri(url) },
                    modifier = Modifier.padding(top = 4.dp),
                )
            }
        }
        message.replyToId?.let {
            Text(
                text = "Reply · ${it.take(8)}",
                style = MaterialTheme.typography.labelSmall,
                color = SwoloColors.TextTertiary,
                modifier = Modifier.padding(top = 4.dp),
            )
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                text = message.createdAt.take(19).replace('T', ' '),
                style = MaterialTheme.typography.labelSmall,
                color = SwoloColors.TextTertiary,
            )
            if (message.editedAt != null) {
                Text(
                    text = " · edited",
                    style = MaterialTheme.typography.labelSmall,
                    color = SwoloColors.TextTertiary,
                )
            }
            TextButton(onClick = onReply) {
                Text("Reply", style = MaterialTheme.typography.labelSmall, color = SwoloColors.TextSecondary)
            }
            TextButton(onClick = onMenu) {
                Text("More", style = MaterialTheme.typography.labelSmall, color = SwoloColors.TextSecondary)
            }
        }
    }
}

// MARK: - Dialogs

@Composable
private fun DialogTitle(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.headlineMedium,
        color = SwoloColors.TextPrimary,
    )
}

@Composable
private fun DialogAction(text: String, onClick: () -> Unit) {
    TextButton(onClick = onClick) {
        Text(text, color = SwoloColors.TextPrimary)
    }
}

@Composable
private fun DirectDialog(onDismiss: () -> Unit, onStart: (String) -> Unit) {
    var memberId by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { DialogTitle("New message") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SwoloField(
                    value = memberId,
                    onValueChange = { memberId = it.trim() },
                    label = "Member ID",
                )
                Text(
                    "Your messaging permissions decide whether this opens a conversation or sends a message request first.",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextSecondary,
                )
            }
        },
        confirmButton = {
            TextButton(
                onClick = { onStart(memberId) },
                enabled = runCatching { UUID.fromString(memberId) }.isSuccess,
            ) { Text("Start", color = SwoloColors.TextPrimary) }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancel", color = SwoloColors.TextSecondary)
            }
        },
    )
}

@Composable
private fun GroupMembersDialog(
    conversation: ConversationDto,
    onDismiss: () -> Unit,
    onAdd: (String) -> Unit,
    onInvite: (String) -> Unit,
    onRole: (MemberDto, String) -> Unit,
    onRemove: (MemberDto) -> Unit,
    onRename: (String) -> Unit,
) {
    var memberId by remember { mutableStateOf("") }
    var subject by remember { mutableStateOf(conversation.title ?: "") }
    val canManage = conversation.viewerRole in setOf("owner", "admin", "administrator")
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { DialogTitle("Group members") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (canManage) {
                    SwoloField(
                        value = subject,
                        onValueChange = { subject = it },
                        label = "Group name",
                    )
                    SwoloChip(
                        text = "Save group information",
                        selected = subject.isNotBlank(),
                        onClick = { onRename(subject) },
                    )
                }
                LazyColumn(Modifier.height(260.dp)) {
                    items(conversation.members, key = { it.userId }) { member ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            SwoloAvatar(
                                initials = member.displayName.ifBlank { member.username },
                                size = 32.dp,
                            )
                            Spacer(Modifier.width(10.dp))
                            Column(Modifier.weight(1f)) {
                                Text(
                                    text = member.displayName.ifBlank { member.username },
                                    style = MaterialTheme.typography.headlineSmall,
                                    color = SwoloColors.TextPrimary,
                                )
                                Text(
                                    text = member.role ?: "member",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = SwoloColors.TextTertiary,
                                )
                            }
                            if (canManage && member.userId != conversation.viewer) {
                                TextButton(
                                    onClick = {
                                        onRole(member, if (member.role == "admin") "member" else "admin")
                                    },
                                ) {
                                    Text(
                                        text = if (member.role == "admin") "Demote" else "Promote",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = SwoloColors.TextSecondary,
                                    )
                                }
                                TextButton(onClick = { onRemove(member) }) {
                                    Text(
                                        text = "Remove",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = SwoloColors.Danger,
                                    )
                                }
                            }
                        }
                    }
                }
                if (canManage) {
                    SwoloField(
                        value = memberId,
                        onValueChange = { memberId = it.trim() },
                        label = "Add member by ID",
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        SwoloChip(
                            text = "Add member",
                            selected = runCatching { UUID.fromString(memberId) }.isSuccess,
                            onClick = { onAdd(memberId) },
                        )
                        SwoloChip(
                            text = "Send invite",
                            selected = false,
                            onClick = { onInvite(memberId) },
                        )
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text("Close", color = SwoloColors.TextPrimary)
            }
        },
    )
}

@Composable
private fun GroupDialog(onDismiss: () -> Unit, onCreate: (String, List<String>) -> Unit) {
    var subject by remember { mutableStateOf("") }
    var members by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { DialogTitle("New group") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SwoloField(
                    value = subject,
                    onValueChange = { subject = it },
                    label = "Group name",
                )
                SwoloField(
                    value = members,
                    onValueChange = { members = it },
                    label = "Member IDs, comma separated",
                    singleLine = false,
                    minLines = 2,
                )
                Text(
                    "Invited members are pending until they accept and see no history from before they joined.",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextSecondary,
                )
            }
        },
        confirmButton = {
            TextButton(
                onClick = {
                    val ids = members.split(',').mapNotNull {
                        runCatching { UUID.fromString(it.trim()).toString() }.getOrNull()
                    }
                    onCreate(subject, ids)
                },
                enabled = subject.isNotBlank() && members.isNotBlank(),
            ) { Text("Create", color = SwoloColors.TextPrimary) }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancel", color = SwoloColors.TextSecondary)
            }
        },
    )
}

private fun readPayload(context: Context, uri: Uri): Pair<ByteArray, String>? {
    val resolver = context.contentResolver
    val type = resolver.getType(uri) ?: "image/jpeg"
    val declaredSize = resolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { cursor ->
        if (cursor.moveToFirst()) cursor.getLong(0) else null
    }
    if (declaredSize != null && declaredSize > 25L * 1024 * 1024) return null
    val bytes = resolver.openInputStream(uri)?.use { it.readBytes() } ?: return null
    if (bytes.size > 25 * 1024 * 1024) return null
    return bytes to type
}
