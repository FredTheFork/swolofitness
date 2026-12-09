package com.swolo.feature.messages

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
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
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import java.util.UUID

@OptIn(ExperimentalMaterial3Api::class)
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
        Scaffold(
            topBar = {
                TopAppBar(
                    title = { Text("Messages") },
                    actions = {
                        TextButton(onClick = { viewModel.showRequests(true) }) {
                            Text("Requests (${state.requests.size})")
                        }
                        TextButton(onClick = { showDirect = true }) { Text("New message") }
                        TextButton(onClick = { showGroup = true }) { Text("New group") }
                    },
                )
            },
        ) { padding ->
            LazyColumn(Modifier.fillMaxSize().padding(padding)) {
                state.error?.let { message ->
                    item {
                        Row(Modifier.fillMaxWidth().padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(message, color = MaterialTheme.colorScheme.error, modifier = Modifier.weight(1f))
                            TextButton(onClick = viewModel::clearNotice) { Text("Dismiss") }
                        }
                    }
                }
                state.notice?.let { message ->
                    item {
                        Row(Modifier.fillMaxWidth().padding(16.dp)) {
                            Text(message, modifier = Modifier.weight(1f))
                            TextButton(onClick = viewModel::clearNotice) { Text("Dismiss") }
                        }
                    }
                }
                if (state.invites.isNotEmpty()) {
                    item { SectionLabel("Invitations") }
                    items(state.invites, key = { "invite-${it.id}" }) { invite ->
                        InviteRow(
                            invite = invite,
                            onAccept = { viewModel.acceptInvite(invite) },
                            onDecline = { viewModel.declineInvite(invite) },
                        )
                    }
                }
                if (state.loading && state.conversations.isEmpty()) {
                    item {
                        Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator()
                        }
                    }
                }
                if (!state.loading && state.conversations.isEmpty()) {
                    item {
                        Text(
                            "No conversations yet. Start a private conversation from a member profile or create a group.",
                            modifier = Modifier.padding(16.dp),
                        )
                    }
                }
                items(state.conversations, key = { it.id }) { conversation ->
                    ConversationRow(
                        conversation = conversation,
                        onOpen = { viewModel.open(conversation) },
                        onArchive = { viewModel.archive(conversation) },
                        onMute = { viewModel.mute(conversation) },
                    )
                }
                if (state.archived.isNotEmpty()) {
                    item { SectionLabel("Archived") }
                    items(state.archived, key = { "archived-${it.id}" }) { conversation ->
                        ConversationRow(
                            conversation = conversation,
                            onOpen = { viewModel.open(conversation) },
                            onArchive = { viewModel.archive(conversation) },
                            onMute = { viewModel.mute(conversation) },
                        )
                    }
                }
            }
        }
    } else {
        val listState = rememberLazyListState()
        LaunchedEffect(state.messages.size) {
            if (state.messages.isNotEmpty()) {
                listState.animateScrollToItem(state.messages.lastIndex)
            }
        }
        Scaffold(
            topBar = {
                TopAppBar(
                    title = {
                        Column {
                            Text(selected.displayTitle)
                            Text(
                                "${selected.memberCount} members · ${selected.kind.replace('_', ' ')}",
                                style = MaterialTheme.typography.labelSmall,
                            )
                        }
                    },
                    navigationIcon = {
                        TextButton(onClick = viewModel::closeConversation) { Text("Back") }
                    },
                    actions = {
                        TextButton(onClick = { viewModel.mute(selected) }) {
                            Text(if (selected.mutedUntil == null) "Mute" else "Unmute")
                        }
                        if (selected.isGroup) {
                            TextButton(onClick = { showMembers = true }) { Text("Members") }
                            TextButton(onClick = { viewModel.leave(selected) }) { Text("Leave") }
                        }
                    },
                )
            },
            bottomBar = {
                Column {
                    replyTo?.let { reply ->
                        Row(
                            Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceVariant).padding(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                "Replying to ${reply.sender?.displayName ?: "message"}",
                                style = MaterialTheme.typography.bodySmall,
                                modifier = Modifier.weight(1f),
                            )
                            TextButton(onClick = { replyTo = null }) { Text("Cancel") }
                        }
                    }
                    Row(
                        Modifier.fillMaxWidth().padding(8.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        OutlinedButton(onClick = { picker.launch("*/*") }) { Text("Media +") }
                        OutlinedTextField(
                            value = draft,
                            onValueChange = { draft = it },
                            label = { Text("Message") },
                            modifier = Modifier.weight(1f),
                            maxLines = 4,
                        )
                        Button(
                            onClick = {
                                val text = draft
                                val reply = replyTo?.id
                                draft = ""
                                replyTo = null
                                viewModel.send(text, reply)
                            },
                            enabled = !state.sending && draft.isNotBlank(),
                        ) { Text(if (state.sending) "…" else "Send") }
                    }
                }
            },
        ) { padding ->
            Column(Modifier.fillMaxSize().padding(padding)) {
                state.error?.let { message ->
                    Text(
                        message,
                        color = MaterialTheme.colorScheme.error,
                        modifier = Modifier.fillMaxWidth().padding(12.dp),
                    )
                }
                LazyColumn(
                    state = listState,
                    modifier = Modifier.fillMaxSize().padding(horizontal = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (state.hasMore) {
                        item {
                            TextButton(
                                onClick = viewModel::loadOlder,
                                modifier = Modifier.fillMaxWidth(),
                            ) { Text("Load earlier messages") }
                        }
                    }
                    items(state.messages, key = { it.id }) { message ->
                        MessageBubble(
                            message = message,
                            mine = message.sender?.userId == selected.viewer,
                            onReply = { replyTo = message },
                            onMenu = { menuMessage = message },
                        )
                    }
                }
            }
        }
    }

    if (state.showRequests) {
        AlertDialog(
            onDismissRequest = { viewModel.showRequests(false) },
            title = { Text("Message requests") },
            text = {
                if (state.requests.isEmpty()) {
                    Text("No pending requests.")
                } else {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(state.requests, key = { it.id }) { request ->
                            Column {
                                Text(request.requester?.displayName ?: "Member", fontWeight = FontWeight.SemiBold)
                                Text(request.preview ?: "Wants to message you", style = MaterialTheme.typography.bodySmall)
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Button(onClick = { viewModel.acceptRequest(request) }) { Text("Accept") }
                                    OutlinedButton(onClick = { viewModel.declineRequest(request) }) { Text("Decline") }
                                }
                                HorizontalDivider()
                            }
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { viewModel.showRequests(false) }) { Text("Close") } },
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
            title = { Text("Report message") },
            text = { Text("Reports go to the safety team. The other member is not told who reported them.") },
            confirmButton = {
                TextButton(onClick = {
                    viewModel.report(target)
                    reportTarget = null
                }) { Text("Report") }
            },
            dismissButton = { TextButton(onClick = { reportTarget = null }) { Text("Cancel") } },
        )
    }

    editingMessage?.let { message ->
        AlertDialog(
            onDismissRequest = { editingMessage = null },
            title = { Text("Edit message") },
            text = {
                OutlinedTextField(
                    value = editDraft,
                    onValueChange = { editDraft = it },
                    label = { Text("Message") },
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
                ) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { editingMessage = null }) { Text("Cancel") } },
        )
    }

    menuMessage?.let { message ->
        val conversation = state.selected
        AlertDialog(
            onDismissRequest = { menuMessage = null },
            title = { Text("Message") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    TextButton(onClick = { replyTo = message; menuMessage = null }) { Text("Reply") }
                    TextButton(onClick = { viewModel.react(message); menuMessage = null }) { Text("React") }
                    if (message.sender?.userId == conversation?.viewer) {
                        TextButton(
                            onClick = {
                                editingMessage = message
                                editDraft = message.body.orEmpty()
                                menuMessage = null
                            },
                        ) { Text("Edit") }
                        TextButton(onClick = { viewModel.delete(message); menuMessage = null }) {
                            Text("Delete")
                        }
                    } else {
                        TextButton(onClick = { reportTarget = message; menuMessage = null }) { Text("Report") }
                        message.sender?.let { sender ->
                            TextButton(onClick = { viewModel.block(sender); menuMessage = null }) {
                                Text("Block ${sender.displayName}")
                            }
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { menuMessage = null }) { Text("Close") } },
        )
    }
}

