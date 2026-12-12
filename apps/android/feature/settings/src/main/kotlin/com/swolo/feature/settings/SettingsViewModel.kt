package com.swolo.feature.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.swolo.core.network.ApiException
import com.swolo.core.network.ApiTransport
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.decodeFromString

@Serializable
data class MeEnvelope(
    val profile: MeProfile,
    @SerialName("email_verified") val emailVerified: Boolean,
    @SerialName("account_status") val accountStatus: String,
)

@Serializable
data class MeProfile(val username: String)

@Serializable
data class AccountSession(
    val id: String,
    val platform: String,
    @SerialName("app_version") val appVersion: String,
    @SerialName("created_at") val createdAt: String,
    @SerialName("last_used_at") val lastUsedAt: String,
    val current: Boolean,
)

@Serializable
data class SessionList(val data: List<AccountSession>)

@Serializable
data class Consent(
    @SerialName("consent_type") val consentType: String,
    val version: String,
    val granted: Boolean,
)

@Serializable
data class ConsentList(val data: List<Consent>)

@Serializable
private data class ConsentBody(
    @SerialName("consent_type") val consentType: String,
    val version: String,
    val granted: Boolean,
)

@Serializable
data class CategoryPreference(
    val category: String,
    val push: Boolean = true,
    val email: Boolean = false,
    @SerialName("in_app") val inApp: Boolean = true,
    val frequency: String = "instant",
)

@Serializable
data class QuietHours(
    val enabled: Boolean = false,
    @SerialName("start_local_time") val startLocalTime: String = "22:00",
    @SerialName("end_local_time") val endLocalTime: String = "07:00",
    val timezone: String = java.util.TimeZone.getDefault().id,
)

@Serializable
data class NotificationPreferences(
    val categories: List<CategoryPreference> = emptyList(),
    @SerialName("quiet_hours") val quietHours: QuietHours = QuietHours(),
)

@Serializable
data class ExportCreated(@SerialName("export_id") val exportId: String)

@Serializable
data class ExportStatus(
    val state: String,
    @SerialName("download_url") val downloadUrl: String? = null,
    @SerialName("expires_at") val expiresAt: String? = null,
)

@Serializable
data class InviteCode(
    val id: String,
    val code: String,
    @SerialName("share_url") val shareUrl: String,
    @SerialName("deep_link") val deepLink: String,
    @SerialName("max_uses") val maxUses: Int = 1,
    val uses: Int = 0,
    @SerialName("remaining_uses") val remainingUses: Int = 0,
    @SerialName("expires_at") val expiresAt: String? = null,
)

@Serializable
private data class InviteCreateBody(
    @SerialName("max_uses") val maxUses: Int = 5,
    @SerialName("expires_in_days") val expiresInDays: Int = 30,
)

@Serializable
data class DeletionScheduled(@SerialName("scheduled_for") val scheduledFor: String)

@Serializable
private data class DeleteWithPassword(
    @SerialName("password_or_provider_token") val password: String,
    val immediate: Boolean,
    @SerialName("reason_code") val reasonCode: String = "user_request",
)

@Serializable
private data class DeleteWithUsername(
    @SerialName("confirm_username") val username: String,
    val immediate: Boolean,
    @SerialName("reason_code") val reasonCode: String = "user_request",
)

data class SettingsUiState(
    val loading: Boolean = true,
    val busy: Boolean = false,
    val error: String? = null,
    val notice: String? = null,
    val emailVerified: Boolean = true,
    val username: String = "",
    val sessions: List<AccountSession> = emptyList(),
    val consents: List<Consent> = emptyList(),
    val notifications: NotificationPreferences = NotificationPreferences(),
    val notificationPreferencesLoaded: Boolean = false,
    val notificationPreferencesError: String? = null,
    val exportStatus: ExportStatus? = null,
    val invite: InviteCode? = null,
)

