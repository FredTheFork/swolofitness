package com.swolo.feature.trainers

import com.swolo.core.network.ApiException
import com.swolo.core.network.ApiTransport
import java.net.URLEncoder
import kotlinx.serialization.Serializable

class TrainersRepository(private val transport: ApiTransport) {
    private val client = "/v1"

    private fun enc(value: String): String = URLEncoder.encode(value, Charsets.UTF_8.name())

    suspend fun discover(query: TrainerQuery, cursor: String? = null): TrainerPage {
        val params = buildList {
            add("limit=20")
            cursor?.let { add("cursor=${enc(it)}") }
            query.q.takeIf { it.isNotBlank() }?.let { add("q=${enc(it)}") }
            query.activityNodeId?.let { add("activity_node_id=${enc(it)}") }
            query.serviceKind?.let { add("service_kind=${enc(it)}") }
            query.maxPriceMinor?.let { add("max_price_minor=$it") }
            if (query.beginnerFriendly) add("beginner_friendly=true")
            query.experienceLevel?.let { add("experience_level=${enc(it)}") }
            query.city.takeIf { it.isNotBlank() }?.let { add("city=${enc(it)}") }
            query.countryCode.takeIf { it.isNotBlank() }?.let { add("country_code=${enc(it)}") }
        }
        // The search endpoint exposes the complete verified public profile, so
        // discovery never depends on a second unverified client-side filter.
        return transport.getJson("/v1/trainers?${params.joinToString("&")}")
    }

    suspend fun profile(handle: String): TrainerProfile =
        transport.getJson("/v1/trainers/${enc(handle)}")

    suspend fun availability(handle: String, serviceId: String): TrainerSlotPage =
        transport.getJson("/v1/trainers/${enc(handle)}/availability?service_id=${enc(serviceId)}&days=14")

    suspend fun reviews(handle: String, cursor: String? = null): TrainerReviewsPage {
        val suffix = cursor?.let { "?cursor=${enc(it)}" } ?: ""
        return transport.getJson("/v1/trainers/${enc(handle)}/reviews$suffix")
    }

    suspend fun mine(): TrainerProfile? = try {
        transport.getJson<TrainerProfile>("/v1/professional/me")
    } catch (error: ApiException) {
        if (error.status == 404) null else throw error
    }

    suspend fun apply(body: ProfessionalApplicationBody): TrainerProfile =
        transport.postJson("/v1/professional/apply", body, expected = 202)

    suspend fun activities(): List<TrainerActivity> =
        transport.getJson<TaxonomyPage>("/v1/taxonomy").data
            .filter { it.nodeType != "category" }

    suspend fun myServices(): List<TrainerService> = try {
        val response = transport.getJson<ServiceList>("/v1/professional/services")
        response.data
    } catch (error: ApiException) {
        if (error.status == 404) emptyList() else throw error
    }

    suspend fun createService(body: ServiceCreateBody): TrainerService =
        transport.postJson("/v1/professional/services", body, expected = 201)

    suspend fun deactivateService(id: String) {
        transport.delete("/v1/professional/services/$id", expected = 204)
    }

    suspend fun createSession(body: SessionCreateBody): TrainerSession =
        transport.postJson("/v1/professional/sessions", body, expected = 201)

    suspend fun sessions(trainerId: String): List<TrainerSession> {
        val response = transport.getJson<SessionList>(
            "/v1/professional/sessions?trainer_id=${enc(trainerId)}&limit=50",
        )
        return response.data
    }

    suspend fun cancelSession(id: String, reason: String) {
        transport.post(
            "/v1/professional/sessions/$id/cancel",
            transport.json.encodeToString(ReasonBody(reason)),
        )
    }

    suspend fun bookings(role: String): TrainerBookingPage =
        transport.getJson("/v1/professional/me/bookings?role=$role&scope=all&limit=50")

    suspend fun createBooking(
        serviceId: String,
        sessionId: String? = null,
        startsAt: String? = null,
    ): TrainerBooking = transport.postJson(
        "/v1/bookings",
        BookingCreateBody(serviceId, sessionId, startsAt),
        expected = 201,
    )

    suspend fun acceptBooking(id: String): TrainerBooking =
        transport.postJson("/v1/bookings/$id/accept")

    suspend fun markAttendance(id: String, status: String) {
        transport.post(
            "/v1/bookings/$id/attendance",
            transport.json.encodeToString(AttendanceBody(status)),
            expected = 204,
        )
    }

    suspend fun rescheduleBooking(id: String, startsAt: String, endsAt: String): TrainerBooking =
        transport.postJson(
            "/v1/bookings/$id/reschedule",
            RescheduleBody(startsAt, endsAt),
        )

    suspend fun declineBooking(id: String, reason: String) {
        transport.post(
            "/v1/bookings/$id/decline",
            transport.json.encodeToString(ReasonBody(reason)),
        )
    }

    suspend fun cancelBooking(id: String, reason: String) {
        transport.post(
            "/v1/bookings/$id/cancel",
            transport.json.encodeToString(ReasonBody(reason)),
        )
    }

    suspend fun review(id: String, rating: Int, body: String?) {
        transport.post(
            "/v1/bookings/$id/review",
            transport.json.encodeToString(ReviewBody(rating, body)),
            expected = 201,
        )
    }

    suspend fun replaceAvailability(windows: List<AvailabilityWindowBody>) {
        transport.put(
            "/v1/professional/availability",
            transport.json.encodeToString(AvailabilityBody(windows)),
        )
    }

    suspend fun subscription(): TrainerSubscriptionState =
        transport.getJson("/v1/subscriptions/me")

    suspend fun cancelSubscription(immediate: Boolean = false) {
        transport.post(
            "/v1/subscriptions/me/cancel",
            transport.json.encodeToString(SubscriptionCancelBody(immediate)),
        )
    }

    suspend fun payouts(): List<TrainerPayout> =
        transport.getJson<TrainerPayoutPage>("/v1/payouts?limit=50").data

    fun message(error: Throwable): String = when (error) {
        is ApiException -> error.problemDetail
            ?: error.problemCode?.replace('_', ' ')
            ?: "Request failed (${error.status})"
        else -> error.message ?: "Something went wrong"
    }
}

@Serializable
data class TrainerQuery(
    val q: String = "",
    val activityNodeId: String? = null,
    val serviceKind: String? = null,
    val maxPriceMinor: Long? = null,
    val beginnerFriendly: Boolean = false,
    val experienceLevel: String? = null,
    val city: String = "",
    val countryCode: String = "",
)

@Serializable
data class AttendanceBody(val status: String)

@Serializable
data class RescheduleBody(
    @kotlinx.serialization.SerialName("starts_at") val startsAt: String,
    @kotlinx.serialization.SerialName("ends_at") val endsAt: String,
)

@Serializable
data class BookingCreateBody(
    val service_id: String,
    val session_id: String? = null,
    val starts_at: String? = null,
)

@Serializable
data class SubscriptionCancelBody(val immediate: Boolean = false)

@Serializable
data class TaxonomyPage(val data: List<TrainerActivity> = emptyList())

@Serializable
data class ServiceList(val data: List<TrainerService> = emptyList())

@Serializable
data class SessionList(val data: List<TrainerSession> = emptyList())
