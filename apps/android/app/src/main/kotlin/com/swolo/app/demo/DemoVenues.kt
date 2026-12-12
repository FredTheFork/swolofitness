package com.swolo.app.demo

import com.swolo.feature.venues.ActivityNodeDto
import com.swolo.feature.venues.FavouritesPage
import com.swolo.feature.venues.ProfileSummaryDto
import com.swolo.feature.venues.VenueAnnouncement
import com.swolo.feature.venues.VenueCheckin
import com.swolo.feature.venues.VenueClub
import com.swolo.feature.venues.VenueCommunity
import com.swolo.feature.venues.VenueDetail
import com.swolo.feature.venues.VenueEvent
import com.swolo.feature.venues.VenueMapMarker
import com.swolo.feature.venues.VenuePost
import com.swolo.feature.venues.VenueSummary
import com.swolo.feature.venues.VenueTrainer
import com.swolo.feature.venues.VenuesPage
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.decodeFromString

/**
 * TEMPORARY sample venues and saved venues for TEST MODE.
 *
 * The replies use the real `feature:venues` DTOs, so the screens decode the
 * same shapes as the live API. No request leaves the device.
 */
object DemoVenues {
    private val favourites = linkedSetOf(DemoState.VENUE_ID)
    private var sharing = false
    private var announcementSeq = 0
    private val published = mutableListOf<VenueAnnouncement>()

    private val strength = ActivityNodeDto(
        id = DemoState.ACTIVITY_ID,
        name = "Strength training",
        nodeType = "subcategory",
        slug = "strength-training",
    )
    private val running = ActivityNodeDto(
        id = DemoState.ACTIVITY_TWO_ID,
        name = "Running",
        nodeType = "subcategory",
        slug = "running",
    )
    private val climbing = ActivityNodeDto(
        id = "cccccccc-cccc-4ccc-8ccc-eeeeeeeeeeee",
        name = "Climbing",
        nodeType = "subcategory",
        slug = "climbing",
    )

    private const val VENUE_THREE_ID = "22222222-2222-4222-8222-444444444444"

    fun handle(call: DemoCall, state: DemoState): DemoReply? {
        val segments = call.segments()
        if (segments.firstOrNull() != "v1") return null
        return when {
            call.path == "/v1/me/favourite-venues" -> favouritesCall(call)
            call.path == "/v1/venues" && call.method == "GET" -> venueSearch(call)
            segments.size == 3 && segments[1] == "venues" && call.method == "GET" ->
                detail(segments[2])
            segments.size == 4 && segments[1] == "venues" && call.method == "POST" -> when (segments[3]) {
                "announcements" -> announce(call)
                "claim" -> DemoReply(202, """{"status":"submitted"}""")
                "report" -> DemoReply(201, """{"status":"received"}""")
                else -> null
            }
            else -> null
        }
    }

    private fun venueSearch(call: DemoCall): DemoReply {
        val query = call.param("q").orEmpty().trim()
        val type = call.param("venue_type")
        val venues = venues()
            .filter { query.isBlank() || it.name.contains(query, ignoreCase = true) ||
                it.city.contains(query, ignoreCase = true) }
            .filter { type == null || it.venueType == type }
        val markers = listOf(
            VenueMapMarker(
                kind = "event",
                id = DemoState.EVENT_ID,
                name = "Saturday strength session",
                latitude = 51.5074,
                longitude = -0.1278,
                venueId = DemoState.VENUE_ID,
                venueName = "The Iron Yard",
                startsAt = demoTime(26),
            ),
        )
        return DemoReply(200, toJson(VenuesPage(data = venues, markers = markers)))
    }

    private fun detail(id: String): DemoReply {
        val venue = venues().firstOrNull { it.id == id }
            ?: return demoProblem(404, "not_found", "That venue is not in the sample data.")
        val announcements = if (id == DemoState.VENUE_ID) {
            published.ifEmpty { listOf(defaultAnnouncement()) }
        } else {
            emptyList()
        }
        val detail = VenueDetail(
            id = venue.id,
            name = venue.name,
            slug = venue.slug,
            venueType = venue.venueType,
            description = venue.description,
            addressLine1 = venue.addressLine1,
            addressLine2 = null,
            city = venue.city,
            region = venue.region,
            postalCode = venue.postalCode,
            countryCode = venue.countryCode,
            latitude = venue.latitude,
            longitude = venue.longitude,
            contactEmail = if (id == DemoState.VENUE_ID) "hello@theironyard.test" else null,
            contactPhone = null,
            websiteUrl = null,
            verificationStatus = venue.verificationStatus,
            claimStatus = venue.claimStatus,
            activities = venue.activities,
            distanceBand = venue.distanceBand,
            isFavourite = venue.isFavourite,
            favouriteVisibility = venue.favouriteVisibility,
            viewerCanManage = id == DemoState.VENUE_ID,
            clubs = if (id == DemoState.VENUE_ID) {
                listOf(
                    VenueClub(
                        id = DemoState.CLUB_ID,
                        name = "Early Iron",
                        slug = "early-iron",
                        privacyMode = "public",
                        memberCount = 42,
                    ),
                )
            } else {
                emptyList()
            },
            trainers = if (id == DemoState.VENUE_ID) {
                listOf(
                    VenueTrainer(
                        profile = ProfileSummaryDto(
                            userId = DemoState.TRAINER_ID,
                            username = "coach_alex",
                            displayName = "Alex Turner",
                            verifiedProfessional = true,
                        ),
                        professionalName = "Strength coach",
                        specialities = listOf("Powerlifting", "Barbell basics"),
                        verificationStatus = "verified",
                    ),
                )
            } else {
                emptyList()
            },
            upcomingEvents = if (id == DemoState.VENUE_ID) {
                listOf(
                    VenueEvent(
                        id = DemoState.EVENT_ID,
                        title = "Saturday strength session",
                        startsAt = demoTime(26),
                        endsAt = demoTime(28),
                    ),
                )
            } else {
                emptyList()
            },
            community = if (id == DemoState.VENUE_ID) {
                VenueCommunity(
                    activeCheckinCount = 3,
                    recentCheckins = listOf(
                        VenueCheckin(
                            id = DemoState.CHECKIN_ID,
                            verification = "verified",
                            profile = ProfileSummaryDto(
                                userId = DemoState.MEMBER_ID,
                                username = "maya_c",
                                displayName = "Maya Chen",
                            ),
                        ),
                    ),
                    recentPosts = listOf(
                        VenuePost(
                            id = DemoState.POST_ID,
                            body = "Back squat session done. The new racks are great.",
                            author = ProfileSummaryDto(
                                userId = DemoState.MEMBER_ID,
                                username = "maya_c",
                                displayName = "Maya Chen",
                            ),
                        ),
                    ),
                    announcements = announcements,
                )
            } else {
                null
            },
            announcements = announcements,
        )
        return DemoReply(200, toJson(detail))
    }

