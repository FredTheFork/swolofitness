package com.swolo.feature.checkins

import com.swolo.core.network.ApiException
import com.swolo.core.network.ApiTransport
import java.net.URLEncoder
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class CheckInRepository @Inject constructor(private val transport: ApiTransport) {
    suspend fun venues(): List<VenueOptionDto> =
        transport.getJson<VenueOptionsPage>("v1/venues?limit=50").data

    suspend fun history(state: String = "history"): List<CheckInDto> =
        transport.getJson<CheckInPage>("v1/checkins/me?state=$state").data

    suspend fun create(
        venueId: String,
        visibility: String,
        latitude: Double?,
        longitude: Double?,
        durationMinutes: Int,
        note: String?,
    ): CheckInDto = transport.postJson(
        "v1/checkins",
        CreateCheckInBody(
            venueId = venueId,
            visibility = visibility,
            verificationMethod = if (latitude == null) "self_reported" else "proximity",
            latitude = latitude,
            longitude = longitude,
            durationMinutes = durationMinutes,
            note = note,
        ),
        expected = 201,
    )

    suspend fun cancel(id: String) {
        transport.delete("v1/checkins/${encode(id)}")
    }

    suspend fun deleteHistory(id: String) {
        transport.delete("v1/checkins/${encode(id)}/history")
    }

    suspend fun status(): ActiveStatusDto? =
        transport.getJson<ActiveStatusPage>("v1/me/active-status").data

    suspend fun setStatus(
        kind: String,
        audience: String,
        venueId: String?,
        note: String?,
        ttl: Int,
    ): ActiveStatusDto? = transport.putJson<ActiveStatusPage, SetStatusBody>(
        "v1/me/active-status",
        SetStatusBody(kind, audience, venueId, note, ttl),
    ).data

    suspend fun clearStatus() {
        transport.delete("v1/me/active-status")
    }

    fun message(error: Throwable): String {
        if (error is ApiException) {
            error.problemDetail?.let { return it }
            return when (error.status) {
                401, 403 -> "Your session ended or this action is not allowed."
                404 -> "That check-in or venue is no longer available."
                422 -> "You are too far from the venue or the check-in values are invalid."
                429 -> "Too many check-ins. Wait a moment and try again."
                0 -> "No connection. Check your network and try again."
                else -> "The check-in request failed (${error.status})."
            }
        }
        return error.message ?: "The check-in request failed."
    }

    private fun encode(value: String): String = URLEncoder.encode(value, "UTF-8")
}
