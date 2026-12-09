package com.swolo.feature.events

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

@Serializable
data class EventProfileDto(
    @SerialName("user_id") val userId: String,
    val username: String = "",
    @SerialName("display_name") val displayName: String = "Member",
    @SerialName("avatar_url") val avatarUrl: String? = null,
    @SerialName("verified_professional") val verifiedProfessional: Boolean = false,
)

@Serializable
data class EventActivityDto(
    val id: String,
    val name: String,
    val slug: String = "",
)

@Serializable
data class EventPageDto(
    @SerialName("next_cursor") val nextCursor: String? = null,
    @SerialName("has_more") val hasMore: Boolean = false,
    val limit: Int = 20,
)

@Serializable
data class EventVenueDto(
    val id: String,
    val name: String,
    val slug: String = "",
    @SerialName("venue_type") val venueType: String? = null,
    val description: String? = null,
    val city: String? = null,
    val region: String? = null,
    @SerialName("postal_code") val postalCode: String? = null,
    @SerialName("country_code") val countryCode: String? = null,
    val timezone: String? = null,
    val latitude: Double? = null,
    val longitude: Double? = null,
    @SerialName("verification_status") val verificationStatus: String? = null,
)

@Serializable
data class EventClubDto(
    val id: String,
    val name: String,
    val slug: String = "",
    @SerialName("privacy_mode") val privacyMode: String? = null,
)

@Serializable
data class EventCrewDto(
    val id: String,
    val name: String,
    @SerialName("join_policy") val joinPolicy: String? = null,
)

@Serializable
data class MeetingPointDto(
    val latitude: Double? = null,
    val longitude: Double? = null,
    val approximate: Boolean = true,
)

@Serializable
data class EventPriceDto(
    @SerialName("amount_minor") val amountMinor: Int = 0,
    val currency: String = "GBP",
)

@Serializable
data class EventDto(
    val id: String,
    @SerialName("series_id") val seriesId: String? = null,
    val title: String,
    val description: String? = null,
    @SerialName("activity_node_id") val activityNodeId: String? = null,
    val activity: EventActivityDto? = null,
    val organiser: EventProfileDto? = null,
    @SerialName("organiser_contact_note") val organiserContactNote: String? = null,
    @SerialName("club_id") val clubId: String? = null,
    val club: EventClubDto? = null,
    @SerialName("crew_id") val crewId: String? = null,
    val crew: EventCrewDto? = null,
    val venue: EventVenueDto? = null,
    @SerialName("meeting_point") val meetingPoint: MeetingPointDto? = null,
    @SerialName("starts_at") val startsAt: String = "",
    @SerialName("ends_at") val endsAt: String? = null,
    val timezone: String = "Europe/London",
    @SerialName("local_start_time") val localStartTime: String? = null,
    @SerialName("duration_minutes") val durationMinutes: Int? = null,
    val capacity: Int? = null,
    @SerialName("waitlist_enabled") val waitlistEnabled: Boolean = false,
    @SerialName("going_count") val goingCount: Int = 0,
    @SerialName("waitlist_count") val waitlistCount: Int = 0,
    val visibility: String = "public",
    @SerialName("join_policy") val joinPolicy: String = "open",
    val status: String = "published",
    @SerialName("is_open_invite") val isOpenInvite: Boolean = false,
    @SerialName("is_paid") val isPaid: Boolean = false,
    val price: EventPriceDto? = null,
    val level: String? = null,
    val intensity: String? = null,
    val equipment: String? = null,
    @SerialName("accessibility_notes") val accessibilityNotes: String? = null,
    @SerialName("accessibility_verified") val accessibilityVerified: Boolean = false,
    @SerialName("cancellation_policy") val cancellationPolicy: String? = null,
    val recap: String? = null,
    @SerialName("allow_maybe") val allowMaybe: Boolean = false,
    @SerialName("attendance_confirmation_required") val attendanceConfirmationRequired: Boolean = false,
    @SerialName("beginner_friendly") val beginnerFriendly: Boolean = false,
    @SerialName("all_abilities_welcome") val allAbilitiesWelcome: Boolean = false,
    @SerialName("welcome_message") val welcomeMessage: String? = null,
    @SerialName("emergency_contact_note") val emergencyContactNote: String? = null,
    @SerialName("viewer_rsvp_state") val viewerRsvpState: String? = null,
    @SerialName("viewer_waitlist_position") val viewerWaitlistPosition: Int? = null,
    @SerialName("viewer_attendance_state") val viewerAttendanceState: String? = null,
    @SerialName("cancelled_at") val cancelledAt: String? = null,
    @SerialName("cancelled_reason") val cancelledReason: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") val updatedAt: String? = null,
)

