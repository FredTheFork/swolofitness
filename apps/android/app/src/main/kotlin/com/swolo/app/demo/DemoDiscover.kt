package com.swolo.app.demo

import com.swolo.feature.discover.AvailabilityBody
import com.swolo.feature.discover.AvailabilityPage
import com.swolo.feature.discover.AvailabilityWindowDto
import com.swolo.feature.discover.ConnectionDto
import com.swolo.feature.discover.ConnectionRequestDto
import com.swolo.feature.discover.ConnectionRequestPage
import com.swolo.feature.discover.ConnectionsPage
import com.swolo.feature.discover.DiscoveryActivity
import com.swolo.feature.discover.FollowRequestDto
import com.swolo.feature.discover.FollowRequestPage
import com.swolo.feature.discover.GroupRecommendationDto
import com.swolo.feature.discover.GroupsPage
import com.swolo.feature.discover.InvitationsPage
import com.swolo.feature.discover.LocationSettingDto
import com.swolo.feature.discover.PartnerInvitationDto
import com.swolo.feature.discover.PrivacyDto
import com.swolo.feature.discover.ProfileSummaryDto
import com.swolo.feature.discover.RecommendationDto
import com.swolo.feature.discover.RecommendationPage
import com.swolo.feature.discover.RoutineSignalDto
import com.swolo.feature.discover.RoutineStateDto
import com.swolo.feature.discover.SearchActivityDto
import com.swolo.feature.discover.SearchActivityPage
import com.swolo.feature.discover.SearchItemDto
import com.swolo.feature.discover.SearchPage
import com.swolo.feature.discover.SharedClubDto
import com.swolo.feature.discover.SharedContextDto
import com.swolo.feature.discover.SharedVenueDto
import kotlinx.serialization.decodeFromString

/**
 * TEMPORARY sample people, matching, search and privacy data for TEST MODE.
 *
 * The replies use the real `feature:discover` DTOs. Mutations update the
 * in-memory lists so the screen shows the result of the action. No request
 * leaves the device.
 */
object DemoDiscover {
    private const val PERSON_TWO_ID = "bbbbbbbb-bbbb-4bbb-8bbb-cccccccccccc"
    private const val PERSON_THREE_ID = "bbbbbbbb-bbbb-4bbb-8bbb-dddddddddddd"
    private const val INVITATION_IN_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"
    private const val INVITATION_OUT_ID = "eeeeeeee-eeee-4eee-8eee-ffffffffffff"
    private const val REQUEST_ID = "abababab-abab-4bab-8bab-abababababab"
    private const val FOLLOW_REQUEST_ID = "acacacac-acac-4cac-8cac-acacacacacac"

    private val following = mutableSetOf<String>()
    private val pendingFollows = mutableSetOf<String>()
    private val muted = mutableSetOf<String>()
    private val blocked = mutableSetOf<String>()
    private var invitationSeq = 0

    private var availability = mutableListOf(
        AvailabilityWindowDto(
            weekday = "monday",
            startLocalTime = "18:00",
            endLocalTime = "20:00",
            timezone = "Europe/London",
        ),
        AvailabilityWindowDto(
            weekday = "saturday",
            startLocalTime = "09:00",
            endLocalTime = "11:00",
            timezone = "Europe/London",
        ),
    )
    private var routine = RoutineStateDto(
        enabled = true,
        matchingEnabled = false,
        visibility = "connections",
        sampleThreshold = 5,
        data = listOf(
            RoutineSignalDto(
                id = "routine-1",
                kind = "usual_training_time",
                value = "18:30",
                confidence = 0.72,
                sampleSize = 8,
                computedAt = demoTime(-24),
            ),
            RoutineSignalDto(
                id = "routine-2",
                kind = "usual_venue",
                value = "The Iron Yard",
                confidence = 0.64,
                sampleSize = 6,
                computedAt = demoTime(-24),
            ),
        ),
    )
    private var location = LocationSettingDto(
        city = "London",
        region = "England",
        countryCode = "GB",
        source = "manual",
        hasCoordinates = false,
        updatedAt = demoTime(-72),
    )
    private var privacy = PrivacyDto()
    private val invitations = mutableListOf(
        PartnerInvitationDto(
            id = INVITATION_IN_ID,
            direction = "incoming",
            profile = personTwo(),
            activity = DiscoveryActivity(DemoState.ACTIVITY_ID, "Strength training"),
            venue = DiscoveryActivity(DemoState.VENUE_ID, "The Iron Yard"),
            startsAt = demoTime(30),
            level = "intermediate",
            note = "Two of us are lifting at 18:00. Want a third?",
            status = "pending",
            createdAt = demoTime(-4),
        ),
        PartnerInvitationDto(
            id = INVITATION_OUT_ID,
            direction = "outgoing",
            profile = personThree(),
            activity = DiscoveryActivity(DemoState.ACTIVITY_TWO_ID, "Running"),
            venue = DiscoveryActivity(DemoState.VENUE_TWO_ID, "Riverside Track"),
            startsAt = demoTime(50),
            level = "any",
            note = "Easy 5 km at a chatty pace.",
            status = "pending",
            createdAt = demoTime(-2),
        ),
    )

