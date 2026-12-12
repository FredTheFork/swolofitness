package com.swolo.feature.feed

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import android.widget.MediaController
import android.widget.VideoView
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.aspectRatio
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
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Create
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import androidx.compose.ui.viewinterop.AndroidView
import androidx.hilt.navigation.compose.hiltViewModel
import com.swolo.core.ui.components.SwoloAvatar
import com.swolo.core.ui.components.SwoloBackground
import com.swolo.core.ui.components.SwoloCard
import com.swolo.core.ui.components.SwoloChip
import com.swolo.core.ui.components.SwoloEmpty
import com.swolo.core.ui.components.SwoloHeader
import com.swolo.core.ui.components.SwoloIconButton
import com.swolo.core.ui.components.SwoloLoading
import com.swolo.core.ui.components.SwoloNotice
import com.swolo.core.ui.components.SwoloPillTabs
import com.swolo.core.ui.components.SwoloSecondaryButton
import com.swolo.core.ui.theme.SwoloColors
import com.swolo.core.ui.theme.SwoloRadius
import com.swolo.core.ui.theme.SwoloSpacing
import java.net.URL

@Composable
fun FeedScreen(
    onOpenAlerts: () -> Unit = {},
    viewModel: FeedViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsState()
    var composerOpen by remember { mutableStateOf(false) }
    var topicOpen by remember { mutableStateOf(false) }
    var sharePost by remember { mutableStateOf<PostDto?>(null) }

    SwoloBackground {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(top = 8.dp, bottom = SwoloSpacing.BottomBarInset),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            item {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = SwoloSpacing.Screen),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    SwoloHeader(title = "Feed", eyebrow = "Today") {
                        SwoloIconButton(
                            icon = Icons.Filled.Notifications,
                            contentDescription = "Alerts",
                            onClick = onOpenAlerts,
                        )
                        SwoloIconButton(
                            icon = Icons.Filled.Create,
                            contentDescription = "New post",
                            onClick = { composerOpen = true },
                        )
                    }
                    SwoloPillTabs(
                        items = listOf("For you", "Following", "Saved"),
                        selectedIndex = when (state.scope) {
                            "home" -> 0
                            "following" -> 1
                            "saved" -> 2
                            else -> -1
                        },
                        onSelect = { index ->
                            viewModel.setScope(
                                when (index) {
                                    0 -> "home"
                                    1 -> "following"
                                    else -> "saved"
                                },
                            )
                        },
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        SwoloChip(text = "Open a feed", selected = false, onClick = { topicOpen = true })
                        SwoloChip(text = "Refresh", selected = false, onClick = { viewModel.load() })
                    }
                }
            }
            state.error?.let { message ->
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = SwoloSpacing.Screen),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(Modifier.weight(1f)) {
                            SwoloNotice(text = message, isError = true)
                        }
                        TextButton(onClick = viewModel::clearNotice) { Text("Dismiss") }
                    }
                }
            }
            state.notice?.let { message ->
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = SwoloSpacing.Screen),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(Modifier.weight(1f)) {
                            SwoloNotice(text = message)
                        }
                        TextButton(onClick = viewModel::clearNotice) { Text("Dismiss") }
                    }
                }
            }
            if (state.loading && state.posts.isEmpty()) {
                item { SwoloLoading() }
            }
            if (!state.loading && state.posts.isEmpty()) {
                item {
                    SwoloEmpty(
                        title = "Nothing here yet",
                        message = "Share a training update or follow members to fill this feed.",
                        modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
                    )
                }
            }
            items(state.posts, key = { it.id }) { post ->
                PostCard(
                    post = post,
                    modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
                    onReact = { viewModel.react(post) },
                    onComment = { viewModel.openComments(post) },
                    onSave = {
                        if (post.viewerSaved || state.scope == "saved") {
                            viewModel.unsave(post)
                        } else {
                            viewModel.save(post)
                        }
                    },
                    onShare = { sharePost = post },
                    onHide = { viewModel.hide(post) },
                    onDelete = { viewModel.delete(post) },
                    onMute = { viewModel.mute(post) },
                    onBlock = { viewModel.block(post) },
                    onReport = { viewModel.report(post) },
                )
            }
            if (state.hasMore) {
                item {
                    SwoloSecondaryButton(
                        text = "Load more",
                        onClick = viewModel::loadMore,
                        modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
                    )
                }
            }
        }
    }

    if (composerOpen) {
        ComposerDialog(
            publishing = state.publishing,
            progress = state.uploadProgress,
            onDismiss = { composerOpen = false },
            onPublish = { draft ->
                viewModel.publish(draft) { composerOpen = false }
            },
        )
    }

    sharePost?.let { post ->
        ShareDialog(
            onDismiss = { sharePost = null },
            onShare = { conversationId ->
                sharePost = null
                viewModel.share(post, conversationId)
            },
        )
    }

    if (topicOpen) {
        FeedTopicDialog(
            onDismiss = { topicOpen = false },
            onOpen = { path ->
                topicOpen = false
                viewModel.setScope(path)
            },
        )
    }

    state.commentPost?.let { post ->
        CommentDialog(
            comments = state.comments,
            onDismiss = viewModel::closeComments,
            onComment = { body, parent -> viewModel.comment(post, body, parent) },
            onDelete = viewModel::deleteComment,
        )
    }
}

