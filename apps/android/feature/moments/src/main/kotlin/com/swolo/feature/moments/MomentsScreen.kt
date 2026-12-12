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
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.hilt.navigation.compose.hiltViewModel
import com.swolo.core.ui.components.SwoloAvatar
import com.swolo.core.ui.components.SwoloBackground
import com.swolo.core.ui.components.SwoloCard
import com.swolo.core.ui.components.SwoloCardShape
import com.swolo.core.ui.components.SwoloChip
import com.swolo.core.ui.components.SwoloEmpty
import com.swolo.core.ui.components.SwoloField
import com.swolo.core.ui.components.SwoloHeader
import com.swolo.core.ui.components.SwoloIconButton
import com.swolo.core.ui.components.SwoloLoading
import com.swolo.core.ui.components.SwoloNotice
import com.swolo.core.ui.components.SwoloPaperCard
import com.swolo.core.ui.components.SwoloPrimaryButton
import com.swolo.core.ui.components.SwoloSecondaryButton
import com.swolo.core.ui.theme.SwoloColors
import com.swolo.core.ui.theme.SwoloRadius
import com.swolo.core.ui.theme.SwoloSpacing
import java.net.URL

@Composable
fun MomentsScreen(
    clubId: String? = null,
    viewerId: String? = null,
    viewModel: MomentViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsState()
    var cameraOpen by remember { mutableStateOf(false) }

    LaunchedEffect(clubId) { viewModel.load(clubId) }

    SwoloBackground {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(
                start = SwoloSpacing.Screen,
                end = SwoloSpacing.Screen,
                top = 8.dp,
                bottom = SwoloSpacing.BottomBarInset,
            ),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                SwoloHeader(
                    title = if (clubId == null) "Moments" else "Club moments",
                    eyebrow = "Capture",
                    actions = {
                        SwoloIconButton(
                            icon = Icons.Filled.Refresh,
                            contentDescription = "Refresh",
                            onClick = { viewModel.load(clubId) },
                        )
                        Box(Modifier.width(8.dp))
                        SwoloIconButton(
                            icon = Icons.Filled.Add,
                            contentDescription = "Capture a Moment",
                            onClick = { cameraOpen = true },
                        )
                    },
                )
            }
            state.prompt?.let { prompt ->
                item {
                    SwoloPaperCard {
                        Text(
                            text = "TODAY'S PROMPT",
                            style = MaterialTheme.typography.labelMedium,
                            color = SwoloColors.TextInverse.copy(alpha = 0.55f),
                        )
                        Text(
                            text = prompt.text,
                            style = MaterialTheme.typography.headlineMedium,
                            color = SwoloColors.TextInverse,
                        )
                        Text(
                            text = "Optional. Share only if you want to.",
                            style = MaterialTheme.typography.bodySmall,
                            color = SwoloColors.TextInverse.copy(alpha = 0.6f),
                        )
                    }
                }
            }
            state.error?.let { message ->
                item {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.weight(1f)) { SwoloNotice(text = message, isError = true) }
                        TextButton(onClick = viewModel::clearNotice) {
                            Text("Dismiss", color = SwoloColors.TextSecondary)
                        }
                    }
                }
            }
            state.notice?.let { message ->
                item {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.weight(1f)) { SwoloNotice(text = message) }
                        TextButton(onClick = viewModel::clearNotice) {
                            Text("Dismiss", color = SwoloColors.TextSecondary)
                        }
                    }
                }
            }
            if (state.loading && state.moments.isEmpty()) {
                item { SwoloLoading() }
            }
            if (!state.loading && state.moments.isEmpty()) {
                item {
                    SwoloEmpty(
                        title = "No Moments yet",
                        message = "Capture a genuine moment from your training — dual camera " +
                            "where supported, rapid sequential front-and-back where not.",
                    )
                }
            }
            items(state.moments, key = { it.id }) { moment ->
                MomentCard(
                    moment = moment,
                    canDelete = viewerId != null && moment.author?.userId == viewerId,
                    onReact = { viewModel.react(moment) },
                    onComments = { viewModel.openComments(moment) },
                    onDelete = { viewModel.delete(moment) },
                    onReport = { viewModel.report(moment) },
                )
            }
            if (state.hasMore) {
                item {
                    SwoloSecondaryButton(
                        text = "Load more",
                        onClick = viewModel::loadMore,
                    )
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
    canDelete: Boolean,
    onDelete: () -> Unit,
    onReport: () -> Unit,
) {
    val rear = moment.media.firstOrNull { it.lens == "rear" } ?: moment.media.firstOrNull()
    val front = moment.media.firstOrNull { it.lens == "front" }
    SwoloCard {
        Row(verticalAlignment = Alignment.CenterVertically) {
            SwoloAvatar(initials = moment.author?.displayName ?: "SW", size = 40.dp)
            Box(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text(
                    text = moment.author?.displayName ?: "SWOLO member",
                    style = MaterialTheme.typography.titleMedium,
                    color = SwoloColors.TextPrimary,
                )
                Text(
                    text = moment.capturedAt.take(10) + " · " +
                        moment.captureMode.replace('_', ' '),
                    style = MaterialTheme.typography.labelSmall,
                    color = SwoloColors.TextTertiary,
                )
            }
            SwoloChip(text = "Report", selected = false, onClick = onReport)
        }
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .clip(SwoloCardShape),
        ) {
            rear?.url?.let {
                RemoteMomentImage(it, Modifier.fillMaxWidth().height(320.dp))
            }
            front?.url?.let {
                RemoteMomentImage(
                    it,
                    Modifier
                        .align(Alignment.TopEnd)
                        .padding(10.dp)
                        .width(104.dp)
                        .height(140.dp)
                        .clip(RoundedCornerShape(SwoloRadius.Card)),
                )
            }
        }
        moment.caption?.takeIf { it.isNotBlank() }?.let {
            Text(
                text = it,
                style = MaterialTheme.typography.bodyLarge,
                color = SwoloColors.TextPrimary,
            )
        }
        Row(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            SwoloChip(
                text = "${moment.reactionCount}",
                selected = moment.viewerReacted,
                onClick = onReact,
                icon = if (moment.viewerReacted) Icons.Filled.Favorite else Icons.Filled.FavoriteBorder,
            )
            SwoloChip(
                text = "Comments ${moment.commentCount}",
                selected = false,
                onClick = onComments,
            )
            Box(Modifier.weight(1f))
            Text(
                text = moment.visibility.replace('_', ' '),
                style = MaterialTheme.typography.labelSmall,
                color = SwoloColors.TextTertiary,
            )
        }
        if (canDelete) {
            HorizontalDivider(color = SwoloColors.Hairline)
            Row(verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = onDelete) {
                    Text("Delete", color = SwoloColors.Danger)
                }
                Box(Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun RemoteMomentImage(url: String, modifier: Modifier = Modifier) {
    val bitmap by produceState<Bitmap?>(null, url) {
        // Decode off the main dispatcher; the previous version threw
        // NetworkOnMainThreadException and showed an empty frame.
        value = withContext(Dispatchers.IO) {
            runCatching {
                URL(url).openConnection().getInputStream().use { BitmapFactory.decodeStream(it) }
            }.getOrNull()
        }
    }
    bitmap?.let {
        Image(
            bitmap = it.asImageBitmap(),
            contentDescription = "Moment photo",
            modifier = modifier,
            contentScale = ContentScale.Crop,
        )
    } ?: Box(modifier.background(SwoloColors.InkRaised))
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
        SwoloBackground {
            Column(
                Modifier
                    .fillMaxSize()
                    .padding(24.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                SwoloHeader(title = "Camera access", eyebrow = "Moments")
                Box(Modifier.height(16.dp))
                SwoloCard {
                    Text(
                        text = "SWOLO needs camera access to capture a Moment. You can keep " +
                            "using the feed without it.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = SwoloColors.TextSecondary,
                    )
                }
                Box(Modifier.height(16.dp))
                SwoloPrimaryButton(
                    text = "Allow camera",
                    onClick = { permissionLauncher.launch(Manifest.permission.CAMERA) },
                )
                TextButton(onClick = onDismiss) {
                    Text("Back", color = SwoloColors.TextTertiary)
                }
            }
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
                        .height(150.dp)
                        .clip(RoundedCornerShape(SwoloRadius.Card)),
                )
            }
            Column(
                Modifier.fillMaxSize().padding(16.dp),
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SwoloIconButton(
                        icon = Icons.Filled.Close,
                        contentDescription = "Close",
                        onClick = onDismiss,
                    )
                    Box(Modifier.width(12.dp))
                    Text(
                        text = if (supportsDual) "Dual camera available" else "Sequential camera mode",
                        color = SwoloColors.TextPrimary,
                        style = MaterialTheme.typography.labelMedium,
                        modifier = Modifier.weight(1f),
                    )
                }
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    prompt?.let {
                        Text(
                            text = it.text,
                            color = SwoloColors.TextPrimary,
                            style = MaterialTheme.typography.headlineSmall,
                        )
                        Box(Modifier.height(6.dp))
                    }
                    Text(
                        text = if (supportsDual) {
                            "Front and rear capture together."
                        } else {
                            "This device captures front and rear one after the other. " +
                                "Hold still between shots."
                        },
                        color = SwoloColors.TextSecondary,
                        style = MaterialTheme.typography.bodySmall,
                    )
                    captureError?.let {
                        Box(Modifier.height(6.dp))
                        Text(it, color = SwoloColors.Danger)
                    }
                    if (!ready) {
                        CircularProgressIndicator(color = SwoloColors.Accent, strokeWidth = 2.dp)
                    }
                    Box(Modifier.height(12.dp))
                    Box(Modifier.width(220.dp)) {
                        SwoloPrimaryButton(
                            text = "Capture Moment",
                            enabled = ready,
                            onClick = {
                                captureError = null
                                controller.capture(
                                    onCaptured = { result -> captured = result },
                                    onError = { captureError = it },
                                )
                            },
                        )
                    }
                }
            }
        } else {
            val result = captured ?: return@Box
            Column(
                Modifier.fillMaxSize().padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Row(
                        Modifier.weight(1f),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        SwoloChip(
                            text = "Retake",
                            selected = false,
                            onClick = {
                                captured = null
                                controller.start { ready = it }
                            },
                        )
                        Text(
                            text = when (result.mode) {
                                "dual" -> "Dual capture"
                                "sequential" -> "Sequential capture"
                                else -> "Single capture"
                            },
                            color = SwoloColors.TextSecondary,
                            style = MaterialTheme.typography.labelMedium,
                        )
                    }
                    SwoloChip(
                        text = "Publish",
                        selected = true,
                        onClick = { publishOpen = true },
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    result.rear?.let { bytes ->
                        BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.let { bitmap ->
                            Image(
                                bitmap = bitmap.asImageBitmap(),
                                contentDescription = "Rear capture preview",
                                modifier = Modifier
                                    .weight(1f)
                                    .fillMaxHeight(0.7f)
                                    .clip(RoundedCornerShape(SwoloRadius.Control)),
                                contentScale = ContentScale.Crop,
                            )
                        }
                    }
                    result.front?.let { bytes ->
                        BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.let { bitmap ->
                            Image(
                                bitmap = bitmap.asImageBitmap(),
                                contentDescription = "Front capture preview",
                                modifier = Modifier
                                    .width(120.dp)
                                    .height(180.dp)
                                    .clip(RoundedCornerShape(SwoloRadius.Control)),
                                contentScale = ContentScale.Crop,
                            )
                        }
                    }
                }
                Text(
                    text = "Captured ${result.capturedAt.take(19).replace('T', ' ')}. " +
                        "The timestamp is stored with the Moment.",
                    color = SwoloColors.TextTertiary,
                    style = MaterialTheme.typography.labelSmall,
                )
                error?.let { Text(it, color = SwoloColors.Danger) }
            }
        }
    }

    val pendingCapture = captured
    if (publishOpen && pendingCapture != null) {
        PublishDialog(
            prompt = prompt,
            clubId = clubId,
            publishing = publishing,
            error = error,
            onDismiss = { publishOpen = false },
            onPublish = { visibility, caption, club ->
                onPublish(pendingCapture, visibility, caption, club)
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
        title = { Text("Publish Moment", color = SwoloColors.TextPrimary) },
        containerColor = SwoloColors.InkElevated,
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                prompt?.let {
                    Text(
                        text = it.text,
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextSecondary,
                    )
                }
                SwoloField(
                    value = caption,
                    onValueChange = { caption = it },
                    label = "Caption",
                    singleLine = false,
                    minLines = 2,
                )
                Text(
                    text = "Audience",
                    style = MaterialTheme.typography.labelMedium,
                    color = SwoloColors.TextTertiary,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(
                        "followers" to "Followers",
                        "connections" to "Connections",
                        "public" to "Everyone",
                        "club" to "Club",
                    ).forEach { (value, label) ->
                        SwoloChip(
                            text = label,
                            selected = visibility == value,
                            onClick = { visibility = value },
                        )
                    }
                }
                if (visibility == "club" || clubId != null) {
                    SwoloField(
                        value = clubText,
                        onValueChange = { clubText = it },
                        label = "Club ID",
                        enabled = clubId == null,
                    )
                }
                Text(
                    text = "Club Moments are visible only to members. The server checks " +
                        "membership before publishing and reading.",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextTertiary,
                )
                error?.let { Text(it, color = SwoloColors.Danger) }
            }
        },
        confirmButton = {
            Box(Modifier.width(150.dp)) {
                SwoloPrimaryButton(
                    text = if (publishing) "Publishing…" else "Publish",
                    enabled = !publishing &&
                        (visibility != "club" || clubId != null || clubText.isNotBlank()),
                    loading = publishing,
                    onClick = {
                        val club = clubId ?: clubText.trim().ifBlank { null }
                        onPublish(visibility, caption, club)
                    },
                )
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss, enabled = !publishing) {
                Text("Back", color = SwoloColors.TextSecondary)
            }
        },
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
        title = { Text("Comments", color = SwoloColors.TextPrimary) },
        containerColor = SwoloColors.InkElevated,
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (comments.isEmpty()) {
                    Text(
                        text = "No comments yet.",
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextSecondary,
                    )
                } else {
                    LazyColumn(Modifier.height(300.dp)) {
                        items(comments, key = { it.id }) { comment ->
                            Column {
                                Text(
                                    text = comment.author?.displayName ?: "Member",
                                    style = MaterialTheme.typography.titleMedium,
                                    color = SwoloColors.TextPrimary,
                                )
                                Text(
                                    text = comment.body,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = SwoloColors.TextSecondary,
                                )
                                TextButton(onClick = { onDelete(comment) }) {
                                    Text("Delete", color = SwoloColors.Danger)
                                }
                                HorizontalDivider(color = SwoloColors.Hairline)
                            }
                        }
                    }
                }
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(Modifier.weight(1f)) {
                        SwoloField(
                            value = draft,
                            onValueChange = { draft = it },
                            label = "Add a comment",
                            singleLine = false,
                            minLines = 1,
                        )
                    }
                    Box(Modifier.width(96.dp)) {
                        SwoloPrimaryButton(
                            text = "Send",
                            enabled = draft.isNotBlank(),
                            onClick = {
                                val text = draft
                                draft = ""
                                onComment(text)
                            },
                        )
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text("Close", color = SwoloColors.TextSecondary)
            }
        },
    )
}