    fun handle(call: DemoCall, state: DemoState): DemoReply? {
        val segments = call.segments()
        if (segments.firstOrNull() != "v1") return null
        val get = call.method == "GET"
        return when {
            call.path == "/v1/recommendations/people" && get -> DemoReply(200, toJson(peoplePage()))
            segments.size == 4 && segments[1] == "recommendations" &&
                segments[3] == "feedback" && call.method == "POST" -> DemoReply(204)
            call.path == "/v1/recommendations/groups" && call.method == "POST" ->
                DemoReply(200, toJson(groupsPage()))
            call.path == "/v1/search" && get -> DemoReply(200, toJson(searchPage(call)))
            call.path == "/v1/search/activities" && get -> DemoReply(200, toJson(searchActivities()))
            call.path == "/v1/partner-search" && get ->
                DemoReply(200, toJson(peoplePage()))
            call.path == "/v1/partner-invitations" && get ->
                DemoReply(200, toJson(invitationPage(call.param("direction").orEmpty())))
            call.path == "/v1/partner-invitations" && call.method == "POST" -> createInvitation(call, state)
            segments.size == 4 && segments[1] == "partner-invitations" &&
                call.method == "POST" -> respondInvitation(segments[2], segments[3])
            segments.size == 3 && segments[1] == "partner-invitations" &&
                call.method == "DELETE" -> DemoReply(204)
            segments.size == 4 && segments[1] == "users" && segments[3] == "follow" ->
                followCall(call, segments[2])
            call.path == "/v1/connections" && get -> DemoReply(200, toJson(connectionsPage()))
            call.path == "/v1/connections/requests" && get ->
                DemoReply(200, toJson(connectionRequests()))
            call.path == "/v1/connections/requests" && call.method == "POST" ->
                DemoReply(201, """{"id":"connection-request-1","status":"pending"}""")
            segments.size == 5 && segments[1] == "connections" &&
                segments[2] == "requests" && call.method == "POST" -> DemoReply(204)
            segments.size == 4 && segments[1] == "connections" &&
                segments[3] == "shared" && get -> DemoReply(200, toJson(sharedContext()))
            segments.size == 3 && segments[1] == "connections" && call.method == "DELETE" ->
                DemoReply(204)
            call.path == "/v1/me/follow-requests" && get ->
                DemoReply(200, toJson(followRequests()))
            segments.size == 4 && segments[1] == "follow-requests" &&
                call.method == "POST" -> DemoReply(204)
            segments.size == 3 && (segments[1] == "blocks" || segments[1] == "mutes") &&
                call.method == "POST" -> {
                if (segments[1] == "blocks") blocked.add(segments[2]) else muted.add(segments[2])
                DemoReply(204)
            }
            call.path == "/v1/me/availability" && get ->
                DemoReply(200, toJson(AvailabilityPage(data = availability)))
            call.path == "/v1/me/availability" && call.method == "PUT" -> saveAvailability(call)
            call.path == "/v1/me/routine" && get -> DemoReply(200, toJson(routine))
            call.path == "/v1/me/routine" && call.method == "PATCH" -> patchRoutine(call)
            call.path == "/v1/me/routine" && call.method == "DELETE" -> {
                routine = routine.copy(data = emptyList())
                DemoReply(204)
            }
            segments.size == 5 && segments[1] == "me" && segments[2] == "routine" &&
                segments[3] == "signals" && call.method == "DELETE" -> {
                routine = routine.copy(data = routine.data.filterNot { it.id == segments[4] })
                DemoReply(204)
            }
            call.path == "/v1/me/location" && get -> DemoReply(200, toJson(location))
            call.path == "/v1/me/location" && call.method == "PUT" -> saveLocation(call)
            call.path == "/v1/me/location" && call.method == "DELETE" -> {
                location = LocationSettingDto()
                DemoReply(204)
            }
            call.path == "/v1/me/privacy" && get -> DemoReply(200, toJson(privacy))
            call.path == "/v1/me/privacy" && call.method == "PUT" -> {
                runCatching {
                    DemoJsonFormat.decodeFromString<PrivacyDto>(call.body.orEmpty())
                }.getOrNull()?.let { privacy = it }
                DemoReply(200, toJson(privacy))
            }
            else -> null
        }
    }

