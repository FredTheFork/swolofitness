package com.swolo.feature.onboarding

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

@Serializable
data class MeProfile(
    val username: String,
    @SerialName("display_name") val displayName: String,
)

@Serializable
data class MeResponse(
    val profile: MeProfile,
    @SerialName("onboarding_complete") val onboardingComplete: Boolean,
    @SerialName("email_verified") val emailVerified: Boolean,
)

@Serializable
data class ProfileResponse(
    @SerialName("display_name") val displayName: String,
    val bio: String? = null,
    val city: String? = null,
    val region: String? = null,
    @SerialName("country_code") val countryCode: String? = null,
    val timezone: String,
)

@Serializable
data class TaxonomyNode(
    val id: String,
    val name: String,
    @SerialName("node_type") val nodeType: String,
    @SerialName("is_active") val active: Boolean,
    val path: String,
)

@Serializable
data class TaxonomyResponse(val data: List<TaxonomyNode>)

@Serializable
private data class UsernameBody(val username: String)

@Serializable
private data class ProfileBody(
    @SerialName("display_name") val displayName: String,
    val bio: String? = null,
    val city: String? = null,
    val region: String? = null,
    @SerialName("country_code") val countryCode: String? = null,
    val timezone: String? = null,
)

@Serializable
private data class ActivityBody(
    @SerialName("activity_node_id") val activityNodeId: String,
    @SerialName("experience_level") val experienceLevel: String = "beginner",
    @SerialName("is_favourite") val favourite: Boolean = false,
)

@Serializable
data class TrainingPreferencesBody(
    val intensity: String = "any",
    val environment: List<String> = emptyList(),
    @SerialName("group_size_preference") val groupSizePreference: String = "any",
    @SerialName("social_intent") val socialIntent: String = "both",
    val frequency: String = "weekly",
    @SerialName("partner_preference") val partnerPreference: String = "both",
    @SerialName("community_preference") val communityPreference: String = "both",
)

@Serializable
private data class ActivitiesBody(val data: List<ActivityBody>)

@Serializable
data class VenueOption(
    val id: String,
    val name: String,
    val city: String? = null,
)

@Serializable
private data class VenueOptionPage(val data: List<VenueOption> = emptyList())

@Serializable
private data class FavouriteVenuesBody(val venue_ids: List<String>)

data class OnboardingUiState(
    val loading: Boolean = true,
    val busy: Boolean = false,
    val error: String? = null,
    val username: String = "",
    val originalUsername: String = "",
    val displayName: String = "",
    val bio: String = "",
    val city: String = "",
    val region: String = "",
    val countryCode: String = "",
    val timezone: String = java.util.TimeZone.getDefault().id,
    val activities: List<TaxonomyNode> = emptyList(),
    val selectedActivities: Set<String> = emptySet(),
    val preferences: TrainingPreferencesBody = TrainingPreferencesBody(),
    val venueQuery: String = "",
    val venueResults: List<VenueOption> = emptyList(),
    val selectedVenue: VenueOption? = null,
)

