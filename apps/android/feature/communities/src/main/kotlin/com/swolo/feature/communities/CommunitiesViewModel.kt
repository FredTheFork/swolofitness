package com.swolo.feature.communities

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class CommunitiesUiState(
    val loading: Boolean = false,
    val detailLoading: Boolean = false,
    val error: String? = null,
    val notice: String? = null,
    val section: CommunitySection = CommunitySection.CLUBS,
    val scope: String = "discover",
    val query: String = "",
    val taxonomy: List<ActivityDto> = emptyList(),
    val clubs: List<ClubDto> = emptyList(),
    val clubsHasMore: Boolean = false,
    val clubsCursor: String? = null,
    val selectedClub: ClubDto? = null,
    val clubTab: Int = 0,
    val members: List<ClubMemberDto> = emptyList(),
    val memberRequests: List<ClubMemberDto> = emptyList(),
    val posts: List<ClubPostDto> = emptyList(),
    val channels: List<ChannelDto> = emptyList(),
    val milestones: List<MilestoneDto> = emptyList(),
    val permissions: List<ClubPermissionDto> = emptyList(),
    val selectedPost: ClubPostDto? = null,
    val comments: List<CommentDto> = emptyList(),
    val selectedChannel: ChannelDto? = null,
    val messages: List<MessageDto> = emptyList(),
    val invitations: List<ClubInvitationDto> = emptyList(),
    val crews: List<CrewDto> = emptyList(),
    val selectedCrew: CrewDto? = null,
    val crewMembers: List<CrewMemberDto> = emptyList(),
    val crewRequests: List<CrewMemberDto> = emptyList(),
    val crewChannels: List<ChannelDto> = emptyList(),
    val crewAvailability: List<CrewAvailabilityDto> = emptyList(),
    val crewInvitations: List<CrewInvitationDto> = emptyList(),
    val busyAction: String? = null,
)