@Serializable
data class EventsPage(
    val data: List<EventDto> = emptyList(),
    val page: EventPageDto = EventPageDto(),
)

@Serializable
data class RsvpBody(val state: String)

@Serializable
data class RsvpResultDto(
    val state: String = "",
    @SerialName("going_count") val goingCount: Int = 0,
    @SerialName("waitlist_position") val waitlistPosition: Int? = null,
    @SerialName("offer_expires_at") val offerExpiresAt: String? = null,
    val position: Int? = null,
)

@Serializable
data class CancelBody(val scope: String = "instance", val reason: String)

@Serializable
data class AttendanceBody(
    val state: String,
    @SerialName("user_id") val userId: String? = null,
)

@Serializable
data class EventParticipantDto(
    val user: EventProfileDto? = null,
    @SerialName("visible_to_others") val visibleToOthers: Boolean = true,
    @SerialName("attendance_state") val attendanceState: String? = null,
)

@Serializable
data class EventParticipantsPage(
    val data: List<EventParticipantDto> = emptyList(),
)

@Serializable
data class AttendanceDto(
    @SerialName("event_id") val eventId: String? = null,
    @SerialName("user_id") val userId: String? = null,
    val state: String = "",
    @SerialName("recorded_at") val recordedAt: String? = null,
    @SerialName("recorded_by") val recordedBy: String? = null,
)

@Serializable
data class AttendanceRowDto(
    val user: EventProfileDto? = null,
    val state: String = "",
    @SerialName("recorded_at") val recordedAt: String? = null,
    @SerialName("recorded_by") val recordedBy: String? = null,
)

@Serializable
data class AttendanceSummaryDto(
    val going: Int = 0,
    val confirmed: Int = 0,
    @SerialName("checked_in") val checkedIn: Int = 0,
    @SerialName("no_show") val noShow: Int = 0,
    val cancelled: Int = 0,
)

@Serializable
data class AttendancePage(
    val data: List<AttendanceRowDto> = emptyList(),
    val summary: AttendanceSummaryDto = AttendanceSummaryDto(),
)

@Serializable
data class RecapBody(val recap: String)

@Serializable
data class AlbumItemDto(
    val id: String,
    @SerialName("media_id") val mediaId: String,
    val position: Int = 0,
    val url: String? = null,
)

@Serializable
data class AlbumDto(
    val id: String,
    val title: String = "",
    val description: String? = null,
    @SerialName("created_by") val createdBy: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
    val items: List<AlbumItemDto> = emptyList(),
)

@Serializable
data class AlbumsPage(val data: List<AlbumDto> = emptyList())

@Serializable
data class AlbumCreateBody(val title: String, val description: String? = null)

@Serializable
data class AlbumItemBody(
    @SerialName("media_id") val mediaId: String,
    val position: Int = 0,
)

@Serializable
data class FeedbackBody(val rating: Int, val body: String? = null)

@Serializable
data class FeedbackRowDto(
    val rating: Int = 0,
    val body: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
)

@Serializable
data class FeedbackSummaryDto(
    @SerialName("event_id") val eventId: String? = null,
    val average: Double? = null,
    val count: Int = 0,
    val data: List<FeedbackRowDto> = emptyList(),
    @SerialName("viewer_is_organiser") val viewerIsOrganiser: Boolean = false,
)

@Serializable
data class ChangeDto(
    val id: String,
    @SerialName("changed_by") val changedBy: String? = null,
    val before: JsonElement? = null,
    val after: JsonElement? = null,
    val reason: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
)

@Serializable
data class ChangesPage(val data: List<ChangeDto> = emptyList())

@Serializable
data class ReportBody(val reason: String, val detail: String? = null)

@Serializable
data class InviteBody(@SerialName("invitee_id") val inviteeId: String)

@Serializable
data class VisibilityBody(@SerialName("visible_to_others") val visibleToOthers: Boolean)

@Serializable
data class SeriesDto(
    val id: String,
    val title: String = "",
    val rrule: String = "",
    val timezone: String = "",
    @SerialName("starts_on") val startsOn: String = "",
    @SerialName("ends_on") val endsOn: String? = null,
    val instances: List<EventDto> = emptyList(),
)

@Serializable
data class SeriesCreateBody(
    val event: EventCreateBody,
    val rrule: String,
    @SerialName("starts_on") val startsOn: String,
    @SerialName("ends_on") val endsOn: String? = null,
    val timezone: String,
)

