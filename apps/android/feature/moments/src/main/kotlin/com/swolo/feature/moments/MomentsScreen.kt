package com.swolo.feature.moments

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.view.PreviewView
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.hilt.navigation.compose.hiltViewModel
import java.net.URL

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MomentsScreen(
    clubId: String? = null,
    viewModel: MomentViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsState()
    var cameraOpen by remember { mutableStateOf(false) }

    LaunchedEffect(clubId) { viewModel.load(clubId) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(if (clubId == null) "Moments" else "Club Moments") },
                actions = {
                    TextButton(onClick = { cameraOpen = true }) { Text("Capture") }
                    TextButton(onClick = { viewModel.load(clubId) }) { Text("Refresh") }
                },
            )
        },
    ) { padding ->
        LazyColumn(
            Modifier.fillMaxSize().padding(padding),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            state.prompt?.let { prompt ->
                item {
                    Column(
                        Modifier.fillMaxWidth().padding(horizontal = 16.dp)
                            .background(MaterialTheme.colorScheme.primaryContainer, MaterialTheme.shapes.medium)
                            .padding(12.dp),
                    ) {
                        Text("TODAY'S PROMPT", style = MaterialTheme.typography.labelSmall)
                        Text(prompt.text, style = MaterialTheme.typography.titleMedium)
                        Text("Optional. Share only if you want to.", style = MaterialTheme.typography.bodySmall)
                    }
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
            if (state.loading && state.moments.isEmpty()) {
                item {
                    Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator()
                    }
                }
            }
            if (!state.loading && state.moments.isEmpty()) {
                item {
                    Text(
                        "No Moments yet. Capture a genuine moment from your training — dual camera where supported, rapid sequential front-and-back where not.",
                        modifier = Modifier.padding(16.dp),
                    )
                }
            }
            items(state.moments, key = { it.id }) { moment ->
                MomentCard(
                    moment = moment,
                    onReact = { viewModel.react(moment) },
                    onComments = { viewModel.openComments(moment) },
                    onDelete = { viewModel.delete(moment) },
                    onReport = { viewModel.report(moment) },
                )
            }
            if (state.hasMore) {
                item {
                    TextButton(onClick = viewModel::loadMore, modifier = Modifier.fillMaxWidth()) {
                        Text("Load more")
                    }
                }
            }
        }
    }

    if (cameraOpen) {
        MomentCameraScreen(
            prompt = state.prompt,
            clubId = clubId,
            publishing = state.publishing,
            error = state.error,
            onDismiss = { cameraOpen = false },
            onPublish = { capture, visibility, caption, club ->
                viewModel.publish(capture, visibility, caption, club) { cameraOpen = false }
            },
        )
    }

    state.commentsMoment?.let { moment ->
        CommentDialog(
            comments = state.comments,
            onDismiss = viewModel::closeComments,
            onComment = { viewModel.comment(moment, it) },
            onDelete = viewModel::deleteComment,
        )
    }
}

@Composable
private fun MomentCard(
    moment: MomentDto,
    onReact: () -> Unit,
    onComments: () -> Unit,
    onDelete: () -> Unit,
    onReport: () -> Unit,
) {
    Column(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(moment.author?.displayName ?: "SWOLO member", fontWeight = FontWeight.SemiBold)
                Text(
                    "${moment.capturedAt.take(19).replace('T', ' ')} · ${moment.captureMode.replace('_', ' ')}",
                    style = MaterialTheme.typography.labelSmall,
                )
            }
            TextButton(onClick = onReport) { Text("Report") }
            TextButton(onClick = onDelete) { Text("Delete") }
        }
        val rear = moment.media.firstOrNull { it.lens == "rear" } ?: moment.media.firstOrNull()
        val front = moment.media.firstOrNull { it.lens == "front" }
        Box {
            rear?.url?.let {
                RemoteMomentImage(it, Modifier.fillMaxWidth().height(340.dp))
            }
            front?.url?.let {
                RemoteMomentImage(
                    it,
                    Modifier.width(110.dp).height(150.dp).padding(8.dp),
                )
            }
        }
        moment.caption?.takeIf { it.isNotBlank() }?.let { Text(it) }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = onReact) {
                Text(if (moment.viewerReacted) "♥ ${moment.reactionCount}" else "♡ ${moment.reactionCount}")
            }
            TextButton(onClick = onComments) { Text("Comments ${moment.commentCount}") }
            Text(moment.visibility, style = MaterialTheme.typography.labelSmall)
        }
        HorizontalDivider()
    }
}