    // ------------------------------------------------------------------ people

    private fun viewerProfile(state: DemoState) = ProfileSummaryDto(
        userId = DemoState.VIEWER_ID,
        username = state.username,
        displayName = state.displayName,
    )

    private fun personTwo() = ProfileSummaryDto(
        userId = PERSON_TWO_ID,
        username = "jordan_k",
        displayName = "Jordan King",
    )

    private fun personThree() = ProfileSummaryDto(
        userId = PERSON_THREE_ID,
        username = "priya_r",
        displayName = "Priya Raman",
    )

    private fun peoplePage(): RecommendationPage {
        val people = listOf(
            RecommendationDto(
                id = "recommendation-maya",
                profile = ProfileSummaryDto(
                    userId = DemoState.MEMBER_ID,
                    username = "maya_c",
                    displayName = "Maya Chen",
                ),
                score = 0.86,
                reasons = listOf("Both train strength", "Near The Iron Yard"),
                factors = mapOf("activity" to 0.9, "proximity" to 0.7),
                viewerFollowing = DemoState.MEMBER_ID in following,
                viewerFollowPending = DemoState.MEMBER_ID in pendingFollows,
            ),
            RecommendationDto(
                id = "recommendation-jordan",
                profile = personTwo(),
                score = 0.78,
                reasons = listOf("Weekday evenings", "Same gym"),
                factors = mapOf("availability" to 0.8, "venue" to 0.9),
                viewerFollowing = PERSON_TWO_ID in following,
                viewerFollowPending = PERSON_TWO_ID in pendingFollows,
            ),
            RecommendationDto(
                id = "recommendation-priya",
                profile = personThree(),
                score = 0.71,
                reasons = listOf("Both run", "Riverside Track"),
                factors = mapOf("activity" to 0.8),
                viewerFollowing = PERSON_THREE_ID in following,
                viewerFollowPending = PERSON_THREE_ID in pendingFollows,
            ),
        ).filterNot { it.profile.userId in muted || it.profile.userId in blocked }
        return RecommendationPage(
            data = people,
            viewerVisible = privacy.discoverable && !privacy.matchingOptOut,
        )
    }

    private fun groupsPage(): GroupsPage {
        val members = listOf(
            ProfileSummaryDto(DemoState.MEMBER_ID, "maya_c", "Maya Chen"),
            personTwo(),
        ).filterNot { it.userId in muted || it.userId in blocked }
        return GroupsPage(
            data = listOf(
                GroupRecommendationDto(
                    score = 0.8,
                    reasons = listOf("Both available Saturday morning"),
                    members = members,
                    activity = DiscoveryActivity(DemoState.ACTIVITY_ID, "Strength training"),
                ),
            ),
        )
    }

    private fun searchPage(call: DemoCall): SearchPage {
        val query = call.param("q").orEmpty()
        if (query.isBlank()) return SearchPage()
        val items = when (call.param("types")) {
            "people" -> listOf(searchPerson())
            "venues" -> listOf(searchVenue())
            "events" -> listOf(searchEvent())
            else -> listOf(searchPerson(), searchVenue(), searchEvent())
        }
        return SearchPage(data = items)
    }

    private fun searchPerson() = SearchItemDto(
        type = "member",
        id = DemoState.MEMBER_ID,
        title = "Maya Chen",
        subtitle = "@maya_c · London",
        deepLink = "swolo://member/maya_c",
        city = "London",
        countryCode = "GB",
        profile = ProfileSummaryDto(DemoState.MEMBER_ID, "maya_c", "Maya Chen"),
    )

    private fun searchVenue() = SearchItemDto(
        type = "venue",
        id = DemoState.VENUE_ID,
        title = "The Iron Yard",
        subtitle = "Gym · London",
        deepLink = "swolo://venue/${DemoState.VENUE_ID}",
        city = "London",
        countryCode = "GB",
        distanceKm = 1.2,
    )

    private fun searchEvent() = SearchItemDto(
        type = "event",
        id = DemoState.EVENT_ID,
        title = "Saturday strength session",
        subtitle = "The Iron Yard · Sat 10:00",
        deepLink = "swolo://event/${DemoState.EVENT_ID}",
        startsAt = demoTime(26),
    )

