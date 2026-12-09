package com.swolo.feature.discover

import com.swolo.core.network.ApiException
import com.swolo.core.network.ApiTransport
import java.net.URLEncoder
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.serialization.encodeToString

@Singleton
class DiscoverRepository @Inject constructor(private val transport: ApiTransport) {

    suspend fun people(cursor: String? = null): RecommendationPage {
        val suffix = cursor?.let { "?cursor=${encode(it)}" } ?: ""
        return transport.getJson("v1/recommendations/people$suffix")
    }

    suspend fun feedback(recommendationId: String, kind: String) {
        transport.post(
            "v1/recommendations/${encode(recommendationId)}/feedback",
            transport.json.encodeToString(mapOf("kind" to kind)),
            expected = 204,
        )
    }

    suspend fun search(
        query: String,
        type: String? = null,
        city: String = "",
        activityNodeId: String? = null,
        availability: String? = null,
        sort: String = "relevance",
    ): SearchPage {
        val parameters = buildList {
            if (query.isNotBlank()) add("q" to query.trim())
            type?.takeIf { it.isNotBlank() && it != "all" }?.let { add("types" to it) }
            city.trim().takeIf { it.isNotBlank() }?.let { add("city" to it) }
            activityNodeId?.takeIf { it.isNotBlank() }?.let { add("activity_node_id" to it) }
            availability?.takeIf { it.isNotBlank() && it != "any" }?.let {
                add("availability" to it)
            }
            add("sort" to sort)
            add("limit" to "30")
        }
        return transport.getJson(
            "v1/search?" + parameters.joinToString("&") { (key, value) ->
                "$key=${encode(value)}"
            },
        )
    }

    suspend fun activitySearch(query: String): SearchActivityPage =
        transport.getJson("v1/search/activities?q=${encode(query)}&limit=30")

    suspend fun partnerSearch(query: PartnerQuery): RecommendationPage {
        val parameters = buildList {
            add("activity_node_id" to query.activityNodeId)
            query.venueId?.let { add("venue_id" to it) }
            query.startsAt?.let { add("starts_at" to it) }
            add("level" to query.level)
        }
        return transport.getJson(
            "v1/partner-search?" + parameters.joinToString("&") { (key, value) ->
                "$key=${encode(value)}"
            },
        )
    }

    suspend fun groups(body: GroupBody): GroupsPage =
        transport.postJson("v1/recommendations/groups", body, expected = 200)

    suspend fun invitations(direction: String): InvitationsPage =
        transport.getJson("v1/partner-invitations?direction=${encode(direction)}")

    suspend fun createInvitation(body: InvitationBody): PartnerInvitationDto =
        transport.postJson("v1/partner-invitations", body, expected = 201)

    suspend fun acceptInvitation(id: String) {
        transport.post("v1/partner-invitations/${encode(id)}/accept", expected = 204)
    }

    suspend fun declineInvitation(id: String) {
        transport.post("v1/partner-invitations/${encode(id)}/decline", expected = 204)
    }

    suspend fun withdrawInvitation(id: String) {
        transport.delete("v1/partner-invitations/${encode(id)}")
    }

    /** Returns true when the follow became a pending request (private account). */
    suspend fun follow(userId: String): Boolean {
        return try {
            transport.post("v1/users/${encode(userId)}/follow", expected = 204)
            false
        } catch (error: ApiException) {
            // A private account accepts the follow as a pending request (202).
            if (error.status != 202) throw error
            true
        }
    }

    suspend fun availability(): AvailabilityPage =
        transport.getJson("v1/me/availability")

    suspend fun saveAvailability(windows: List<AvailabilityWindowDto>): AvailabilityPage =
        transport.putJson("v1/me/availability", AvailabilityBody(windows), expected = 200)

    suspend fun clientConfig(): ClientConfigDto =
        transport.getJson("v1/config")

    suspend fun requestConnection(userId: String) {
        transport.post(
            "v1/connections/requests",
            transport.json.encodeToString(ConnectionRequestBody(userId)),
            expected = 201,
        )
    }

    suspend fun unfollow(userId: String) {
        transport.delete("v1/users/${encode(userId)}/follow")
    }

    suspend fun connectionRequests(direction: String): ConnectionRequestPage =
        transport.getJson("v1/connections/requests?direction=${encode(direction)}")

    suspend fun connections(): ConnectionsPage = transport.getJson("v1/connections")

    suspend fun followRequests(): FollowRequestPage = transport.getJson("v1/me/follow-requests")

    suspend fun sharedContext(userId: String): SharedContextDto =
        transport.getJson("v1/connections/${encode(userId)}/shared")

    suspend fun respondFollowRequest(id: String, accept: Boolean) {
        val action = if (accept) "accept" else "decline"
        transport.post("v1/follow-requests/${encode(id)}/$action", expected = 204)
    }

    suspend fun acceptConnectionRequest(id: String) {
        transport.post("v1/connections/requests/${encode(id)}/accept", expected = 204)
    }

    suspend fun declineConnectionRequest(id: String) {
        transport.post("v1/connections/requests/${encode(id)}/decline", expected = 204)
    }

    suspend fun removeConnection(userId: String) {
        transport.delete("v1/connections/${encode(userId)}")
    }

    suspend fun block(userId: String) {
        transport.post("v1/blocks/${encode(userId)}", expected = 204)
    }

    suspend fun mute(userId: String) {
        transport.post("v1/mutes/${encode(userId)}", expected = 204)
    }

    suspend fun routine(): RoutineStateDto = transport.getJson("v1/me/routine")

    suspend fun updateRoutine(patch: RoutinePatch): RoutineStateDto =
        transport.patchJson("v1/me/routine", patch)

    suspend fun resetRoutine() {
        transport.delete("v1/me/routine")
    }

    suspend fun removeSignal(signalId: String) {
        transport.delete("v1/me/routine/signals/${encode(signalId)}")
    }

    suspend fun location(): LocationSettingDto = transport.getJson("v1/me/location")

    suspend fun setLocation(city: String): LocationSettingDto =
        transport.putJson("v1/me/location", LocationBody(city = city.trim()))

    suspend fun clearLocation() {
        transport.delete("v1/me/location")
    }

    suspend fun privacy(): PrivacyDto = transport.getJson("v1/me/privacy")

    suspend fun updatePrivacy(privacy: PrivacyDto): PrivacyDto =
        transport.putJson("v1/me/privacy", privacy)

    suspend fun taxonomy(): TaxonomyResponse = transport.getJson("v1/taxonomy?locale=en")

    fun message(error: Throwable): String = when (error) {
        is ApiException -> error.problemDetail ?: when (error.status) {
            401, 403 -> "Your session ended or this member is not available."
            404 -> "That item is no longer available."
            409 -> "That action conflicts with an existing invitation or request."
            422 -> "Check the values you entered."
            429 -> "Too many requests. Wait a moment and try again."
            0 -> "No connection. Check your network and try again."
            else -> "The request failed (${error.status})."
        }
        else -> error.message ?: "The request failed."
    }

    private fun encode(value: String): String = URLEncoder.encode(value, "UTF-8")
}
