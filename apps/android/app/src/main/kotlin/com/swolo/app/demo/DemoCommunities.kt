package com.swolo.app.demo

import com.swolo.feature.communities.ActivityDto
import com.swolo.feature.communities.ChannelCreateBody
import com.swolo.feature.communities.ChannelDto
import com.swolo.feature.communities.ChannelsPage
import com.swolo.feature.communities.ClubCreateBody
import com.swolo.feature.communities.ClubDto
import com.swolo.feature.communities.ClubInvitationDto
import com.swolo.feature.communities.ClubInvitationsPage
import com.swolo.feature.communities.ClubMemberDto
import com.swolo.feature.communities.ClubMembersPage
import com.swolo.feature.communities.ClubPermissionDto
import com.swolo.feature.communities.ClubPostDto
import com.swolo.feature.communities.ClubPostsPage
import com.swolo.feature.communities.ClubRulesDto
import com.swolo.feature.communities.ClubVenueDto
import com.swolo.feature.communities.ClubsPage
import com.swolo.feature.communities.CrewAvailabilityDto
import com.swolo.feature.communities.CrewAvailabilityPage
import com.swolo.feature.communities.CrewCreateBody
import com.swolo.feature.communities.CrewDto
import com.swolo.feature.communities.CrewInvitationDto
import com.swolo.feature.communities.CrewInvitationsPage
import com.swolo.feature.communities.CrewMemberDto
import com.swolo.feature.communities.CrewMembersPage
import com.swolo.feature.communities.CrewsPage
import com.swolo.feature.communities.MembershipStateDto
import com.swolo.feature.communities.MessageDto
import com.swolo.feature.communities.MessageBody
import com.swolo.feature.communities.MessagesPage
import com.swolo.feature.communities.MilestoneDto
import com.swolo.feature.communities.MilestonesPage
import com.swolo.feature.communities.PageDto
import com.swolo.feature.communities.PostCreateBody
import com.swolo.feature.communities.ProfileSummaryDto
import kotlinx.serialization.decodeFromString

/**
 * TEMPORARY sample data for TEST MODE. Clubs, crews, channels and their members
 * are held in memory for the test session. No request reaches a server.
 */
object DemoCommunities {
    private const val CLUB_TWO = "33333333-3333-4333-8333-444444444444"
    private const val CLUB_THREE = "33333333-3333-4333-8333-555555555555"
    private const val CREW_TWO = "44444444-4444-4444-8444-555555555555"
    private const val CHANNEL_TWO = "dddddddd-dddd-4ddd-8ddd-eeeeeeeeeeee"
    private const val INVITATION_ID = "33333333-3333-4333-8333-666666666666"
    private const val MAYBE_ID = "bbbbbbbb-bbbb-4bbb-8bbb-111111111111"
    private const val TOM_ID = "bbbbbbbb-bbbb-4bbb-8bbb-222222222222"
    private const val PRIYA_ID = "bbbbbbbb-bbbb-4bbb-8bbb-333333333333"

    private var clubOneJoined = true
    private var clubOneArchived = false
    private var crewOneJoined = true
    private var clubInvitationOpen = true
    private var crewInvitationOpen = true
    private var sequence = 100L

    private val posts = mutableMapOf<String, MutableList<ClubPostDto>>()
    private val channelMessages = mutableMapOf<String, MutableList<MessageDto>>()
    private val createdClubs = mutableListOf<ClubDto>()
    private val createdCrews = mutableListOf<CrewDto>()

    fun handle(call: DemoCall, state: DemoState): DemoReply? {
        val s = call.segments()
        if (s.getOrNull(0) != "v1") return null
        return when (s.getOrNull(1)) {
            "clubs" -> clubs(call, state, s)
            "crews" -> crews(call, state, s)
            "community-channels" -> communityChannel(call, s)
            "me" -> myInvitations(state, s)
            "club-invitations" -> respondClubInvitation(call, s)
            "crew-invitations" -> respondCrewInvitation(call, s)
            else -> null
        }
    }

    // ------------------------------------------------------------------- Clubs

