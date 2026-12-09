package com.swolo.feature.venues

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class ActivityNodeDto(
    val id: String,
    val name: String,
    @SerialName("node_type") val nodeType: String = "category",
    val slug: String = "",
)

@Serializable
data class TaxonomyResponse(val data: List<ActivityNodeDto> = emptyList())

@Serializable
data class VenueSummary(
    val id: String,
    val name: String,
    val slug: String = "",
    @SerialName("venue_type") val venueType: String,
    val description: String? = null,
    @SerialName("address_line1") val addressLine1: String? = null,
    val city: String = "",
    val region: String? = null,
    val postalCode: String? = null,
    @SerialName("country_code") val countryCode: String? = null,
    val latitude: Double,
    val longitude: Double,
    @SerialName("verification_status") val verificationStatus: String = "unverified",
    @SerialName("claim_status") val claimStatus: String = "unclaimed",
    val activities: List<ActivityNodeDto> = emptyList(),
    @SerialName("distance_band") val distanceBand: String? = null,
    @SerialName("is_favourite") val isFavourite: Boolean = false,
    @SerialName("favourite_visibility") val favouriteVisibility: String? = null,
    @SerialName("viewer_can_manage") val viewerCanManage: Boolean = false,
)

@Serializable
data class VenueClub(
    val id: String,
    val name: String,
    val slug: String = "",
    @SerialName("privacy_mode") val privacyMode: String = "public",
    @SerialName("member_count") val memberCount: Int = 0,
)

@Serializable
data class VenueTrainer(
    val profile: ProfileSummaryDto? = null,
    @SerialName("professional_name") val professionalName: String = "",
    val specialities: List<String> = emptyList(),
    @SerialName("verification_status") val verificationStatus: String = "",
)

@Serializable
data class VenueEvent(
    val id: String,
    val title: String,
    @SerialName("starts_at") val startsAt: String,
    @SerialName("ends_at") val endsAt: String? = null,
)

@Serializable
data class VenueDetail(
    val id: String,
    val name: String,
    val slug: String = "",
    @SerialName("venue_type") val venueType: String,
    val description: String? = null,
    @SerialName("address_line1") val addressLine1: String? = null,
    @SerialName("address_line2") val addressLine2: String? = null,
    val city: String = "",
    val region: String? = null,
    val postalCode: String? = null,
    @SerialName("country_code") val countryCode: String? = null,
    val latitude: Double,
    val longitude: Double,
    @SerialName("contact_email") val contactEmail: String? = null,
    @SerialName("contact_phone") val contactPhone: String? = null,
    @SerialName("website_url") val websiteUrl: String? = null,
    @SerialName("verification_status") val verificationStatus: String = "unverified",
    @SerialName("claim_status") val claimStatus: String = "unclaimed",
    val activities: List<ActivityNodeDto> = emptyList(),
    @SerialName("distance_band") val distanceBand: String? = null,
    @SerialName("is_favourite") val isFavourite: Boolean = false,
    @SerialName("favourite_visibility") val favouriteVisibility: String? = null,
    @SerialName("viewer_can_manage") val viewerCanManage: Boolean = false,
    val clubs: List<VenueClub> = emptyList(),
    val trainers: List<VenueTrainer> = emptyList(),
    @SerialName("upcoming_events") val upcomingEvents: List<VenueEvent> = emptyList(),
    val community: VenueCommunity? = null,
    val announcements: List<VenueAnnouncement> = emptyList(),
)

@Serializable
data class VenueAnnouncement(
    val id: String,
    val title: String,
    val body: String,
    @SerialName("created_at") val createdAt: String,
)

@Serializable
data class VenueAnnouncementBody(val title: String, val body: String)

@Serializable
data class VenueCommunity(
    @SerialName("active_checkin_count") val activeCheckinCount: Int = 0,
    @SerialName("recent_checkins") val recentCheckins: List<VenueCheckin> = emptyList(),
    @SerialName("recent_posts") val recentPosts: List<VenuePost> = emptyList(),
    val announcements: List<VenueAnnouncement> = emptyList(),
)

@Serializable
data class VenueCheckin(
    val id: String,
    val verification: String = "self_reported",
    val profile: ProfileSummaryDto? = null,
)

@Serializable
data class VenuePost(
    val id: String,
    val body: String,
    val author: ProfileSummaryDto? = null,
)

@Serializable
data class ProfileSummaryDto(
    @SerialName("user_id") val userId: String,
    val username: String,
    @SerialName("display_name") val displayName: String,
    @SerialName("avatar_url") val avatarUrl: String? = null,
    @SerialName("verified_professional") val verifiedProfessional: Boolean = false,
)

@Serializable
data class PageDto(
    @SerialName("next_cursor") val nextCursor: String? = null,
    @SerialName("has_more") val hasMore: Boolean = false,
    val limit: Int = 20,
)

@Serializable
data class ClientConfigDto(@SerialName("map_style_url") val mapStyleUrl: String? = null)

@Serializable
data class VenuesPage(
    val data: List<VenueSummary> = emptyList(),
    val page: PageDto = PageDto(),
    val markers: List<VenueMapMarker> = emptyList(),
)

@Serializable
data class VenueMapMarker(
    val kind: String,
    val id: String,
    val name: String,
    val latitude: Double,
    val longitude: Double,
    @SerialName("venue_id") val venueId: String,
    @SerialName("venue_name") val venueName: String,
    @SerialName("starts_at") val startsAt: String? = null,
)

@Serializable
data class FavouritesPage(val data: List<VenueSummary> = emptyList())

@Serializable
data class FavouriteBody(
    @SerialName("venue_ids") val venueIds: List<String>,
    val visibility: String? = null,
)

@Serializable
data class ClaimBody(val evidence: String, val relationship: String)

@Serializable
data class ReportBody(
    @SerialName("reason_code") val reasonCode: String,
    val detail: String? = null,
)

data class VenueQuery(
    val q: String = "",
    val activityNodeId: String? = null,
    val venueType: String? = null,
    val radiusKm: Double? = null,
    val sort: String? = null,
    val latitude: Double? = null,
    val longitude: Double? = null,
)

val VENUE_TYPES: List<Pair<String, String>> = listOf(
    "gym" to "Commercial gym",
    "independent_gym" to "Independent gym",
    "fitness_studio" to "Fitness studio",
    "pilates_studio" to "Pilates studio",
    "yoga_studio" to "Yoga studio",
    "martial_arts" to "Martial arts",
    "swimming_pool" to "Swimming pool",
    "running_track" to "Running track",
    "sports_centre" to "Sports centre",
    "climbing" to "Climbing",
    "cycling" to "Cycling",
    "outdoor_fitness" to "Outdoor fitness",
    "public_sports" to "Public sports",
    "other" to "Other",
)