@Composable
private fun SectionLabel(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.labelLarge,
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp),
    )
}

@Composable
private fun InviteRow(invite: InviteDto, onAccept: () -> Unit, onDecline: () -> Unit) {
    Column(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(invite.title ?: "Group invitation", fontWeight = FontWeight.SemiBold)
        Text(invite.inviter?.displayName ?: "A member invited you", style = MaterialTheme.typography.bodySmall)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(onClick = onAccept) { Text("Accept") }
            OutlinedButton(onClick = onDecline) { Text("Decline") }
        }
    }
}

@Composable
private fun ConversationRow(
    conversation: ConversationDto,
    onOpen: () -> Unit,
    onArchive: () -> Unit,
    onMute: () -> Unit,
) {
    Column(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(conversation.displayTitle, fontWeight = FontWeight.SemiBold)
                    if (conversation.mutedUntil != null) Text("  muted", style = MaterialTheme.typography.labelSmall)
                }
                Text(
                    conversation.lastMessagePreview ?: "No messages yet",
                    style = MaterialTheme.typography.bodySmall,
                    maxLines = 1,
                )
            }
            if (conversation.unreadCount > 0) {
                Text(
                    conversation.unreadCount.toString(),
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            TextButton(onClick = onOpen) { Text("Open") }
            TextButton(onClick = onArchive) {
                Text(if (conversation.archived) "Unarchive" else "Archive")
            }
            TextButton(onClick = onMute) { Text(if (conversation.mutedUntil == null) "Mute" else "Unmute") }
        }
        HorizontalDivider()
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
            Text(message.body.orEmpty(), style = MaterialTheme.typography.labelSmall)
            return@Column
        }
        message.body?.takeIf { it.isNotBlank() }?.let { body ->
            Text(
                body,
                modifier = Modifier
                    .background(
                        if (mine) MaterialTheme.colorScheme.primaryContainer
                        else MaterialTheme.colorScheme.surfaceVariant,
                        MaterialTheme.shapes.medium,
                    )
                    .padding(10.dp),
            )
        }
        if (message.reactions.isNotEmpty()) {
            Text(
                message.reactions.joinToString("  ") { "${it.reaction} ${it.count}" },
                style = MaterialTheme.typography.labelMedium,
            )
        }
        message.attachments.forEach { attachment ->
            val url = attachment.url
            if (url != null) {
                val uriHandler = LocalUriHandler.current
                TextButton(onClick = { uriHandler.openUri(url) }) {
                    Text(if (attachment.isVideo) "Play video" else "View image")
                }
            }
        }
        message.replyToId?.let {
            Text("Reply · ${it.take(8)}", style = MaterialTheme.typography.labelSmall)
        }
        Row {
            Text(message.createdAt.take(19).replace('T', ' '), style = MaterialTheme.typography.labelSmall)
            if (message.editedAt != null) Text(" · edited", style = MaterialTheme.typography.labelSmall)
            TextButton(onClick = onReply) { Text("Reply", style = MaterialTheme.typography.labelSmall) }
            TextButton(onClick = onMenu) { Text("More", style = MaterialTheme.typography.labelSmall) }
        }
    }
}