    private fun clubs(call: DemoCall, state: DemoState, s: List<String>): DemoReply? {
        if (s.size == 2) {
            return if (call.method == "GET") {
                DemoReply(200, toJson(ClubsPage(data = clubList(state), page = PageDto(limit = 30))))
            } else {
                val body = call.decode<ClubCreateBody>()
                val club = ClubDto(
                    id = newId(),
                    name = body?.name?.takeIf { it.isNotBlank() } ?: "New crew club",
                    description = body?.description,
                    privacyMode = body?.privacyMode ?: "public",
                    operatingCity = body?.city,
                    memberCount = 1,
                    activities = listOf(activity(DemoState.ACTIVITY_ID, "Running")),
                    beginnerFriendly = body?.beginnerFriendly ?: true,
                    allAbilitiesWelcome = body?.allAbilitiesWelcome ?: true,
                    welcomeMessage = body?.welcomeMessage,
                    rules = body?.rules?.let { ClubRulesDto(1, it) },
                    organiser = viewer(state),
                    viewerMembership = "active",
                    viewerRole = "owner",
                    viewerPermissions = permissionsFor("owner"),
                    createdAt = demoTime(-1),
                )
                createdClubs += club
                DemoReply(201, toJson(club))
            }
        }
        val clubId = s[2]
        val club = findClub(state, clubId) ?: return demoProblem(404, "not_found", "That club is not here.")
        if (s.size == 3) {
            return when (call.method) {
                "GET" -> DemoReply(200, toJson(club))
                "PATCH" -> DemoReply(200, toJson(club))
                else -> null
            }
        }
        val action = s[3]
        return when (action) {
            "join" -> {
                if (clubId == DemoState.CLUB_ID) clubOneJoined = true
                DemoReply(202, toJson(MembershipStateDto(state = "active", clubId = clubId)))
            }
            "leave" -> {
                if (clubId == DemoState.CLUB_ID) clubOneJoined = false
                DemoReply(204)
            }
            "archive" -> {
                if (clubId == DemoState.CLUB_ID) clubOneArchived = true
                DemoReply(204)
            }
            "members" -> members(club, state, s)
            "invitations" -> {
                if (call.method == "POST") {
                    DemoReply(201, toJson(invitation(club, state)))
                } else {
                    DemoReply(200, toJson(ClubInvitationsPage(emptyList())))
                }
            }
            "permissions" -> {
                if (call.method == "PUT") {
                    DemoReply(204)
                } else {
                    DemoReply(200, toJson(permissionRows(club)))
                }
            }
            "channels" -> {
                if (call.method == "POST") {
                    val body = call.decode<ChannelCreateBody>()
                    DemoReply(
                        201,
                        toJson(
                            ChannelDto(
                                id = newId(),
                                kind = body?.kind ?: "member_created",
                                name = body?.name.orEmpty(),
                                description = body?.description,
                                conversationId = newId(),
                            ),
                        ),
                    )
                } else {
                    DemoReply(200, toJson(ChannelsPage(channelsOf(clubId))))
                }
            }
            "posts" -> {
                if (call.method == "POST") {
                    val body = call.decode<PostCreateBody>()
                    val post = ClubPostDto(
                        id = newId(),
                        author = viewer(state),
                        kind = body?.kind ?: "post",
                        body = body?.body.orEmpty(),
                        createdAt = demoTime(0),
                    )
                    posts.getOrPut(clubId) { mutableListOf() }.add(0, post)
                    DemoReply(201, toJson(post))
                } else {
                    DemoReply(200, toJson(ClubPostsPage(data = postsOf(clubId), page = PageDto(limit = 30))))
                }
            }
            "milestones" -> DemoReply(
                200,
                toJson(
                    MilestonesPage(
                        data = listOf(
                            MilestoneDto(
                                id = "m1",
                                kind = "member_count",
                                title = "20 members",
                                description = "The club reached 20 members.",
                                achievedAt = demoTime(-500),
                            ),
                            MilestoneDto(
                                id = "m2",
                                kind = "first_event",
                                title = "First meet-up",
                                description = "The first club run took place.",
                                achievedAt = demoTime(-900),
                            ),
                        ),
                    ),
                ),
            )
            else -> null
        }
    }

