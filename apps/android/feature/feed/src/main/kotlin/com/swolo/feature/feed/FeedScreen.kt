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
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import java.net.URL

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FeedScreen(viewModel: FeedViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsState()
    var composerOpen by remember { mutableStateOf(false) }
    var topicOpen by remember { mutableStateOf(false) }
    var sharePost by remember { mutableStateOf<PostDto?>(null) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Feed") },
                actions = {
                    TextButton(onClick = { composerOpen = true }) { Text("New post") }
                },
            )
        },
    ) { padding ->
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(padding),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item {
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    FilterChip(
                        selected = state.scope == "home",
                        onClick = { viewModel.setScope("home") },
                        label = { Text("Home") },
                    )
                    FilterChip(
                        selected = state.scope == "following",
                        onClick = { viewModel.setScope("following") },
                        label = { Text("Following") },
                    )
                    OutlinedButton(onClick = { topicOpen = true }) { Text("Feeds") }
                    OutlinedButton(onClick = { viewModel.load() }) { Text("Refresh") }
                }
            }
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
            if (state.loading && state.posts.isEmpty()) {
                item {
                    Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator()
                    }
                }
            }
            if (!state.loading && state.posts.isEmpty()) {
                item {
                    Text(
                        "No posts yet. Share a training update or follow members to fill this feed.",
                        modifier = Modifier.padding(16.dp),
                    )
                }
            }
            items(state.posts, key = { it.id }) { post ->
                PostCard(
                    post = post,
                    onReact = { viewModel.react(post) },
                    onComment = { viewModel.openComments(post) },
                    onSave = { viewModel.save(post) },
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
                    TextButton(
                        onClick = viewModel::loadMore,
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Load more") }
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
    Column(
        Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp)
            .background(MaterialTheme.colorScheme.surfaceVariant, MaterialTheme.shapes.medium)
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(post.author?.displayName ?: "SWOLO member", fontWeight = FontWeight.SemiBold)
                Text(
                    "@${post.author?.username ?: "member"} · ${post.createdAt.take(19).replace('T', ' ')}",
                    style = MaterialTheme.typography.labelSmall,
                )
            }
            Box {
                TextButton(onClick = { menu = true }) { Text("•••") }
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
        if (post.body.isNotBlank()) Text(post.body)
        if (post.hashtags.isNotEmpty()) {
            Text(post.hashtags.joinToString(" ") { "#$it" }, style = MaterialTheme.typography.labelMedium)
        }
        if (post.media.isNotEmpty()) {
            if (post.media.size == 1) {
                RemoteMedia(post.media.first(), modifier = Modifier.fillMaxWidth().height(280.dp))
            } else {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(post.media, key = { it.id }) { media ->
                        RemoteMedia(media, modifier = Modifier.height(220.dp).fillMaxWidth(0.8f))
                    }
                }
            }
        }
        HorizontalDivider()
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = onReact) {
                Text(if (post.viewerReacted) "♥ ${post.reactionTotal}" else "♡ ${post.reactionTotal}")
            }
            TextButton(onClick = onComment) { Text("Comments ${post.commentCount}") }
            TextButton(onClick = onSave) { Text(if (post.viewerSaved) "Saved" else "Save") }
            TextButton(onClick = onShare) { Text("Share") }
            Text("${post.visibility} · ${post.sharedCount} shares", style = MaterialTheme.typography.labelSmall)
        }
    }
}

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
        value = runCatching {
            URL(url).openConnection().getInputStream().use { BitmapFactory.decodeStream(it) }
        }.getOrNull()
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
