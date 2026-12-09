package com.swolo.feature.trainers

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class TrainerMoney(val amountMinor: Long, val currency: String) {
    val label: String
        get() = String.format("%.2f %s", amountMinor / 100.0, currency)
}

@Serializable
data class TrainerActivity(
    val id: String,
    val name: String,
    val slug: String? = null,
    @SerialName("node_type") val nodeType: String? = null,
)

@Serializable
data class TrainerReviewSummary(val count: Int = 0, val average: Double? = null)

@Serializable
data class TrainerQualification(
    val id: String,
    val title: String,
    val issuer: String,
    val status: String,
    @SerialName("expires_at") val expiresAt: String? = null,
)

@Serializable
data class TrainerService(
    val id: String,
    @SerialName("trainer_id") val trainerId: String,
    val kind: String,
    val title: String,
    val description: String? = null,
    @SerialName("duration_minutes") val durationMinutes: Int,
    val capacity: Int,
    val price: TrainerMoney? = null,
    @SerialName("purchase_rail") val purchaseRail: String? = null,
    @SerialName("cancellation_policy") val cancellationPolicy: String? = null,
    @SerialName("beginner_friendly") val beginnerFriendly: Boolean = false,
    @SerialName("experience_level") val experienceLevel: String? = null,
    @SerialName("training_environment") val trainingEnvironment: String? = null,
    @SerialName("photo_url") val photoUrl: String? = null,
    @SerialName("is_active") val isActive: Boolean = true,
    val activity: TrainerActivity? = null,
)

@Serializable
data class TrainerSession(
    val id: String,
    @SerialName("service_id") val serviceId: String,
    @SerialName("service_title") val serviceTitle: String? = null,
    @SerialName("professional_name") val professionalName: String? = null,
    @SerialName("starts_at") val startsAt: String,
    @SerialName("ends_at") val endsAt: String,
    val capacity: Int,
    val booked: Int,
    @SerialName("spaces_remaining") val spacesRemaining: Int = 0,
    val price: TrainerMoney? = null,
)

@Serializable
data class TrainerProfile(
    @SerialName("user_id") val userId: String,
    val username: String,
    @SerialName("display_name") val displayName: String,
    @SerialName("professional_name") val professionalName: String,
    val headline: String? = null,
    val bio: String? = null,
    val status: String,
    @SerialName("status_reason") val statusReason: String? = null,
    val verified: Boolean = false,
    @SerialName("verified_at") val verifiedAt: String? = null,
    @SerialName("verified_until") val verifiedUntil: String? = null,
    @SerialName("verification_expired") val verificationExpired: Boolean = false,
    @SerialName("experience_years") val experienceYears: Int? = null,
    @SerialName("operating_city") val operatingCity: String? = null,
    @SerialName("operating_country_code") val operatingCountryCode: String? = null,
    @SerialName("business_name") val businessName: String? = null,
    @SerialName("business_email") val businessEmail: String? = null,
    @SerialName("business_phone") val businessPhone: String? = null,
    @SerialName("operating_areas") val operatingAreas: List<String> = emptyList(),
    @SerialName("avatar_url") val avatarUrl: String? = null,
    val specialities: List<TrainerActivity> = emptyList(),
    val qualifications: List<TrainerQualification> = emptyList(),
    val services: List<TrainerService> = emptyList(),
    @SerialName("upcoming_sessions") val upcomingSessions: List<TrainerSession> = emptyList(),
    val reviews: TrainerReviewSummary = TrainerReviewSummary(),
)

@Serializable
data class TrainerPageMeta(
    @SerialName("next_cursor") val nextCursor: String? = null,
    @SerialName("has_more") val hasMore: Boolean = false,
    val limit: Int = 20,
)

@Serializable
data class TrainerPage(val data: List<TrainerProfile>, val page: TrainerPageMeta = TrainerPageMeta())

@Serializable
data class TrainerSlot(
    @SerialName("starts_at") val startsAt: String,
    @SerialName("ends_at") val endsAt: String,
    val timezone: String,
)

@Serializable
data class TrainerSlotPage(
    @SerialName("service_id") val serviceId: String,
    @SerialName("duration_minutes") val durationMinutes: Int,
    val data: List<TrainerSlot> = emptyList(),
)

@Serializable
data class TrainerReview(
    val id: String,
    @SerialName("booking_id") val bookingId: String,
    val rating: Int,
    val body: String? = null,
    @SerialName("created_at") val createdAt: String,
)

