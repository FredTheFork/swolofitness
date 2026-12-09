package com.swolo.feature.discover

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class ProfileSummaryDto(
    @SerialName("user_id") val userId: String,
    val username: String,
    @SerialName("display_name") val displayName: String,
    @SerialName("avatar_url") val avatarUrl: String? = null,
    @SerialName("verified_professional") val verifiedProfessional: Boolean = false,
)

@Serializable
data class DiscoveryActivity(@SerialName("id") val id: String, val name: String)

@Serializable
data class RecommendationDto(
    val id: String,
    val profile: ProfileSummaryDto,
    val score: Double = 0.0,
    val reasons: List<String> = emptyList(),
    val factors: Map<String, Double> = emptyMap(),
    @SerialName("viewer_following") val viewerFollowing: Boolean = false,
    @SerialName("viewer_follow_pending") val viewerFollowPending: Boolean = false,
)

@Serializable
data class RecommendationPage(
    val data: List<RecommendationDto> = emptyList(),
    val page: PageDto = PageDto(),
    @SerialName("viewer_visible") val viewerVisible: Boolean = true,
)

@Serializable
data class PageDto(
    @SerialName("next_cursor") val nextCursor: String? = null,
    @SerialName("has_more") val hasMore: Boolean = false,
    val limit: Int = 20,
)

@Serializable
data class GroupRecommendationDto(
    val score: Double = 0.0,
    val reasons: List<String> = emptyList(),
    val members: List<ProfileSummaryDto> = emptyList(),
    val activity: DiscoveryActivity,
)

@Serializable
data class GroupsPage(val data: List<GroupRecommendationDto> = emptyList())

@Serializable
data class PartnerInvitationDto(
    val id: String,
    val direction: String? = null,
    val profile: ProfileSummaryDto? = null,
    val sender: ProfileSummaryDto? = null,
    val recipient: ProfileSummaryDto? = null,
    val activity: DiscoveryActivity,
    val venue: DiscoveryActivity? = null,
    @SerialName("starts_at") val startsAt: String,
    val level: String = "any",
    val note: String? = null,
    val status: String = "pending",
    @SerialName("created_at") val createdAt: String,
)

@Serializable
data class InvitationsPage(
    val data: List<PartnerInvitationDto> = emptyList(),
    val page: PageDto = PageDto(),
)

@Serializable
data class InvitationBody(
    @SerialName("recipient_id") val recipientId: String,
    @SerialName("activity_node_id") val activityNodeId: String,
    @SerialName("venue_id") val venueId: String? = null,
    @SerialName("starts_at") val startsAt: String,
    val level: String = "any",
    val note: String? = null,
)

@Serializable
data class PartnerQuery(
    val activityNodeId: String,
    val venueId: String? = null,
    @SerialName("starts_at") val startsAt: String? = null,
    val level: String = "any",
)

@Serializable
data class GroupBody(
    @SerialName("activity_node_id") val activityNodeId: String,
    @SerialName("venue_id") val venueId: String? = null,
    @SerialName("starts_at") val startsAt: String? = null,
    val size: Int = 4,
)

@Serializable
data class AvailabilityWindowDto(
    val id: String? = null,
    val weekday: String,
    @SerialName("start_local_time") val startLocalTime: String,
    @SerialName("end_local_time") val endLocalTime: String,
    val timezone: String,
    val kind: String = "recurring",
    @SerialName("valid_from") val validFrom: String? = null,
    @SerialName("valid_to") val validTo: String? = null,
)

@Serializable
data class AvailabilityPage(val data: List<AvailabilityWindowDto> = emptyList())

@Serializable
data class AvailabilityBody(val data: List<AvailabilityWindowDto>)

@Serializable
data class SearchItemDto(
    val type: String,
    val id: String,
    val title: String,
    val subtitle: String? = null,
    @SerialName("deep_link") val deepLink: String,
    val city: String? = null,
    @SerialName("country_code") val countryCode: String? = null,
    @SerialName("distance_km") val distanceKm: Double? = null,
    @SerialName("starts_at") val startsAt: String? = null,
    val score: Double = 0.0,
    val profile: ProfileSummaryDto? = null,
    @SerialName("avatar_url") val avatarUrl: String? = null,
)

@Serializable
data class SearchPage(
    val data: List<SearchItemDto> = emptyList(),
    val page: PageDto = PageDto(),
)