    private fun searchActivities() = SearchActivityPage(
        data = listOf(
            SearchActivityDto(
                id = DemoState.ACTIVITY_ID,
                slug = "strength-training",
                name = "Strength training",
                nodeType = "subcategory",
            ),
            SearchActivityDto(
                id = DemoState.ACTIVITY_TWO_ID,
                slug = "running",
                name = "Running",
                nodeType = "subcategory",
            ),
        ),
    )

    // ------------------------------------------------------------- invitations

    private fun invitationPage(direction: String): InvitationsPage =
        InvitationsPage(data = invitations.filter { it.direction == direction })

    private fun createInvitation(call: DemoCall, state: DemoState): DemoReply {
        val recipientId = call.bodyString("recipient_id").orEmpty()
        val profile = listOf(personTwo(), personThree(), viewerProfile(state))
            .firstOrNull { it.userId == recipientId }
            ?: personTwo()
        val created = PartnerInvitationDto(
            id = "invitation-${++invitationSeq}",
            direction = "outgoing",
            profile = profile,
            activity = DiscoveryActivity(
                call.bodyString("activity_node_id") ?: DemoState.ACTIVITY_ID,
                "Strength training",
            ),
            venue = null,
            startsAt = call.bodyString("starts_at") ?: demoTime(24),
            level = call.bodyString("level") ?: "any",
            note = call.bodyString("note"),
            status = "pending",
            createdAt = demoTime(0),
        )
        invitations.add(0, created)
        return DemoReply(201, toJson(created))
    }

    private fun respondInvitation(id: String, action: String): DemoReply {
        val index = invitations.indexOfFirst { it.id == id }
        if (index >= 0) {
            val status = if (action == "accept") "accepted" else "declined"
            invitations[index] = invitations[index].copy(status = status)
        }
        return DemoReply(204)
    }

    // ------------------------------------------------------------- connections

    private fun connectionsPage() = ConnectionsPage(
        data = listOf(
            ConnectionDto(
                profile = ProfileSummaryDto(DemoState.MEMBER_ID, "maya_c", "Maya Chen"),
                connectedAt = demoTime(-500),
            ),
            ConnectionDto(profile = personTwo(), connectedAt = demoTime(-240)),
        ).filterNot { entry -> entry.profile?.userId?.let { it in blocked } == true },
    )

    private fun connectionRequests() = ConnectionRequestPage(
        data = listOf(
            ConnectionRequestDto(
                id = REQUEST_ID,
                direction = "incoming",
                profile = personThree(),
                status = "pending",
                message = "We met at the track. Want to connect?",
                createdAt = demoTime(-8),
            ),
        ),
    )

    private fun followRequests() = FollowRequestPage(
        data = listOf(
            FollowRequestDto(
                id = FOLLOW_REQUEST_ID,
                requester = personTwo(),
                createdAt = demoTime(-20),
            ),
        ),
    )

    private fun sharedContext() = SharedContextDto(
        mutualConnectionCount = 2,
        mutualConnections = listOf(
            ProfileSummaryDto(DemoState.MEMBER_ID, "maya_c", "Maya Chen"),
            personTwo(),
        ),
        sharedClubs = listOf(SharedClubDto(name = "Early Iron")),
        sharedVenues = listOf(SharedVenueDto(name = "The Iron Yard", city = "London")),
    )

    private fun followCall(call: DemoCall, userId: String): DemoReply {
        if (call.method == "POST") following.add(userId) else following.remove(userId)
        return DemoReply(204)
    }

    // -------------------------------------------------------- availability etc.

    private fun saveAvailability(call: DemoCall): DemoReply {
        val body = runCatching {
            DemoJsonFormat.decodeFromString<AvailabilityBody>(call.body.orEmpty())
        }.getOrNull()
        if (body != null) availability = body.data.toMutableList()
        return DemoReply(200, toJson(AvailabilityPage(data = availability)))
    }

    private fun patchRoutine(call: DemoCall): DemoReply {
        call.bodyString("enabled")?.toBooleanStrictOrNull()?.let {
            routine = routine.copy(enabled = it)
        }
        call.bodyString("matching_enabled")?.toBooleanStrictOrNull()?.let {
            routine = routine.copy(matchingEnabled = it)
        }
        call.bodyString("visibility")?.let { routine = routine.copy(visibility = it) }
        return DemoReply(200, toJson(routine))
    }

    private fun saveLocation(call: DemoCall): DemoReply {
        val city = call.bodyString("city").orEmpty()
        location = LocationSettingDto(
            city = city,
            region = call.bodyString("region"),
            countryCode = call.bodyString("country_code") ?: "GB",
            source = "manual",
            hasCoordinates = false,
            updatedAt = demoTime(0),
        )
        return DemoReply(200, toJson(location))
    }
}
