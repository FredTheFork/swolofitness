package com.swolo.app.demo

import com.swolo.feature.events.AlbumCreateBody
import com.swolo.feature.events.AlbumDto
import com.swolo.feature.events.AlbumsPage
import com.swolo.feature.events.AttendanceDto
import com.swolo.feature.events.AttendancePage
import com.swolo.feature.events.AttendanceRowDto
import com.swolo.feature.events.AttendanceSummaryDto
import com.swolo.feature.events.ChangeDto
import com.swolo.feature.events.ChangesPage
import com.swolo.feature.events.EventActivityDto
import com.swolo.feature.events.EventClubDto
import com.swolo.feature.events.EventCreateBody
import com.swolo.feature.events.EventDto
import com.swolo.feature.events.EventPageDto
import com.swolo.feature.events.EventParticipantDto
import com.swolo.feature.events.EventParticipantsPage
import com.swolo.feature.events.EventPriceDto
import com.swolo.feature.events.EventProfileDto
import com.swolo.feature.events.EventVenueDto
import com.swolo.feature.events.EventsPage
import com.swolo.feature.events.FeedbackRowDto
import com.swolo.feature.events.FeedbackSummaryDto
import com.swolo.feature.events.RsvpResultDto
import com.swolo.feature.events.SeriesDto
import com.swolo.feature.events.SeriesCreateBody
import kotlinx.serialization.decodeFromString

/**
 * TEMPORARY sample data for TEST MODE. Events are held in memory for the test
 * session. No request reaches a server.
 */
object DemoEvents {
    private const val EVENT_TWO = "55555555-5555-4555-8555-666666666666"
    private const val EVENT_PAST = "55555555-5555-4555-8555-777777777777"
    private const val SERIES_ID = "eeeeeeee-eeee-4eee-8eee-999999999999"
    private const val ORGANISER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-111111111111"
    private const val TOM_ID = "bbbbbbbb-bbbb-4bbb-8bbb-222222222222"
    private const val PRIYA_ID = "bbbbbbbb-bbbb-4bbb-8bbb-333333333333"
    private const val TIMEZONE = "Europe/London"

    private val rsvpState = mutableMapOf(DemoState.EVENT_ID to "going")
    private val cancelled = mutableSetOf<String>()
    private val created = mutableListOf<EventDto>()
    private var sequence = 200L

    fun handle(call: DemoCall, state: DemoState): DemoReply? {
        val s = call.segments()
        if (s.getOrNull(0) != "v1" || s.getOrNull(1) != "events") return null
        if (s.size == 2) {
            return if (call.method == "GET") {
                val period = call.param("period") ?: "upcoming"
                val query = (call.param("q") ?: "").trim().lowercase()
                val source = if (period == "past") pastEvents(state) else upcomingEvents(state)
                val filtered = source.filter {
                    query.isBlank() || it.title.lowercase().contains(query) ||
                        it.description.orEmpty().lowercase().contains(query)
                }
                DemoReply(200, toJson(EventsPage(data = filtered, page = EventPageDto(limit = 30))))
            } else {
                val body = call.decode<EventCreateBody>()
                    ?: return demoProblem(422, "invalid_request", "Give the event a title and a time.")
                val event = fromBody(body, state)
                created.add(event)
                DemoReply(201, toJson(event))
            }
        }
        if (s.getOrNull(2) == "series") return series(call, state, s)
        val eventId = s[2]
        val event = findEvent(state, eventId)
            ?: return demoProblem(404, "not_found", "That event is not here.")
        if (s.size == 3) {
            return when (call.method) {
                "GET" -> DemoReply(200, toJson(event))
                "PATCH" -> DemoReply(200, toJson(event))
                else -> null
            }
        }
        return when (s[3]) {
            "cancel" -> {
                cancelled += eventId
                DemoReply(204)
            }
            "rsvp" -> rsvp(call, event, s)
            "waitlist" -> waitlist(call, event)
            "participants" -> DemoReply(
                200,
                toJson(
                    EventParticipantsPage(
                        data = participants(state).map {
                            EventParticipantDto(user = it, visibleToOthers = true, attendanceState = "going")
                        },
                    ),
                ),
            )
            "attendance" -> attendance(call, event, state)
            "visibility" -> DemoReply(204)
            "recap" -> {
                val text = call.bodyString("recap").orEmpty()
                DemoReply(201, toJson(event.copy(recap = text.ifBlank { "Great session. Thanks all." })))
            }
            "albums" -> albums(call, event)
            "feedback" -> feedback(call, event)
            "changes" -> DemoReply(
                200,
                toJson(
                    ChangesPage(
                        data = listOf(
                            ChangeDto(
                                id = "ch-1",
                                changedBy = "Maya Chen",
                                reason = "Start time moved 15 minutes later",
                                createdAt = demoTime(-40),
                            ),
                        ),
                    ),
                ),
            )
            "report" -> DemoReply(202)
            "invitations" -> DemoReply(204)
            "suggestions" -> DemoReply(
                200,
                toJson(EventsPage(data = upcomingEvents(state).filterNot { it.id == event.id }.take(1))),
            )
            else -> null
        }
    }