@Composable
private fun RemoteMomentImage(url: String, modifier: Modifier = Modifier) {
    val bitmap by produceState<Bitmap?>(null, url) {
        value = runCatching {
            URL(url).openConnection().getInputStream().use { BitmapFactory.decodeStream(it) }
        }.getOrNull()
    }
    bitmap?.let {
        Image(
            bitmap = it.asImageBitmap(),
            contentDescription = "Moment photo",
            modifier = modifier,
            contentScale = ContentScale.Crop,
        )
    } ?: Box(modifier.background(MaterialTheme.colorScheme.surfaceVariant))
}

@Composable
private fun MomentCameraScreen(
    prompt: PromptDto?,
    clubId: String?,
    publishing: Boolean,
    error: String?,
    onDismiss: () -> Unit,
    onPublish: (CapturedMoment, String, String, String?) -> Unit,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val primaryView = remember { PreviewView(context).apply { scaleType = PreviewView.ScaleType.FILL_CENTER } }
    val secondaryView = remember { PreviewView(context).apply { scaleType = PreviewView.ScaleType.FILL_CENTER } }
    val controller = remember {
        MomentCameraController(context, lifecycleOwner, primaryView, secondaryView)
    }
    var permitted by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED,
        )
    }
    var ready by remember { mutableStateOf(false) }
    var supportsDual by remember { mutableStateOf(false) }
    var captured by remember { mutableStateOf<CapturedMoment?>(null) }
    var captureError by remember { mutableStateOf<String?>(null) }
    var publishOpen by remember { mutableStateOf(false) }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted -> permitted = granted }

    LaunchedEffect(permitted) {
        if (permitted) {
            controller.start { ok ->
                ready = ok
                supportsDual = controller.supportsConcurrent
                if (!ok) captureError = "The camera could not start on this device."
            }
        }
    }
    DisposableEffect(Unit) {
        onDispose { controller.stop() }
    }

    if (!permitted) {
        Column(
            Modifier.fillMaxSize().background(Color.Black).padding(24.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                "SWOLO needs camera access to capture a Moment. You can keep using the feed without it.",
                color = Color.White,
            )
            Button(onClick = { permissionLauncher.launch(Manifest.permission.CAMERA) }) {
                Text("Allow camera")
            }
            TextButton(onClick = onDismiss) { Text("Back", color = Color.White) }
        }
        return
    }

    Box(Modifier.fillMaxSize().background(Color.Black)) {
        if (captured == null) {
            AndroidView(factory = { primaryView }, modifier = Modifier.fillMaxSize())
            if (supportsDual) {
                AndroidView(
                    factory = { secondaryView },
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(16.dp)
                        .width(110.dp)
                        .height(150.dp),
                )
            }
            Column(
                Modifier.fillMaxSize().padding(16.dp),
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    TextButton(onClick = onDismiss) { Text("Close", color = Color.White) }
                    Text(
                        if (supportsDual) "Dual camera available" else "Sequential camera mode",
                        color = Color.White,
                        style = MaterialTheme.typography.labelMedium,
                        modifier = Modifier.weight(1f),
                    )
                }
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    prompt?.let {
                        Text(it.text, color = Color.White, style = MaterialTheme.typography.titleMedium)
                    }
                    Text(
                        if (supportsDual) {
                            "Front and rear capture together."
                        } else {
                            "This device captures front and rear one after the other. Hold still between shots."
                        },
                        color = Color.White.copy(alpha = 0.8f),
                        style = MaterialTheme.typography.bodySmall,
                    )
                    captureError?.let { Text(it, color = Color(0xFFFF8A80)) }
                    if (!ready) {
                        CircularProgressIndicator(color = Color.White)
                    }
                    Button(
                        onClick = {
                            captureError = null
                            controller.capture(
                                onCaptured = { result -> captured = result },
                                onError = { captureError = it },
                            )
                        },
                        enabled = ready,
                    ) { Text("Capture Moment") }
                }
            }
        } else {
            val result = captured!!
            Column(
                Modifier.fillMaxSize().padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    TextButton(onClick = {
                        captured = null
                        controller.start { ready = it }
                    }) { Text("Retake", color = Color.White) }
                    Text(
                        when (result.mode) {
                            "dual" -> "Dual capture"
                            "sequential" -> "Sequential capture"
                            else -> "Single capture"
                        },
                        color = Color.White,
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(onClick = { publishOpen = true }) { Text("Publish", color = Color.White) }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    result.rear?.let { bytes ->
                        BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.let { bitmap ->
                            Image(
                                bitmap = bitmap.asImageBitmap(),
                                contentDescription = "Rear capture preview",
                                modifier = Modifier.weight(1f).fillMaxHeight(0.7f),
                                contentScale = ContentScale.Crop,
                            )
                        }
                    }
                    result.front?.let { bytes ->
                        BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.let { bitmap ->
                            Image(
                                bitmap = bitmap.asImageBitmap(),
                                contentDescription = "Front capture preview",
                                modifier = Modifier.width(120.dp).height(180.dp),
                                contentScale = ContentScale.Crop,
                            )
                        }
                    }
                }
                Text(
                    "Captured ${result.capturedAt.take(19).replace('T', ' ')}. The timestamp is stored with the Moment.",
                    color = Color.White.copy(alpha = 0.7f),
                    style = MaterialTheme.typography.labelSmall,
                )
                error?.let { Text(it, color = Color(0xFFFF8A80)) }
            }
        }
    }

    if (publishOpen && captured != null) {
        PublishDialog(
            prompt = prompt,
            clubId = clubId,
            publishing = publishing,
            error = error,
            onDismiss = { publishOpen = false },
            onPublish = { visibility, caption, club ->
                onPublish(captured!!, visibility, caption, club)
            },
        )
    }
}