    private fun announce(call: DemoCall): DemoReply {
        val body = runCatching {
            DemoJsonFormat.decodeFromString<NewAnnouncement>(call.body.orEmpty())
        }.getOrNull() ?: NewAnnouncement()
        val created = VenueAnnouncement(
            id = "announcement-${++announcementSeq}",
            title = body.title.ifBlank { "Venue update" },
            body = body.body,
            createdAt = demoTime(0),
        )
        published.add(0, created)
        return DemoReply(201, toJson(created))
    }

    private fun favouritesCall(call: DemoCall): DemoReply = when (call.method) {
        "GET" -> DemoReply(
            200,
            toJson(
                FavouritesPage(
                    data = venues()
                        .filter { it.id in favourites }
                        .map {
                            it.copy(
                                isFavourite = true,
                                favouriteVisibility = if (sharing) "public" else "private",
                            )
                        },
                ),
            ),
        )
        "PUT" -> {
            val body = runCatching {
                DemoJsonFormat.decodeFromString<SavedVenues>(call.body.orEmpty())
            }.getOrNull()
            if (body != null) {
                favourites.clear()
                favourites.addAll(body.venueIds)
                body.visibility?.let { sharing = it == "public" }
            }
            DemoReply(204)
        }
        else -> demoProblem(405, "method_not_allowed", "Use GET or PUT.")
    }

    private fun venues(): List<VenueSummary> = listOf(
        summary(
            id = DemoState.VENUE_ID,
            name = "The Iron Yard",
            slug = "the-iron-yard",
            type = "gym",
            description = "A barbell gym with racks, platforms and a small sauna.",
            address = "14 Malden Road",
            postcode = "NW5 3HS",
            latitude = 51.5074,
            longitude = -0.1278,
            activities = listOf(strength),
            verified = true,
            claimed = true,
            distance = "1.2 km",
        ),
        summary(
            id = DemoState.VENUE_TWO_ID,
            name = "Riverside Track",
            slug = "riverside-track",
            type = "running_track",
            description = "An open 400 m track by the river, lit until 22:00.",
            address = "Riverside Walk",
            postcode = "SE1 9PP",
            latitude = 51.5033,
            longitude = -0.1195,
            activities = listOf(running),
        ),
        summary(
            id = VENUE_THREE_ID,
            name = "Camden Climbing Centre",
            slug = "camden-climbing-centre",
            type = "climbing",
            description = "Bouldering and top-rope walls with induction sessions.",
            address = "8 Kentish Town Road",
            postcode = "NW1 8NH",
            latitude = 51.5390,
            longitude = -0.1426,
            activities = listOf(climbing),
        ),
    )

    private fun summary(
        id: String,
        name: String,
        slug: String,
        type: String,
        description: String,
        address: String,
        postcode: String,
        latitude: Double,
        longitude: Double,
        activities: List<ActivityNodeDto>,
        verified: Boolean = false,
        claimed: Boolean = false,
        distance: String? = null,
    ): VenueSummary = VenueSummary(
        id = id,
        name = name,
        slug = slug,
        venueType = type,
        description = description,
        addressLine1 = address,
        city = "London",
        region = "England",
        postalCode = postcode,
        countryCode = "GB",
        latitude = latitude,
        longitude = longitude,
        verificationStatus = if (verified) "verified" else "unverified",
        claimStatus = if (claimed) "claimed" else "unclaimed",
        activities = activities,
        distanceBand = distance,
        isFavourite = id in favourites,
        favouriteVisibility = if (id in favourites) {
            if (sharing) "public" else "private"
        } else {
            null
        },
        viewerCanManage = id == DemoState.VENUE_ID,
    )

    private fun defaultAnnouncement(): VenueAnnouncement = VenueAnnouncement(
        id = "announcement-seed",
        title = "New squat racks installed",
        body = "Two more racks arrived this week. No booking needed before 17:00.",
        createdAt = demoTime(-30),
    )

    @Serializable
    private data class NewAnnouncement(
        val title: String = "",
        val body: String = "",
    )

    @Serializable
    private data class SavedVenues(
        @SerialName("venue_ids") val venueIds: List<String> = emptyList(),
        val visibility: String? = null,
    )
}