    private fun members(club: ClubDto, state: DemoState, s: List<String>): DemoReply? {
        if (s.getOrNull(4) == "requests") {
            return DemoReply(200, toJson(ClubMembersPage(data = pendingMembers(state), page = PageDto())))
        }
        if (s.size == 4) {
            return DemoReply(200, toJson(ClubMembersPage(data = activeMembers(club, state), page = PageDto())))
        }
        return DemoReply(204)
    }

    // ------------------------------------------------------------------- Crews

    private fun crews(call: DemoCall, state: DemoState, s: List<String>): DemoReply? {
        if (s.size == 2) {
            if (call.method == "GET") {
                val scope = call.param("scope").orEmpty()
                val all = crewList(state)
                return DemoReply(
                    200,
                    toJson(CrewsPage(data = if (scope == "mine") all.filter { it.viewerStatus == "active" } else all)),
                )
            }
            val body = call.decode<CrewCreateBody>()
                ?: return demoProblem(422, "invalid_request", "The crew needs a name and an activity.")
            val crew = CrewDto(
                id = newId(),
                name = body.name,
                description = body.description,
                activityNodeId = body.activityNodeId,
                activityName = "Running",
                clubId = body.clubId,
                memberCount = 1,
                joinPolicy = body.joinPolicy,
                beginnerFriendly = body.beginnerFriendly,
                allAbilitiesWelcome = body.allAbilitiesWelcome,
                viewerStatus = "active",
                viewerRole = "owner",
                createdBy = DemoState.VIEWER_ID,
                members = listOf(viewer(state)),
                availability = crewAvailability(),
                createdAt = demoTime(0),
            )
            createdCrews += crew
            return DemoReply(201, toJson(crew))
        }
        if (s.size == 3) {
            val crew = findCrew(state, s[2]) ?: return demoProblem(404, "not_found", "That crew is not here.")
            return DemoReply(200, toJson(crew))
        }
        val crewId = s[2]
        val action = s.getOrNull(3) ?: return null
        return when (action) {
            "join" -> {
                if (crewId == DemoState.CREW_ID) crewOneJoined = true
                DemoReply(202, toJson(MembershipStateDto(state = "active", crewId = crewId)))
            }
            "leave" -> {
                if (crewId == DemoState.CREW_ID) crewOneJoined = false
                DemoReply(204)
            }
            "members" -> DemoReply(
                200,
                toJson(
                    CrewMembersPage(
                        data = crewMembers(state).map {
                            CrewMemberDto(user = it, role = "member", status = "active", joinedAt = demoTime(-700))
                        },
                    ),
                ),
            )
            "requests" -> DemoReply(200, toJson(CrewMembersPage(emptyList())))
            "invitations" -> DemoReply(201, toJson(crewInvitation(crewId, state)))
            "channels" -> DemoReply(200, toJson(ChannelsPage(channelsOf(crewId))))
            "availability" -> {
                if (call.method == "PUT") {
                    DemoReply(200, toJson(CrewAvailabilityPage(crewAvailability())))
                } else {
                    DemoReply(200, toJson(CrewAvailabilityPage(crewAvailability())))
                }
            }
            else -> DemoReply(204)
        }
    }

    private fun communityChannel(call: DemoCall, s: List<String>): DemoReply? {
        if (s.size < 4 || s[3] != "messages") return null
        val channelId = s[2]
        if (call.method == "GET") {
            return DemoReply(
                200,
                toJson(MessagesPage(data = channelMessages.getOrPut(channelId) { seededMessages(channelId) })),
            )
        }
        val body = call.decode<MessageBody>()
        val message = MessageDto(
            id = newId(),
            conversationId = channelId,
            seq = ++sequence,
            sender = ProfileSummaryDto(DemoState.VIEWER_ID, "demo_member", "You"),
            kind = "text",
            body = body?.body.orEmpty(),
            createdAt = demoTime(0),
        )
        channelMessages.getOrPut(channelId) { seededMessages(channelId) }.add(message)
        return DemoReply(201, toJson(message))
    }

    private fun myInvitations(state: DemoState, s: List<String>): DemoReply? {
        return when (s.getOrNull(2)) {
            "club-invitations" -> DemoReply(
                200,
                toJson(ClubInvitationsPage(data = if (clubInvitationOpen) listOf(invitation(club1(state), state)) else emptyList())),
            )
            "crew-invitations" -> DemoReply(
                200,
                toJson(CrewInvitationsPage(data = if (crewInvitationOpen) listOf(crewInvitation(DemoState.CREW_ID, state)) else emptyList())),
            )
            else -> null
        }
    }

