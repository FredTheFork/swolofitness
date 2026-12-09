package com.swolo.feature.discover

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class DiscoverUiState(
    val tab: Int = 0,
    val loading: Boolean = false,
    val error: String? = null,
    val notice: String? = null,
    val people: List<RecommendationDto> = emptyList(),
    val viewerVisible: Boolean = true,
    val partnerResults: List<RecommendationDto> = emptyList(),
    val groups: List<GroupRecommendationDto> = emptyList(),
    val invitations: List<PartnerInvitationDto> = emptyList(),
    val connectionRequests: List<ConnectionRequestDto> = emptyList(),
    val connections: List<ConnectionDto> = emptyList(),
    val followRequests: List<FollowRequestDto> = emptyList(),
    val connectionDirection: String = "incoming",
    val following: Set<String> = emptySet(),
    val pendingFollows: Set<String> = emptySet(),
    val availability: List<AvailabilityWindowDto> = emptyList(),
    val mapStyleUrl: String = "",
    val invitationDirection: String = "incoming",
    val routine: RoutineStateDto = RoutineStateDto(),
    val location: LocationSettingDto = LocationSettingDto(),
    val privacy: PrivacyDto = PrivacyDto(),
    val taxonomy: List<DiscoveryActivity> = emptyList(),
    val activityId: String? = null,
    val searchQuery: String = "",
    val searchType: String = "all",
    val searchCity: String = "",
    val searchActivityId: String? = null,
    val searchAvailability: String = "any",
    val searchSort: String = "relevance",
    val searchResults: List<SearchItemDto> = emptyList(),
    val activityResults: List<SearchActivityDto> = emptyList(),
    val venueId: String = "",
    val startsAt: String = "",
    val level: String = "any",
    val groupSize: Int = 4,
    val city: String = "",
    val inviteTarget: ProfileSummaryDto? = null,
    val sharedContext: SharedContextDto? = null,
    val sharedName: String = "",
)

private data class ConnectionBundle(
    val requests: ConnectionRequestPage,
    val connections: ConnectionsPage,
    val follows: FollowRequestPage,
)