@Serializable
data class TrainerReviewsPage(
    val data: List<TrainerReview> = emptyList(),
    val summary: TrainerReviewSummary = TrainerReviewSummary(),
)

@Serializable
data class TrainerSummary(
    @SerialName("user_id") val userId: String,
    val username: String,
    @SerialName("display_name") val displayName: String,
    @SerialName("avatar_url") val avatarUrl: String? = null,
    @SerialName("verified_professional") val verifiedProfessional: Boolean = false,
)

@Serializable
data class TrainerBooking(
    val id: String,
    @SerialName("service_id") val serviceId: String,
    @SerialName("session_id") val sessionId: String? = null,
    val trainer: TrainerSummary? = null,
    val client: TrainerSummary? = null,
    @SerialName("starts_at") val startsAt: String,
    @SerialName("ends_at") val endsAt: String,
    val status: String,
    val price: TrainerMoney,
    @SerialName("order_id") val orderId: String? = null,
    @SerialName("service_kind") val serviceKind: String = "one_to_one",
    @SerialName("waitlist_position") val waitlistPosition: Int? = null,
    @SerialName("client_note") val clientNote: String? = null,
    @SerialName("cancellation_reason") val cancellationReason: String? = null,
)

@Serializable
data class TrainerBookingPage(
    val data: List<TrainerBooking> = emptyList(),
    val page: TrainerPageMeta = TrainerPageMeta(),
)

@Serializable
data class TrainerEntitlement(
    val key: String,
    val active: Boolean,
    @SerialName("starts_at") val startsAt: String? = null,
    @SerialName("ends_at") val endsAt: String? = null,
)

@Serializable
data class TrainerSubscriptionState(
    val subscription: TrainerSubscription? = null,
    val entitlements: List<TrainerEntitlement> = emptyList(),
)

@Serializable
data class TrainerSubscription(
    @SerialName("product_id") val productId: String,
    val state: String,
    @SerialName("current_period_end") val currentPeriodEnd: String? = null,
)

@Serializable
data class TrainerPayout(
    val id: String,
    @SerialName("period_start") val periodStart: String,
    @SerialName("period_end") val periodEnd: String,
    val gross: TrainerMoney,
    val commission: TrainerMoney,
    val net: TrainerMoney,
    val state: String,
)

@Serializable
data class TrainerPayoutPage(val data: List<TrainerPayout> = emptyList())

@Serializable
data class ProfessionalApplicationBody(
    @SerialName("professional_name") val professionalName: String,
    val bio: String,
    val headline: String? = null,
    val specialities: List<String>,
    @SerialName("experience_years") val experienceYears: Int,
    @SerialName("operating_country_code") val operatingCountryCode: String,
    @SerialName("operating_city") val operatingCity: String? = null,
    @SerialName("business_name") val businessName: String? = null,
    @SerialName("business_email") val businessEmail: String? = null,
    @SerialName("business_phone") val businessPhone: String? = null,
    @SerialName("operating_areas") val operatingAreas: List<String> = emptyList(),
    @SerialName("professional_terms_accepted") val termsAccepted: Boolean = true,
)

@Serializable
data class ServiceCreateBody(
    val kind: String,
    @SerialName("activity_node_id") val activityNodeId: String,
    val title: String,
    val description: String? = null,
    @SerialName("duration_minutes") val durationMinutes: Int,
    val capacity: Int,
    val price: TrainerMoney? = null,
    @SerialName("cancellation_policy") val cancellationPolicy: String = "flexible",
    @SerialName("beginner_friendly") val beginnerFriendly: Boolean = true,
    @SerialName("experience_level") val experienceLevel: String = "all_levels",
)

@Serializable
data class SessionCreateBody(
    @SerialName("service_id") val serviceId: String,
    @SerialName("starts_at") val startsAt: String,
    val capacity: Int? = null,
)

@Serializable
data class ReviewBody(val rating: Int, val body: String? = null)

@Serializable
data class ReasonBody(val reason: String)

@Serializable
data class AvailabilityBody(val windows: List<AvailabilityWindowBody>)

@Serializable
data class AvailabilityWindowBody(
    val weekday: Int,
    @SerialName("start_local_time") val startLocalTime: String,
    @SerialName("end_local_time") val endLocalTime: String,
    val timezone: String,
)

@Serializable
data class InventoryResponse(val data: List<TrainerProfile> = emptyList())