@Composable
private fun PublishDialog(
    prompt: PromptDto?,
    clubId: String?,
    publishing: Boolean,
    error: String?,
    onDismiss: () -> Unit,
    onPublish: (String, String, String?) -> Unit,
) {
    var caption by remember { mutableStateOf("") }
    var visibility by remember { mutableStateOf("followers") }
    var clubText by remember { mutableStateOf(clubId.orEmpty()) }
    AlertDialog(
        onDismissRequest = { if (!publishing) onDismiss() },
        title = { Text("Publish Moment") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                prompt?.let { Text(it.text, style = MaterialTheme.typography.bodySmall) }
                OutlinedTextField(
                    value = caption,
                    onValueChange = { caption = it },
                    label = { Text("Caption") },
                    minLines = 2,
                    modifier = Modifier.fillMaxWidth(),
                )
                Text("Audience", style = MaterialTheme.typography.labelLarge)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(
                        "followers" to "Followers",
                        "connections" to "Connections",
                        "public" to "Everyone",
                        "club" to "Club",
                    ).forEach { (value, label) ->
                        FilterChip(
                            selected = visibility == value,
                            onClick = { visibility = value },
                            label = { Text(label) },
                        )
                    }
                }
                if (visibility == "club" || clubId != null) {
                    OutlinedTextField(
                        value = clubText,
                        onValueChange = { clubText = it },
                        label = { Text("Club ID") },
                        enabled = clubId == null,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                Text(
                    "Club Moments are visible only to members. The server checks membership before publishing and reading.",
                    style = MaterialTheme.typography.bodySmall,
                )
                error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val club = clubId ?: clubText.trim().ifBlank { null }
                    onPublish(visibility, caption, club)
                },
                enabled = !publishing && (visibility != "club" || clubId != null || clubText.isNotBlank()),
            ) { Text(if (publishing) "Publishing…" else "Publish") }
        },
        dismissButton = { TextButton(onClick = onDismiss, enabled = !publishing) { Text("Back") } },
    )
}

@Composable
private fun CommentDialog(
    comments: List<MomentCommentDto>,
    onDismiss: () -> Unit,
    onComment: (String) -> Unit,
    onDelete: (MomentCommentDto) -> Unit,
) {
    var draft by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Comments") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (comments.isEmpty()) {
                    Text("No comments yet.")
                } else {
                    LazyColumn(Modifier.height(300.dp)) {
                        items(comments, key = { it.id }) { comment ->
                            Column {
                                Text(comment.author?.displayName ?: "Member", fontWeight = FontWeight.SemiBold)
                                Text(comment.body)
                                TextButton(onClick = { onDelete(comment) }) { Text("Delete") }
                                HorizontalDivider()
                            }
                        }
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
                            draft = ""
                            onComment(text)
                        },
                        enabled = draft.isNotBlank(),
                    ) { Text("Send") }
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text("Close") } },
    )
}
