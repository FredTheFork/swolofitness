package com.swolo.feature.messages

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

data class MessagesUiState(
    val loading: Boolean = false,
    val sending: Boolean = false,
    val error: String? = null,
    val notice: String? = null,
    val conversations: List<ConversationDto> = emptyList(),
    val archived: List<ConversationDto> = emptyList(),
    val requests: List<MessageRequestDto> = emptyList(),
    val invites: List<InviteDto> = emptyList(),
    val selected: ConversationDto? = null,
    val messages: List<MessageDto> = emptyList(),
    val hasMore: Boolean = false,
    val showRequests: Boolean = false,
    val showNewGroup: Boolean = false,
    val typingConversationId: String? = null,
)

@HiltViewModel
class MessagesViewModel @Inject constructor(
    private val repository: MessagesRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(MessagesUiState())
    val state: StateFlow<MessagesUiState> = _state.asStateFlow()
    private var socket: MessagesSocket? = null
    private var realtimeUrl: String = ""
    private var typingSentAt = 0L
    private var typingClearJob: Job? = null

    fun start(realtimeUrl: String) {
        load()
        if (this.realtimeUrl != realtimeUrl) {
            this.realtimeUrl = realtimeUrl
            socket?.disconnect()
            socket = MessagesSocket(
                realtimeUrl = realtimeUrl,
                repository = repository,
                scope = viewModelScope,
                onReady = {
                    load()
                    _state.value.selected?.let { open(it) }
                },
                onEvent = { type, conversationId -> onRealtime(type, conversationId) },
            ).also { it.connect() }
        }
    }

    fun stop() {
        socket?.disconnect()
        socket = null
    }

    fun load() {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            runCatching {
                Triple(
                    repository.conversations(false),
                    repository.conversations(true),
                    repository.requests(),
                )
            }.onSuccess { (active, archived, requests) ->
                _state.update {
                    it.copy(
                        loading = false,
                        conversations = active.data,
                        archived = archived.data,
                        requests = requests,
                    )
                }
                loadInvites()
            }.onFailure { error ->
                _state.update { it.copy(loading = false, error = repository.message(error)) }
            }
        }
    }

    private fun loadInvites() {
        viewModelScope.launch {
            runCatching { repository.invites() }
                .onSuccess { invites -> _state.update { it.copy(invites = invites) } }
        }
    }

    fun open(conversation: ConversationDto) {
        _state.update {
            it.copy(selected = conversation, messages = emptyList(), hasMore = false, error = null)
        }
        viewModelScope.launch {
            runCatching { repository.messages(conversation.id) }
                .onSuccess { page ->
                    _state.update {
                        it.copy(messages = page.data.sortedBy { m -> m.seq }, hasMore = page.page.hasMore)
                    }
                    page.data.lastOrNull()?.let { newest ->
                        if (newest.seq > conversation.lastReadSeq) {
                            runCatching { repository.markRead(conversation.id, newest.seq) }
                                .onSuccess { refreshConversation(conversation.id) }
                        }
                    }
                }
                .onFailure { error ->
                    _state.update { it.copy(error = repository.message(error)) }
                }
        }
    }

    fun closeConversation() {
        val conversation = _state.value.selected
        if (conversation != null) socket?.sendTyping(conversation.id, false)
        typingSentAt = 0L
        typingClearJob?.cancel()
        _state.update {
            it.copy(
                selected = null,
                messages = emptyList(),
                typingConversationId = null,
            )
        }
    }

    /**
     * Sends at most one typing hint every two seconds while the composer has
     * text. The server expires the hint after six seconds, so a dropped socket
     * cannot leave a member marked as typing forever.
     */
    fun onTypingChanged(text: String) {
        val conversation = _state.value.selected ?: return
        if (text.isBlank()) {
            if (typingSentAt != 0L) {
                socket?.sendTyping(conversation.id, false)
                typingSentAt = 0L
            }
            typingClearJob?.cancel()
            return
        }
        val now = System.currentTimeMillis()
        if (now - typingSentAt < 2_000) return
        typingSentAt = now
        socket?.sendTyping(conversation.id, true)
        typingClearJob?.cancel()
        typingClearJob = viewModelScope.launch {
            delay(6_000)
            if (_state.value.selected?.id == conversation.id) {
                socket?.sendTyping(conversation.id, false)
                typingSentAt = 0L
            }
        }
    }

    fun loadOlder() {
        val current = _state.value
        val conversation = current.selected ?: return
        val first = current.messages.firstOrNull() ?: return
        if (!current.hasMore) return
        viewModelScope.launch {
            runCatching { repository.messages(conversation.id, beforeSeq = first.seq) }
                .onSuccess { page ->
                    _state.update {
                        it.copy(
                            messages = (page.data + it.messages).distinctBy { m -> m.id }.sortedBy { m -> m.seq },
                            hasMore = page.page.hasMore,
                        )
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun send(text: String, replyToId: String? = null) {
        val conversation = _state.value.selected ?: return
        val body = text.trim()
        if (body.isEmpty()) return
        viewModelScope.launch {
            _state.update { it.copy(sending = true, error = null) }
            runCatching { repository.sendText(conversation.id, body, replyToId) }
                .onSuccess { message -> merge(listOf(message)); refreshConversation(conversation.id) }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
            _state.update { it.copy(sending = false) }
        }
    }

    fun sendImage(bytes: ByteArray, contentType: String) {
        val conversation = _state.value.selected ?: return
        viewModelScope.launch {
            _state.update { it.copy(sending = true, error = null) }
            runCatching { repository.sendImage(conversation.id, bytes, contentType) }
                .onSuccess { message -> merge(listOf(message)); refreshConversation(conversation.id) }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
            _state.update { it.copy(sending = false) }
        }
    }

    fun delete(message: MessageDto) {
        viewModelScope.launch {
            runCatching { repository.delete(message.id) }
                .onSuccess {
                    _state.update { state ->
                        state.copy(
                            messages = state.messages.filterNot { it.id == message.id },
                            notice = "Message deleted.",
                        )
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun edit(message: MessageDto, body: String) {
        if (body.isBlank()) return
        viewModelScope.launch {
            runCatching { repository.edit(message.id, body.trim()) }
                .onSuccess { merge(listOf(it)) }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun react(message: MessageDto, active: Boolean = true) {
        viewModelScope.launch {
            runCatching { repository.react(message.id, active) }
                .onSuccess {
                    _state.update { it.copy(notice = "Reaction sent.") }
                    refreshRecent()
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun acceptRequest(request: MessageRequestDto) {
        viewModelScope.launch {
            runCatching { repository.acceptRequest(request.id) }
                .onSuccess {
                    _state.update {
                        it.copy(
                            requests = it.requests.filterNot { r -> r.id == request.id },
                            showRequests = false,
                            notice = "Message request accepted.",
                        )
                    }
                    load()
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun declineRequest(request: MessageRequestDto) {
        viewModelScope.launch {
            runCatching { repository.declineRequest(request.id) }
                .onSuccess {
                    _state.update { it.copy(requests = it.requests.filterNot { r -> r.id == request.id }) }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun acceptInvite(invite: InviteDto) {
        viewModelScope.launch {
            runCatching { repository.acceptInvite(invite.id) }
                .onSuccess { conversation ->
                    _state.update { it.copy(invites = it.invites.filterNot { i -> i.id == invite.id }) }
                    load()
                    open(conversation)
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun declineInvite(invite: InviteDto) {
        viewModelScope.launch {
            runCatching { repository.declineInvite(invite.id) }
                .onSuccess {
                    _state.update { it.copy(invites = it.invites.filterNot { i -> i.id == invite.id }) }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun createGroup(subject: String, memberIds: List<String>) {
        if (subject.isBlank() || memberIds.isEmpty()) {
            _state.update { it.copy(error = "A group needs a subject and at least one member.") }
            return
        }
        viewModelScope.launch {
            runCatching { repository.createGroup(subject.trim(), memberIds) }
                .onSuccess { conversation ->
                    load()
                    _state.update { it.copy(showNewGroup = false) }
                    open(conversation)
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun startDirect(memberId: String) {
        if (runCatching { java.util.UUID.fromString(memberId) }.isFailure) {
            _state.update { it.copy(error = "Enter a valid member ID.") }
            return
        }
        viewModelScope.launch {
            runCatching { repository.createDirect(memberId) }
                .onSuccess { conversation ->
                    load()
                    open(conversation)
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun addMember(userId: String) {
        val conversation = _state.value.selected ?: return
        if (runCatching { java.util.UUID.fromString(userId) }.isFailure) {
            _state.update { it.copy(error = "Enter a valid member ID.") }
            return
        }
        viewModelScope.launch {
            runCatching { repository.addMember(conversation.id, userId) }
                .onSuccess {
                    _state.update { it.copy(notice = "Member added.") }
                    refreshConversation(conversation.id)
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun inviteMember(userId: String) {
        val conversation = _state.value.selected ?: return
        if (runCatching { java.util.UUID.fromString(userId) }.isFailure) {
            _state.update { it.copy(error = "Enter a valid member ID.") }
            return
        }
        viewModelScope.launch {
            runCatching { repository.inviteMember(conversation.id, userId) }
                .onSuccess { _state.update { it.copy(notice = "Invitation sent.") } }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun setRole(member: MemberDto, role: String) {
        val conversation = _state.value.selected ?: return
        viewModelScope.launch {
            runCatching { repository.setRole(conversation.id, member.userId, role) }
                .onSuccess {
                    _state.update { it.copy(notice = "Member role updated.") }
                    refreshConversation(conversation.id)
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun removeMember(member: MemberDto) {
        val conversation = _state.value.selected ?: return
        viewModelScope.launch {
            runCatching { repository.removeMember(conversation.id, member.userId) }
                .onSuccess {
                    _state.update { it.copy(notice = "Member removed.") }
                    refreshConversation(conversation.id)
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun renameGroup(subject: String) {
        val conversation = _state.value.selected ?: return
        if (subject.isBlank()) return
        viewModelScope.launch {
            runCatching { repository.updateConversation(conversation.id, subject.trim()) }
                .onSuccess {
                    _state.update { it.copy(notice = "Group information updated.") }
                    refreshConversation(conversation.id)
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun archive(conversation: ConversationDto) {
        viewModelScope.launch {
            runCatching { repository.archive(conversation.id, !conversation.archived) }
                .onSuccess { load() }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun mute(conversation: ConversationDto) {
        viewModelScope.launch {
            runCatching { repository.mute(conversation.id, conversation.mutedUntil == null) }
                .onSuccess { refreshConversation(conversation.id) }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun leave(conversation: ConversationDto) {
        viewModelScope.launch {
            runCatching { repository.leave(conversation.id) }
                .onSuccess {
                    _state.update { it.copy(selected = null, messages = emptyList()) }
                    load()
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun block(member: MemberDto) {
        viewModelScope.launch {
            runCatching { repository.block(member.userId) }
                .onSuccess {
                    _state.update { it.copy(notice = "Member blocked.") }
                    load()
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun report(message: MessageDto) {
        viewModelScope.launch {
            runCatching { repository.report("message", message.id, "inappropriate") }
                .onSuccess { _state.update { it.copy(notice = "Report submitted for review.") } }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun showRequests(show: Boolean) = _state.update { it.copy(showRequests = show) }
    fun showNewGroup(show: Boolean) = _state.update { it.copy(showNewGroup = show) }
    fun clearNotice() = _state.update { it.copy(error = null, notice = null) }

    private fun onRealtime(type: String, conversationId: String?) {
        val selected = _state.value.selected
        if (type == "typing.started" || type == "typing.stopped") {
            if (selected != null && conversationId == selected.id) {
                _state.update {
                    it.copy(
                        typingConversationId = if (type == "typing.started") conversationId else null,
                    )
                }
            }
            return
        }
        if (type == "message.reaction" && selected != null && conversationId == selected.id) {
            refreshRecent()
            load()
            return
        }
        if (type.startsWith("message.") || type.startsWith("conversation.") || type == "message.request") {
            load()
        }
        if (selected != null && conversationId == selected.id) {
            val last = _state.value.messages.lastOrNull()
            viewModelScope.launch {
                runCatching {
                    repository.messages(selected.id, afterSeq = last?.seq)
                }.onSuccess { page ->
                    merge(page.data)
                    page.data.lastOrNull()?.let { newest ->
                        runCatching { repository.markRead(selected.id, newest.seq) }
                    }
                }
            }
        }
    }

    private fun refreshRecent() {
        val conversation = _state.value.selected ?: return
        viewModelScope.launch {
            runCatching { repository.messages(conversation.id) }
                .onSuccess { page -> merge(page.data) }
        }
    }

    private fun merge(incoming: List<MessageDto>) {
        if (incoming.isEmpty()) return
        _state.update { state ->
            state.copy(
                messages = (state.messages + incoming)
                    .distinctBy { it.id }
                    .sortedBy { it.seq },
            )
        }
    }

    private fun refreshConversation(id: String) {
        viewModelScope.launch {
            runCatching { repository.conversation(id) }
                .onSuccess { refreshed ->
                    _state.update { state ->
                        state.copy(
                            conversations = state.conversations.map {
                                if (it.id == id) refreshed else it
                            },
                            selected = if (state.selected?.id == id) refreshed else state.selected,
                        )
                    }
                }
        }
    }

    override fun onCleared() {
        socket?.disconnect()
        super.onCleared()
    }
}