    private fun respondClubInvitation(call: DemoCall, s: List<String>): DemoReply? {
        if (s.size < 4) return null
        if (call.method != "POST") return null
        clubInvitationOpen = false
        if (s[3] == "accept") clubOneJoined = true
        return DemoReply(204)
    }

    private fun respondCrewInvitation(call: DemoCall, s: List<String>): DemoReply? {
        if (s.size < 4 || call.method != "POST") return null
        crewInvitationOpen = false
        if (s[3] == "accept") crewOneJoined = true
        return DemoReply(204)
    }

    // ------------------------------------------------------------------- Data

    private fun viewer(state: DemoState) = ProfileSummaryDto(
        userId = DemoState.VIEWER_ID,
        username = state.username.ifBlank { "demo_member" },
        displayName = state.displayName.ifBlank { "Demo Member" },
    )

    private fun activity(id: String, name: String) = ActivityDto(id = id, name = name, slug = name.lowercase())

    private fun clubList(state: DemoState): List<ClubDto> =
        (listOf(club1(state), club2(state), club3(state)) + createdClubs).filterNot {
            it.id == DemoState.CLUB_ID && clubOneArchived
        }

    private fun findClub(state: DemoState, id: String): ClubDto? =
        clubList(state).firstOrNull { it.id == id }

    private fun club1(state: DemoState) = ClubDto(
        id = DemoState.CLUB_ID,
        name = "Riverside Runners",
        slug = "riverside-runners",
        description = "Friendly club runs along the Thames. All paces, every Tuesday and Thursday.",
        privacyMode = "public",
        memberCount = if (clubOneJoined) 20 else 19,
        activities = listOf(activity(DemoState.ACTIVITY_ID, "Running")),
        operatingCity = "London",
        operatingCountryCode = "GB",
        beginnerFriendly = true,
        allAbilitiesWelcome = true,
        welcomeMessage = "Turn up in trainers. We wait at each kilometre for the back group.",
        rules = ClubRulesDto(1, "Be on time. Carry a phone. No headphones on road crossings."),
        venues = listOf(
            ClubVenueDto(
                id = DemoState.VENUE_ID,
                name = "Riverside Athletics Track",
                city = "London",
                venueType = "running_track",
                isPrimary = true,
            ),
        ),
        organiser = ProfileSummaryDto(MAYBE_ID, "maya_chen", "Maya Chen"),
        viewerMembership = if (clubOneJoined) "active" else "none",
        viewerRole = if (clubOneJoined) "member" else null,
        viewerPermissions = if (clubOneJoined) permissionsFor("member") else emptyList(),
        createdAt = demoTime(-4000),
    )

    private fun club2(state: DemoState) = ClubDto(
        id = CLUB_TWO,
        name = "Iron Yard Barbell",
        slug = "iron-yard-barbell",
        description = "Small-group strength sessions with a coach on the platform.",
        privacyMode = "approval_required",
        memberCount = 14,
        activities = listOf(activity(DemoState.ACTIVITY_TWO_ID, "Strength")),
        operatingCity = "London",
        operatingCountryCode = "GB",
        beginnerFriendly = true,
        allAbilitiesWelcome = true,
        venues = listOf(ClubVenueDto(CLUB_TWO, "Iron Yard", "London", "independent_gym", true)),
        organiser = ProfileSummaryDto(TOM_ID, "tom_okafor", "Tom Okafor"),
        viewerMembership = "none",
        viewerPermissions = emptyList(),
        createdAt = demoTime(-3000),
    )

    private fun club3(state: DemoState) = ClubDto(
        id = CLUB_THREE,
        name = "Saturday Swim Social",
        slug = "saturday-swim-social",
        description = "Open-water and pool swims, then coffee. Wetsuit optional.",
        privacyMode = "public",
        memberCount = 31,
        activities = listOf(activity("cccccccc-cccc-4ccc-8ccc-eeeeeeeeeeee", "Swimming")),
        operatingCity = "London",
        operatingCountryCode = "GB",
        beginnerFriendly = false,
        allAbilitiesWelcome = true,
        venues = listOf(ClubVenueDto(DemoState.VENUE_TWO_ID, "Lido Lane Pool", "London", "swimming_pool", true)),
        organiser = ProfileSummaryDto(PRIYA_ID, "priya_shah", "Priya Shah"),
        viewerMembership = "none",
        viewerPermissions = emptyList(),
        createdAt = demoTime(-2000),
    )