@Composable
private fun DirectDialog(onDismiss: () -> Unit, onStart: (String) -> Unit) {
    var memberId by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("New message") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = memberId,
                    onValueChange = { memberId = it.trim() },
                    label = { Text("Member ID") },
                    singleLine = true,
                )
                Text(
                    "Your messaging permissions decide whether this opens a conversation or sends a message request first.",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        },
        confirmButton = {
            TextButton(
                onClick = { onStart(memberId) },
                enabled = runCatching { UUID.fromString(memberId) }.isSuccess,
            ) { Text("Start") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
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
        title = { Text("Group members") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (canManage) {
                    OutlinedTextField(
                        value = subject,
                        onValueChange = { subject = it },
                        label = { Text("Group name") },
                        singleLine = true,
                    )
                    TextButton(onClick = { onRename(subject) }, enabled = subject.isNotBlank()) {
                        Text("Save group information")
                    }
                }
                LazyColumn(Modifier.height(260.dp)) {
                    items(conversation.members, key = { it.userId }) { member ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(member.displayName.ifBlank { member.username }, fontWeight = FontWeight.SemiBold)
                                Text(member.role ?: "member", style = MaterialTheme.typography.labelSmall)
                            }
                            if (canManage && member.userId != conversation.viewer) {
                                TextButton(
                                    onClick = {
                                        onRole(member, if (member.role == "admin") "member" else "admin")
                                    },
                                ) {
                                    Text(if (member.role == "admin") "Demote" else "Promote")
                                }
                                TextButton(onClick = { onRemove(member) }) { Text("Remove") }
                            }
                        }
                    }
                }
                if (canManage) {
                    OutlinedTextField(
                        value = memberId,
                        onValueChange = { memberId = it.trim() },
                        label = { Text("Add member by ID") },
                        singleLine = true,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        TextButton(
                            onClick = { onAdd(memberId) },
                            enabled = runCatching { UUID.fromString(memberId) }.isSuccess,
                        ) { Text("Add member") }
                        TextButton(
                            onClick = { onInvite(memberId) },
                            enabled = runCatching { UUID.fromString(memberId) }.isSuccess,
                        ) { Text("Send invite") }
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text("Close") } },
    )
}

@Composable
private fun GroupDialog(onDismiss: () -> Unit, onCreate: (String, List<String>) -> Unit) {
    var subject by remember { mutableStateOf("") }
    var members by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("New group") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = subject,
                    onValueChange = { subject = it },
                    label = { Text("Group name") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = members,
                    onValueChange = { members = it },
                    label = { Text("Member IDs, comma separated") },
                    minLines = 2,
                )
                Text(
                    "Invited members are pending until they accept and see no history from before they joined.",
                    style = MaterialTheme.typography.bodySmall,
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
            ) { Text("Create") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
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
