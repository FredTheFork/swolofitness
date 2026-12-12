package com.swolo.feature.profile

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.swolo.core.network.ApiException
import com.swolo.core.network.ApiTransport
import dagger.hilt.android.lifecycle.HiltViewModel
import java.net.URLEncoder
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** The public profile payload returned by `GET /v1/profiles/{handle}`. */
@Serializable
data class PublicProfile(
    @SerialName("user_id") val userId: String,
    val username: String,
    @SerialName("display_name") val displayName: String,
    val bio: String? = null,
    @SerialName("avatar_url") val avatarUrl: String? = null,
    val city: String? = null,
    val region: String? = null,
    val sections: ProfileSections? = null,
    val activities: List<PublicActivity> = emptyList(),
)

@Serializable
data class PublicActivity(
    @SerialName("activity_node_slug") val slug: String? = null,
    @SerialName("experience_level") val level: String = "beginner",
    @SerialName("is_favourite") val favourite: Boolean = false,
)

@Serializable
data class Relationship(
    val following: Boolean = false,
    @SerialName("follow_requested") val followRequested: Boolean = false,
    val connected: Boolean = false,
    @SerialName("incoming_request") val incomingRequest: Boolean = false,
    @SerialName("outgoing_request") val outgoingRequest: Boolean = false,
    @SerialName("blocked_by_viewer") val blockedByViewer: Boolean = false,
    @SerialName("blocked_viewer") val blockedViewer: Boolean = false,
    val muted: Boolean = false,
    /** True when the viewer may open a conversation with this member. */
    @SerialName("can_message") val canMessage: Boolean = false,
)

@Serializable
private data class FollowBody(@SerialName("user_id") val userId: String)

@Serializable
private data class ReportBody(
    @SerialName("target_type") val targetType: String,
    @SerialName("target_id") val targetId: String,
    val reason: String,
    val detail: String? = null,
)

data class MemberProfileUiState(
    val loading: Boolean = true,
    val busy: Boolean = false,
    val error: String? = null,
    val notice: String? = null,
    val profile: PublicProfile? = null,
    val relationship: Relationship = Relationship(),
    val blocked: Boolean = false,
    val reportOpen: Boolean = false,
)

val MEMBER_REPORT_REASONS = listOf(
    "harassment",
    "spam",
    "hate_speech",
    "threats",
    "bullying",
    "scam",
    "impersonation",
    "sexual_content",
    "other",
)

/**
 * A member profile that another member opened. It reads the same public
 * endpoint the owner's own profile uses; privacy rules are enforced on the
 * server, so a hidden profile returns 404 and nothing is inferred here.
 */
@HiltViewModel
class MemberProfileViewModel @Inject constructor(
    private val api: ApiTransport,
) : ViewModel() {
    private val _ui = MutableStateFlow(MemberProfileUiState())
    val ui: StateFlow<MemberProfileUiState> = _ui.asStateFlow()

    fun load(handle: String) {
        val username = handle.trim().trimStart('@')
        if (username.isBlank()) {
            _ui.update { it.copy(loading = false, error = "This member link is incomplete.") }
            return
        }
        viewModelScope.launch {
            _ui.update { it.copy(loading = true, error = null) }
            runCatching {
                val profile = api.getJson<PublicProfile>("v1/profiles/${encode(username)}")
                val relationship = runCatching {
                    api.getJson<Relationship>("v1/users/${encode(profile.userId)}/relationship")
                }.getOrDefault(Relationship())
                profile to relationship
            }.onSuccess { (profile, relationship) ->
                _ui.update {
                    it.copy(
                        loading = false,
                        profile = profile,
                        relationship = relationship,
                        blocked = relationship.blockedByViewer,
                    )
                }
            }.onFailure { error ->
                _ui.update { it.copy(loading = false, error = error.userMessage()) }
            }
        }
    }

    fun toggleFollow() {
        val profile = _ui.value.profile ?: return
        val following = _ui.value.relationship.following
        action(if (following) "Unfollowed." else "Following.") {
            if (following) {
                api.delete("v1/users/${encode(profile.userId)}/follow")
            } else {
                api.post(
                    "v1/users/${encode(profile.userId)}/follow",
                    expected = 204,
                )
            }
            val relationship = api.getJson<Relationship>(
                "v1/users/${encode(profile.userId)}/relationship",
            )
            _ui.update { it.copy(relationship = relationship) }
        }
    }

    fun connect() {
        val profile = _ui.value.profile ?: return
        action("Connection request sent.") {
            api.post(
                "v1/connections/requests",
                api.json.encodeToString(FollowBody(profile.userId)),
                expected = 201,
            )
            val relationship = api.getJson<Relationship>(
                "v1/users/${encode(profile.userId)}/relationship",
            )
            _ui.update { it.copy(relationship = relationship) }
        }
    }

    fun block() {
        val profile = _ui.value.profile ?: return
        val blocked = _ui.value.blocked
        action(if (blocked) "Member unblocked." else "Member blocked.") {
            if (blocked) {
                api.delete("v1/blocks/${encode(profile.userId)}")
            } else {
                api.post("v1/blocks/${encode(profile.userId)}", expected = 204)
            }
            _ui.update {
                it.copy(
                    blocked = !blocked,
                    relationship = it.relationship.copy(
                        following = false,
                        blockedByViewer = !blocked,
                    ),
                )
            }
        }
    }

    fun report(reason: String, detail: String) {
        val profile = _ui.value.profile ?: return
        action("Report submitted for review.") {
            api.post(
                "v1/reports",
                api.json.encodeToString(
                    ReportBody(
                        targetType = "profile",
                        targetId = profile.userId,
                        reason = reason,
                        detail = detail.trim().ifBlank { null },
                    ),
                ),
                expected = 201,
            )
            _ui.update { it.copy(reportOpen = false) }
        }
    }

    fun openReport() = _ui.update { it.copy(reportOpen = true) }
    fun closeReport() = _ui.update { it.copy(reportOpen = false) }
    fun clearNotice() = _ui.update { it.copy(error = null, notice = null) }

    private fun action(success: String, work: suspend () -> Unit) {
        if (_ui.value.busy) return
        viewModelScope.launch {
            _ui.update { it.copy(busy = true, error = null, notice = null) }
            runCatching { work() }
                .onSuccess { _ui.update { it.copy(busy = false, notice = success) } }
                .onFailure { error ->
                    _ui.update { it.copy(busy = false, error = error.userMessage()) }
                }
        }
    }

    private fun encode(value: String): String = URLEncoder.encode(value, "UTF-8")

    private fun Throwable.userMessage(): String = when (this) {
        is ApiException -> when (status) {
            0 -> "No connection. Check your network and try again."
            401, 403 -> "Your session ended. Sign in again."
            404 -> "This profile is not available."
            429 -> "Too many requests. Wait a moment and try again."
            else -> problemDetail ?: "The request failed ($status)."
        }
        else -> message ?: "The request failed."
    }
}