    private fun permissionsFor(role: String) = listOf(
        "create_posts", "comment", "create_events", "invite_members",
    ).filter { role == "owner" || it != "invite_members" }

    private fun activeMembers(club: ClubDto, state: DemoState): List<ClubMemberDto> = buildList {
        if (club.id == DemoState.CLUB_ID && clubOneJoined) {
            add(ClubMemberDto(user = viewer(state), role = "member", status = "active", joinedAt = demoTime(-800)))
        }
        add(ClubMemberDto(user = ProfileSummaryDto(MAYBE_ID, "maya_chen", "Maya Chen"), role = "owner", status = "active", joinedAt = demoTime(-4000)))
        add(ClubMemberDto(user = ProfileSummaryDto(TOM_ID, "tom_okafor", "Tom Okafor"), role = "admin", status = "active", joinedAt = demoTime(-3900)))
        add(ClubMemberDto(user = ProfileSummaryDto(PRIYA_ID, "priya_shah", "Priya Shah"), role = "member", status = "active", joinedAt = demoTime(-3500), isNewcomer = true))
    }

    private fun pendingMembers(state: DemoState) = listOf(
        ClubMemberDto(user = ProfileSummaryDto(DemoState.MEMBER_ID, "sam_ward", "Sam Ward"), role = "member", status = "requested", joinedAt = demoTime(-3)),
    )

    private fun permissionRows(club: ClubDto): List<ClubPermissionDto> = listOf(
        ClubPermissionDto("member", "create_posts", true),
        ClubPermissionDto("member", "create_events", false),
        ClubPermissionDto("admin", "create_events", true),
        ClubPermissionDto("admin", "invite_members", true),
    )

    private fun postsOf(clubId: String): List<ClubPostDto> =
        posts.getOrPut(clubId) { seededPosts(clubId) }

    private fun seededPosts(clubId: String): MutableList<ClubPostDto> = mutableListOf(
        ClubPostDto(
            id = "p-${clubId.takeLast(4)}-1",
            author = ProfileSummaryDto(MAYBE_ID, "maya_chen", "Maya Chen"),
            kind = "announcement",
            body = "Thursday is track night. Meet at the gate at 18:45. Bring a head torch.",
            reactionCount = 7,
            commentCount = 2,
            createdAt = demoTime(-20),
        ),
        ClubPostDto(
            id = "p-${clubId.takeLast(4)}-2",
            author = ProfileSummaryDto(TOM_ID, "tom_okafor", "Tom Okafor"),
            kind = "post",
            body = "Great turn-out for the tempo run. Same time next week.",
            reactionCount = 12,
            createdAt = demoTime(-70),
        ),
    )

    private fun channelsOf(scopeId: String): List<ChannelDto> = listOf(
        ChannelDto(
            id = if (scopeId == DemoState.CLUB_ID) DemoState.CHANNEL_ID else CHANNEL_TWO,
            kind = "general",
            name = "general",
            description = "Club chat",
            conversationId = newId(),
        ),
        ChannelDto(
            id = CHANNEL_TWO,
            kind = "topic",
            name = "long-run",
            description = "Weekend long runs",
            conversationId = newId(),
        ),
        ChannelDto(
            id = "dddddddd-dddd-4ddd-8ddd-ffffffffffff",
            kind = "announcements",
            name = "announcements",
            visibility = "leaders",
            allowedRoles = listOf("owner", "admin"),
            conversationId = newId(),
        ),
    )