    // ---------------------------------------------------------------- Actions

    private fun rsvp(call: DemoCall, event: EventDto, s: List<String>): DemoReply? {
        if (s.size >= 6) return DemoReply(204) // organiser accepts or rejects one request
        if (call.method == "DELETE") {
            rsvpState.remove(event.id)
            return DemoReply(204)
        }
        val requested = call.bodyString("state") ?: "going"
        val capacity = event.capacity
        val full = capacity != null && event.goingCount >= capacity
        val applied = if (full && requested == "going") "waitlisted" else requested
        rsvpState[event.id] = applied
        return DemoReply(
            201,
            toJson(
                RsvpResultDto(
                    state = applied,
                    goingCount = event.goingCount + if (applied == "going") 1 else 0,
                    waitlistPosition = if (applied == "waitlisted") 2 else null,
                ),
            ),
        )
    }

    private fun waitlist(call: DemoCall, event: EventDto): DemoReply {
        if (call.method == "DELETE") {
            rsvpState.remove(event.id)
            return DemoReply(204)
        }
        rsvpState[event.id] = "waitlisted"
        return DemoReply(201, toJson(RsvpResultDto(state = "waitlisted", goingCount = event.goingCount, position = 2)))
    }

    private fun attendance(call: DemoCall, event: EventDto, state: DemoState): DemoReply {
        if (call.method == "GET") {
            return DemoReply(
                200,
                toJson(
                    AttendancePage(
                        data = participants(state).map {
                            AttendanceRowDto(user = it, state = "confirmed", recordedAt = demoTime(-1))
                        },
                        summary = AttendanceSummaryDto(going = 8, confirmed = 3, checkedIn = 2, noShow = 0),
                    ),
                ),
            )
        }
        val target = call.bodyString("user_id") ?: DemoState.VIEWER_ID
        val recorded = call.bodyString("state") ?: "confirmed"
        return DemoReply(
            201,
            toJson(AttendanceDto(eventId = event.id, userId = target, state = recorded, recordedAt = demoTime(0))),
        )
    }

    private fun albums(call: DemoCall, event: EventDto): DemoReply {
        if (call.method == "GET" || call.method == "POST") {
            val createdAlbum = if (call.method == "POST") call.decode<AlbumCreateBody>() else null
            val album = AlbumDto(
                id = if (createdAlbum == null) "album-demo" else "album-" + (++sequence),
                title = createdAlbum?.title?.takeIf { it.isNotBlank() } ?: "Race day",
                description = createdAlbum?.description ?: "Photos from the session.",
                createdBy = DemoState.VIEWER_ID,
                createdAt = demoTime(-10),
            )
            return if (call.method == "POST") {
                DemoReply(201, toJson(album))
            } else {
                DemoReply(200, toJson(AlbumsPage(data = listOf(album))))
            }
        }
        return DemoReply(201)
    }

    private fun feedback(call: DemoCall, event: EventDto): DemoReply {
        if (call.method == "GET") {
            return DemoReply(
                200,
                toJson(
                    FeedbackSummaryDto(
                        eventId = event.id,
                        average = 4.5,
                        count = 2,
                        data = listOf(
                            FeedbackRowDto(rating = 5, body = "Well organised and friendly.", createdAt = demoTime(-6)),
                            FeedbackRowDto(rating = 4, body = "Good route. A bit fast for me.", createdAt = demoTime(-5)),
                        ),
                    ),
                ),
            )
        }
        return DemoReply(201)
    }

