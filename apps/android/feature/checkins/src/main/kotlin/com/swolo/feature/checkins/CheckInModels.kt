package com.swolo.feature.checkins

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class VenueRefDto(
    val id: String,
    val name: String,
)

@Serializable
data class VenueOptionDto(
    val id: String,
    val name: String,
    val city: String = "",
    val latitude: Double = 0.0,
    val longitude: Double = 0.0,
)

@Serializable
data class VenueOptionsPage(val data: List<VenueOptionDto> = emptyList())

@Serializable
data class CheckInDto(
    val id: String,
    val venue: VenueRefDto,
    val visibility: String = "followers",
    val verification: String = "self_reported",
    val note: String? = null,
    val active: Boolean = true,
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("expires_at") val expiresAt: String = "",
    @SerialName("ended_at") val endedAt: String? = null,
    @SerialName("ended_reason") val endedReason: String? = null,
    @SerialName("proximity_distance_m") val proximityDistanceM: Int? = null,
)

@Serializable
data class CheckInPage(val data: List<CheckInDto> = emptyList())

@Serializable
data class CreateCheckInBody(
    @SerialName("venue_id") val venueId: String,
    val visibility: String,
    @SerialName("verification_method") val verificationMethod: String,
    val latitude: Double? = null,
    val longitude: Double? = null,
    @SerialName("duration_minutes") val durationMinutes: Int,
    val note: String? = null,
)

@Serializable
data class ActiveStatusDto(
    val id: String,
    @SerialName("user_id") val userId: String,
    val kind: String,
    val audience: String,
    @SerialName("venue_id") val venueId: String? = null,
    val note: String? = null,
    @SerialName("expires_at") val expiresAt: String,
)

@Serializable
data class ActiveStatusPage(val data: ActiveStatusDto? = null)

@Serializable
data class SetStatusBody(
    val kind: String,
    val audience: String,
    @SerialName("venue_id") val venueId: String? = null,
    val note: String? = null,
    @SerialName("ttl_minutes") val ttlMinutes: Int,
)
