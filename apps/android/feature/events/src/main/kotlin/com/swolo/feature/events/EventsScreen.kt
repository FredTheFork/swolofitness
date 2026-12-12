package com.swolo.feature.events

import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.swolo.core.common.SwoloFormatting
import com.swolo.core.ui.components.SwoloBackground
import com.swolo.core.ui.components.SwoloCard
import com.swolo.core.ui.components.SwoloChip
import com.swolo.core.ui.components.SwoloEmpty
import com.swolo.core.ui.components.SwoloHeader
import com.swolo.core.ui.components.SwoloLoading
import com.swolo.core.ui.components.SwoloNotice
import com.swolo.core.ui.components.SwoloPrimaryButton
import com.swolo.core.ui.components.SwoloSecondaryButton
import com.swolo.core.ui.components.SwoloStat
import com.swolo.core.ui.theme.SwoloColors
import com.swolo.core.ui.theme.SwoloSpacing
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EventsScreen(viewModel: EventsViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsState()
    var showCreate by remember { mutableStateOf(false) }
    var showEdit by remember { mutableStateOf(false) }
    var showEditSeries by remember { mutableStateOf(false) }
    var showCancel by remember { mutableStateOf(false) }
    var showRecap by remember { mutableStateOf(false) }
    var showReport by remember { mutableStateOf(false) }
    var showInvite by remember { mutableStateOf(false) }
    var showRequest by remember { mutableStateOf(false) }
    var showAlbum by remember { mutableStateOf(false) }
    var showFeedback by remember { mutableStateOf(false) }
    var showAttendance by remember { mutableStateOf(false) }
    var photoAlbumId by remember { mutableStateOf<String?>(null) }
    val photoPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia(),
    ) { uri: Uri? ->
        if (uri != null) {
            photoAlbumId?.let { viewModel.uploadAlbumPhoto(it, uri) }
        }
    }

    SwoloBackground {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(top = 8.dp, bottom = SwoloSpacing.BottomBarInset),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item {
                Column(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
                    SwoloHeader(title = "Activities", eyebrow = "Events")
                    Spacer(Modifier.height(8.dp))
                    Text(
                        "Real sessions, open invites and recurring meetups. RSVP is not attendance.",
                        style = MaterialTheme.typography.bodySmall,
                        color = SwoloColors.TextSecondary,
                    )
                    Spacer(Modifier.height(12.dp))
                    SwoloPrimaryButton(
                        text = "Create activity",
                        onClick = { showCreate = true },
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        OutlinedTextField(
                            value = state.filters.query,
                            onValueChange = viewModel::setQuery,
                            label = { Text("Search activities") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                        Button(onClick = { viewModel.loadEvents() }) { Text("Search") }
                    }
                }
            }
            item {
                Row(
                    modifier = Modifier
                        .horizontalScroll(rememberScrollState())
                        .padding(horizontal = SwoloSpacing.Screen),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    SwoloChip(
                        text = "Upcoming",
                        selected = state.filters.period == "upcoming",
                        onClick = { viewModel.setPeriod("upcoming") },
                    )
                    SwoloChip(
                        text = "Past",
                        selected = state.filters.period == "past",
                        onClick = { viewModel.setPeriod("past") },
                    )
                    SwoloChip(
                        text = "Open invites",
                        selected = state.filters.openInvite,
                        onClick = { viewModel.setOpenInvite(!state.filters.openInvite) },
                    )
                    ActivityPicker(
                        activities = state.taxonomy,
                        selected = state.filters.activityNodeId,
                        onSelect = viewModel::setActivity,
                    )
                }
            }
            item {
                Row(
                    modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    OutlinedTextField(
                        value = state.filters.clubId,
                        onValueChange = viewModel::setClubId,
                        label = { Text("Club ID filter") },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                    )
                    OutlinedTextField(
                        value = state.filters.crewId,
                        onValueChange = viewModel::setCrewId,
                        label = { Text("Crew ID filter") },
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                    )
                    Button(onClick = { viewModel.loadEvents() }) { Text("Apply") }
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
                        Box(modifier = Modifier.weight(1f)) {
                            SwoloNotice(text = message, isError = true)
                        }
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
                        Box(modifier = Modifier.weight(1f)) {
                            SwoloNotice(text = message)
                        }
                        TextButton(onClick = viewModel::clearMessage) { Text("Dismiss") }
                    }
                }
            }

            if (state.loading && state.events.isEmpty()) {
                item { CenteredProgress() }
            } else if (state.events.isEmpty()) {
                item {
                    SwoloEmpty(
                        title = "No activities match",
                        message = "Try another search, or create the first one.",
                        modifier = Modifier.padding(horizontal = SwoloSpacing.Screen),
                    )
                }
            }
            items(state.events, key = { it.id }) { event ->
                EventCard(event, onOpen = { viewModel.openEvent(event.id) })
            }
            if (state.hasMore) {
                item {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = SwoloSpacing.Screen),
                        contentAlignment = Alignment.Center,
                    ) {
                        SwoloSecondaryButton(
                            text = "Load more",
                            onClick = { viewModel.loadEvents(true) },
                        )
                    }
                }
            }
            item { Spacer(Modifier.height(24.dp)) }
        }
    }

    state.selected?.let { event ->
        EventDetailSheet(
            event = event,
            state = state,
            onDismiss = viewModel::closeEvent,
            onRsvp = viewModel::rsvp,
            onWithdraw = viewModel::withdraw,
            onWaitlist = viewModel::joinWaitlist,
            onLeaveWaitlist = viewModel::leaveWaitlist,
            onConfirm = viewModel::confirmAttendance,
            onVisibility = viewModel::setVisibility,
            onLoadAttendance = { showAttendance = true },
            onRecap = { showRecap = true },
            onAlbum = { showAlbum = true },
            onPhoto = {
                state.albums.firstOrNull()?.let { album ->
                    photoAlbumId = album.id
                    photoPicker.launch(
                        PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly),
                    )
                }
            },
            onFeedback = { showFeedback = true },
            onReport = { showReport = true },
            onInvite = { showInvite = true },
            onRequests = { showRequest = true },
            onConnect = viewModel::connectWithParticipant,
            onEdit = { showEdit = true },
            onEditSeries = { showEditSeries = true },
            onCancel = { showCancel = true },
            busy = state.busyAction != null,
        )
    }

    if (showCreate) {
        EventCreateDialog(
            activities = state.taxonomy,
            onDismiss = { showCreate = false },
            onCreate = { draft ->
                viewModel.createEvent(draft) { showCreate = false }
            },
        )
    }
    val series = state.series
    if (showEditSeries && series != null) {
        SeriesEditDialog(
            series = series,
            onDismiss = { showEditSeries = false },
            onSave = { title, capacity, rrule, endsOn ->
                viewModel.updateSeries(series.id, title, capacity, rrule, endsOn)
                showEditSeries = false
            },
        )
    }
    val selectedEvent = state.selected
    if (showEdit && selectedEvent != null) {
        EventEditDialog(
            event = selectedEvent,
            onDismiss = { showEdit = false },
            onSave = { title, description, capacity, startsAt, duration, cancellation, accessibility ->
                viewModel.updateEvent(
                    selectedEvent.id,
                    title,
                    description,
                    capacity,
                    startsAt,
                    duration,
                    cancellation,
                    accessibility,
                )
                showEdit = false
            },
        )
    }
    if (showCancel && selectedEvent != null) {
        CancelDialog(
            hasSeries = selectedEvent.seriesId != null,
            onDismiss = { showCancel = false },
            onCancel = { scope, reason ->
                if (scope == "series") viewModel.cancelSeries(reason)
                else viewModel.cancelEvent("instance", reason)
                showCancel = false
            },
        )
    }
    if (showRecap && selectedEvent != null) {
        TextPromptDialog(
            title = "Publish recap",
            label = "What happened?",
            confirm = "Publish",
            initial = selectedEvent.recap.orEmpty(),
            onDismiss = { showRecap = false },
            onSubmit = { text ->
                viewModel.recap(text)
                showRecap = false
            },
        )
    }
    if (showReport && state.selected != null) {
        ReportDialog(
            onDismiss = { showReport = false },
            onSubmit = { reason, detail ->
                viewModel.report(reason, detail)
                showReport = false
            },
        )
    }
    if (showInvite && state.selected != null) {
        TextPromptDialog(
            title = "Invite participant",
            label = "Member user ID (UUID)",
            confirm = "Invite",
            onDismiss = { showInvite = false },
            onSubmit = { userId ->
                viewModel.invite(userId.trim())
                showInvite = false
            },
        )
    }
    if (showRequest && state.selected != null) {
        RequestDialog(
            onDismiss = { showRequest = false },
            onSubmit = { userId, accept ->
                viewModel.respondRequest(userId.trim(), accept)
                showRequest = false
            },
        )
    }
    if (showAlbum && state.selected != null) {
        AlbumDialog(
            onDismiss = { showAlbum = false },
            onCreate = { title, description ->
                viewModel.createAlbum(title, description)
                showAlbum = false
            },
        )
    }
    if (showFeedback && state.selected != null) {
        FeedbackDialog(
            onDismiss = { showFeedback = false },
            onSubmit = { rating, body ->
                viewModel.submitFeedback(rating, body)
                showFeedback = false
            },
        )
    }
    if (showAttendance && state.selected != null) {
        AttendanceDialog(
            state = state.attendance,
            busy = state.busyAction != null,
            onLoad = viewModel::loadAttendance,
            onRecord = { userId, stateName -> viewModel.recordAttendance(userId, stateName) },
            onDismiss = { showAttendance = false },
        )
    }
}