    // ----------------------------------------------------------------- Series

    private fun series(call: DemoCall, state: DemoState, s: List<String>): DemoReply? {
        if (s.size == 3) {
            val body = call.decode<SeriesCreateBody>()
                ?: return demoProblem(422, "invalid_request", "The series needs a start date.")
            val event = fromBody(body.event, state)
            return DemoReply(
                201,
                toJson(SeriesDto(id = SERIES_ID, title = event.title, rrule = body.rrule, timezone = body.timezone, startsOn = body.startsOn, instances = listOf(event))),
            )
        }
        val seriesId = s[3]
        val series = SeriesDto(
            id = seriesId,
            title = "Riverside 10K Social",
            rrule = "FREQ=WEEKLY;BYDAY=SA",
            timezone = TIMEZONE,
            startsOn = "2026-12-12",
            endsOn = "2027-02-27",
            instances = listOf(seriesInstance(state)),
        )
        if (s.getOrNull(4) == "cancel" && call.method == "POST") return DemoReply(204)
        return when (call.method) {
            "GET" -> DemoReply(200, toJson(series))
            "PATCH" -> DemoReply(200, toJson(series))
            else -> null
        }
    }

    // ------------------------------------------------------------------- Data

    private fun organizer() = EventProfileDto(ORGANISER_ID, "maya_chen", "Maya Chen", null, false)

    private fun participantOne() = EventProfileDto(TOM_ID, "tom_okafor", "Tom Okafor")

    private fun participantTwo() = EventProfileDto(PRIYA_ID, "priya_shah", "Priya Shah")

    private fun participants(state: DemoState) = listOf(
        organizer(),
        participantOne(),
        participantTwo(),
        EventProfileDto(DemoState.VIEWER_ID, state.username, state.displayName),
    )

    private fun venue() = EventVenueDto(
        id = DemoState.VENUE_ID,
        name = "Riverside Athletics Track",
        slug = "riverside-athletics-track",
        venueType = "running_track",
        city = "London",
        region = "England",
        countryCode = "GB",
        timezone = TIMEZONE,
        latitude = 51.5007,
        longitude = -0.1246,
    )

    private fun eventOne(state: DemoState): EventDto = base(
        id = DemoState.EVENT_ID,
        title = "Thursday Track Intervals",
        description = "Warm up, 6 x 800 m at your own pace, cool down. Open to all clubs.",
        starts = demoTime(26),
        duration = 75,
        capacity = 20,
        going = 8,
        state = state,
    ).copy(
        isOpenInvite = true,
        level = "all_levels",
        intensity = "moderate",
        beginnerFriendly = true,
        welcomeMessage = "Bring water and a head torch.",
        club = EventClubDto(DemoState.CLUB_ID, "Riverside Runners", "riverside-runners", "public"),
        clubId = DemoState.CLUB_ID,
        organiser = organizer(),
    )

    private fun eventTwo(state: DemoState): EventDto = base(
        id = EVENT_TWO,
        title = "Saturday Strength Circuit",
        description = "Coach-led circuit in the yard. Arrive ten minutes early for a warm-up.",
        starts = demoTime(50),
        duration = 60,
        capacity = 8,
        going = 8,
        state = state,
    ).copy(
        level = "intermediate",
        intensity = "high",
        venue = EventVenueDto(
            id = DemoState.VENUE_TWO_ID,
            name = "Iron Yard",
            slug = "iron-yard",
            venueType = "independent_gym",
            city = "London",
            countryCode = "GB",
            timezone = TIMEZONE,
        ),
        club = EventClubDto(DemoState.CLUB_ID + "-2", "Iron Yard Barbell", "iron-yard-barbell", "request"),
        clubId = DemoState.CLUB_ID + "-2",
        organiser = EventProfileDto(TOM_ID, "tom_okafor", "Tom Okafor"),
        equipment = "Trainers, towel",
        isPaid = true,
        price = EventPriceDto(1200, "GBP"),
    )

