package com.swolo.feature.events

import com.swolo.core.network.ApiException
import com.swolo.core.network.ApiTransport
import java.net.URLEncoder
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString

@Serializable
private data class ConnectionBody(@SerialName("user_id") val userId: String)

@Singleton
class EventsRepository @Inject constructor(private val transport: ApiTransport) {

    suspend fun taxonomy(): EventTaxonomyResponse = transport.getJson("v1/taxonomy?locale=en")

    suspend fun search(filters: EventFilters, cursor: String? = null): EventsPage {
        val params = buildList {
            if (filters.query.isNotBlank()) add("q" to filters.query.trim())
            if (filters.activityNodeId != null) add("activity_node_id" to filters.activityNodeId)
            if (filters.clubId.isNotBlank()) add("club_id" to filters.clubId.trim())
            if (filters.crewId.isNotBlank()) add("crew_id" to filters.crewId.trim())
            add("period" to filters.period)
            if (filters.openInvite) add("open_invite" to "true")
            cursor?.let { add("cursor" to it) }
            add("limit" to "30")
        }
        return transport.getJson("v1/events?${params.query()}")
    }

    suspend fun detail(eventId: String): EventDto = transport.getJson("v1/events/${eventId.enc()}")

    suspend fun create(body: EventCreateBody): EventDto =
        transport.postJson("v1/events", body, expected = 201)

    suspend fun createSeries(body: SeriesCreateBody): SeriesDto =
        transport.postJson("v1/events/series", body, expected = 201)

    suspend fun update(eventId: String, body: EventCreateBody): EventDto =
        transport.patchJson("v1/events/${eventId.enc()}", body)

    suspend fun cancel(eventId: String, scope: String, reason: String) {
        transport.post(
            "v1/events/${eventId.enc()}/cancel",
            transport.json.encodeToString(CancelBody(scope, reason.trim())),
            expected = 204,
        )
    }

    suspend fun series(seriesId: String): SeriesDto =
        transport.getJson("v1/events/series/${seriesId.enc()}")

    suspend fun updateSeries(seriesId: String, body: SeriesUpdateBody): SeriesDto =
        transport.patchJson("v1/events/series/${seriesId.enc()}", body)

    suspend fun cancelSeries(seriesId: String, reason: String) {
        transport.post(
            "v1/events/series/${seriesId.enc()}/cancel",
            transport.json.encodeToString(CancelBody("series", reason.trim())),
            expected = 204,
        )
    }

    suspend fun rsvp(eventId: String, state: String): RsvpResultDto =
        transport.postJson(
            "v1/events/${eventId.enc()}/rsvp",
            RsvpBody(state),
            expected = 201,
        )

    suspend fun withdraw(eventId: String) {
        transport.delete("v1/events/${eventId.enc()}/rsvp")
    }

    suspend fun joinWaitlist(eventId: String): RsvpResultDto =
        transport.postJson("v1/events/${eventId.enc()}/waitlist", expected = 201)

    suspend fun leaveWaitlist(eventId: String) {
        transport.delete("v1/events/${eventId.enc()}/waitlist")
    }

    suspend fun respondRequest(eventId: String, userId: String, accept: Boolean) {
        transport.post(
            "v1/events/${eventId.enc()}/rsvp/${userId.enc()}/${if (accept) "accept" else "reject"}",
            expected = 204,
        )
    }

    suspend fun participants(eventId: String): EventParticipantsPage =
        transport.getJson("v1/events/${eventId.enc()}/participants?limit=50")

    suspend fun requestConnection(userId: String) {
        transport.post(
            "v1/connections/requests",
            transport.json.encodeToString(ConnectionBody(userId)),
            expected = 201,
        )
    }

    suspend fun confirmAttendance(eventId: String): AttendanceDto =
        transport.postJson("v1/events/${eventId.enc()}/attendance/confirm", expected = 201)

    suspend fun attendance(eventId: String): AttendancePage =
        transport.getJson("v1/events/${eventId.enc()}/attendance")

