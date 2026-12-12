package com.swolo.app.demo

import com.swolo.feature.checkins.ActiveStatusDto
import com.swolo.feature.checkins.ActiveStatusPage
import com.swolo.feature.checkins.CheckInDto
import com.swolo.feature.checkins.CheckInPage
import com.swolo.feature.checkins.VenueRefDto

/**
 * TEMPORARY sample check-ins for TEST MODE. Values live in memory for one app
 * run, except nothing here is persisted. No server is contacted.
 *
 * `/v1/venues` is not handled here: the venue handler owns it and its reply
 * already contains the `id` and `name` fields this screen reads.
 */
object DemoCheckIns {
    private val lock = Any()
    private var seeded = false
    private var sequence = 0
    private val history = mutableListOf<CheckInDto>()
    private var activeStatus: ActiveStatusDto? = null

    fun handle(call: DemoCall, state: DemoState): DemoReply? = synchronized(lock) {
        ensureSeeded()
        val s = call.segments()
        when {
            s == listOf("v1", "checkins", "me") && call.method == "GET" ->
                DemoReply(200, toJson(CheckInPage(history.toList())))

            s == listOf("v1", "checkins") && call.method == "POST" ->
                create(call)

            s.size == 3 && s[0] == "v1" && s[1] == "checkins" && call.method == "DELETE" ->
                remove(s[2])

            s.size == 4 && s[0] == "v1" && s[1] == "checkins" &&
                s[3] == "history" && call.method == "DELETE" ->
                remove(s[2])

            s == listOf("v1", "me", "active-status") && call.method == "GET" ->
                DemoReply(200, toJson(ActiveStatusPage(activeStatus)))

            s == listOf("v1", "me", "active-status") && call.method == "PUT" ->
                setStatus(call)

            s == listOf("v1", "me", "active-status") && call.method == "DELETE" -> {
                activeStatus = null
                DemoReply(204)
            }

            else -> null
        }
    }

    private fun ensureSeeded() {
        if (seeded) return
        seeded = true
        history += CheckInDto(
            id = DemoState.CHECKIN_ID,
            venue = VenueRefDto(DemoState.VENUE_ID, "Iron Yard Gym"),
            visibility = "followers",
            verification = "proximity",
            note = "Leg day.",
            active = true,
            createdAt = demoTime(-1),
            expiresAt = demoTime(1),
            proximityDistanceM = 38,
        )
        history += CheckInDto(
            id = nextId(),
            venue = VenueRefDto(DemoState.VENUE_TWO_ID, "Riverside Track"),
            visibility = "connections",
            verification = "self_reported",
            active = false,
            createdAt = demoTime(-26),
            expiresAt = demoTime(-24),
            endedAt = demoTime(-24),
            endedReason = "expired",
        )
    }

    private fun create(call: DemoCall): DemoReply {
        val venueId = call.bodyString("venue_id") ?: DemoState.VENUE_ID
        val visibility = call.bodyString("visibility") ?: "followers"
        val note = call.bodyString("note")
        history.replaceAll { existing ->
            if (existing.active) {
                existing.copy(active = false, endedAt = demoTime(0), endedReason = "superseded")
            } else {
                existing
            }
        }
        val created = CheckInDto(
            id = nextId(),
            venue = VenueRefDto(venueId, venueName(venueId)),
            visibility = visibility,
            verification = "self_reported",
            note = note,
            active = true,
            createdAt = demoTime(0),
            expiresAt = demoTime(2),
        )
        history.add(0, created)
        return DemoReply(201, toJson(created))
    }

    private fun remove(id: String): DemoReply {
        history.removeAll { it.id == id }
        return DemoReply(204)
    }

    private fun setStatus(call: DemoCall): DemoReply {
        val status = ActiveStatusDto(
            id = activeStatus?.id ?: nextId(),
            userId = DemoState.VIEWER_ID,
            kind = call.bodyString("kind") ?: "training_now",
            audience = call.bodyString("audience") ?: "followers",
            venueId = call.bodyString("venue_id"),
            note = call.bodyString("note"),
            expiresAt = demoTime(1),
        )
        activeStatus = status
        return DemoReply(200, toJson(ActiveStatusPage(status)))
    }

    private fun nextId(): String = "99999999-9999-4999-8999-%012d".format(++sequence)

    private fun venueName(id: String): String = when (id) {
        DemoState.VENUE_ID -> "Iron Yard Gym"
        DemoState.VENUE_TWO_ID -> "Riverside Track"
        else -> "Demo Sports Centre"
    }
}
