package com.swolo.feature.feed

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class FeedUiState(
    val loading: Boolean = false,
    val publishing: Boolean = false,
    val uploadProgress: String? = null,
    val scope: String = "home",
    val error: String? = null,
    val notice: String? = null,
    val posts: List<PostDto> = emptyList(),
    val comments: List<CommentDto> = emptyList(),
    val commentPost: PostDto? = null,
    val hasMore: Boolean = false,
)

@HiltViewModel
class FeedViewModel @Inject constructor(
    private val repository: FeedRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(FeedUiState())
    val state: StateFlow<FeedUiState> = _state.asStateFlow()
    private var cursor: String? = null

    init { load() }

    fun load(reset: Boolean = true) {
        val scope = _state.value.scope
        if (reset) cursor = null
        viewModelScope.launch {
            _state.update {
                it.copy(
                    loading = true,
                    error = null,
                    posts = if (reset) emptyList() else it.posts,
                )
            }
            runCatching {
                if (scope == "saved") repository.saved(cursor) else repository.feed(scope, cursor)
            }
                .onSuccess { page ->
                    _state.update {
                        it.copy(
                            loading = false,
                            posts = if (reset) page.data else (it.posts + page.data).distinctBy { p -> p.id },
                            hasMore = page.page.hasMore,
                        )
                    }
                    cursor = page.page.nextCursor
                }
                .onFailure { error ->
                    _state.update { it.copy(loading = false, error = repository.message(error)) }
                }
        }
    }

    fun setScope(scope: String) {
        if (_state.value.scope == scope) return
        _state.update { it.copy(scope = scope) }
        load()
    }

    fun unsave(post: PostDto) {
        viewModelScope.launch {
            runCatching { repository.save(post) }
                .onSuccess {
                    _state.update { state ->
                        state.copy(
                            posts = if (state.scope == "saved") {
                                state.posts.filterNot { it.id == post.id }
                            } else {
                                state.posts.map {
                                    if (it.id == post.id) it.copy(viewerSaved = false) else it
                                }
                            },
                            notice = "Removed from saved posts.",
                        )
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun loadMore() {
        if (!_state.value.hasMore || _state.value.loading) return
        load(reset = false)
    }

    fun publish(draft: PostDraft, onPublished: () -> Unit) {
        publish(
            body = draft.body,
            visibility = draft.visibility,
            media = draft.media,
            venueId = draft.venueId,
            clubId = draft.clubId,
            crewId = draft.crewId,
            eventId = draft.eventId,
            activityNodeId = draft.activityNodeId,
            hashtags = draft.hashtags,
            mentionUserIds = draft.mentionUserIds,
            onPublished = onPublished,
        )
    }

    fun publish(
        body: String,
        visibility: String,
        media: List<Pair<ByteArray, String>>,
        venueId: String? = null,
        clubId: String? = null,
        crewId: String? = null,
        eventId: String? = null,
        activityNodeId: String? = null,
        hashtags: List<String> = emptyList(),
        mentionUserIds: List<String> = emptyList(),
        onPublished: () -> Unit,
    ) {
        if (body.isBlank() && media.isEmpty()) return
        viewModelScope.launch {
            _state.update { it.copy(publishing = true, error = null, uploadProgress = null) }
            runCatching {
                if (media.isNotEmpty()) {
                    _state.update { it.copy(uploadProgress = "Uploading media…") }
                }
                repository.createPost(
                    body = body.trim(),
                    visibility = visibility,
                    media = media,
                    venueId = venueId,
                    clubId = clubId,
                    crewId = crewId,
                    eventId = eventId,
                    activityNodeId = activityNodeId,
                    hashtags = hashtags,
                    mentionUserIds = mentionUserIds,
                )
            }.onSuccess { post ->
                _state.update {
                    it.copy(
                        publishing = false,
                        uploadProgress = null,
                        posts = listOf(post) + it.posts,
                        notice = "Posted.",
                    )
                }
                onPublished()
            }.onFailure { error ->
                _state.update {
                    it.copy(
                        publishing = false,
                        uploadProgress = null,
                        error = repository.message(error),
                    )
                }
            }
        }
    }

    fun react(post: PostDto) {
        viewModelScope.launch {
            runCatching { repository.react(post) }
                .onSuccess { load() }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun share(post: PostDto, conversationId: String) {
        if (runCatching { java.util.UUID.fromString(conversationId) }.isFailure) {
            _state.update { it.copy(error = "Enter a valid conversation ID.") }
            return
        }
        viewModelScope.launch {
            runCatching { repository.share(post, conversationId) }
                .onSuccess {
                    _state.update { it.copy(notice = "Post shared to the conversation.") }
                    load()
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun save(post: PostDto) {
        viewModelScope.launch {
            runCatching { repository.save(post) }
                .onSuccess { load() }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun hide(post: PostDto) {
        viewModelScope.launch {
            runCatching { repository.hide(post) }
                .onSuccess {
                    _state.update { state -> state.copy(posts = state.posts.filterNot { it.id == post.id }) }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun delete(post: PostDto) {
        viewModelScope.launch {
            runCatching { repository.delete(post) }
                .onSuccess {
                    _state.update { state ->
                        state.copy(
                            posts = state.posts.filterNot { it.id == post.id },
                            notice = "Post removed.",
                        )
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun mute(post: PostDto) {
        val author = post.author ?: return
        viewModelScope.launch {
            runCatching { repository.mute(author.userId) }
                .onSuccess {
                    _state.update { state ->
                        state.copy(
                            posts = state.posts.filterNot { it.author?.userId == author.userId },
                            notice = "Muted ${author.displayName}.",
                        )
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun block(post: PostDto) {
        val author = post.author ?: return
        viewModelScope.launch {
            runCatching { repository.block(author.userId) }
                .onSuccess {
                    _state.update { state ->
                        state.copy(
                            posts = state.posts.filterNot { it.author?.userId == author.userId },
                            notice = "Blocked ${author.displayName}.",
                        )
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun report(post: PostDto) {
        viewModelScope.launch {
            runCatching { repository.report(post) }
                .onSuccess { _state.update { it.copy(notice = "Report submitted for review.") } }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun openComments(post: PostDto) {
        _state.update { it.copy(commentPost = post, comments = emptyList()) }
        viewModelScope.launch {
            runCatching { repository.comments(post.id) }
                .onSuccess { comments -> _state.update { it.copy(comments = comments) } }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun closeComments() = _state.update { it.copy(commentPost = null, comments = emptyList()) }

    fun comment(post: PostDto, body: String, parentId: String? = null) {
        if (body.isBlank()) return
        viewModelScope.launch {
            runCatching { repository.comment(post.id, body.trim(), parentId) }
                .onSuccess { comment ->
                    _state.update { state ->
                        state.copy(
                            comments = state.comments + comment,
                            posts = state.posts.map {
                                if (it.id == post.id) it.copy(commentCount = it.commentCount + 1) else it
                            },
                        )
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun deleteComment(comment: CommentDto) {
        viewModelScope.launch {
            runCatching { repository.deleteComment(comment.id) }
                .onSuccess {
                    _state.update { state ->
                        state.copy(comments = state.comments.filterNot { it.id == comment.id })
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun clearNotice() = _state.update { it.copy(error = null, notice = null) }
}