    private fun seededMessages(channelId: String): MutableList<MessageDto> = mutableListOf(
        MessageDto(
            id = "c1-$channelId",
            conversationId = channelId,
            seq = 1,
            sender = ProfileSummaryDto(MAYBE_ID, "maya_chen", "Maya Chen"),
            kind = "text",
            body = "Anyone running the long loop on Sunday?",
            createdAt = demoTime(-30),
        ),
        MessageDto(
            id = "c2-$channelId",
            conversationId = channelId,
            seq = 2,
            sender = ProfileSummaryDto(TOM_ID, "tom_okafor", "Tom Okafor"),
            kind = "text",
            body = "Yes. 9am at the track, 18 km easy.",
            createdAt = demoTime(-28),
        ),
        MessageDto(
            id = "c3-$channelId",
            conversationId = channelId,
            seq = 3,
            sender = ProfileSummaryDto(PRIYA_ID, "priya_shah", "Priya Shah"),
            kind = "text",
            body = "I'll be there. Slower group for me.",
            createdAt = demoTime(-26),
        ),
    )

    private fun invitation(club: ClubDto, state: DemoState) = ClubInvitationDto(
        id = INVITATION_ID,
        clubId = club.id,
        clubName = club.name,
        inviter = ProfileSummaryDto(MAYBE_ID, "maya_chen", "Maya Chen"),
        invitee = viewer(state),
        status = "pending",
        expiresAt = demoTime(72),
        createdAt = demoTime(-2),
    )

    private fun crewList(state: DemoState): List<CrewDto> = listOf(
        CrewDto(
            id = DemoState.CREW_ID,
            name = "Sunday Long Run",
            description = "Steady 15–20 km on Sunday morning, coffee after.",
            activityNodeId = DemoState.ACTIVITY_ID,
            activityName = "Running",
            clubId = DemoState.CLUB_ID,
            memberCount = if (crewOneJoined) 6 else 5,
            joinPolicy = "request",
            beginnerFriendly = true,
            allAbilitiesWelcome = true,
            viewerStatus = if (crewOneJoined) "active" else "none",
            viewerRole = if (crewOneJoined) "member" else null,
            createdBy = MAYBE_ID,
            eventCount = 2,
            members = crewMembers(state),
            availability = crewAvailability(),
            createdAt = demoTime(-1500),
        ),
        CrewDto(
            id = CREW_TWO,
            name = "Barbell Beginners",
            description = "Learn the four main lifts in a small group.",
            activityNodeId = DemoState.ACTIVITY_TWO_ID,
            activityName = "Strength",
            clubId = CLUB_TWO,
            memberCount = 4,
            joinPolicy = "invite_only",
            beginnerFriendly = true,
            viewerStatus = "none",
            createdBy = TOM_ID,
            members = listOf(viewer(state), ProfileSummaryDto(TOM_ID, "tom_okafor", "Tom Okafor")),
            createdAt = demoTime(-900),
        ),
    ) + createdCrews

    private fun findCrew(state: DemoState, id: String): CrewDto? = crewList(state).firstOrNull { it.id == id }

    private fun crewMembers(state: DemoState) = listOf(
        viewer(state),
        ProfileSummaryDto(MAYBE_ID, "maya_chen", "Maya Chen"),
        ProfileSummaryDto(TOM_ID, "tom_okafor", "Tom Okafor"),
        ProfileSummaryDto(PRIYA_ID, "priya_shah", "Priya Shah"),
    )

    private fun crewAvailability() = listOf(
        CrewAvailabilityDto(id = "a1", weekday = 7, startLocalTime = "09:00", endLocalTime = "11:00", note = "Meet at the track"),
        CrewAvailabilityDto(id = "a2", weekday = 3, startLocalTime = "18:30", endLocalTime = "19:30"),
    )

    private fun crewInvitation(crewId: String, state: DemoState) = CrewInvitationDto(
        id = "44444444-4444-4444-8444-666666666666",
        crewId = crewId,
        crewName = "Sunday Long Run",
        inviter = ProfileSummaryDto(MAYBE_ID, "maya_chen", "Maya Chen"),
        invitee = viewer(state),
        status = "pending",
        expiresAt = demoTime(72),
        createdAt = demoTime(-5),
    )

    private fun newId(): String = "eeeeeeee-eeee-4eee-8eee-" + (++sequence).toString().padStart(12, '0')
}

private inline fun <reified T> DemoCall.decode(): T? =
    body?.let { runCatching { DemoJsonFormat.decodeFromString<T>(it) }.getOrNull() }