@Composable
private fun EventCard(event: EventDto, onOpen: () -> Unit) {
    val rsvp = event.viewerRsvpState?.replace('_', ' ') ?: event.joinPolicy.replace('_', ' ')
    val place = buildString {
        event.venue?.name?.let { append(it) }
        if (event.isOpenInvite) {
            if (isNotEmpty()) append(" · ")
            append("open invite")
        }
    }
    val tags = listOfNotNull(
        event.level?.replace('_', ' '),
        event.intensity,
        "Beginner friendly".takeIf { event.beginnerFriendly },
        "All abilities".takeIf { event.allAbilitiesWelcome },
    ).joinToString(" · ")
    SwoloCard(modifier = Modifier.padding(horizontal = SwoloSpacing.Screen)) {
        Row(verticalAlignment = Alignment.Top) {
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(
                    event.title,
                    style = MaterialTheme.typography.headlineSmall,
                    color = SwoloColors.TextPrimary,
                )
                Text(
                    "${event.activity?.name ?: "Activity"} · ${event.localStartTime ?: event.startsAt}",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextSecondary,
                )
            }
            Text(
                text = rsvp.uppercase(),
                style = MaterialTheme.typography.labelSmall,
                color = if (event.viewerRsvpState != null) {
                    SwoloColors.Accent
                } else {
                    SwoloColors.TextTertiary
                },
            )
        }
        Row(
            horizontalArrangement = Arrangement.spacedBy(28.dp),
            verticalAlignment = Alignment.Bottom,
        ) {
            SwoloStat(value = "${event.goingCount}", label = "going")
            event.capacity?.let { SwoloStat(value = "$it", label = "capacity") }
        }
        if (place.isNotEmpty()) {
            Text(
                place,
                style = MaterialTheme.typography.bodySmall,
                color = SwoloColors.TextSecondary,
            )
        }
        if (tags.isNotEmpty()) {
            Text(
                tags,
                style = MaterialTheme.typography.labelSmall,
                color = SwoloColors.TextTertiary,
            )
        }
        SwoloSecondaryButton("Open event", onClick = onOpen)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun EventDetailSheet(
    event: EventDto,
    state: EventsUiState,
    onDismiss: () -> Unit,
    onRsvp: (String) -> Unit,
    onWithdraw: () -> Unit,
    onWaitlist: () -> Unit,
    onLeaveWaitlist: () -> Unit,
    onConfirm: () -> Unit,
    onVisibility: (Boolean) -> Unit,
    onLoadAttendance: () -> Unit,
    onRecap: () -> Unit,
    onAlbum: () -> Unit,
    onPhoto: () -> Unit,
    onFeedback: () -> Unit,
    onReport: () -> Unit,
    onInvite: () -> Unit,
    onRequests: () -> Unit,
    onConnect: (String) -> Unit,
    onEdit: () -> Unit,
    onEditSeries: () -> Unit,
    onCancel: () -> Unit,
    busy: Boolean,
) {
    var visible by remember(event.id) { mutableStateOf(true) }
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        containerColor = SwoloColors.Ink,
        contentColor = SwoloColors.TextPrimary,
    ) {
        LazyColumn(
            modifier = Modifier
                .fillMaxWidth()
                .height(680.dp)
                .padding(horizontal = 20.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            item {
                SwoloHeader(
                    title = event.title,
                    eyebrow = "${event.activity?.name ?: "Activity"} · " +
                        "${event.localStartTime ?: event.startsAt}",
                )
                Spacer(Modifier.height(8.dp))
                Text(
                    "${event.startsAt} – ${event.endsAt ?: ""} · ${event.timezone}",
                    style = MaterialTheme.typography.bodySmall,
                    color = SwoloColors.TextSecondary,
                )
                Text(
                    buildString {
                        append("${event.goingCount} going")
                        event.capacity?.let { append(" of $it") }
                        if (event.waitlistCount > 0) append(" · ${event.waitlistCount} waitlisted")
                        append(" · ${event.visibility.replace('_', ' ')}")
                        append(" · ${event.joinPolicy.replace('_', ' ')}")
                    },
                    style = MaterialTheme.typography.bodySmall,
                )
                if (event.status == "cancelled") {
                    Text(
                        "Cancelled${event.cancelledReason?.let { ": $it" } ?: ""}",
                        color = MaterialTheme.colorScheme.error,
                    )
                }
                event.description?.let { Text(it) }
            }
            if (state.participants.isNotEmpty()) {
                item { SectionTitle("Participants") }
                items(state.participants, key = { it.user?.userId ?: it.hashCode().toString() }) { participant ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(participant.user?.displayName ?: "Member", fontWeight = FontWeight.SemiBold)
                            participant.attendanceState?.let {
                                Text(it.replace('_', ' '), style = MaterialTheme.typography.bodySmall)
                            }
                        }
                        TextButton(
                            onClick = { participant.user?.userId?.let(onConnect) },
                            enabled = !busy && participant.user != null,
                        ) { Text("Connect") }
                    }
                }
            }
            item {
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    listOf("going" to "Going", "interested" to "Interested").forEach { (value, label) ->
                        FilterChip(
                            selected = event.viewerRsvpState == value,
                            onClick = { onRsvp(value) },
                            label = { Text(label) },
                            enabled = !busy && event.status == "published",
                        )
                    }
                    if (event.allowMaybe) {
                        FilterChip(
                            selected = event.viewerRsvpState == "maybe",
                            onClick = { onRsvp("maybe") },
                            label = { Text("Maybe") },
                            enabled = !busy && event.status == "published",
                        )
                    }
                    FilterChip(
                        selected = event.viewerRsvpState == "not_going",
                        onClick = { onRsvp("not_going") },
                        label = { Text("Not going") },
                        enabled = !busy && event.status == "published",
                    )
                }
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    OutlinedButton(onClick = onWithdraw, enabled = !busy) { Text("Withdraw RSVP") }
                    if (event.viewerWaitlistPosition == null && event.waitlistEnabled) {
                        OutlinedButton(onClick = onWaitlist, enabled = !busy) {
                            Text("Join waitlist")
                        }
                    } else if (event.viewerWaitlistPosition != null) {
                        AssistChip(
                            onClick = {},
                            label = { Text("Waitlist #${event.viewerWaitlistPosition}") },
                        )
                        OutlinedButton(onClick = onLeaveWaitlist, enabled = !busy) {
                            Text("Leave waitlist")
                        }
                    }
                    if (event.viewerRsvpState == "going") {
                        OutlinedButton(onClick = onConfirm, enabled = !busy) {
                            Text(
                                if (event.viewerAttendanceState == "confirmed" ||
                                    event.viewerAttendanceState == "checked_in"
                                ) {
                                    "Attendance ${event.viewerAttendanceState?.replace('_', ' ')}"
                                } else {
                                    "Confirm attendance"
                                },
                            )
                        }
                    }
                }
            }
            item {
                SectionTitle("Where and who")
                event.venue?.let { venue ->
                    Text("${venue.name}${venue.city?.let { ", $it" } ?: ""}")
                    venue.latitude?.let { latitude ->
                        Text(
                            "Map point ${"%.4f".format(latitude)}, ${"%.4f".format(venue.longitude ?: 0.0)}",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                }
                event.meetingPoint?.let {
                    Text("Meeting point is approximate until you join.", style = MaterialTheme.typography.bodySmall)
                }
                event.organiser?.let { Text("Organiser: ${it.displayName}") }
                event.organiserContactNote?.let { Text("Contact: $it", style = MaterialTheme.typography.bodySmall) }
                event.emergencyContactNote?.let {
                    Text("Emergency: $it", style = MaterialTheme.typography.bodySmall)
                }
                event.club?.let { Text("Club: ${it.name}") }
                event.crew?.let { Text("Crew: ${it.name}") }
            }
            item {
                SectionTitle("What to expect")
                Text(
                    listOfNotNull(
                        event.level?.replace('_', ' '),
                        event.intensity,
                        event.durationMinutes?.let { "$it minutes" },
                    ).joinToString(" · "),
                )
                event.equipment?.let { Text("Equipment: $it") }
                event.accessibilityNotes?.let { Text("Accessibility: $it") }
                if (event.accessibilityVerified) Text("Accessibility details verified")
                event.price?.let { price ->
                    Text("Price: ${SwoloFormatting.money(price.amountMinor.toLong(), price.currency)}")
                }
                event.cancellationPolicy?.let { Text("Cancellation: $it") }
                event.welcomeMessage?.let { Text(it) }
                if (event.beginnerFriendly || event.allAbilitiesWelcome) {
                    Text(
                        listOfNotNull(
                            "Beginner friendly".takeIf { event.beginnerFriendly },
                            "All abilities welcome".takeIf { event.allAbilitiesWelcome },
                        ).joinToString(" · "),
                        style = MaterialTheme.typography.labelSmall,
                    )
                }
            }
            item {
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    OutlinedButton(onClick = onRequests) { Text("Join requests") }
                    OutlinedButton(onClick = onLoadAttendance) { Text("Attendance") }
                    OutlinedButton(onClick = onRecap) { Text("Recap") }
                    OutlinedButton(onClick = onAlbum) { Text("New album") }
                    OutlinedButton(onClick = onPhoto, enabled = state.albums.isNotEmpty()) {
                        Text("Add photo")
                    }
                    OutlinedButton(onClick = onFeedback) { Text("Feedback") }
                    OutlinedButton(onClick = onInvite) { Text("Invite") }
                    OutlinedButton(onClick = onEdit) { Text("Edit") }
                    OutlinedButton(onClick = onReport) { Text("Report") }
                    OutlinedButton(onClick = onCancel) { Text("Cancel event") }
                }
            }
            item {
                if (event.viewerRsvpState != null || event.viewerAttendanceState != null) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Show me in the participant list", fontWeight = FontWeight.SemiBold)
                            Text(
                                "You can hide while still attending. Organisers still see the attendance ledger.",
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                        Switch(
                            checked = visible,
                            onCheckedChange = {
                                visible = it
                                onVisibility(it)
                            },
                        )
                    }
                } else {
                    Text(
                        "Join the event to control participant-list visibility.",
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }
            item { SectionTitle("Recap") }
            item {
                Text(event.recap?.takeIf { it.isNotBlank() } ?: "No recap published yet.")
            }
            item { SectionTitle("Shared albums") }
            if (state.albums.isEmpty()) item { Text("No albums yet.", style = MaterialTheme.typography.bodySmall) }
            items(state.albums, key = { it.id }) { album ->
                SwoloCard {
                    Text(album.title, fontWeight = FontWeight.SemiBold)
                    album.description?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
                    Text("${album.items.size} photos", style = MaterialTheme.typography.bodySmall)
                    if (album.items.isNotEmpty()) {
                        Row(
                            modifier = Modifier.horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            album.items.forEach { item ->
                                NetworkPhoto(item.url, Modifier.size(96.dp))
                            }
                        }
                    }
                }
            }
            item { SectionTitle("Feedback") }
            item {
                val feedback = state.feedback
                if (feedback == null || feedback.count == 0) {
                    Text("No feedback yet.", style = MaterialTheme.typography.bodySmall)
                } else {
                    Text("${feedback.average ?: 0.0} / 5 from ${feedback.count} responses")
                    if (feedback.viewerIsOrganiser) {
                        feedback.data.forEach { row ->
                            Text(
                                "★ ${row.rating} ${row.body.orEmpty()}",
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                    }
                }
            }
            item { SectionTitle("Change history") }
            if (state.changes.isEmpty()) item { Text("No material changes.", style = MaterialTheme.typography.bodySmall) }
            items(state.changes.take(20), key = { it.id }) { change ->
                Text(
                    "${change.createdAt?.take(16) ?: ""} · ${change.reason ?: "Updated"}",
                    style = MaterialTheme.typography.bodySmall,
                )
            }
            val recurring = state.series
            if (recurring != null) {
                item { SectionTitle("Recurring series") }
                item {
                    Text("${recurring.rrule} · starts ${recurring.startsOn}")
                    Text(
                        "${recurring.instances.size} instances materialised",
                        style = MaterialTheme.typography.bodySmall,
                    )
                    OutlinedButton(onClick = onEditSeries, enabled = !busy) {
                        Text("Edit entire series")
                    }
                }
            }
            item { SectionTitle("Related future activities") }
            if (state.suggestions.isEmpty()) item { Text("No suggestions yet.", style = MaterialTheme.typography.bodySmall) }
            items(state.suggestions, key = { "s-${it.id}" }) { suggestion ->
                Text("${suggestion.title} · ${suggestion.startsAt}", style = MaterialTheme.typography.bodySmall)
            }
            item { Spacer(Modifier.height(24.dp)) }
        }
    }
}

@Composable
private fun EventCreateDialog(
    activities: List<EventActivityDto>,
    onDismiss: () -> Unit,
    onCreate: (EventDraft) -> Unit,
) {
    var title by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }
    var activityId by remember { mutableStateOf<String?>(null) }
    var venueId by remember { mutableStateOf("") }
    var clubId by remember { mutableStateOf("") }
    var crewId by remember { mutableStateOf("") }
    var startsAt by remember { mutableStateOf("") }
    var timezone by remember { mutableStateOf("Europe/London") }
    var duration by remember { mutableStateOf("90") }
    var capacity by remember { mutableStateOf("") }
    var visibility by remember { mutableStateOf("public") }
    var joinPolicy by remember { mutableStateOf("open") }
    var openInvite by remember { mutableStateOf(false) }
    var level by remember { mutableStateOf("all_levels") }
    var intensity by remember { mutableStateOf("moderate") }
    var equipment by remember { mutableStateOf("") }
    var accessibility by remember { mutableStateOf("") }
    var price by remember { mutableStateOf("") }
    var cancellation by remember { mutableStateOf("") }
    var welcome by remember { mutableStateOf("") }
    var beginner by remember { mutableStateOf(true) }
    var allAbilities by remember { mutableStateOf(true) }
    var allowMaybe by remember { mutableStateOf(true) }
    var waitlist by remember { mutableStateOf(true) }
    var recurring by remember { mutableStateOf(false) }
    var rrule by remember { mutableStateOf("FREQ=WEEKLY") }
    var startsOn by remember { mutableStateOf("") }
    var endsOn by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Create an activity") },
        text = {
            LazyColumn(modifier = Modifier.height(480.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                item {
                    OutlinedTextField(
                        value = title,
                        onValueChange = { title = it },
                        label = { Text("Title") },
                        singleLine = true,
                    )
                }
                item {
                    OutlinedTextField(
                        value = description,
                        onValueChange = { description = it },
                        label = { Text("Description") },
                        minLines = 2,
                    )
                }
                item {
                    ActivityPicker(activities, activityId) { activityId = it }
                }
                item {
                    OutlinedTextField(
                        value = venueId,
                        onValueChange = { venueId = it },
                        label = { Text("Venue ID (optional)") },
                        singleLine = true,
                    )
                }
                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = clubId,
                            onValueChange = { clubId = it },
                            label = { Text("Club ID (optional)") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = crewId,
                            onValueChange = { crewId = it },
                            label = { Text("Crew ID (optional)") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
                item {
                    OutlinedTextField(
                        value = startsAt,
                        onValueChange = { startsAt = it },
                        label = { Text("Start, ISO-8601 (2026-12-11T18:00:00Z)") },
                        singleLine = true,
                    )
                }
                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = timezone,
                            onValueChange = { timezone = it },
                            label = { Text("Time zone") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = duration,
                            onValueChange = { duration = it.filter(Char::isDigit) },
                            label = { Text("Minutes") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = capacity,
                            onValueChange = { capacity = it.filter(Char::isDigit) },
                            label = { Text("Capacity (optional)") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = price,
                            onValueChange = { price = it.filter(Char::isDigit) },
                            label = { Text("Price minor units") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
                item {
                    Text("Visibility", style = MaterialTheme.typography.labelMedium)
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        listOf("public", "followers", "connections", "invite_only").forEach {
                            FilterChip(
                                selected = visibility == it,
                                onClick = { visibility = it },
                                label = { Text(it.replace('_', ' ')) },
                            )
                        }
                    }
                }
                item {
                    Text("Joining", style = MaterialTheme.typography.labelMedium)
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        listOf("open", "request", "invite_only", "members_only").forEach {
                            FilterChip(
                                selected = joinPolicy == it,
                                onClick = { joinPolicy = it },
                                label = { Text(it.replace('_', ' ')) },
                            )
                        }
                    }
                }
                item {
                    Text("Level", style = MaterialTheme.typography.labelMedium)
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        listOf("beginner", "intermediate", "advanced", "all_levels").forEach {
                            FilterChip(
                                selected = level == it,
                                onClick = { level = it },
                                label = { Text(it.replace('_', ' ')) },
                            )
                        }
                    }
                }
                item {
                    Text("Intensity", style = MaterialTheme.typography.labelMedium)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("low", "moderate", "high").forEach {
                            FilterChip(
                                selected = intensity == it,
                                onClick = { intensity = it },
                                label = { Text(it) },
                            )
                        }
                    }
                }
                item {
                    OutlinedTextField(
                        value = equipment,
                        onValueChange = { equipment = it },
                        label = { Text("Equipment") },
                        singleLine = true,
                    )
                }
                item {
                    OutlinedTextField(
                        value = accessibility,
                        onValueChange = { accessibility = it },
                        label = { Text("Accessibility details") },
                        minLines = 2,
                    )
                }
                item {
                    OutlinedTextField(
                        value = cancellation,
                        onValueChange = { cancellation = it },
                        label = { Text("Cancellation policy") },
                        minLines = 2,
                    )
                }
                item {
                    OutlinedTextField(
                        value = welcome,
                        onValueChange = { welcome = it },
                        label = { Text("Welcome message") },
                        minLines = 2,
                    )
                }
                item { LabelToggle("Open invite (quick join)", openInvite) { openInvite = it } }
                item { LabelToggle("Beginner friendly", beginner) { beginner = it } }
                item { LabelToggle("All abilities welcome", allAbilities) { allAbilities = it } }
                item { LabelToggle("Allow maybe", allowMaybe) { allowMaybe = it } }
                item { LabelToggle("Waitlist when full", waitlist) { waitlist = it } }
                item { LabelToggle("Recurring series", recurring) { recurring = it } }
                if (recurring) {
                    item {
                        OutlinedTextField(
                            value = rrule,
                            onValueChange = { rrule = it },
                            label = { Text("Recurrence rule (FREQ=WEEKLY;BYDAY=WE)") },
                            singleLine = true,
                        )
                    }
                    item {
                        OutlinedTextField(
                            value = startsOn,
                            onValueChange = { startsOn = it },
                            label = { Text("Series start date YYYY-MM-DD") },
                            singleLine = true,
                        )
                    }
                    item {
                        OutlinedTextField(
                            value = endsOn,
                            onValueChange = { endsOn = it },
                            label = { Text("Series end date (optional)") },
                            singleLine = true,
                        )
                    }
                }
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    onCreate(
                        EventDraft(
                            title = title,
                            description = description,
                            activityNodeId = activityId,
                            venueId = venueId,
                            clubId = clubId,
                            crewId = crewId,
                            startsAt = startsAt,
                            timezone = timezone,
                            durationMinutes = duration.toIntOrNull() ?: 90,
                            capacity = capacity,
                            visibility = visibility,
                            joinPolicy = joinPolicy,
                            isOpenInvite = openInvite,
                            level = level,
                            intensity = intensity,
                            equipment = equipment,
                            accessibilityNotes = accessibility,
                            priceAmountMinor = price,
                            cancellationPolicy = cancellation,
                            welcomeMessage = welcome,
                            beginnerFriendly = beginner,
                            allAbilitiesWelcome = allAbilities,
                            allowMaybe = allowMaybe,
                            waitlistEnabled = waitlist,
                            recurring = recurring,
                            rrule = rrule,
                            startsOn = startsOn,
                            endsOn = endsOn,
                        ),
                    )
                },
                enabled = title.isNotBlank() && activityId != null &&
                    (if (recurring) startsOn.isNotBlank() else startsAt.isNotBlank()),
            ) { Text("Publish") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun EventEditDialog(
    event: EventDto,
    onDismiss: () -> Unit,
    onSave: (String, String, String, String, Int, String, String) -> Unit,
) {
    var title by remember { mutableStateOf(event.title) }
    var description by remember { mutableStateOf(event.description.orEmpty()) }
    var capacity by remember { mutableStateOf(event.capacity?.toString().orEmpty()) }
    var startsAt by remember { mutableStateOf(event.startsAt) }
    var duration by remember { mutableStateOf((event.durationMinutes ?: 90).toString()) }
    var cancellation by remember { mutableStateOf(event.cancellationPolicy.orEmpty()) }
    var accessibility by remember { mutableStateOf(event.accessibilityNotes.orEmpty()) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Edit event") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text("Title") })
                OutlinedTextField(
                    value = description,
                    onValueChange = { description = it },
                    label = { Text("Description") },
                    minLines = 2,
                )
                OutlinedTextField(
                    value = startsAt,
                    onValueChange = { startsAt = it },
                    label = { Text("Start ISO-8601") },
                )
                OutlinedTextField(
                    value = duration,
                    onValueChange = { duration = it.filter(Char::isDigit) },
                    label = { Text("Duration minutes") },
                )
                OutlinedTextField(
                    value = capacity,
                    onValueChange = { capacity = it.filter(Char::isDigit) },
                    label = { Text("Capacity") },
                )
                OutlinedTextField(
                    value = cancellation,
                    onValueChange = { cancellation = it },
                    label = { Text("Cancellation policy") },
                    minLines = 2,
                )
                OutlinedTextField(
                    value = accessibility,
                    onValueChange = { accessibility = it },
                    label = { Text("Accessibility") },
                    minLines = 2,
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    onSave(
                        title,
                        description,
                        capacity,
                        startsAt,
                        duration.toIntOrNull() ?: 90,
                        cancellation,
                        accessibility,
                    )
                },
                enabled = title.isNotBlank() && startsAt.isNotBlank(),
            ) { Text("Save") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun SeriesEditDialog(
    series: SeriesDto,
    onDismiss: () -> Unit,
    onSave: (String, String, String, String) -> Unit,
) {
    var title by remember { mutableStateOf(series.title) }
    var capacity by remember { mutableStateOf("") }
    var rrule by remember { mutableStateOf(series.rrule) }
    var endsOn by remember { mutableStateOf(series.endsOn.orEmpty()) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Edit entire series") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    "Only future instances are changed. Participants are notified of material changes.",
                    style = MaterialTheme.typography.bodySmall,
                )
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text("Title") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = capacity,
                    onValueChange = { capacity = it.filter(Char::isDigit) },
                    label = { Text("Capacity (blank keeps current)") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = rrule,
                    onValueChange = { rrule = it },
                    label = { Text("Recurrence rule") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = endsOn,
                    onValueChange = { endsOn = it },
                    label = { Text("End date YYYY-MM-DD (optional)") },
                    singleLine = true,
                )
            }
        },
        confirmButton = {
            Button(onClick = { onSave(title, capacity, rrule, endsOn) }, enabled = title.isNotBlank()) {
                Text("Save series")
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun CancelDialog(
    hasSeries: Boolean,
    onDismiss: () -> Unit,
    onCancel: (String, String) -> Unit,
) {
    var scope by remember { mutableStateOf("instance") }
    var reason by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Cancel event") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Participants are notified. This cannot be undone.")
                if (hasSeries) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        FilterChip(
                            selected = scope == "instance",
                            onClick = { scope = "instance" },
                            label = { Text("This instance") },
                        )
                        FilterChip(
                            selected = scope == "series",
                            onClick = { scope = "series" },
                            label = { Text("Whole series") },
                        )
                    }
                }
                OutlinedTextField(
                    value = reason,
                    onValueChange = { reason = it },
                    label = { Text("Reason") },
                    minLines = 2,
                )
            }
        },
        confirmButton = {
            Button(
                onClick = { onCancel(scope, reason) },
                enabled = reason.isNotBlank(),
            ) { Text("Cancel event") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Keep event") } },
    )
}

@Composable
private fun AttendanceDialog(
    state: AttendancePage?,
    busy: Boolean,
    onLoad: () -> Unit,
    onRecord: (String?, String) -> Unit,
    onDismiss: () -> Unit,
) {
    var userId by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Attendance ledger") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                state?.let { page ->
                    Text(
                        "Going ${page.summary.going} · confirmed ${page.summary.confirmed} · " +
                            "checked in ${page.summary.checkedIn} · no-show ${page.summary.noShow}",
                        style = MaterialTheme.typography.bodySmall,
                    )
                    LazyColumn(modifier = Modifier.height(200.dp)) {
                        items(page.data, key = { it.user?.userId ?: it.hashCode().toString() }) { row ->
                            Text(
                                "${row.user?.displayName ?: "Member"} · ${row.state.replace('_', ' ')}",
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }
                    }
                } ?: Text("Load the organiser ledger. RSVP alone is not attendance.")
                OutlinedTextField(
                    value = userId,
                    onValueChange = { userId = it },
                    label = { Text("Member ID (blank for yourself)") },
                    singleLine = true,
                )
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    listOf("confirmed", "checked_in", "no_show", "cancelled").forEach { value ->
                        OutlinedButton(
                            onClick = { onRecord(userId.trim().ifBlank { null }, value) },
                            enabled = !busy,
                        ) { Text(value.replace('_', ' ')) }
                    }
                }
            }
        },
        confirmButton = {
            Button(onClick = onLoad, enabled = !busy) { Text("Reload") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Close") } },
    )
}

@Composable
private fun RequestDialog(
    onDismiss: () -> Unit,
    onSubmit: (String, Boolean) -> Unit,
) {
    var userId by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Join request") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Enter the requesting member's user ID.")
                OutlinedTextField(
                    value = userId,
                    onValueChange = { userId = it },
                    label = { Text("Member ID (UUID)") },
                    singleLine = true,
                )
            }
        },
        confirmButton = {
            Button(onClick = { onSubmit(userId, true) }, enabled = userId.trim().length == 36) {
                Text("Accept")
            }
        },
        dismissButton = {
            TextButton(onClick = { onSubmit(userId, false) }, enabled = userId.trim().length == 36) {
                Text("Reject")
            }
        },
    )
}