@Serializable
data class SeriesUpdateBody(
    val title: String? = null,
    val description: String? = null,
    @SerialName("venue_id") val venueId: String? = null,
    val capacity: Int? = null,
    val rrule: String? = null,
    @SerialName("ends_on") val endsOn: String? = null,
    val level: String? = null,
    val intensity: String? = null,
    @SerialName("accessibility_notes") val accessibilityNotes: String? = null,
    @SerialName("cancellation_policy") val cancellationPolicy: String? = null,
    @SerialName("allow_maybe") val allowMaybe: Boolean? = null,
    @SerialName("beginner_friendly") val beginnerFriendly: Boolean? = null,
    @SerialName("all_abilities_welcome") val allAbilitiesWelcome: Boolean? = null,
    @SerialName("notify_participants") val notifyParticipants: Boolean? = null,
)

@Serializable
data class EventCreateBody(
    val title: String,
    val description: String? = null,
    @SerialName("activity_node_id") val activityNodeId: String,
    @SerialName("venue_id") val venueId: String? = null,
    @SerialName("starts_at") val startsAt: String,
    val timezone: String = "Europe/London",
    @SerialName("duration_minutes") val durationMinutes: Int? = 90,
    val capacity: Int? = null,
    @SerialName("waitlist_enabled") val waitlistEnabled: Boolean = true,
    val visibility: String = "public",
    @SerialName("join_policy") val joinPolicy: String = "open",
    @SerialName("club_id") val clubId: String? = null,
    @SerialName("crew_id") val crewId: String? = null,
    val level: String? = null,
    val intensity: String? = null,
    val equipment: String? = null,
    @SerialName("accessibility_notes") val accessibilityNotes: String? = null,
    @SerialName("is_open_invite") val isOpenInvite: Boolean = false,
    @SerialName("price_amount_minor") val priceAmountMinor: Int? = null,
    @SerialName("price_currency_code") val priceCurrencyCode: String? = null,
    @SerialName("cancellation_policy") val cancellationPolicy: String? = null,
    @SerialName("allow_maybe") val allowMaybe: Boolean = true,
    @SerialName("beginner_friendly") val beginnerFriendly: Boolean = true,
    @SerialName("all_abilities_welcome") val allAbilitiesWelcome: Boolean = true,
    @SerialName("welcome_message") val welcomeMessage: String? = null,
    @SerialName("emergency_contact_note") val emergencyContactNote: String? = null,
    @SerialName("organiser_contact_note") val organiserContactNote: String? = null,
)

@Serializable
data class MediaUploadRequest(
    val purpose: String = "event",
    @SerialName("content_type") val contentType: String,
    @SerialName("byte_size") val byteSize: Int,
    @SerialName("checksum_sha256") val checksumSha256: String,
)

@Serializable
data class MediaUploadTicket(
    @SerialName("media_id") val mediaId: String,
    @SerialName("upload_url") val uploadUrl: String,
)

@Serializable
data class EventTaxonomyResponse(val data: List<EventActivityDto> = emptyList())

data class EventFilters(
    val query: String = "",
    val period: String = "upcoming",
    val openInvite: Boolean = false,
    val activityNodeId: String? = null,
    val clubId: String = "",
    val crewId: String = "",
)

data class EventDraft(
    val title: String = "",
    val description: String = "",
    val activityNodeId: String? = null,
    val venueId: String = "",
    val clubId: String = "",
    val crewId: String = "",
    val startsAt: String = "",
    val timezone: String = "Europe/London",
    val durationMinutes: Int = 90,
    val capacity: String = "",
    val visibility: String = "public",
    val joinPolicy: String = "open",
    val isOpenInvite: Boolean = false,
    val level: String = "all_levels",
    val intensity: String = "moderate",
    val equipment: String = "",
    val accessibilityNotes: String = "",
    val priceAmountMinor: String = "",
    val cancellationPolicy: String = "",
    val welcomeMessage: String = "",
    val beginnerFriendly: Boolean = true,
    val allAbilitiesWelcome: Boolean = true,
    val allowMaybe: Boolean = true,
    val waitlistEnabled: Boolean = true,
    val recurring: Boolean = false,
    val rrule: String = "FREQ=WEEKLY",
    val startsOn: String = "",
    val endsOn: String = "",
) {
    val valid: Boolean
        get() = title.isNotBlank() && activityNodeId != null &&
            (if (recurring) startsOn.isNotBlank() else startsAt.isNotBlank())
}