@Composable
private fun PostCard(
    post: PostDto,
    modifier: Modifier = Modifier,
    onReact: () -> Unit,
    onComment: () -> Unit,
    onSave: () -> Unit,
    onShare: () -> Unit,
    onHide: () -> Unit,
    onDelete: () -> Unit,
    onMute: () -> Unit,
    onBlock: () -> Unit,
    onReport: () -> Unit,
) {
    var menu by remember { mutableStateOf(false) }
    // A post is one surface with a full-bleed photograph, so it composes the
    // card shape directly instead of using the padded SwoloCard.
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(SwoloRadius.Card))
            .background(SwoloColors.InkElevated)
            .border(1.dp, SwoloColors.Hairline, RoundedCornerShape(SwoloRadius.Card)),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 18.dp, vertical = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            SwoloAvatar(initialsOf(post.author?.displayName ?: "SWOLO member"))
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text(
                    text = post.author?.displayName ?: "SWOLO member",
                    style = MaterialTheme.typography.titleLarge,
                    color = SwoloColors.TextPrimary,
                )
                Text(
                    text = "@${post.author?.username ?: "member"} · " +
                        post.createdAt.take(10),
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextTertiary,
                )
            }
            Box {
                Text(
                    text = "•••",
                    style = MaterialTheme.typography.titleLarge,
                    color = SwoloColors.TextSecondary,
                    modifier = Modifier
                        .clip(CircleShape)
                        .clickable { menu = true }
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                )
                DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                    DropdownMenuItem(text = { Text("Hide post") }, onClick = { menu = false; onHide() })
                    DropdownMenuItem(text = { Text("Report") }, onClick = { menu = false; onReport() })
                    if (post.author != null) {
                        DropdownMenuItem(
                            text = { Text("Mute ${post.author.displayName}") },
                            onClick = { menu = false; onMute() },
                        )
                        DropdownMenuItem(
                            text = { Text("Block ${post.author.displayName}") },
                            onClick = { menu = false; onBlock() },
                        )
                    }
                    DropdownMenuItem(
                        text = { Text("Remove my post") },
                        onClick = { menu = false; onDelete() },
                    )
                }
            }
        }
        if (post.body.isNotBlank()) {
            Text(
                text = post.body,
                style = MaterialTheme.typography.bodyLarge,
                color = SwoloColors.TextPrimary,
                modifier = Modifier.padding(start = 18.dp, end = 18.dp),
            )
        }
        if (post.hashtags.isNotEmpty()) {
            Text(
                text = post.hashtags.joinToString(" ") { "#$it" },
                style = MaterialTheme.typography.labelMedium,
                color = SwoloColors.Accent,
                modifier = Modifier.padding(start = 18.dp, end = 18.dp),
            )
        }
        if (post.media.isNotEmpty()) {
            // The reference feed runs photography to the card edge, so the single
            // item is a portrait crop with no gutter.
            Spacer(Modifier.height(12.dp))
            if (post.media.size == 1) {
                RemoteMedia(
                    media = post.media.first(),
                    modifier = Modifier
                        .fillMaxWidth()
                        .aspectRatio(4f / 5f)
                        .padding(top = 2.dp),
                )
            } else {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(post.media, key = { it.id }) { media ->
                        RemoteMedia(
                            media = media,
                            modifier = Modifier
                                .height(260.dp)
                                .fillMaxWidth(0.82f),
                        )
                    }
                }
            }
        }
        Spacer(Modifier.height(12.dp))
        HorizontalDivider(color = SwoloColors.Hairline)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 14.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            FeedAction(
                label = if (post.viewerReacted) "♥ ${post.reactionTotal}" else "♡ ${post.reactionTotal}",
                active = post.viewerReacted,
                onClick = onReact,
            )
            FeedAction(label = "Comments ${post.commentCount}", onClick = onComment)
            FeedAction(
                label = if (post.viewerSaved) "Saved" else "Save",
                active = post.viewerSaved,
                onClick = onSave,
            )
            FeedAction(label = "Share", onClick = onShare)
        }
    }
}