@Composable
private fun AlbumDialog(
    onDismiss: () -> Unit,
    onCreate: (String, String) -> Unit,
) {
    var title by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Create shared album") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text("Album title") },
                    singleLine = true,
                )
                OutlinedTextField(
                    value = description,
                    onValueChange = { description = it },
                    label = { Text("Description") },
                    minLines = 2,
                )
            }
        },
        confirmButton = {
            Button(onClick = { onCreate(title, description) }, enabled = title.isNotBlank()) {
                Text("Create")
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun FeedbackDialog(
    onDismiss: () -> Unit,
    onSubmit: (Int, String) -> Unit,
) {
    var rating by remember { mutableStateOf(4f) }
    var body by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Event feedback") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Rating: ${rating.toInt()} / 5")
                Slider(
                    value = rating,
                    onValueChange = { rating = it },
                    valueRange = 1f..5f,
                    steps = 3,
                )
                OutlinedTextField(
                    value = body,
                    onValueChange = { body = it },
                    label = { Text("What should the organiser know?") },
                    minLines = 3,
                )
            }
        },
        confirmButton = {
            Button(onClick = { onSubmit(rating.toInt(), body) }) { Text("Send feedback") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun ReportDialog(
    onDismiss: () -> Unit,
    onSubmit: (String, String) -> Unit,
) {
    var reason by remember { mutableStateOf("safety") }
    var detail by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Report event") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    listOf("safety", "harassment", "misleading", "venue", "other").forEach {
                        FilterChip(
                            selected = reason == it,
                            onClick = { reason = it },
                            label = { Text(it) },
                        )
                    }
                }
                OutlinedTextField(
                    value = detail,
                    onValueChange = { detail = it },
                    label = { Text("Details") },
                    minLines = 3,
                )
            }
        },
        confirmButton = {
            Button(onClick = { onSubmit(reason, detail) }) { Text("Send report") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun TextPromptDialog(
    title: String,
    label: String,
    confirm: String,
    initial: String = "",
    onDismiss: () -> Unit,
    onSubmit: (String) -> Unit,
) {
    var text by remember { mutableStateOf(initial) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            OutlinedTextField(
                value = text,
                onValueChange = { text = it },
                label = { Text(label) },
                minLines = 3,
            )
        },
        confirmButton = {
            Button(onClick = { onSubmit(text.trim()) }, enabled = text.isNotBlank()) {
                Text(confirm)
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun ActivityPicker(
    activities: List<EventActivityDto>,
    selected: String?,
    onSelect: (String?) -> Unit,
) {
    var open by remember { mutableStateOf(false) }
    Box {
        OutlinedButton(onClick = { open = true }) {
            Text(activities.firstOrNull { it.id == selected }?.name ?: "Activity")
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            DropdownMenuItem(
                text = { Text("Any activity") },
                onClick = {
                    onSelect(null)
                    open = false
                },
            )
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
            contentDescription = "Event album photo",
            contentScale = ContentScale.Crop,
            modifier = modifier,
        )
    } else {
        Box(
            modifier = modifier.background(MaterialTheme.colorScheme.surfaceVariant),
            contentAlignment = Alignment.Center,
        ) {
            Text("Photo", style = MaterialTheme.typography.labelSmall)
        }
    }
}

@Composable
private fun SectionTitle(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.headlineSmall,
        color = SwoloColors.TextPrimary,
        modifier = Modifier.padding(top = 10.dp),
    )
}

@Composable
private fun CenteredProgress() {
    SwoloLoading()
}
