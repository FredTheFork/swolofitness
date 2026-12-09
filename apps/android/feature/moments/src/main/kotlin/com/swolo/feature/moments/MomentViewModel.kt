package com.swolo.feature.moments

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class MomentUiState(
    val loading: Boolean = false,
    val publishing: Boolean = false,
    val error: String? = null,
    val notice: String? = null,
    val moments: List<MomentDto> = emptyList(),
    val prompt: PromptDto? = null,
    val comments: List<MomentCommentDto> = emptyList(),
    val commentsMoment: MomentDto? = null,
    val hasMore: Boolean = false,
)

@HiltViewModel
class MomentViewModel @Inject constructor(
    private val repository: MomentRepository,
) : ViewModel() {
    private val _state = MutableStateFlow(MomentUiState())
    val state: StateFlow<MomentUiState> = _state.asStateFlow()
    private var cursor: String? = null

    fun load(clubId: String? = null) {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            runCatching {
                repository.list(clubId) to repository.prompt(clubId)
            }.onSuccess { (page, prompt) ->
                _state.update {
                    it.copy(loading = false, moments = page.data, prompt = prompt, hasMore = page.page.hasMore)
                }
                cursor = page.page.nextCursor
            }.onFailure { error ->
                _state.update { it.copy(loading = false, error = repository.message(error)) }
            }
        }
    }

    fun loadMore() {
        if (!_state.value.hasMore) return
        viewModelScope.launch {
            runCatching { repository.list(cursor = cursor) }
                .onSuccess { page ->
                    _state.update {
                        it.copy(moments = (it.moments + page.data).distinctBy { m -> m.id }, hasMore = page.page.hasMore)
                    }
                    cursor = page.page.nextCursor
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun publish(
        capture: CapturedMoment,
        visibility: String,
        caption: String,
        clubId: String?,
        onPublished: () -> Unit,
    ) {
        viewModelScope.launch {
            _state.update { it.copy(publishing = true, error = null) }
            runCatching {
                repository.publish(capture, visibility, caption, _state.value.prompt?.id, clubId)
            }.onSuccess { moment ->
                _state.update {
                    it.copy(
                        publishing = false,
                        moments = listOf(moment) + it.moments,
                        notice = "Moment published.",
                    )
                }
                onPublished()
            }.onFailure { error ->
                _state.update { it.copy(publishing = false, error = repository.message(error)) }
            }
        }
    }

    fun react(moment: MomentDto) {
        viewModelScope.launch {
            runCatching { repository.react(moment.id) }
                .onSuccess { load() }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun openComments(moment: MomentDto) {
        _state.update { it.copy(commentsMoment = moment, comments = emptyList()) }
        viewModelScope.launch {
            runCatching { repository.comments(moment.id) }
                .onSuccess { comments -> _state.update { it.copy(comments = comments) } }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun closeComments() = _state.update { it.copy(commentsMoment = null, comments = emptyList()) }

    fun comment(moment: MomentDto, body: String) {
        if (body.isBlank()) return
        viewModelScope.launch {
            runCatching { repository.comment(moment.id, body.trim()) }
                .onSuccess { comment ->
                    _state.update { state ->
                        state.copy(
                            comments = state.comments + comment,
                            moments = state.moments.map {
                                if (it.id == moment.id) it.copy(commentCount = it.commentCount + 1) else it
                            },
                        )
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun deleteComment(comment: MomentCommentDto) {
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

    fun delete(moment: MomentDto) {
        viewModelScope.launch {
            runCatching { repository.delete(moment.id) }
                .onSuccess {
                    _state.update { state ->
                        state.copy(moments = state.moments.filterNot { it.id == moment.id })
                    }
                }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun report(moment: MomentDto) {
        viewModelScope.launch {
            runCatching { repository.report(moment.id) }
                .onSuccess { _state.update { it.copy(notice = "Report submitted for review.") } }
                .onFailure { error -> _state.update { it.copy(error = repository.message(error)) } }
        }
    }

    fun capturedNow(): String = repository.now()

    fun clearNotice() = _state.update { it.copy(error = null, notice = null) }
}