@HiltViewModel
class CommunitiesViewModel @Inject constructor(
    private val repository: CommunitiesRepository,
) : ViewModel() {

    private val _state = MutableStateFlow(CommunitiesUiState())
    val state: StateFlow<CommunitiesUiState> = _state.asStateFlow()

    init {
        loadTaxonomy()
        loadClubs()
        loadInvitations()
        loadCrews()
    }

    fun setSection(section: CommunitySection) {
        _state.update { it.copy(section = section) }
        when (section) {
            CommunitySection.CLUBS -> loadClubs()
            CommunitySection.CREWS -> loadCrews()
            CommunitySection.INVITES -> loadAllInvitations()
        }
    }

    fun setScope(scope: String) {
        _state.update { it.copy(scope = scope) }
        loadClubs()
    }

    fun setQuery(value: String) = _state.update { it.copy(query = value) }

    fun clearMessage() = _state.update { it.copy(error = null, notice = null) }

    private fun loadTaxonomy() {
        viewModelScope.launch {
            runCatching { repository.taxonomy() }
                .onSuccess { page -> _state.update { it.copy(taxonomy = page.data) } }
        }
    }

    fun loadClubs(loadMore: Boolean = false) {
        val current = _state.value
        if (loadMore && current.clubsCursor == null) return
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            runCatching {
                repository.clubs(
                    scope = current.scope,
                    query = current.query,
                    cursor = if (loadMore) current.clubsCursor else null,
                )
            }.onSuccess { page ->
                _state.update {
                    it.copy(
                        loading = false,
                        clubs = if (loadMore) it.clubs + page.data else page.data,
                        clubsHasMore = page.page.hasMore,
                        clubsCursor = page.page.nextCursor,
                    )
                }
            }.onFailure { error ->
                _state.update { it.copy(loading = false, error = repository.message(error)) }
            }
        }
    }

    fun loadInvitations() {
        viewModelScope.launch {
            runCatching { repository.myInvitations() }
                .onSuccess { page -> _state.update { it.copy(invitations = page.data) } }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun loadCrewInvitations() {
        viewModelScope.launch {
            runCatching { repository.myCrewInvitations() }
                .onSuccess { page -> _state.update { it.copy(crewInvitations = page.data) } }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    private fun loadAllInvitations() {
        loadInvitations()
        loadCrewInvitations()
    }

    fun openClub(clubId: String) {
        viewModelScope.launch {
            _state.update {
                it.copy(
                    detailLoading = true,
                    error = null,
                    selectedClub = null,
                    clubTab = 0,
                    members = emptyList(),
                    memberRequests = emptyList(),
                    posts = emptyList(),
                    channels = emptyList(),
                    milestones = emptyList(),
                    permissions = emptyList(),
                )
            }
            runCatching { repository.club(clubId) }
                .onSuccess { club ->
                    _state.update { it.copy(detailLoading = false, selectedClub = club) }
                    loadClubSections(clubId)
                }
                .onFailure { error ->
                    _state.update {
                        it.copy(detailLoading = false, error = repository.message(error))
                    }
                }
        }
    }

    fun closeClub() = _state.update {
        it.copy(
            selectedClub = null,
            selectedPost = null,
            selectedChannel = null,
            comments = emptyList(),
            messages = emptyList(),
        )
    }

    fun setClubTab(tab: Int) {
        _state.update { it.copy(clubTab = tab) }
        val club = _state.value.selectedClub ?: return
        when (tab) {
            1 -> loadMembers(club.id)
            2 -> loadChannels(club.id)
            3 -> loadSettings(club.id)
            4 -> loadMilestones(club.id)
        }
    }

    private fun loadClubSections(clubId: String) {
        loadPosts(clubId)
        loadChannels(clubId)
        loadMembers(clubId)
        loadMilestones(clubId)
        if (_state.value.selectedClub?.viewerMembership == "active") loadPermissions(clubId)
    }

    fun loadPosts(clubId: String) {
        viewModelScope.launch {
            runCatching { repository.posts(clubId) }
                .onSuccess { page -> _state.update { it.copy(posts = page.data) } }
        }
    }

    fun loadMembers(clubId: String) {
        viewModelScope.launch {
            runCatching { repository.members(clubId) }
                .onSuccess { page ->
                    _state.update {
                        it.copy(
                            members = page.data.filter { member -> member.status == "active" },
                            memberRequests = page.data.filter { member -> member.status == "requested" },
                        )
                    }
                }
            runCatching { repository.membershipRequests(clubId) }
                .onSuccess { page -> _state.update { it.copy(memberRequests = page.data) } }
        }
    }

    fun loadChannels(clubId: String) {
        viewModelScope.launch {
            runCatching { repository.channels(clubId) }
                .onSuccess { page -> _state.update { it.copy(channels = page.data) } }
        }
    }

    fun loadSettings(clubId: String) {
        loadPermissions(clubId)
        loadMembers(clubId)
    }

    private fun loadPermissions(clubId: String) {
        viewModelScope.launch {
            runCatching { repository.permissions(clubId) }
                .onSuccess { rows -> _state.update { it.copy(permissions = rows) } }
        }
    }

    fun loadMilestones(clubId: String) {
        viewModelScope.launch {
            runCatching { repository.milestones(clubId) }
                .onSuccess { page -> _state.update { it.copy(milestones = page.data) } }
        }
    }

    fun joinClub(clubId: String) = mutate("join:$clubId") {
        val result = repository.joinClub(clubId)
        refreshClub(clubId)
        result.state
    }

    fun leaveClub(clubId: String) = mutate("leave:$clubId") {
        repository.leaveClub(clubId)
        refreshClub(clubId)
        "left"
    }

    fun archiveClub(clubId: String) = mutate("archive:$clubId") {
        repository.archiveClub(clubId)
        closeClub()
        loadClubs()
        "archived"
    }

    fun memberAction(clubId: String, userId: String, action: String) = mutate("$action:$userId") {
        repository.memberAction(clubId, userId, action)
        loadMembers(clubId)
        loadMilestones(clubId)
        action
    }

    fun setRole(clubId: String, userId: String, role: String) = mutate("role:$userId") {
        repository.setRole(clubId, userId, role)
        loadMembers(clubId)
        role
    }

    fun setBuddy(clubId: String, userId: String, buddyUserId: String) = mutate("buddy:$userId") {
        repository.setBuddy(clubId, userId, buddyUserId)
        loadMembers(clubId)
        "buddy"
    }

    fun invite(clubId: String, userId: String, role: String) = mutate("invite:$userId") {
        repository.invite(clubId, userId, role)
        "invitation"
    }

    fun respondInvitation(invitationId: String, accept: Boolean) = mutate("invitation:$invitationId") {
        repository.respondInvitation(invitationId, accept)
        loadInvitations()
        loadClubs()
        if (accept) "accepted" else "declined"
    }

    fun respondCrewInvitation(invitationId: String, accept: Boolean) =
        mutate("crew-invitation:$invitationId") {
            repository.respondCrewInvitation(invitationId, accept)
            loadCrewInvitations()
            loadCrews()
            if (accept) "accepted" else "declined"
        }

    fun createClub(draft: ClubDraft, onDone: () -> Unit) = mutate("create-club") {
        repository.createClub(
            ClubCreateBody(
                name = draft.name.trim(),
                description = draft.description.trim(),
                privacyMode = draft.privacyMode,
                activityNodeIds = listOfNotNull(draft.activityNodeId),
                city = draft.city.trim().ifBlank { null },
                operatingArea = draft.operatingArea.trim().ifBlank { null },
                rules = draft.rules.trim().ifBlank { null },
                welcomeMessage = draft.welcomeMessage.trim().ifBlank { null },
                beginnerFriendly = draft.beginnerFriendly,
                allAbilitiesWelcome = draft.allAbilitiesWelcome,
                avatarMediaId = draft.avatarMediaId.trim().ifBlank { null },
                venueIds = draft.venueIds.split(',').map { it.trim() }.filter { it.isNotEmpty() },
                trainerUserIds = draft.trainerUserIds.split(',').map { it.trim() }.filter { it.isNotEmpty() },
            ),
        )
        loadClubs()
        onDone()
        "created"
    }

    fun updateCrew(crewId: String, body: CrewUpdateBody) = mutate("update-crew") {
        val crew = repository.updateCrew(crewId, body)
        _state.update { it.copy(selectedCrew = crew) }
        loadCrews()
        "updated"
    }

    fun createCrew(draft: CrewDraft, onDone: () -> Unit) = mutate("create-crew") {
        repository.createCrew(
            CrewCreateBody(
                name = draft.name.trim(),
                description = draft.description.trim().ifBlank { null },
                activityNodeId = draft.activityNodeId.orEmpty(),
                clubId = draft.clubId.trim().ifBlank { null },
                joinPolicy = draft.joinPolicy,
                beginnerFriendly = draft.beginnerFriendly,
                allAbilitiesWelcome = draft.allAbilitiesWelcome,
            ),
        )
        loadCrews()
        onDone()
        "created"
    }

    private suspend fun refreshClub(clubId: String) {
        val club = runCatching { repository.club(clubId) }.getOrNull()
        if (club != null) _state.update { it.copy(selectedClub = club) }
        loadClubs()
    }

    fun createPost(
        clubId: String,
        body: String,
        announcement: Boolean,
        mediaId: String? = null,
    ) = mutate("post") {
        repository.createPost(
            clubId = clubId,
            body = body,
            announcement = announcement,
            mediaIds = listOfNotNull(mediaId?.trim()?.ifBlank { null }),
        )
        loadPosts(clubId)
        "published"
    }

    fun openPost(post: ClubPostDto) {
        _state.update { it.copy(selectedPost = post, comments = emptyList()) }
        viewModelScope.launch {
            runCatching { repository.comments(post.id) }
                .onSuccess { page -> _state.update { it.copy(comments = page.data) } }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun closePost() = _state.update { it.copy(selectedPost = null, comments = emptyList()) }

    fun addComment(postId: String, body: String) = mutate("comment") {
        repository.addComment(postId, body)
        val page = repository.comments(postId)
        _state.update { it.copy(comments = page.data) }
        "comment"
    }

    fun react(postId: String, reaction: String, reacted: Boolean) = mutate("reaction:$postId") {
        if (reacted) repository.unreact(postId, reaction) else repository.react(postId, reaction)
        val clubId = _state.value.selectedClub?.id
        if (clubId != null) loadPosts(clubId)
        "reacted"
    }

    fun createChannel(clubId: String, body: ChannelCreateBody) = mutate("channel") {
        repository.createChannel(clubId, body)
        loadChannels(clubId)
        "channel"
    }

    fun openChannel(channel: ChannelDto) {
        _state.update { it.copy(selectedChannel = channel, messages = emptyList()) }
        loadMessages(channel.id)
    }

    fun closeChannel() = _state.update { it.copy(selectedChannel = null, messages = emptyList()) }

    private fun loadMessages(channelId: String) {
        viewModelScope.launch {
            runCatching { repository.messages(channelId) }
                .onSuccess { page -> _state.update { it.copy(messages = page.data) } }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun sendMessage(channelId: String, body: String) = mutate("message") {
        repository.postMessage(channelId, body)
        loadMessages(channelId)
        "sent"
    }

    fun updateClub(clubId: String, body: ClubUpdateBody) = mutate("update-club") {
        val club = repository.updateClub(clubId, body)
        _state.update { it.copy(selectedClub = club) }
        loadClubs()
        "updated"
    }

    fun savePermissions(clubId: String, rows: List<ClubPermissionDto>) = mutate("permissions") {
        repository.updatePermissions(clubId, rows)
        loadPermissions(clubId)
        "permissions"
    }

    // ------------------------------------------------------------------ Crews

    fun loadCrews() {
        val current = _state.value
        viewModelScope.launch {
            runCatching { repository.crews(current.scope) }
                .onSuccess { page -> _state.update { it.copy(crews = page.data) } }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun openCrew(crewId: String) {
        viewModelScope.launch {
            _state.update {
                it.copy(
                    detailLoading = true,
                    error = null,
                    selectedCrew = null,
                    crewMembers = emptyList(),
                    crewRequests = emptyList(),
                    crewChannels = emptyList(),
                    crewAvailability = emptyList(),
                )
            }
            runCatching { repository.crew(crewId) }
                .onSuccess { crew ->
                    _state.update {
                        it.copy(
                            detailLoading = false,
                            selectedCrew = crew,
                            crewAvailability = crew.availability,
                        )
                    }
                    loadCrewSections(crewId)
                }
                .onFailure { error ->
                    _state.update {
                        it.copy(detailLoading = false, error = repository.message(error))
                    }
                }
        }
    }

    fun closeCrew() = _state.update {
        it.copy(selectedCrew = null, selectedChannel = null, messages = emptyList())
    }

    private fun loadCrewSections(crewId: String) {
        viewModelScope.launch {
            runCatching { repository.crewMembers(crewId) }
                .onSuccess { page -> _state.update { it.copy(crewMembers = page.data) } }
            runCatching { repository.crewRequests(crewId) }
                .onSuccess { page -> _state.update { it.copy(crewRequests = page.data) } }
            runCatching { repository.crewChannels(crewId) }
                .onSuccess { page -> _state.update { it.copy(crewChannels = page.data) } }
            runCatching { repository.crewAvailability(crewId) }
                .onSuccess { page -> _state.update { it.copy(crewAvailability = page.data) } }
        }
    }

    fun joinCrew(crewId: String) = mutate("join-crew") {
        val result = repository.joinCrew(crewId)
        val crew = runCatching { repository.crew(crewId) }.getOrNull()
        _state.update { it.copy(selectedCrew = crew) }
        loadCrews()
        result.state
    }

    fun leaveCrew(crewId: String) = mutate("leave-crew") {
        repository.leaveCrew(crewId)
        loadCrews()
        closeCrew()
        "left"
    }

    fun crewMemberAction(crewId: String, userId: String, action: String) =
        mutate("crew-$action") {
            repository.crewMemberAction(crewId, userId, action)
            loadCrewSections(crewId)
            action
        }

    fun inviteCrew(crewId: String, inviteeId: String) = mutate("crew-invite") {
        repository.inviteCrew(crewId, inviteeId)
        "invitation"
    }

    fun saveAvailability(crewId: String, windows: List<CrewAvailabilityDto>) =
        mutate("availability") {
            val page = repository.replaceCrewAvailability(crewId, windows)
            _state.update { it.copy(crewAvailability = page.data) }
            "availability"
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
                            notice = when (result) {
                                "requested" -> "Request sent. A leader will review it."
                                "active", "joined" -> "You joined."
                                "left" -> "You left."
                                "archived" -> "Club archived."
                                "accepted" -> "Invitation accepted."
                                "declined" -> "Invitation declined."
                                "created" -> "Created."
                                "published" -> "Published."
                                "sent" -> "Message sent."
                                "updated" -> "Saved."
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
