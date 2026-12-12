package com.swolo.feature.events

import android.content.Context
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import java.io.ByteArrayOutputStream
import java.security.MessageDigest
import javax.inject.Inject
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class EventsUiState(
    val loading: Boolean = false,
    val detailLoading: Boolean = false,
    val error: String? = null,
    val notice: String? = null,
    val filters: EventFilters = EventFilters(),
    val taxonomy: List<EventActivityDto> = emptyList(),
    val events: List<EventDto> = emptyList(),
    val hasMore: Boolean = false,
    val cursor: String? = null,
    val selected: EventDto? = null,
    val series: SeriesDto? = null,
    val attendance: AttendancePage? = null,
    val participants: List<EventParticipantDto> = emptyList(),
    val albums: List<AlbumDto> = emptyList(),
    val feedback: FeedbackSummaryDto? = null,
    val changes: List<ChangeDto> = emptyList(),
    val suggestions: List<EventDto> = emptyList(),
    val busyAction: String? = null,
)

@HiltViewModel
class EventsViewModel @Inject constructor(
    private val repository: EventsRepository,
    @ApplicationContext private val context: Context,
) : ViewModel() {

    private val _state = MutableStateFlow(EventsUiState())
    val state: StateFlow<EventsUiState> = _state.asStateFlow()

    init {
        loadTaxonomy()
        loadEvents()
    }

    private fun loadTaxonomy() {
        viewModelScope.launch {
            runCatching { repository.taxonomy() }
                .onSuccess { page -> _state.update { it.copy(taxonomy = page.data) } }
        }
    }

    fun setQuery(value: String) = _state.update {
        it.copy(filters = it.filters.copy(query = value))
    }

    fun setPeriod(period: String) {
        _state.update { it.copy(filters = it.filters.copy(period = period)) }
        loadEvents()
    }

    fun setOpenInvite(enabled: Boolean) {
        _state.update { it.copy(filters = it.filters.copy(openInvite = enabled)) }
        loadEvents()
    }

    fun setClubId(value: String) = _state.update {
        it.copy(filters = it.filters.copy(clubId = value))
    }

    fun setCrewId(value: String) = _state.update {
        it.copy(filters = it.filters.copy(crewId = value))
    }

    fun setActivity(activityNodeId: String?) {
        _state.update {
            it.copy(
                filters = it.filters.copy(
                    activityNodeId = if (activityNodeId == it.filters.activityNodeId) null else activityNodeId,
                ),
            )
        }
        loadEvents()
    }

    fun clearMessage() = _state.update { it.copy(error = null, notice = null) }

    fun loadEvents(loadMore: Boolean = false) {
        val current = _state.value
        if (loadMore && current.cursor == null) return
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            runCatching {
                repository.search(
                    filters = current.filters,
                    cursor = if (loadMore) current.cursor else null,
                )
            }.onSuccess { page ->
                _state.update {
                    it.copy(
                        loading = false,
                        events = if (loadMore) it.events + page.data else page.data,
                        hasMore = page.page.hasMore,
                        cursor = page.page.nextCursor,
                    )
                }
            }.onFailure { error ->
                _state.update { it.copy(loading = false, error = repository.message(error)) }
            }
        }
    }

    fun openEvent(eventId: String) {
        viewModelScope.launch {
            _state.update {
                it.copy(
                    detailLoading = true,
                    error = null,
                    selected = null,
                    series = null,
                    attendance = null,
                    participants = emptyList(),
                    albums = emptyList(),
                    feedback = null,
                    changes = emptyList(),
                    suggestions = emptyList(),
                )
            }
            runCatching { repository.detail(eventId) }
                .onSuccess { event ->
                    _state.update { it.copy(detailLoading = false, selected = event) }
                    loadEventExtras(event)
                }
                .onFailure { error ->
                    _state.update {
                        it.copy(detailLoading = false, error = repository.message(error))
                    }
                }
        }
    }

    private fun loadEventExtras(event: EventDto) {
        viewModelScope.launch {
            runCatching { repository.albums(event.id) }
                .onSuccess { page -> _state.update { it.copy(albums = page.data) } }
            runCatching { repository.participants(event.id) }
                .onSuccess { page -> _state.update { it.copy(participants = page.data) } }
            runCatching { repository.feedbackSummary(event.id) }
                .onSuccess { summary -> _state.update { it.copy(feedback = summary) } }
            runCatching { repository.changes(event.id) }
                .onSuccess { page -> _state.update { it.copy(changes = page.data) } }
            runCatching { repository.suggestions(event.id) }
                .onSuccess { page -> _state.update { it.copy(suggestions = page.data) } }
            event.seriesId?.let { seriesId ->
                runCatching { repository.series(seriesId) }
                    .onSuccess { series -> _state.update { it.copy(series = series) } }
            }
        }
    }

    fun closeEvent() = _state.update {
        it.copy(
            selected = null,
            series = null,
            attendance = null,
            participants = emptyList(),
            albums = emptyList(),
            feedback = null,
            changes = emptyList(),
            suggestions = emptyList(),
        )
    }

    fun rsvp(stateName: String) = mutate("rsvp") {
        val event = _state.value.selected ?: return@mutate ""
        val result = repository.rsvp(event.id, stateName)
        refreshSelected(event.id)
        when (result.state) {
            "waitlisted" -> "waitlisted:${result.waitlistPosition ?: 0}"
            // A paid event holds the place until the order is paid. Saying
            // "going" here would promise a place the server has not confirmed.
            "pending_payment" -> "Your place is held. Complete payment to confirm it."
            else -> result.state
        }
    }

    fun withdraw() = mutate("withdraw") {
        val event = _state.value.selected ?: return@mutate ""
        repository.withdraw(event.id)
        refreshSelected(event.id)
        "withdrawn"
    }

    fun joinWaitlist() = mutate("waitlist") {
        val event = _state.value.selected ?: return@mutate ""
        val result = repository.joinWaitlist(event.id)
        refreshSelected(event.id)
        "waitlisted:${result.position ?: result.waitlistPosition ?: 0}"
    }

    fun leaveWaitlist() = mutate("leave-waitlist") {
        val event = _state.value.selected ?: return@mutate ""
        repository.leaveWaitlist(event.id)
        refreshSelected(event.id)
        "left_waitlist"
    }

    fun connectWithParticipant(userId: String) = mutate("connect") {
        repository.requestConnection(userId)
        "connected"
    }

    fun confirmAttendance() = mutate("confirm-attendance") {
        val event = _state.value.selected ?: return@mutate ""
        repository.confirmAttendance(event.id)
        refreshSelected(event.id)
        "confirmed"
    }

    fun loadAttendance() = mutate("attendance") {
        val event = _state.value.selected ?: return@mutate ""
        _state.update { it.copy(attendance = repository.attendance(event.id)) }
        "attendance"
    }

    fun recordAttendance(userId: String?, stateName: String) = mutate("record-attendance") {
        val event = _state.value.selected ?: return@mutate ""
        repository.recordAttendance(event.id, stateName, userId)
        refreshSelected(event.id)
        _state.update { it.copy(attendance = repository.attendance(event.id)) }
        "recorded"
    }

    fun setVisibility(visible: Boolean) = mutate("visibility") {
        val event = _state.value.selected ?: return@mutate ""
        repository.setVisibility(event.id, visible)
        "visibility"
    }

    fun respondRequest(userId: String, accept: Boolean) = mutate("request") {
        val event = _state.value.selected ?: return@mutate ""
        repository.respondRequest(event.id, userId, accept)
        refreshSelected(event.id)
        if (accept) "accepted" else "rejected"
    }

    fun recap(text: String) = mutate("recap") {
        val event = _state.value.selected ?: return@mutate ""
        val updated = repository.recap(event.id, text)
        _state.update { it.copy(selected = updated) }
        "recap"
    }

    fun createAlbum(title: String, description: String) = mutate("album") {
        val event = _state.value.selected ?: return@mutate ""
        repository.createAlbum(event.id, title, description)
        _state.update { it.copy(albums = repository.albums(event.id).data) }
        "album"
    }

    fun uploadAlbumPhoto(albumId: String, uri: Uri) = mutate("album-photo") {
        val event = _state.value.selected ?: return@mutate ""
        val mediaId = upload(uri)
        repository.addAlbumItem(event.id, albumId, mediaId)
        _state.update { it.copy(albums = repository.albums(event.id).data) }
        "photo"
    }

    private suspend fun upload(uri: Uri): String {
        val bytes = withContext(Dispatchers.IO) {
            val bitmap = context.contentResolver.openInputStream(uri)?.use(BitmapFactory::decodeStream)
                ?: error("Could not read the selected photo")
            try {
                ByteArrayOutputStream().use { output ->
                    check(bitmap.compress(android.graphics.Bitmap.CompressFormat.JPEG, 90, output)) {
                        "Could not prepare the selected photo"
                    }
                    output.toByteArray()
                }
            } finally {
                bitmap.recycle()
            }
        }
        require(bytes.size <= 5 * 1024 * 1024) { "Choose a photo under 5 MB" }
        val checksum = MessageDigest.getInstance("SHA-256")
            .digest(bytes)
            .joinToString("") { "%02x".format(it) }
        return repository.uploadMedia(bytes, "image/jpeg", checksum)
    }

    fun submitFeedback(rating: Int, body: String) = mutate("feedback") {
        val event = _state.value.selected ?: return@mutate ""
        repository.feedback(event.id, rating, body)
        _state.update { it.copy(feedback = repository.feedbackSummary(event.id)) }
        "feedback"
    }

    fun report(reason: String, detail: String) = mutate("report") {
        val event = _state.value.selected ?: return@mutate ""
        repository.report(event.id, reason, detail)
        "reported"
    }

    fun invite(userId: String) = mutate("invite") {
        val event = _state.value.selected ?: return@mutate ""
        repository.invite(event.id, userId)
        "invited"
    }

    fun respondInvitation(accept: Boolean) = mutate("invitation") {
        val event = _state.value.selected ?: return@mutate ""
        repository.respondInvitation(event.id, accept)
        refreshSelected(event.id)
        if (accept) "accepted" else "declined"
    }

    fun cancelEvent(scope: String, reason: String) = mutate("cancel") {
        val event = _state.value.selected ?: return@mutate ""
        repository.cancel(event.id, scope, reason)
        _state.update { it.copy(selected = repository.detail(event.id)) }
        loadEvents()
        "cancelled"
    }

    fun updateSeries(
        seriesId: String,
        title: String,
        capacity: String,
        rrule: String,
        endsOn: String,
    ) = mutate("update-series") {
        val updated = repository.updateSeries(
            seriesId,
            SeriesUpdateBody(
                title = title.trim().ifBlank { null },
                capacity = capacity.toIntOrNull(),
                rrule = rrule.trim().ifBlank { null },
                endsOn = endsOn.trim().ifBlank { null },
                notifyParticipants = true,
            ),
        )
        _state.update { it.copy(series = updated) }
        val selected = _state.value.selected
        if (selected != null) refreshSelected(selected.id)
        "updated"
    }

    fun cancelSeries(reason: String) = mutate("cancel-series") {
        val event = _state.value.selected ?: return@mutate ""
        val seriesId = event.seriesId ?: return@mutate ""
        repository.cancelSeries(seriesId, reason)
        _state.update { it.copy(selected = repository.detail(event.id)) }
        loadEvents()
        "cancelled"
    }

    fun updateEvent(
        eventId: String,
        title: String,
        description: String,
        capacity: String,
        startsAt: String,
        durationMinutes: Int,
        cancellationPolicy: String,
        accessibilityNotes: String,
    ) = mutate("update") {
        val current = _state.value.selected ?: return@mutate ""
        val body = EventCreateBody(
            title = title.trim(),
            description = description.trim().ifBlank { null },
            activityNodeId = current.activityNodeId ?: current.activity?.id.orEmpty(),
            venueId = current.venue?.id,
            startsAt = startsAt.trim(),
            timezone = current.timezone,
            durationMinutes = durationMinutes,
            capacity = capacity.toIntOrNull(),
            waitlistEnabled = current.waitlistEnabled,
            visibility = current.visibility,
            joinPolicy = current.joinPolicy,
            clubId = current.clubId,
            crewId = current.crewId,
            level = current.level,
            intensity = current.intensity,
            equipment = current.equipment,
            accessibilityNotes = accessibilityNotes.trim().ifBlank { null },
            isOpenInvite = current.isOpenInvite,
            priceAmountMinor = current.price?.amountMinor,
            priceCurrencyCode = current.price?.currency,
            cancellationPolicy = cancellationPolicy.trim().ifBlank { null },
            allowMaybe = current.allowMaybe,
            beginnerFriendly = current.beginnerFriendly,
            allAbilitiesWelcome = current.allAbilitiesWelcome,
            welcomeMessage = current.welcomeMessage,
            emergencyContactNote = current.emergencyContactNote,
            organiserContactNote = current.organiserContactNote,
        )
        val updated = repository.update(eventId, body)
        _state.update { it.copy(selected = updated) }
        loadEvents()
        "updated"
    }

    fun createEvent(draft: EventDraft, onDone: () -> Unit) = mutate("create") {
        val body = EventCreateBody(
            title = draft.title.trim(),
            description = draft.description.trim().ifBlank { null },
            activityNodeId = draft.activityNodeId.orEmpty(),
            venueId = draft.venueId.trim().ifBlank { null },
            startsAt = if (draft.recurring && draft.startsAt.isBlank()) {
                "${draft.startsOn.trim()}T00:00:00Z"
            } else {
                draft.startsAt.trim()
            },
            timezone = draft.timezone.trim(),
            durationMinutes = draft.durationMinutes,
            capacity = draft.capacity.toIntOrNull(),
            waitlistEnabled = draft.waitlistEnabled,
            visibility = draft.visibility,
            joinPolicy = draft.joinPolicy,
            clubId = draft.clubId.trim().ifBlank { null },
            crewId = draft.crewId.trim().ifBlank { null },
            level = draft.level,
            intensity = draft.intensity,
            equipment = draft.equipment.trim().ifBlank { null },
            accessibilityNotes = draft.accessibilityNotes.trim().ifBlank { null },
            isOpenInvite = draft.isOpenInvite,
            priceAmountMinor = draft.priceAmountMinor.toIntOrNull(),
            priceCurrencyCode = draft.priceAmountMinor.toIntOrNull()?.let { "GBP" },
            cancellationPolicy = draft.cancellationPolicy.trim().ifBlank { null },
            allowMaybe = draft.allowMaybe,
            beginnerFriendly = draft.beginnerFriendly,
            allAbilitiesWelcome = draft.allAbilitiesWelcome,
            welcomeMessage = draft.welcomeMessage.trim().ifBlank { null },
        )
        if (draft.recurring) {
            repository.createSeries(
                SeriesCreateBody(
                    event = body,
                    rrule = draft.rrule.trim(),
                    startsOn = draft.startsOn.trim(),
                    endsOn = draft.endsOn.trim().ifBlank { null },
                    timezone = draft.timezone.trim(),
                ),
            )
        } else {
            repository.create(body)
        }
        loadEvents()
        onDone()
        "created"
    }

    private suspend fun refreshSelected(eventId: String) {
        val event = runCatching { repository.detail(eventId) }.getOrNull()
        if (event != null) _state.update { it.copy(selected = event) }
        loadEvents()
    }

    private fun mutate(key: String, block: suspend () -> String) {
        if (_state.value.busyAction != null) return
        viewModelScope.launch {
            _state.update { it.copy(busyAction = key, error = null, notice = null) }
            runCatching { block() }
                .onSuccess { result ->
                    _state.update {
                        it.copy(
                            busyAction = null,
                            notice = when {
                                result.startsWith("waitlisted:") ->
                                    "Event full — you are on the waitlist at position ${result.substringAfter(':')}."
                                result == "going" -> "You're going."
                                result == "interested" -> "Marked as interested."
                                result == "maybe" -> "Marked as maybe."
                                result == "not_going" -> "You're not going."
                                result == "requested" -> "Join request sent."
                                result == "withdrawn" -> "RSVP withdrawn."
                                result == "left_waitlist" -> "You left the waitlist."
                                result == "confirmed" -> "Attendance confirmed."
                                result == "recorded" -> "Attendance recorded."
                                result == "attendance" -> "Attendance loaded."
                                result == "created" -> "Published."
                                result == "updated" -> "Event updated."
                                result == "cancelled" -> "Event cancelled and participants notified."
                                result == "invited" -> "Invitation sent."
                                result == "connected" -> "Connection request sent."
                                result == "reported" -> "Report sent for review."
                                result == "recap" -> "Recap published."
                                result == "photo" -> "Photo added."
                                result == "feedback" -> "Feedback saved."
                                result == "album" -> "Album created."
                                result == "visibility" -> "Participant visibility saved."
                                result == "accepted" -> "Request accepted."
                                result == "rejected" -> "Request rejected."
                                result == "declined" -> "Invitation declined."
                                result.isBlank() -> null
                                else -> "Done."
                            },
                        )
                    }
                }
                .onFailure { error ->
                    _state.update {
                        it.copy(busyAction = null, error = repository.message(error))
                    }
                }
        }
    }
}