@HiltViewModel
class OnboardingViewModel @Inject constructor(
    private val api: ApiTransport,
) : ViewModel() {
    private val _ui = MutableStateFlow(OnboardingUiState())
    val ui: StateFlow<OnboardingUiState> = _ui.asStateFlow()

    init {
        load()
    }

    fun load() {
        viewModelScope.launch {
            _ui.update { it.copy(loading = true, error = null) }
            runCatching {
                val me = api.getJson<MeResponse>("v1/me")
                val profile = api.getJson<ProfileResponse>("v1/profiles/${me.profile.username}")
                val taxonomy = api.getJson<TaxonomyResponse>("v1/taxonomy")
                val activities = taxonomy.data
                    .filter { it.nodeType == "subcategory" && it.active }
                val preferences = api.getJson<TrainingPreferencesBody>("v1/me/preferences")
                OnboardingBundle(me, profile, activities, preferences)
            }.onSuccess { bundle ->
                _ui.update {
                    it.copy(
                        loading = false,
                        username = bundle.me.profile.username,
                        originalUsername = bundle.me.profile.username,
                        displayName = bundle.profile.displayName,
                        bio = bundle.profile.bio.orEmpty(),
                        city = bundle.profile.city.orEmpty(),
                        region = bundle.profile.region.orEmpty(),
                        countryCode = bundle.profile.countryCode.orEmpty(),
                        timezone = bundle.profile.timezone,
                        activities = bundle.activities,
                        preferences = bundle.preferences,
                    )
                }
            }.onFailure { error ->
                _ui.update { it.copy(loading = false, error = error.userMessage()) }
            }
        }
    }

    fun update(block: (OnboardingUiState) -> OnboardingUiState) {
        _ui.update(block)
    }

    fun toggleActivity(id: String) {
        _ui.update {
            val selected = if (id in it.selectedActivities) {
                it.selectedActivities - id
            } else {
                it.selectedActivities + id
            }
            it.copy(selectedActivities = selected)
        }
    }

    fun searchVenues() {
        val query = _ui.value.venueQuery.trim()
        if (query.isBlank()) {
            _ui.update { it.copy(venueResults = emptyList()) }
            return
        }
        viewModelScope.launch {
            runCatching {
                api.getJson<VenueOptionPage>(
                    "v1/venues?q=${URLEncoder.encode(query, "UTF-8")}&limit=8",
                )
            }.onSuccess { page ->
                _ui.update { it.copy(venueResults = page.data) }
            }.onFailure { error ->
                _ui.update { it.copy(error = error.userMessage()) }
            }
        }
    }

    fun selectVenue(venue: VenueOption?) {
        _ui.update { it.copy(selectedVenue = venue, venueResults = emptyList()) }
    }

    fun submit(onComplete: () -> Unit) {
        val current = _ui.value
        if (current.displayName.isBlank()) {
            _ui.update { it.copy(error = "A display name is required.") }
            return
        }
        if (!current.username.matches(Regex("^[a-z0-9_]{3,30}$"))) {
            _ui.update {
                it.copy(error = "Usernames are 3–30 lowercase letters, numbers or underscores.")
            }
            return
        }
        if (current.countryCode.isNotBlank() && !current.countryCode.matches(Regex("^[A-Z]{2}$"))) {
            _ui.update { it.copy(error = "Use a two-letter country code such as GB.") }
            return
        }
        viewModelScope.launch {
            _ui.update { it.copy(busy = true, error = null) }
            runCatching {
                if (current.username != current.originalUsername) {
                    api.put(
                        "v1/me/username",
                        api.json.encodeToString(UsernameBody(current.username)),
                        expected = 200,
                    )
                }
                api.patch(
                    "v1/me/profile",
                    api.json.encodeToString(
                        ProfileBody(
                            displayName = current.displayName.trim(),
                            bio = current.bio.trim().ifBlank { null },
                            city = current.city.trim().ifBlank { null },
                            region = current.region.trim().ifBlank { null },
                            countryCode = current.countryCode.trim().ifBlank { null },
                            timezone = current.timezone,
                        ),
                    ),
                )
                if (current.selectedActivities.isNotEmpty()) {
                    api.put(
                        "v1/me/activities",
                        api.json.encodeToString(
                            ActivitiesBody(
                                current.selectedActivities.map { ActivityBody(it) },
                            ),
                        ),
                        expected = 200,
                    )
                }
                api.put(
                    "v1/me/preferences",
                    api.json.encodeToString(current.preferences),
                    expected = 200,
                )
                current.selectedVenue?.let { venue ->
                    // Fail closed: never replace saved venues if the current
                    // set cannot be read first.
                    val existing = api.getJson<VenueOptionPage>("v1/me/favourite-venues")
                        .data
                        .map { it.id }
                    api.put(
                        "v1/me/favourite-venues",
                        api.json.encodeToString(
                            FavouriteVenuesBody((existing + venue.id).distinct()),
                        ),
                        expected = 204,
                    )
                }
            }.onSuccess {
                _ui.update { it.copy(busy = false) }
                onComplete()
            }.onFailure { error ->
                _ui.update { it.copy(busy = false, error = error.userMessage()) }
            }
        }
    }

    private data class OnboardingBundle(
        val me: MeResponse,
        val profile: ProfileResponse,
        val activities: List<TaxonomyNode>,
        val preferences: TrainingPreferencesBody,
    )

    private fun Throwable.userMessage(): String = when (this) {
        is ApiException -> when (status) {
            0 -> "No connection. Check your network and try again."
            401, 403 -> "Your session ended. Sign in again."
            409 -> "That username is already taken."
            422, 400 -> "Check the details you entered and try again."
            else -> "Could not save your profile ($status). Try again."
        }
        else -> message ?: "Could not save your profile."
    }
}
