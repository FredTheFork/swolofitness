package com.swolo.feature.profile

import android.content.Context
import android.net.Uri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.swolo.core.network.ApiException
import com.swolo.core.network.ApiTransport
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import java.security.MessageDigest
import javax.inject.Inject
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class MeEnvelope(
    val profile: MeProfile,
    @SerialName("email_verified") val emailVerified: Boolean,
)

@Serializable
data class MeProfile(val username: String)

@Serializable
data class ProfileSections(
    val clubs: Int = 0,
    val crews: Int = 0,
    val connections: Int = 0,
    val posts: Int = 0,
    @SerialName("upcoming_activities") val upcomingActivities: Int = 0,
    @SerialName("completed_community_events") val completedCommunityEvents: Int = 0,
)

@Serializable
data class TaxonomyNode(
    val id: String,
    val name: String,
    @SerialName("node_type") val nodeType: String,
    @SerialName("is_active") val active: Boolean,
)

@Serializable
data class TaxonomyResponse(val data: List<TaxonomyNode>)

@Serializable
data class ActivityInterest(
    @SerialName("activity_node_id") val activityNodeId: String,
    @SerialName("experience_level") val experienceLevel: String = "beginner",
    @SerialName("is_favourite") val favourite: Boolean = false,
)

@Serializable
data class ActivitiesResponse(val data: List<ActivityInterest>)

@Serializable
data class Profile(
    @SerialName("display_name") val displayName: String,
    val bio: String? = null,
    val city: String? = null,
    val region: String? = null,
    @SerialName("country_code") val countryCode: String? = null,
    val timezone: String,
    val sections: ProfileSections? = null,
    @SerialName("avatar_url") val avatarUrl: String? = null,
)

@Serializable
data class TrainingPreferences(
    val intensity: String = "any",
    val environment: List<String> = emptyList(),
    @SerialName("group_size_preference") val groupSizePreference: String = "any",
    @SerialName("social_intent") val socialIntent: String = "both",
    val frequency: String = "weekly",
    @SerialName("partner_preference") val partnerPreference: String = "both",
    @SerialName("community_preference") val communityPreference: String = "both",
)

@Serializable
data class Privacy(
    @SerialName("profile_visibility") val profileVisibility: String,
    val discoverable: Boolean,
    @SerialName("follower_approval_required") val followerApprovalRequired: Boolean,
    @SerialName("messaging_policy") val messagingPolicy: String,
    @SerialName("availability_visibility") val availabilityVisibility: String,
    @SerialName("checkin_visibility") val checkinVisibility: String,
    @SerialName("presence_visibility") val presenceVisibility: String,
    @SerialName("matching_opt_out") val matchingOptOut: Boolean,
    @SerialName("routine_learning_enabled") val routineLearningEnabled: Boolean,
)

@Serializable
private data class MediaUploadRequest(
    val purpose: String = "avatar",
    @SerialName("content_type") val contentType: String,
    @SerialName("byte_size") val byteSize: Int,
    @SerialName("checksum_sha256") val checksum: String,
)

@Serializable
private data class MediaUploadTicket(
    @SerialName("media_id") val mediaId: String,
    @SerialName("upload_url") val uploadUrl: String,
    val headers: Map<String, String> = emptyMap(),
)

@Serializable
private data class AvatarPatch(
    @SerialName("avatar_media_id") val avatarMediaId: String,
)

@Serializable
private data class ProfilePatch(
    @SerialName("display_name") val displayName: String,
    val bio: String? = null,
    val city: String? = null,
    val region: String? = null,
    @SerialName("country_code") val countryCode: String? = null,
    val timezone: String,
)

data class ProfileUiState(
    val loading: Boolean = true,
    val saving: Boolean = false,
    val avatarBusy: Boolean = false,
    val avatarUrl: String? = null,
    val error: String? = null,
    val notice: String? = null,
    val username: String = "",
    val originalUsername: String = "",
    val activities: List<TaxonomyNode> = emptyList(),
    val selectedActivities: Set<String> = emptySet(),
    val displayName: String = "",
    val bio: String = "",
    val city: String = "",
    val region: String = "",
    val countryCode: String = "",
    val timezone: String = java.util.TimeZone.getDefault().id,
    val emailVerified: Boolean = true,
    val sections: ProfileSections = ProfileSections(),
    val preferences: TrainingPreferences = TrainingPreferences(),
    val privacy: Privacy = Privacy(
        profileVisibility = "public",
        discoverable = true,
        followerApprovalRequired = false,
        messagingPolicy = "followers",
        availabilityVisibility = "followers",
        checkinVisibility = "connections",
        presenceVisibility = "followers",
        matchingOptOut = false,
        routineLearningEnabled = false,
    ),
)