/** Compact post action in the shared square language. */
@Composable
private fun FeedAction(
    label: String,
    onClick: () -> Unit,
    active: Boolean = false,
) {
    Text(
        text = label.uppercase(),
        style = MaterialTheme.typography.labelMedium,
        color = if (active) SwoloColors.Tan else SwoloColors.TextSecondary,
        modifier = Modifier
            .clip(RoundedCornerShape(SwoloRadius.Chip))
            .background(if (active) SwoloColors.Tan.copy(alpha = 0.10f) else Color.Transparent)
            .border(
                1.dp,
                if (active) SwoloColors.Tan.copy(alpha = 0.35f) else SwoloColors.HairlineStrong,
                RoundedCornerShape(SwoloRadius.Chip),
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 7.dp),
    )
}

private fun initialsOf(name: String): String =
    name.split(' ')
        .mapNotNull { part -> part.firstOrNull() }
        .take(2)
        .joinToString("")

@Composable
private fun RemoteMedia(media: PostMediaDto, modifier: Modifier = Modifier) {
    if (media.isVideo) {
        val playback = media.playbackUrl
        if (playback == null) {
            Box(modifier.background(MaterialTheme.colorScheme.surface))
            return
        }
        AndroidView(
            factory = { context ->
                VideoView(context).apply {
                    setVideoURI(Uri.parse(playback))
                    val controls = MediaController(context)
                    controls.setAnchorView(this)
                    setMediaController(controls)
                }
            },
            update = { view ->
                if (view.tag != playback) {
                    view.tag = playback
                    view.setVideoURI(Uri.parse(playback))
                }
            },
            modifier = modifier,
        )
        return
    }
    val url = media.url ?: return
    val bitmap by produceState<Bitmap?>(initialValue = null, url) {
        // Network and bitmap decode must never run on the main dispatcher; doing
        // so threw NetworkOnMainThreadException, which runCatching hid, so every
        // remote photo stayed blank.
        value = withContext(Dispatchers.IO) {
            runCatching {
                URL(url).openConnection().getInputStream().use { BitmapFactory.decodeStream(it) }
            }.getOrNull()
        }
    }
    bitmap?.let {
        Image(
            bitmap = it.asImageBitmap(),
            contentDescription = "Post photo",
            modifier = modifier,
            contentScale = ContentScale.Crop,
        )
    } ?: Box(modifier.background(MaterialTheme.colorScheme.surface))
}