@HiltViewModel
class DiscoverViewModel @Inject constructor(
    private val repository: DiscoverRepository,
) : ViewModel() {

    private val _state = MutableStateFlow(DiscoverUiState())
    val state: StateFlow<DiscoverUiState> = _state.asStateFlow()

    init {
        loadSupport()
        loadPeople()
    }

    fun selectTab(tab: Int) {
        _state.update { it.copy(tab = tab, error = null, notice = null) }
        when (tab) {
            1 -> if (_state.value.partnerResults.isEmpty()) loadPeople()
            2 -> Unit
            3 -> loadConnections()
            4 -> loadInvitations()
            5 -> loadSupport()
            6 -> if (_state.value.searchQuery.isNotBlank()) runSearch()
        }
    }

    fun clearNotice() = _state.update { it.copy(error = null, notice = null) }

    fun setSearchQuery(value: String) = _state.update { it.copy(searchQuery = value) }

    fun setSearchType(value: String) {
        _state.update { it.copy(searchType = value) }
        runSearch()
    }

    fun setSearchCity(value: String) = _state.update { it.copy(searchCity = value) }

    fun setSearchActivity(id: String?) {
        _state.update { it.copy(searchActivityId = id) }
        runSearch()
    }

    fun setSearchAvailability(value: String) {
        _state.update { it.copy(searchAvailability = value) }
        runSearch()
    }

    fun setSearchSort(value: String) {
        _state.update { it.copy(searchSort = value) }
        runSearch()
    }

    fun runSearch() {
        val current = _state.value
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            runCatching {
                repository.search(
                    query = current.searchQuery,
                    type = current.searchType,
                    city = current.searchCity,
                    activityNodeId = current.searchActivityId,
                    availability = current.searchAvailability,
                    sort = current.searchSort,
                )
            }.onSuccess { page ->
                _state.update { it.copy(loading = false, searchResults = page.data) }
            }.onFailure { error ->
                _state.update { it.copy(loading = false, error = repository.message(error)) }
            }
            runCatching { repository.activitySearch(current.searchQuery) }
                .onSuccess { page -> _state.update { it.copy(activityResults = page.data) } }
        }
    }

    fun setActivity(id: String?) = _state.update { it.copy(activityId = id) }
    fun setVenue(value: String) = _state.update { it.copy(venueId = value) }
    fun setStartsAt(value: String) = _state.update { it.copy(startsAt = value) }
    fun setLevel(value: String) = _state.update { it.copy(level = value) }
    fun setGroupSize(value: Int) = _state.update { it.copy(groupSize = value.coerceIn(3, 8)) }
    fun setCity(value: String) = _state.update { it.copy(city = value) }
    fun setInvitationDirection(value: String) {
        _state.update { it.copy(invitationDirection = value) }
        loadInvitations()
    }
    fun beginInvite(profile: ProfileSummaryDto) = _state.update { it.copy(inviteTarget = profile) }
    fun cancelInvite() = _state.update { it.copy(inviteTarget = null) }

    fun loadSupport() {
        viewModelScope.launch {
            runCatching { repository.taxonomy() }
                .onSuccess { result ->
                    _state.update { state ->
                        state.copy(
                            taxonomy = result.data,
                            activityId = state.activityId ?: result.data.firstOrNull()?.id,
                        )
                    }
                }
            runCatching { repository.routine() }
                .onSuccess { routine -> _state.update { it.copy(routine = routine) } }
            runCatching { repository.availability() }
                .onSuccess { page -> _state.update { it.copy(availability = page.data) } }
            runCatching { repository.clientConfig() }
                .onSuccess { config ->
                    config.mapStyleUrl?.takeIf { it.isNotBlank() }?.let { url ->
                        _state.update { it.copy(mapStyleUrl = url) }
                    }
                }
            runCatching { repository.location() }
                .onSuccess { location ->
                    _state.update { it.copy(location = location, city = location.city ?: "") }
                }
            runCatching { repository.privacy() }
                .onSuccess { privacy -> _state.update { it.copy(privacy = privacy) } }
        }
    }

    fun loadPeople() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            runCatching { repository.people() }
                .onSuccess { page ->
                    _state.update {
                        it.copy(
                            loading = false,
                            people = page.data,
                            viewerVisible = page.viewerVisible,
                            following = it.following + page.data.filter { item -> item.viewerFollowing }
                                .map { item -> item.profile.userId },
                            pendingFollows = it.pendingFollows + page.data
                                .filter { item -> item.viewerFollowPending }
                                .map { item -> item.profile.userId },
                        )
                    }
                }
                .onFailure { error ->
                    _state.update { it.copy(loading = false, error = repository.message(error)) }
                }
        }
    }

    fun dismissRecommendation(id: String) {
        viewModelScope.launch {
            runCatching { repository.feedback(id, "not_for_me") }
                .onSuccess {
                    _state.update { state ->
                        state.copy(
                            people = state.people.filterNot { it.id == id },
                            partnerResults = state.partnerResults.filterNot { it.id == id },
                            notice = "We won't show that recommendation again for now.",
                        )
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun toggleFollow(userId: String) {
        val current = _state.value
        val following = userId in current.following
        val pending = userId in current.pendingFollows
        viewModelScope.launch {
            runCatching {
                when {
                    following -> {
                        repository.unfollow(userId)
                        false
                    }
                    pending -> {
                        // A pending request is withdrawn by unfollow.
                        repository.unfollow(userId)
                        false
                    }
                    else -> repository.follow(userId)
                }
            }.onSuccess { becamePending ->
                _state.update { state ->
                    val nextFollowing = state.following.toMutableSet()
                    val nextPending = state.pendingFollows.toMutableSet()
                    if (following || pending) {
                        nextFollowing.remove(userId)
                        nextPending.remove(userId)
                    } else if (becamePending) {
                        nextPending.add(userId)
                    } else {
                        nextFollowing.add(userId)
                    }
                    state.copy(
                        following = nextFollowing,
                        pendingFollows = nextPending,
                        notice = when {
                            following -> "Unfollowed."
                            pending -> "Follow request withdrawn."
                            becamePending -> "Follow request sent. You will see them as following once accepted."
                            else -> "Following."
                        },
                    )
                }
            }.onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun addAvailability() {
        val timezone = java.util.TimeZone.getDefault().id
        _state.update { state ->
            state.copy(
                availability = state.availability + AvailabilityWindowDto(
                    weekday = "monday",
                    startLocalTime = "18:00",
                    endLocalTime = "20:00",
                    timezone = timezone,
                ),
            )
        }
    }

    fun updateAvailability(index: Int, window: AvailabilityWindowDto) {
        _state.update { state ->
            if (index !in state.availability.indices) return@update state
            val next = state.availability.toMutableList()
            next[index] = window
            state.copy(availability = next)
        }
    }

    fun removeAvailability(index: Int) {
        _state.update { state ->
            if (index !in state.availability.indices) return@update state
            state.copy(availability = state.availability.filterIndexed { i, _ -> i != index })
        }
    }

    fun saveAvailability() {
        viewModelScope.launch {
            runCatching { repository.saveAvailability(_state.value.availability) }
                .onSuccess { page ->
                    _state.update {
                        it.copy(
                            availability = page.data,
                            notice = "Availability saved. It is used for matching only within your privacy settings.",
                        )
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun mute(userId: String) {
        viewModelScope.launch {
            runCatching { repository.mute(userId) }
                .onSuccess {
                    _state.update { state ->
                        state.copy(
                            people = state.people.filterNot { it.profile.userId == userId },
                            partnerResults = state.partnerResults.filterNot {
                                it.profile.userId == userId
                            },
                            notice = "Member muted.",
                        )
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun block(userId: String) {
        viewModelScope.launch {
            runCatching { repository.block(userId) }
                .onSuccess {
                    _state.update { state ->
                        state.copy(
                            people = state.people.filterNot { it.profile.userId == userId },
                            partnerResults = state.partnerResults.filterNot { it.profile.userId == userId },
                            connections = state.connections.filterNot { it.profile?.userId == userId },
                            notice = "Member blocked. They will no longer appear in matching.",
                        )
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun connect(userId: String) {
        viewModelScope.launch {
            runCatching { repository.requestConnection(userId) }
                .onSuccess { _state.update { it.copy(notice = "Connection request sent.") } }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun searchPartner() {
        val current = _state.value
        val activity = current.activityId
        if (activity == null) {
            _state.update { it.copy(error = "Choose an activity first.") }
            return
        }
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            runCatching {
                repository.partnerSearch(
                    PartnerQuery(
                        activityNodeId = activity,
                        venueId = current.venueId.trim().ifBlank { null },
                        startsAt = current.startsAt.trim().ifBlank { null },
                        level = current.level,
                    ),
                )
            }.onSuccess { page ->
                _state.update {
                    it.copy(
                        loading = false,
                        partnerResults = page.data,
                        following = it.following + page.data.filter { item -> item.viewerFollowing }
                            .map { item -> item.profile.userId },
                        pendingFollows = it.pendingFollows + page.data
                            .filter { item -> item.viewerFollowPending }
                            .map { item -> item.profile.userId },
                    )
                }
            }.onFailure { error ->
                _state.update { it.copy(loading = false, error = repository.message(error)) }
            }
        }
    }

    fun findGroups() {
        val current = _state.value
        val activity = current.activityId
        if (activity == null) {
            _state.update { it.copy(error = "Choose an activity first.") }
            return
        }
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            runCatching {
                repository.groups(
                    GroupBody(
                        activityNodeId = activity,
                        venueId = current.venueId.trim().ifBlank { null },
                        startsAt = current.startsAt.trim().ifBlank { null },
                        size = current.groupSize,
                    ),
                )
            }.onSuccess { page ->
                _state.update { it.copy(loading = false, groups = page.data) }
            }.onFailure { error ->
                _state.update { it.copy(loading = false, error = repository.message(error)) }
            }
        }
    }

    fun setConnectionDirection(value: String) {
        _state.update { it.copy(connectionDirection = value) }
        loadConnections()
    }

    fun loadConnections() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            runCatching {
                val requests = repository.connectionRequests(_state.value.connectionDirection)
                val connections = repository.connections()
                val follows = repository.followRequests()
                ConnectionBundle(requests, connections, follows)
            }.onSuccess { bundle ->
                _state.update {
                    it.copy(
                        loading = false,
                        connectionRequests = bundle.requests.data,
                        connections = bundle.connections.data,
                        followRequests = bundle.follows.data,
                    )
                }
            }.onFailure { error ->
                _state.update { it.copy(loading = false, error = repository.message(error)) }
            }
        }
    }

    fun openSharedContext(userId: String, name: String) {
        viewModelScope.launch {
            runCatching { repository.sharedContext(userId) }
                .onSuccess { context ->
                    _state.update { it.copy(sharedContext = context, sharedName = name) }
                }
                .onFailure { error ->
                    _state.update { it.copy(error = repository.message(error)) }
                }
        }
    }

    fun dismissSharedContext() {
        _state.update { it.copy(sharedContext = null, sharedName = "") }
    }

    fun respondFollowRequest(id: String, accept: Boolean) {
        viewModelScope.launch {
            runCatching { repository.respondFollowRequest(id, accept) }
                .onSuccess {
                    _state.update { state ->
                        state.copy(
                            followRequests = state.followRequests.filterNot { it.id == id },
                            notice = if (accept) "Follow request accepted." else "Follow request declined.",
                        )
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun respondConnectionRequest(id: String, accept: Boolean) {
        viewModelScope.launch {
            runCatching {
                if (accept) repository.acceptConnectionRequest(id)
                else repository.declineConnectionRequest(id)
            }.onSuccess {
                _state.update { state ->
                    state.copy(
                        connectionRequests = state.connectionRequests.filterNot { it.id == id },
                        notice = if (accept) "Connection request accepted." else "Connection declined.",
                    )
                }
            }.onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun removeConnection(userId: String) {
        viewModelScope.launch {
            runCatching { repository.removeConnection(userId) }
                .onSuccess {
                    _state.update { state ->
                        state.copy(
                            connections = state.connections.filterNot { it.profile?.userId == userId },
                            notice = "Connection removed.",
                        )
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun loadInvitations() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            runCatching { repository.invitations(_state.value.invitationDirection) }
                .onSuccess { page ->
                    _state.update { it.copy(loading = false, invitations = page.data) }
                }
                .onFailure { error ->
                    _state.update { it.copy(loading = false, error = repository.message(error)) }
                }
        }
    }

    fun sendInvitation(note: String) {
        val current = _state.value
        val target = current.inviteTarget ?: return
        val activity = current.activityId
        if (activity == null || current.startsAt.isBlank()) {
            _state.update {
                it.copy(error = "Choose an activity and enter an ISO start time, e.g. 2026-12-11T18:00:00Z.")
            }
            return
        }
        viewModelScope.launch {
            runCatching {
                repository.createInvitation(
                    InvitationBody(
                        recipientId = target.userId,
                        activityNodeId = activity,
                        venueId = current.venueId.trim().ifBlank { null },
                        startsAt = current.startsAt.trim(),
                        level = current.level,
                        note = note.trim().ifBlank { null },
                    ),
                )
            }.onSuccess {
                _state.update {
                    it.copy(inviteTarget = null, notice = "Invitation sent to ${target.displayName}.")
                }
            }.onFailure { error ->
                _state.update { it.copy(error = repository.message(error)) }
            }
        }
    }

    fun respondInvitation(id: String, accept: Boolean) {
        viewModelScope.launch {
            runCatching {
                if (accept) repository.acceptInvitation(id) else repository.declineInvitation(id)
            }.onSuccess {
                _state.update { state ->
                    state.copy(
                        invitations = state.invitations.map {
                            if (it.id == id) {
                                it.copy(status = if (accept) "accepted" else "declined")
                            } else {
                                it
                            }
                        },
                        notice = if (accept) "Invitation accepted." else "Invitation declined.",
                    )
                }
            }.onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun withdrawInvitation(id: String) {
        viewModelScope.launch {
            runCatching { repository.withdrawInvitation(id) }
                .onSuccess {
                    _state.update { state ->
                        state.copy(
                            invitations = state.invitations.map {
                                if (it.id == id) it.copy(status = "withdrawn") else it
                            },
                            notice = "Invitation withdrawn.",
                        )
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun setRoutineEnabled(enabled: Boolean) {
        viewModelScope.launch {
            runCatching { repository.updateRoutine(RoutinePatch(enabled = enabled)) }
                .onSuccess { routine -> _state.update { it.copy(routine = routine) } }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun setRoutineMatching(enabled: Boolean) {
        viewModelScope.launch {
            runCatching { repository.updateRoutine(RoutinePatch(matchingEnabled = enabled)) }
                .onSuccess { routine -> _state.update { it.copy(routine = routine) } }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun setRoutineVisibility(visibility: String) {
        viewModelScope.launch {
            runCatching { repository.updateRoutine(RoutinePatch(visibility = visibility)) }
                .onSuccess { routine -> _state.update { it.copy(routine = routine) } }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun resetRoutine() {
        viewModelScope.launch {
            runCatching { repository.resetRoutine() }
                .onSuccess {
                    _state.update {
                        it.copy(
                            routine = it.routine.copy(data = emptyList()),
                            notice = "Derived routine data was reset.",
                        )
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun removeSignal(id: String) {
        viewModelScope.launch {
            runCatching { repository.removeSignal(id) }
                .onSuccess {
                    _state.update { state ->
                        state.copy(
                            routine = state.routine.copy(
                                data = state.routine.data.filterNot { it.id == id },
                            ),
                            notice = "That routine signal was removed.",
                        )
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun saveCity() {
        val city = _state.value.city.trim()
        if (city.isEmpty()) {
            _state.update { it.copy(error = "Enter a town or city.") }
            return
        }
        viewModelScope.launch {
            runCatching { repository.setLocation(city) }
                .onSuccess { location ->
                    _state.update {
                        it.copy(location = location, notice = "Home area saved as $city.")
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun clearCity() {
        viewModelScope.launch {
            runCatching { repository.clearLocation() }
                .onSuccess {
                    _state.update {
                        it.copy(
                            location = LocationSettingDto(),
                            city = "",
                            notice = "Home area removed; proximity matching is off.",
                        )
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun setDiscoverable(discoverable: Boolean) {
        val next = _state.value.privacy.copy(discoverable = discoverable)
        viewModelScope.launch {
            runCatching { repository.updatePrivacy(next) }
                .onSuccess { privacy ->
                    _state.update {
                        it.copy(
                            privacy = privacy,
                            notice = if (privacy.discoverable) {
                                "Your profile can appear in discovery."
                            } else {
                                "Your profile and matching presence are hidden from discovery."
                            },
                        )
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun setMatchingOptOut(optOut: Boolean) {
        val next = _state.value.privacy.copy(matchingOptOut = optOut)
        viewModelScope.launch {
            runCatching { repository.updatePrivacy(next) }
                .onSuccess { privacy ->
                    _state.update {
                        it.copy(
                            privacy = privacy,
                            viewerVisible = !privacy.matchingOptOut,
                            notice = if (privacy.matchingOptOut) {
                                "You are hidden from matching. Existing connections can still invite you."
                            } else {
                                "You can appear in matching recommendations."
                            },
                        )
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }
}
