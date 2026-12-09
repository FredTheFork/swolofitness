package com.swolo.feature.venues

import com.swolo.core.network.ApiException
import com.swolo.core.network.ApiTransport
import java.net.URLEncoder
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.serialization.encodeToString

@Singleton
class VenuesRepository @Inject constructor(private val transport: ApiTransport) {

    suspend fun search(query: VenueQuery): VenuesPage {
        val parameters = buildList {
            if (query.q.isNotBlank()) add("q" to query.q.trim())
            query.activityNodeId?.let { add("activity_node_id" to it) }
            query.venueType?.let { add("venue_type" to it) }
            query.radiusKm?.let { add("radius_km" to it.toString()) }
            query.sort?.let { add("sort" to it) }
            if (query.latitude != null && query.longitude != null) {
                add("latitude" to query.latitude.toString())
                add("longitude" to query.longitude.toString())
                if (query.radiusKm == null) add("radius_km" to "25")
            }
        }
        val suffix = if (parameters.isEmpty()) {
            ""
        } else {
            parameters.joinToString(prefix = "?", separator = "&") { (key, value) ->
                "$key=${encode(value)}"
            }
        }
        return transport.getJson("v1/venues$suffix")
    }

    suspend fun detail(venueId: String): VenueDetail =
        transport.getJson("v1/venues/${encode(venueId)}")

    suspend fun announce(venueId: String, title: String, body: String): VenueAnnouncement =
        transport.postJson(
            "v1/venues/${encode(venueId)}/announcements",
            VenueAnnouncementBody(title = title, body = body),
            expected = 201,
        )

    suspend fun taxonomy(): TaxonomyResponse = transport.getJson("v1/taxonomy?locale=en")

    suspend fun clientConfig(): ClientConfigDto = transport.getJson("v1/config")

    suspend fun toggleFavourite(venueId: String): Boolean {
        val current = transport.getJson<FavouritesPage>("v1/me/favourite-venues").data.map { it.id }
        val next = if (venueId in current) current - venueId else current + venueId
        transport.put(
            "v1/me/favourite-venues",
            transport.json.encodeToString(FavouriteBody(next)),
            expected = 204,
        )
        return venueId in next
    }

    suspend fun favouriteSharing(): Boolean {
        val favourites = transport.getJson<FavouritesPage>("v1/me/favourite-venues")
        return favourites.data.any { it.favouriteVisibility == "public" }
    }

    suspend fun setFavouriteSharing(share: Boolean) {
        val current = transport.getJson<FavouritesPage>("v1/me/favourite-venues").data.map { it.id }
        transport.put(
            "v1/me/favourite-venues",
            transport.json.encodeToString(
                FavouriteBody(current, if (share) "public" else "private"),
            ),
            expected = 204,
        )
    }

    suspend fun claim(venueId: String, evidence: String, relationship: String) {
        transport.post(
            "v1/venues/${encode(venueId)}/claim",
            transport.json.encodeToString(ClaimBody(evidence.trim(), relationship.trim())),
            expected = 202,
        )
    }

    suspend fun report(venueId: String, reason: String, detail: String?) {
        transport.post(
            "v1/venues/${encode(venueId)}/report",
            transport.json.encodeToString(ReportBody(reason.trim(), detail?.trim()?.ifBlank { null })),
            expected = 201,
        )
    }

    private fun encode(value: String): String = URLEncoder.encode(value, "UTF-8")

    fun message(error: Throwable): String = when (error) {
        is ApiException -> error.problemDetail ?: when (error.status) {
            401, 403 -> "Your session ended or this venue is not available."
            404 -> "That venue is no longer listed."
            422 -> "Check the search or form values."
            429 -> "Too many requests. Wait a moment and try again."
            0 -> "No connection. Check your network and try again."
            else -> "The request failed (${error.status})."
        }
        else -> error.message ?: "The request failed."
    }
}