@Composable
private fun ComposerDialog(
    publishing: Boolean,
    progress: String?,
    onDismiss: () -> Unit,
    onPublish: (PostDraft) -> Unit,
) {
    val context = LocalContext.current
    var body by remember { mutableStateOf("") }
    var visibility by remember { mutableStateOf("public") }
    var media by remember { mutableStateOf<List<Pair<ByteArray, String>>>(emptyList()) }
    var tooLarge by remember { mutableStateOf(false) }
    var venueId by remember { mutableStateOf("") }
    var clubId by remember { mutableStateOf("") }
    var crewId by remember { mutableStateOf("") }
    var eventId by remember { mutableStateOf("") }
    var activityId by remember { mutableStateOf("") }
    var hashtags by remember { mutableStateOf("") }
    var mentions by remember { mutableStateOf("") }
    var validation by remember { mutableStateOf<String?>(null) }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.GetMultipleContents()) { uris ->
        tooLarge = false
        media = uris.take(4).mapNotNull { uri ->
            readBytes(context, uri)?.let { it to (context.contentResolver.getType(uri) ?: "image/jpeg") }
        }
        if (uris.size > 4) tooLarge = true
    }
    val isUuid = { value: String -> runCatching { java.util.UUID.fromString(value) }.isSuccess }
    AlertDialog(
        onDismissRequest = { if (!publishing) onDismiss() },
        title = { Text("New post") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = body,
                    onValueChange = { body = it },
                    label = { Text("What did you train today?") },
                    minLines = 3,
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(
                        "public" to "Everyone",
                        "followers" to "Followers",
                        "connections" to "Connections",
                        "club" to "Club",
                        "crew" to "Crew",
                        "event" to "Event",
                    ).forEach { (value, label) ->
                        FilterChip(
                            selected = visibility == value,
                            onClick = { visibility = value },
                            label = { Text(label) },
                        )
                    }
                }
                OutlinedTextField(
                    value = venueId,
                    onValueChange = { venueId = it.trim() },
                    label = { Text("Venue ID (optional)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = activityId,
                    onValueChange = { activityId = it.trim() },
                    label = { Text("Completed activity ID (optional)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                when (visibility) {
                    "club" -> OutlinedTextField(
                        value = clubId,
                        onValueChange = { clubId = it.trim() },
                        label = { Text("Club ID (required)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    "crew" -> OutlinedTextField(
                        value = crewId,
                        onValueChange = { crewId = it.trim() },
                        label = { Text("Crew ID (required)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    "event" -> OutlinedTextField(
                        value = eventId,
                        onValueChange = { eventId = it.trim() },
                        label = { Text("Event ID (required)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                OutlinedTextField(
                    value = hashtags,
                    onValueChange = { hashtags = it },
                    label = { Text("Hashtags, comma separated") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = mentions,
                    onValueChange = { mentions = it },
                    label = { Text("Mentioned member IDs, comma separated") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedButton(onClick = { picker.launch("*/*") }) {
                    Text("Add photos or videos (${media.size}/4)")
                }
                if (tooLarge) Text("Up to four media items can be attached.", color = MaterialTheme.colorScheme.error)
                validation?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                Text(progress ?: "Posts pass the baseline text and media moderation checks before publication.")
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    if (visibility in setOf("club", "crew", "event")) {
                        val required = when (visibility) {
                            "club" -> clubId
                            "crew" -> crewId
                            else -> eventId
                        }
                        if (required.isEmpty()) {
                            validation = "A ${visibility}-only post needs its ${visibility} ID."
                            return@Button
                        }
                        if (!isUuid(required)) {
                            validation = "Enter a valid ID for the selected audience."
                            return@Button
                        }
                    }
                    onPublish(
                        PostDraft(
                            body = body,
                            visibility = visibility,
                            media = media,
                            venueId = venueId.takeIf { isUuid(it) },
                            clubId = clubId.takeIf { isUuid(it) },
                            crewId = crewId.takeIf { isUuid(it) },
                            eventId = eventId.takeIf { isUuid(it) },
                            activityNodeId = activityId.takeIf { isUuid(it) },
                            hashtags = hashtags.split(',', ' ')
                                .map { it.trim().trimStart('#') }
                                .filter { it.isNotEmpty() },
                            mentionUserIds = mentions.split(',')
                                .map { it.trim() }
                                .filter { isUuid(it) },
                        ),
                    )
                },
                enabled = !publishing && (body.isNotBlank() || media.isNotEmpty()),
            ) { Text(if (publishing) "Posting…" else "Post") }
        },
        dismissButton = { TextButton(onClick = onDismiss, enabled = !publishing) { Text("Cancel") } },
    )
}

@Composable
private fun ShareDialog(onDismiss: () -> Unit, onShare: (String) -> Unit) {
    var conversationId by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Share post") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = conversationId,
                    onValueChange = { conversationId = it.trim() },
                    label = { Text("Conversation ID") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Text(
                    "Only members of that conversation can open the shared post, and the backend rechecks the post's audience.",
                    style = MaterialTheme.typography.labelSmall,
                )
            }
        },
        confirmButton = {
            Button(
                onClick = { onShare(conversationId) },
                enabled = runCatching { java.util.UUID.fromString(conversationId) }.isSuccess,
            ) { Text("Share") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun FeedTopicDialog(
    onDismiss: () -> Unit,
    onOpen: (String) -> Unit,
) {
    var kind by remember { mutableStateOf("clubs") }
    var id by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Open a feed") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(
                    "clubs" to "Club",
                    "crews" to "Crew",
                    "venues" to "Venue",
                    "users" to "Profile",
                    "events" to "Event",
                ).forEach { (value, label) ->
                    FilterChip(
                        selected = kind == value,
                        onClick = { kind = value },
                        label = { Text(label) },
                    )
                }
                OutlinedTextField(
                    value = id,
                    onValueChange = { id = it.trim() },
                    label = { Text("${kind.dropLast(1).replaceFirstChar { it.uppercase() }} ID") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Text(
                    "The backend checks membership or audience before returning posts or media.",
                    style = MaterialTheme.typography.labelSmall,
                )
            }
        },
        confirmButton = {
            Button(
                onClick = { onOpen("$kind/$id") },
                enabled = runCatching { java.util.UUID.fromString(id) }.isSuccess,
            ) { Text("Open") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun CommentDialog(
    comments: List<CommentDto>,
    onDismiss: () -> Unit,
    onComment: (String, String?) -> Unit,
    onDelete: (CommentDto) -> Unit,
) {
    var draft by remember { mutableStateOf("") }
    var replyTo by remember { mutableStateOf<CommentDto?>(null) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Comments") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (comments.isEmpty()) {
                    Text("No comments yet.")
                } else {
                    LazyColumn(modifier = Modifier.height(320.dp)) {
                        items(comments, key = { it.id }) { comment ->
                            Column(Modifier.padding(vertical = 4.dp)) {
                                Text(comment.author?.displayName ?: "Member", fontWeight = FontWeight.SemiBold)
                                Text(comment.body)
                                Row {
                                    TextButton(onClick = { replyTo = comment }) { Text("Reply") }
                                    TextButton(onClick = { onDelete(comment) }) { Text("Delete") }
                                }
                                HorizontalDivider()
                            }
                        }
                    }
                }
                replyTo?.let { reply ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Replying to ${reply.author?.displayName ?: "comment"}", modifier = Modifier.weight(1f))
                        TextButton(onClick = { replyTo = null }) { Text("Cancel") }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(
                        value = draft,
                        onValueChange = { draft = it },
                        label = { Text("Add a comment") },
                        modifier = Modifier.weight(1f),
                        maxLines = 3,
                    )
                    Button(
                        onClick = {
                            val text = draft
                            val parent = replyTo?.id
                            draft = ""
                            replyTo = null
                            onComment(text, parent)
                        },
                        enabled = draft.isNotBlank(),
                    ) { Text("Send") }
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text("Close") } },
    )
}

private fun readBytes(context: Context, uri: Uri): ByteArray? {
    val size = context.contentResolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use {
        if (it.moveToFirst()) it.getLong(0) else null
    }
    if (size != null && size > 25L * 1024 * 1024) return null
    return context.contentResolver.openInputStream(uri)?.use { input -> input.readBytes() }
        ?.takeIf { it.size <= 25 * 1024 * 1024 }
}