@HiltViewModel
class ProfileViewModel @Inject constructor(
    private val api: ApiTransport,
    @ApplicationContext private val context: Context,
) : ViewModel() {
    private val _ui = MutableStateFlow(ProfileUiState())
    val ui: StateFlow<ProfileUiState> = _ui.asStateFlow()

    init {
        load()
    }

    fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(loading = true, error = null) }
            runCatching {
                val me = api.getJson<MeEnvelope>("v1/me")
                val profile = api.getJson<Profile>("v1/profiles/${me.profile.username}")
                val privacy = api.getJson<Privacy>("v1/me/privacy")
                val preferences = api.getJson<TrainingPreferences>("v1/me/preferences")
                val taxonomy = api.getJson<TaxonomyResponse>("v1/taxonomy")
                val interests = api.getJson<ActivitiesResponse>("v1/me/activities")
                ProfileBundle(me, profile, privacy, preferences, taxonomy, interests)
            }.onSuccess { bundle ->
                _ui.update {
                    it.copy(
                        loading = false,
                        username = bundle.me.profile.username,
                        originalUsername = bundle.me.profile.username,
                        activities = bundle.taxonomy.data.filter {
                            it.nodeType == "subcategory" && it.active
                        },
                        selectedActivities = bundle.interests.data
                            .map { it.activityNodeId }
                            .toSet(),
                        emailVerified = bundle.me.emailVerified,
                        displayName = bundle.profile.displayName,
                        bio = bundle.profile.bio.orEmpty(),
                        city = bundle.profile.city.orEmpty(),
                        region = bundle.profile.region.orEmpty(),
                        countryCode = bundle.profile.countryCode.orEmpty(),
                        timezone = bundle.profile.timezone,
                        avatarUrl = bundle.profile.avatarUrl,
                        sections = bundle.profile.sections ?: ProfileSections(),
                        privacy = bundle.privacy,
                        preferences = bundle.preferences,
                    )
                }
            }.onFailure { error ->
                _ui.update { it.copy(loading = false, error = error.userMessage()) }
            }
        }
    }

    fun update(block: (ProfileUiState) -> ProfileUiState) {
        _ui.update(block)
    }

    fun uploadAvatar(uri: Uri) {
        viewModelScope.launch {
            _ui.update { it.copy(avatarBusy = true, error = null, notice = null) }
            runCatching {
                val bytes = withContext(Dispatchers.IO) {
                    val bitmap = context.contentResolver.openInputStream(uri)?.use {
                        android.graphics.BitmapFactory.decodeStream(it)
                    } ?: error("Could not read the selected photo")
                    java.io.ByteArrayOutputStream().use { output ->
                        check(bitmap.compress(android.graphics.Bitmap.CompressFormat.JPEG, 90, output)) {
                            "Could not prepare the selected photo"
                        }
                        bitmap.recycle()
                        output.toByteArray()
                    }
                }
                require(bytes.size <= 5 * 1024 * 1024) { "Choose a photo under 5 MB" }
                // Decode-and-re-encode normalises HEIC/GIF and other picker
                // formats to JPEG, so the declared content type is truthful.
                val contentType = "image/jpeg"
                val checksum = MessageDigest.getInstance("SHA-256")
                    .digest(bytes)
                    .joinToString("") { byte -> "%02x".format(byte) }
                val ticket = api.json.decodeFromString<MediaUploadTicket>(
                    api.postIdempotent(
                        "v1/media/uploads",
                        api.json.encodeToString(
                            MediaUploadRequest(
                                contentType = contentType,
                                byteSize = bytes.size,
                                checksum = checksum,
                            ),
                        ),
                        expected = 201,
                    ),
                )
                api.upload(ticket.uploadUrl, bytes, contentType)
                api.post("v1/media/${ticket.mediaId}/complete", expected = 202)
                api.patch(
                    "v1/me/profile",
                    api.json.encodeToString(AvatarPatch(ticket.mediaId)),
                )
                val me = api.getJson<MeEnvelope>("v1/me")
                api.getJson<Profile>("v1/profiles/${me.profile.username}")
            }.onSuccess { profile ->
                _ui.update {
                    it.copy(
                        avatarBusy = false,
                        avatarUrl = profile.avatarUrl,
                        notice = "Profile photo updated.",
                    )
                }
            }.onFailure { error ->
                _ui.update { it.copy(avatarBusy = false, error = error.userMessage()) }
            }
        }
    }

    fun save() {
        val current = _ui.value
        if (current.displayName.isBlank()) {
            _ui.update { it.copy(error = "A display name is required.") }
            return
        }
        if (current.countryCode.isNotBlank() && !current.countryCode.matches(Regex("^[A-Z]{2}$"))) {
            _ui.update { it.copy(error = "Use a two-letter country code such as GB.") }
            return
        }
        viewModelScope.launch {
            _ui.update { it.copy(saving = true, error = null, notice = null) }
            runCatching {
                api.patch(
                    "v1/me/profile",
                    api.json.encodeToString(
                        ProfilePatch(
                            displayName = current.displayName.trim(),
                            bio = current.bio.trim().ifBlank { null },
                            city = current.city.trim().ifBlank { null },
                            region = current.region.trim().ifBlank { null },
                            countryCode = current.countryCode.trim().ifBlank { null },
                            timezone = current.timezone,
                        ),
                    ),
                )
            }.onSuccess {
                _ui.update { it.copy(saving = false, notice = "Profile saved.") }
            }.onFailure { error ->
                _ui.update { it.copy(saving = false, error = error.userMessage()) }
            }
        }
    }

    fun toggleActivity(id: String) {
        _ui.update {
            val selected = it.selectedActivities.toMutableSet()
            if (!selected.add(id)) selected.remove(id)
            it.copy(selectedActivities = selected)
        }
    }

    fun saveUsername() {
        val next = _ui.value.username.trim().lowercase()
        if (!next.matches(Regex("^[a-z0-9_]{3,30}$"))) {
            _ui.update {
                it.copy(error = "Usernames are 3–30 lowercase letters, numbers or underscores.")
            }
            return
        }
        if (next == _ui.value.originalUsername) return
        viewModelScope.launch {
            _ui.update { it.copy(saving = true, error = null, notice = null) }
            runCatching {
                api.put(
                    "v1/me/username",
                    api.json.encodeToString(UsernameBody(next)),
                    expected = 200,
                )
            }.onSuccess {
                _ui.update {
                    it.copy(
                        saving = false,
                        originalUsername = next,
                        notice = "Username saved.",
                    )
                }
            }.onFailure { error ->
                _ui.update { it.copy(saving = false, error = error.userMessage()) }
            }
        }
    }

    fun saveActivities() {
        val selected = _ui.value.selectedActivities
        viewModelScope.launch {
            _ui.update { it.copy(saving = true, error = null, notice = null) }
            runCatching {
                api.put(
                    "v1/me/activities",
                    api.json.encodeToString(
                        ActivitiesBody(
                            selected.map {
                                ActivityInterest(activityNodeId = it)
                            },
                        ),
                    ),
                    expected = 200,
                )
            }.onSuccess {
                _ui.update { it.copy(saving = false, notice = "Activities saved.") }
            }.onFailure { error ->
                _ui.update { it.copy(saving = false, error = error.userMessage()) }
            }
        }
    }

    fun savePreferences() {
        val preferences = _ui.value.preferences
        viewModelScope.launch {
            _ui.update { it.copy(saving = true, error = null, notice = null) }
            runCatching {
                api.put(
                    "v1/me/preferences",
                    api.json.encodeToString(preferences),
                    expected = 200,
                )
            }.onSuccess {
                _ui.update { it.copy(saving = false, notice = "Training preferences saved.") }
            }.onFailure { error ->
                _ui.update { it.copy(saving = false, error = error.userMessage()) }
            }
        }
    }

    fun savePrivacy() {
        val privacy = _ui.value.privacy
        viewModelScope.launch {
            _ui.update { it.copy(saving = true, error = null, notice = null) }
            runCatching {
                api.put(
                    "v1/me/privacy",
                    api.json.encodeToString(privacy),
                    expected = 200,
                )
            }.onSuccess {
                _ui.update { it.copy(saving = false, notice = "Privacy settings saved.") }
            }.onFailure { error ->
                _ui.update { it.copy(saving = false, error = error.userMessage()) }
            }
        }
    }

    @Serializable
    private data class UsernameBody(val username: String)

    @Serializable
    private data class ActivitiesBody(val data: List<ActivityInterest>)

    private data class ProfileBundle(
        val me: MeEnvelope,
        val profile: Profile,
        val privacy: Privacy,
        val preferences: TrainingPreferences,
        val taxonomy: TaxonomyResponse,
        val interests: ActivitiesResponse,
    )

    private fun Throwable.userMessage(): String = when (this) {
        is ApiException -> when (status) {
            0 -> "No connection. Check your network and try again."
            401, 403 -> "Your session ended. Sign in again."
            400, 422 -> "Check the details you entered and try again."
            else -> "Could not load your profile ($status). Try again."
        }
        else -> message ?: "Could not load your profile."
    }
}