    private fun seriesInstance(state: DemoState): EventDto = base(
        id = EVENT_PAST,
        title = "Riverside 10K Social",
        description = "A social 10 km along the towpath, then coffee.",
        starts = demoTime(74),
        duration = 75,
        capacity = 30,
        going = 17,
        state = state,
    ).copy(
        seriesId = SERIES_ID,
        club = EventClubDto(DemoState.CLUB_ID, "Riverside Runners", "riverside-runners", "public"),
        clubId = DemoState.CLUB_ID,
        venue = venue(),
        organiser = organizer(),
        beginnerFriendly = true,
        allAbilitiesWelcome = true,
    )

    private fun base(
        id: String,
        title: String,
        description: String,
        starts: String,
        duration: Int,
        capacity: Int?,
        going: Int,
        state: DemoState,
    ) = EventDto(
        id = id,
        title = title,
        description = description,
        activityNodeId = DemoState.ACTIVITY_ID,
        activity = EventActivityDto(DemoState.ACTIVITY_ID, "Running", "running"),
        organiser = organizer(),
        venue = venue(),
        timezone = TIMEZONE,
        startsAt = starts,
        endsAt = starts,
        localStartTime = "18:45",
        durationMinutes = duration,
        capacity = capacity,
        waitlistEnabled = true,
        goingCount = going + if (rsvpState[id] == "going") 1 else 0,
        waitlistCount = if (rsvpState[id] == "waitlisted") 1 else 0,
        visibility = "public",
        joinPolicy = "open",
        viewerRsvpState = rsvpState[id],
        cancelledAt = if (id in cancelled) demoTime(0) else null,
        cancelledReason = if (id in cancelled) "Venue closed" else null,
        status = if (id in cancelled) "cancelled" else "published",
        createdAt = demoTime(-200),
        updatedAt = demoTime(-3),
        allowMaybe = true,
        attendanceConfirmationRequired = false,
    )

    private fun upcomingEvents(state: DemoState) = listOf(eventOne(state), eventTwo(state), seriesInstance(state))

    private fun pastEvents(state: DemoState) = listOf(
        base(
            id = "55555555-5555-4555-8555-888888888888",
            title = "Tuesday Easy Run",
            description = "A relaxed 8 km with the club.",
            starts = demoTime(-168),
            duration = 60,
            capacity = null,
            going = 11,
            state = state,
        ).copy(club = EventClubDto(DemoState.CLUB_ID, "Riverside Runners", "riverside-runners", "public"), clubId = DemoState.CLUB_ID),
    )

    private fun findEvent(state: DemoState, id: String): EventDto? =
        (upcomingEvents(state) + pastEvents(state) + created).firstOrNull { it.id == id }

    private fun fromBody(body: EventCreateBody, state: DemoState): EventDto {
        val id = "55555555-5555-4555-8555-" + (++sequence).toString().padStart(12, '0')
        rsvpState[id] = "going"
        return EventDto(
            id = id,
            title = body.title,
            description = body.description,
            activityNodeId = body.activityNodeId,
            activity = EventActivityDto(body.activityNodeId, "Running", "running"),
            organiser = EventProfileDto(DemoState.VIEWER_ID, state.username, state.displayName),
            venue = venue(),
            clubId = body.clubId,
            startsAt = body.startsAt,
            endsAt = body.startsAt,
            timezone = body.timezone,
            durationMinutes = body.durationMinutes,
            capacity = body.capacity,
            waitlistEnabled = body.waitlistEnabled,
            goingCount = 1,
            visibility = body.visibility,
            joinPolicy = body.joinPolicy,
            isOpenInvite = body.isOpenInvite,
            level = body.level,
            intensity = body.intensity,
            equipment = body.equipment,
            beginnerFriendly = body.beginnerFriendly,
            allAbilitiesWelcome = body.allAbilitiesWelcome,
            welcomeMessage = body.welcomeMessage,
            viewerRsvpState = "going",
            createdAt = demoTime(0),
        )
    }
}

private inline fun <reified T> DemoCall.decode(): T? =
    body?.let { runCatching { DemoJsonFormat.decodeFromString<T>(it) }.getOrNull() }
