package com.swolo.feature.events

import kotlin.test.Test
import kotlin.test.assertContains
import kotlin.test.assertFalse
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

class EventSerializationTest {
    private val json = Json { encodeDefaults = true }

    @Test
    fun `create body uses the declared snake case contract`() {
        val body = EventCreateBody(
            title = "Wednesday run",
            activityNodeId = "activity-id",
            venueId = "venue-id",
            startsAt = "2026-12-09T18:00:00Z",
            capacity = 12,
            waitlistEnabled = true,
            visibility = "public",
            joinPolicy = "request",
            clubId = "club-id",
            isOpenInvite = false,
        )
        val encoded = json.encodeToString(body)
        assertContains(encoded, "\"activity_node_id\":\"activity-id\"")
        assertContains(encoded, "\"venue_id\":\"venue-id\"")
        assertContains(encoded, "\"starts_at\":\"2026-12-09T18:00:00Z\"")
        assertContains(encoded, "\"waitlist_enabled\":true")
        assertContains(encoded, "\"join_policy\":\"request\"")
        assertContains(encoded, "\"club_id\":\"club-id\"")
        assertContains(encoded, "\"is_open_invite\":false")
        assertFalse(encoded.contains("activityNodeId"))
    }

    @Test
    fun `series update keeps optional fields nullable and snake case`() {
        val encoded = json.encodeToString(
            SeriesUpdateBody(
                title = "New title",
                capacity = 20,
                endsOn = "2027-01-31",
                notifyParticipants = true,
            ),
        )
        assertContains(encoded, "\"ends_on\":\"2027-01-31\"")
        assertContains(encoded, "\"notify_participants\":true")
        assertFalse(encoded.contains("endsOn"))
    }

    @Test
    fun `event response decodes waitlist and attendance separately`() {
        val decoded = Json { ignoreUnknownKeys = true }.decodeFromString<EventDto>(
            """
            {
              "id": "event-1",
              "title": "Gym session",
              "starts_at": "2026-12-09T18:00:00.000Z",
              "ends_at": "2026-12-09T19:30:00.000Z",
              "timezone": "Europe/London",
              "visibility": "public",
              "join_policy": "open",
              "status": "published",
              "going_count": 8,
              "waitlist_enabled": true,
              "waitlist_count": 2,
              "viewer_rsvp_state": null,
              "viewer_waitlist_position": 2,
              "viewer_attendance_state": "confirmed"
            }
            """.trimIndent(),
        )
        assert(decoded.viewerWaitlistPosition == 2)
        assert(decoded.viewerAttendanceState == "confirmed")
        assert(decoded.waitlistCount == 2)
    }
}