    suspend fun recordAttendance(eventId: String, state: String, userId: String?): AttendanceDto =
        transport.postJson(
            "v1/events/${eventId.enc()}/attendance",
            AttendanceBody(state, userId),
            expected = 201,
        )

    suspend fun setVisibility(eventId: String, visible: Boolean) {
        transport.patch(
            "v1/events/${eventId.enc()}/visibility",
            transport.json.encodeToString(VisibilityBody(visible)),
            expected = 204,
        )
    }

    suspend fun recap(eventId: String, recap: String): EventDto =
        transport.postJson(
            "v1/events/${eventId.enc()}/recap",
            RecapBody(recap.trim()),
            expected = 201,
        )

    suspend fun albums(eventId: String): AlbumsPage =
        transport.getJson("v1/events/${eventId.enc()}/albums")

    suspend fun createAlbum(eventId: String, title: String, description: String?): AlbumDto =
        transport.postJson(
            "v1/events/${eventId.enc()}/albums",
            AlbumCreateBody(title.trim(), description?.trim()?.ifBlank { null }),
            expected = 201,
        )

    suspend fun uploadMedia(bytes: ByteArray, contentType: String, checksum: String): String {
        val ticket = transport.json.decodeFromString<MediaUploadTicket>(
            transport.postIdempotent(
                "v1/media/uploads",
                transport.json.encodeToString(
                    MediaUploadRequest(
                        contentType = contentType,
                        byteSize = bytes.size,
                        checksumSha256 = checksum,
                    ),
                ),
                expected = 201,
            ),
        )
        transport.upload(ticket.uploadUrl, bytes, contentType)
        transport.post("v1/media/${ticket.mediaId}/complete", expected = 202)
        return ticket.mediaId
    }

    suspend fun addAlbumItem(eventId: String, albumId: String, mediaId: String) {
        transport.post(
            "v1/events/${eventId.enc()}/albums/${albumId.enc()}/items",
            transport.json.encodeToString(AlbumItemBody(mediaId)),
            expected = 201,
        )
    }

    suspend fun feedback(eventId: String, rating: Int, body: String?) {
        transport.post(
            "v1/events/${eventId.enc()}/feedback",
            transport.json.encodeToString(FeedbackBody(rating, body?.trim()?.ifBlank { null })),
            expected = 201,
        )
    }

    suspend fun feedbackSummary(eventId: String): FeedbackSummaryDto =
        transport.getJson("v1/events/${eventId.enc()}/feedback")

    suspend fun changes(eventId: String): ChangesPage =
        transport.getJson("v1/events/${eventId.enc()}/changes")

    suspend fun report(eventId: String, reason: String, detail: String?) {
        transport.post(
            "v1/events/${eventId.enc()}/report",
            transport.json.encodeToString(ReportBody(reason, detail?.trim()?.ifBlank { null })),
            expected = 202,
        )
    }

    suspend fun invite(eventId: String, inviteeId: String) {
        transport.post(
            "v1/events/${eventId.enc()}/invitations",
            transport.json.encodeToString(InviteBody(inviteeId)),
            expected = 204,
        )
    }

    suspend fun respondInvitation(eventId: String, accept: Boolean) {
        transport.post(
            "v1/events/${eventId.enc()}/invitations/${if (accept) "accept" else "decline"}",
            expected = 204,
        )
    }

    suspend fun suggestions(eventId: String): EventsPage =
        transport.getJson("v1/events/${eventId.enc()}/suggestions")

    fun message(error: Throwable): String = when (error) {
        is ApiException -> error.problemDetail ?: when (error.status) {
            401, 403 -> "You do not have access to that event action."
            404 -> "That event is no longer available."
            409 -> "That action conflicts with the current event state."
            422 -> "Check the event values you entered."
            429 -> "Too many requests. Wait a moment and try again."
            0 -> "No connection. Check your network and try again."
            else -> "The request failed (${error.status})."
        }
        else -> error.message ?: "The request failed."
    }

    private fun encode(value: String): String = URLEncoder.encode(value, "UTF-8")

    private fun String.enc(): String = encode(this)

    private fun List<Pair<String, String>>.query(): String =
        joinToString("&") { (key, value) -> "$key=${encode(value)}" }
}