@Serializable
data class SearchActivityDto(
    val id: String,
    val slug: String = "",
    val name: String,
    @SerialName("node_type") val nodeType: String? = null,
)

@Serializable
data class SearchActivityPage(val data: List<SearchActivityDto> = emptyList())

@Serializable
data class ClientConfigDto(@SerialName("map_style_url") val mapStyleUrl: String? = null)

@Serializable
data class RoutineSignalDto(
    val id: String,
    val kind: String,
    val value: String,
    val confidence: Double = 0.0,
    @SerialName("sample_size") val sampleSize: Int = 0,
    @SerialName("computed_at") val computedAt: String? = null,
)

@Serializable
data class RoutineStateDto(
    val enabled: Boolean = false,
    @SerialName("matching_enabled") val matchingEnabled: Boolean = false,
    val visibility: String = "nobody",
    @SerialName("sample_threshold") val sampleThreshold: Int = 5,
    val data: List<RoutineSignalDto> = emptyList(),
)

@Serializable
data class RoutinePatch(
    val enabled: Boolean? = null,
    @SerialName("matching_enabled") val matchingEnabled: Boolean? = null,
    val visibility: String? = null,
)

@Serializable
data class LocationSettingDto(
    val city: String? = null,
    val region: String? = null,
    @SerialName("country_code") val countryCode: String? = null,
    val source: String? = null,
    @SerialName("accuracy_metres") val accuracyMetres: Int? = null,
    @SerialName("has_coordinates") val hasCoordinates: Boolean = false,
    @SerialName("updated_at") val updatedAt: String? = null,
)

@Serializable
data class LocationBody(
    val city: String,
    val region: String? = null,
    @SerialName("country_code") val countryCode: String? = null,
    val latitude: Double? = null,
    val longitude: Double? = null,
)

@Serializable
data class PrivacyDto(
    val discoverable: Boolean = true,
    @SerialName("follower_approval_required") val followerApprovalRequired: Boolean = false,
    @SerialName("messaging_policy") val messagingPolicy: String = "connections",
    @SerialName("availability_visibility") val availabilityVisibility: String = "nobody",
    @SerialName("checkin_visibility") val checkinVisibility: String = "private",
    @SerialName("presence_visibility") val presenceVisibility: String = "nobody",
    @SerialName("matching_opt_out") val matchingOptOut: Boolean = true,
    @SerialName("routine_learning_enabled") val routineLearningEnabled: Boolean = false,
    @SerialName("profile_visibility") val profileVisibility: String = "public",
)

@Serializable
data class ConnectionRequestBody(
    @SerialName("user_id") val userId: String,
    val message: String? = null,
)

@Serializable
data class TaxonomyResponse(val data: List<DiscoveryActivity> = emptyList())

@Serializable
data class ConnectionRequestDto(
    val id: String,
    val direction: String? = null,
    val profile: ProfileSummaryDto? = null,
    val status: String = "pending",
    val message: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
)

@Serializable
data class FollowRequestDto(
    val id: String,
    val requester: ProfileSummaryDto? = null,
    @SerialName("created_at") val createdAt: String? = null,
)

@Serializable
data class FollowRequestPage(val data: List<FollowRequestDto> = emptyList())

@Serializable
data class SharedContextDto(
    @SerialName("mutual_connection_count") val mutualConnectionCount: Int = 0,
    @SerialName("mutual_connections") val mutualConnections: List<ProfileSummaryDto> = emptyList(),
    @SerialName("shared_clubs") val sharedClubs: List<SharedClubDto> = emptyList(),
    @SerialName("shared_venues") val sharedVenues: List<SharedVenueDto> = emptyList(),
)

@Serializable
data class SharedClubDto(val name: String = "")

@Serializable
data class SharedVenueDto(val name: String = "", val city: String? = null)

@Serializable
data class ConnectionRequestPage(
    val data: List<ConnectionRequestDto> = emptyList(),
    val page: PageDto = PageDto(),
)

@Serializable
data class ConnectionDto(
    val profile: ProfileSummaryDto? = null,
    @SerialName("connected_at") val connectedAt: String? = null,
)

@Serializable
data class ConnectionsPage(
    val data: List<ConnectionDto> = emptyList(),
    val page: PageDto = PageDto(),
)