@HiltViewModel
class SettingsViewModel @Inject constructor(
    private val api: ApiTransport,
) : ViewModel() {
    private val _ui = MutableStateFlow(SettingsUiState())
    val ui: StateFlow<SettingsUiState> = _ui.asStateFlow()

    init {
        load()
    }

    fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(loading = true, error = null) }
            runCatching {
                val me = api.getJson<MeEnvelope>("v1/me")
                val sessions = api.getJson<SessionList>("v1/me/sessions")
                val consents = api.getJson<ConsentList>("v1/me/consents")
                val notifications = runCatching {
                    api.getJson<NotificationPreferences>("v1/notifications/preferences")
                }
                Quad(me, sessions, consents, notifications)
            }.onSuccess { (me, sessions, consents, notifications) ->
                val preferences = notifications.getOrDefault(NotificationPreferences())
                val defaults = CATEGORIES.map { category ->
                    preferences.categories.firstOrNull { it.category == category }
                        ?: CategoryPreference(category = category)
                }
                _ui.update {
                    it.copy(
                        loading = false,
                        emailVerified = me.emailVerified,
                        username = me.profile.username,
                        sessions = sessions.data,
                        consents = consents.data,
                        notifications = preferences.copy(categories = defaults),
                        notificationPreferencesLoaded = notifications.isSuccess,
                        notificationPreferencesError = notifications.exceptionOrNull()
                            ?.let { "Could not load saved notification preferences. Saving is disabled until they load." },
                    )
                }
            }.onFailure { error ->
                _ui.update { it.copy(loading = false, error = error.userMessage()) }
            }
        }
    }

    fun update(block: (SettingsUiState) -> SettingsUiState) {
        _ui.update(block)
    }

    fun revokeSession(sessionId: String) {
        viewModelScope.launch {
            _ui.update { it.copy(busy = true, error = null, notice = null) }
            runCatching { api.delete("v1/me/sessions/$sessionId") }
                .onSuccess {
                    _ui.update {
                        it.copy(
                            busy = false,
                            sessions = it.sessions.filterNot { session -> session.id == sessionId },
                            notice = "Session revoked.",
                        )
                    }
                }
                .onFailure { error ->
                    _ui.update { it.copy(busy = false, error = error.userMessage()) }
                }
        }
    }

    fun setConsent(type: String, granted: Boolean) {
        val version = _ui.value.consents.firstOrNull { it.consentType == type }?.version
            ?: "2026-01"
        viewModelScope.launch {
            _ui.update { it.copy(busy = true, error = null, notice = null) }
            runCatching {
                api.put(
                    "v1/me/consents",
                    api.json.encodeToString(ConsentBody(type, version, granted)),
                    expected = 200,
                )
                api.getJson<ConsentList>("v1/me/consents")
            }.onSuccess { consents ->
                _ui.update {
                    it.copy(
                        busy = false,
                        consents = consents.data,
                        notice = if (granted) "Consent recorded." else "Consent withdrawn.",
                    )
                }
            }.onFailure { error ->
                _ui.update { it.copy(busy = false, error = error.userMessage()) }
            }
        }
    }

    fun setCategoryPreference(
        category: String,
        channel: String,
        enabled: Boolean,
    ) {
        val current = _ui.value.notifications
        val categories = current.categories.map { item ->
            if (item.category != category) {
                item
            } else {
                when (channel) {
                    "push" -> item.copy(push = enabled)
                    "email" -> item.copy(email = enabled)
                    else -> item.copy(inApp = enabled)
                }
            }
        }
        _ui.update { it.copy(notifications = current.copy(categories = categories)) }
    }

    fun cycleCategoryFrequency(category: String) {
        val current = _ui.value.notifications
        val categories = current.categories.map { item ->
            if (item.category != category) {
                item
            } else {
                item.copy(
                    frequency = when (item.frequency) {
                        "instant" -> "daily"
                        "daily" -> "weekly"
                        else -> "instant"
                    },
                )
            }
        }
        _ui.update { it.copy(notifications = current.copy(categories = categories)) }
    }

    fun toggleQuietHours(enabled: Boolean) {
        _ui.update {
            it.copy(
                notifications = it.notifications.copy(
                    quietHours = it.notifications.quietHours.copy(enabled = enabled),
                ),
            )
        }
    }

    fun saveNotifications() {
        if (!_ui.value.notificationPreferencesLoaded) {
            _ui.update {
                it.copy(
                    error = "Reload notification preferences before saving, so saved choices are not overwritten.",
                )
            }
            return
        }
        val current = _ui.value.notifications
        val quiet = current.quietHours
        if (quiet.enabled && quiet.startLocalTime == quiet.endLocalTime) {
            _ui.update { it.copy(error = "Quiet hours must start and end at different times.") }
            return
        }
        viewModelScope.launch {
            _ui.update { it.copy(busy = true, error = null, notice = null) }
            runCatching {
                api.put(
                    "v1/notifications/preferences",
                    api.json.encodeToString(
                        NotificationPreferences(
                            categories = current.categories,
                            quietHours = quiet.copy(
                                enabled = quiet.enabled,
                                startLocalTime = quiet.startLocalTime,
                                endLocalTime = quiet.endLocalTime,
                                timezone = java.util.TimeZone.getDefault().id,
                            ),
                        ),
                    ),
                    expected = 200,
                )
            }.onSuccess {
                _ui.update { it.copy(busy = false, notice = "Notification preferences saved.") }
            }.onFailure { error ->
                _ui.update { it.copy(busy = false, error = error.userMessage()) }
            }
        }
    }

    fun createInvite() {
        viewModelScope.launch {
            _ui.update { it.copy(busy = true, error = null, notice = null) }
            runCatching {
                api.json.decodeFromString<InviteCode>(
                    api.post(
                        "v1/invites",
                        api.json.encodeToString(InviteCreateBody()),
                        expected = 201,
                    ),
                )
            }.onSuccess { invite ->
                _ui.update {
                    it.copy(
                        busy = false,
                        invite = invite,
                        notice = "Invite code ${invite.code} created.",
                    )
                }
            }.onFailure { error ->
                _ui.update { it.copy(busy = false, error = error.userMessage()) }
            }
        }
    }

    fun requestExport() {
        viewModelScope.launch {
            _ui.update { it.copy(busy = true, error = null, notice = null) }
            runCatching {
                val created = api.json.decodeFromString<ExportCreated>(
                    api.postIdempotent("v1/me/export", expected = 202),
                )
                api.getJson<ExportStatus>("v1/me/export/${created.exportId}")
            }.onSuccess { status ->
                _ui.update {
                    it.copy(
                        busy = false,
                        exportStatus = status,
                        notice = if (status.state == "ready") {
                            "Your export is ready."
                        } else {
                            "Your export is being prepared. Reload in a moment."
                        },
                    )
                }
            }.onFailure { error ->
                _ui.update { it.copy(busy = false, error = error.userMessage()) }
            }
        }
    }

    fun deactivate(onSignedOut: () -> Unit) {
        viewModelScope.launch {
            _ui.update { it.copy(busy = true, error = null, notice = null) }
            runCatching { api.post("v1/me/deactivate", expected = 204) }
                .onSuccess {
                    _ui.update { it.copy(busy = false) }
                    onSignedOut()
                }
                .onFailure { error ->
                    _ui.update { it.copy(busy = false, error = error.userMessage()) }
                }
        }
    }

    /**
     * A password account confirms with its password. A social-only account has
     * none, so the server accepts the exact username in this authenticated
     * session. The caller does not need to know which kind the account is.
     */
    fun deleteAccount(credential: String, immediate: Boolean, onSignedOut: () -> Unit) {
        val value = credential.trim()
        if (value.isBlank()) {
            _ui.update {
                it.copy(error = "Enter your password, or your username if you have no password.")
            }
            return
        }
        val body = if (value.equals(_ui.value.username, ignoreCase = true)) {
            api.json.encodeToString(DeleteWithUsername(value, immediate))
        } else {
            api.json.encodeToString(DeleteWithPassword(value, immediate))
        }
        viewModelScope.launch {
            _ui.update { it.copy(busy = true, error = null, notice = null) }
            runCatching {
                api.json.decodeFromString<DeletionScheduled>(
                    api.postIdempotent(
                        "v1/me/delete",
                        body,
                        expected = 202,
                    ),
                )
            }.onSuccess { result ->
                _ui.update {
                    it.copy(
                        busy = false,
                        notice = if (immediate) {
                            "Your account is being deleted."
                        } else {
                            "Access ended. Deletion scheduled for ${result.scheduledFor.take(10)}; " +
                                "sign in again before then to cancel it."
                        },
                    )
                }
                onSignedOut()
            }.onFailure { error ->
                _ui.update { it.copy(busy = false, error = error.userMessage()) }
            }
        }
    }

    private fun Throwable.userMessage(): String = when (this) {
        is ApiException -> when (status) {
            0 -> "No connection. Check your network and try again."
            401, 403 -> "Check your password or username and try again."
            409 -> "This action conflicts with an existing request."
            429 -> "Too many requests. Wait a moment and try again."
            else -> "Request failed ($status). Try again."
        }
        else -> message ?: "Something went wrong."
    }

    private data class Quad<A, B, C, D>(val a: A, val b: B, val c: C, val d: D)

    private companion object {
        val CATEGORIES = listOf(
            "social",
            "communities",
            "events",
            "messages",
            "trainers",
            "marketing",
            "safety",
            "matching",
        )
    }
}
