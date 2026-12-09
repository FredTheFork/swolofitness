package com.swolo.feature.communities

import com.swolo.core.network.ApiException
import com.swolo.core.network.ApiTransport
import java.net.URLEncoder
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.serialization.encodeToString

@Singleton
class CommunitiesRepository @Inject constructor(private val transport: ApiTransport) {

    suspend fun taxonomy(): TaxonomyResponse = transport.getJson("v1/taxonomy?locale=en")

    suspend fun clubs(
        scope: String,
        query: String = "",
        activityNodeId: String? = null,
        cursor: String? = null,
    ): ClubsPage {
        val params = buildList {
            if (query.isNotBlank()) add("q" to query.trim())
            activityNodeId?.let { add("activity_node_id" to it) }
            if (scope == "mine") {
                add("limit" to "100")
            } else {
                cursor?.let { add("cursor" to it) }
                add("limit" to "30")
            }
        }
        val page = transport.getJson<ClubsPage>("v1/clubs?${params.query()}")
        return if (scope == "mine") {
            page.copy(
                data = page.data.filter { it.viewerMembership == "active" },
                page = page.page.copy(hasMore = false, nextCursor = null),
            )
        } else {
            page
        }
    }

    suspend fun club(clubId: String): ClubDto = transport.getJson("v1/clubs/${clubId.enc()}")

    suspend fun createClub(body: ClubCreateBody): ClubDto =
        transport.postJson("v1/clubs", body, expected = 201)

    suspend fun updateClub(clubId: String, body: ClubUpdateBody): ClubDto =
        transport.patchJson("v1/clubs/${clubId.enc()}", body)

    suspend fun joinClub(clubId: String): MembershipStateDto =
        transport.postJson<MembershipStateDto>("v1/clubs/${clubId.enc()}/join", expected = 202)

    suspend fun archiveClub(clubId: String) {
        transport.post("v1/clubs/${clubId.enc()}/archive", expected = 204)
    }

    suspend fun leaveClub(clubId: String) {
        transport.post("v1/clubs/${clubId.enc()}/leave", expected = 204)
    }

    suspend fun members(clubId: String, status: String? = null): ClubMembersPage {
        val suffix = status?.let { "?status=${it.enc()}" } ?: ""
        return transport.getJson("v1/clubs/${clubId.enc()}/members$suffix")
    }

    suspend fun membershipRequests(clubId: String): ClubMembersPage =
        transport.getJson("v1/clubs/${clubId.enc()}/members/requests")

    suspend fun memberAction(clubId: String, userId: String, action: String) {
        transport.post(
            "v1/clubs/${clubId.enc()}/members/${userId.enc()}/$action",
            expected = 204,
        )
    }

    suspend fun setRole(clubId: String, userId: String, role: String) {
        transport.put(
            "v1/clubs/${clubId.enc()}/members/${userId.enc()}/role",
            transport.json.encodeToString(ClubMemberRoleBody(role)),
            expected = 204,
        )
    }

    suspend fun invite(clubId: String, userId: String, role: String = "member"): ClubInvitationDto =
        transport.postJson(
            "v1/clubs/${clubId.enc()}/invitations",
            ClubInviteBody(userId, role),
            expected = 201,
        )

    suspend fun myInvitations(): ClubInvitationsPage =
        transport.getJson("v1/me/club-invitations")

    suspend fun respondInvitation(invitationId: String, accept: Boolean) {
        transport.post(
            "v1/club-invitations/${invitationId.enc()}/${if (accept) "accept" else "decline"}",
            expected = 204,
        )
    }

    suspend fun permissions(clubId: String): List<ClubPermissionDto> =
        transport.getJson("v1/clubs/${clubId.enc()}/permissions")

    suspend fun updatePermissions(clubId: String, permissions: List<ClubPermissionDto>) {
        transport.put(
            "v1/clubs/${clubId.enc()}/permissions",
            transport.json.encodeToString(ClubPermissionsBody(permissions)),
            expected = 204,
        )
    }

    suspend fun channels(clubId: String): ChannelsPage =
        transport.getJson("v1/clubs/${clubId.enc()}/channels")

    suspend fun createChannel(clubId: String, body: ChannelCreateBody): ChannelDto =
        transport.postJson("v1/clubs/${clubId.enc()}/channels", body, expected = 201)

    suspend fun messages(channelId: String): MessagesPage =
        transport.getJson("v1/community-channels/${channelId.enc()}/messages?limit=50")

    suspend fun postMessage(channelId: String, body: String): MessageDto =
        transport.postJson(
            "v1/community-channels/${channelId.enc()}/messages",
            MessageBody(clientMessageId = UUID.randomUUID().toString(), body = body.trim()),
            expected = 201,
        )

    suspend fun posts(clubId: String): ClubPostsPage =
        transport.getJson("v1/clubs/${clubId.enc()}/posts?limit=30")

    suspend fun createPost(
        clubId: String,
        body: String,
        announcement: Boolean,
        mediaIds: List<String> = emptyList(),
    ): ClubPostDto =
        transport.postJson(
            "v1/clubs/${clubId.enc()}/posts",
            PostCreateBody(
                body = body.trim(),
                kind = if (announcement) "announcement" else "post",
                mediaIds = mediaIds,
            ),
            expected = 201,
        )

    suspend fun comments(postId: String): CommentsPage =
        transport.getJson("v1/posts/${postId.enc()}/comments")

    suspend fun addComment(postId: String, body: String): CommentDto =
        transport.postJson(
            "v1/posts/${postId.enc()}/comments",
            CommentBody(body.trim()),
            expected = 201,
        )

    suspend fun react(postId: String, reaction: String) {
        transport.post(
            "v1/posts/${postId.enc()}/reactions",
            transport.json.encodeToString(ReactionBody(reaction)),
            expected = 204,
        )
    }

    suspend fun unreact(postId: String, reaction: String) {
        transport.delete("v1/posts/${postId.enc()}/reactions/${reaction.enc()}")
    }

    suspend fun milestones(clubId: String): MilestonesPage =
        transport.getJson("v1/clubs/${clubId.enc()}/milestones")

    suspend fun setBuddy(clubId: String, userId: String, buddyUserId: String) {
        transport.post(
            "v1/clubs/${clubId.enc()}/members/${userId.enc()}/buddy",
            transport.json.encodeToString(BuddyBody(buddyUserId)),
            expected = 204,
        )
    }

    // ------------------------------------------------------------------ Crews

    suspend fun crews(scope: String, activityNodeId: String? = null): CrewsPage {
        val params = buildList {
            add("scope" to scope)
            activityNodeId?.let { add("activity_node_id" to it) }
            add("limit" to "30")
        }
        return transport.getJson("v1/crews?${params.query()}")
    }

    suspend fun crew(crewId: String): CrewDto = transport.getJson("v1/crews/${crewId.enc()}")

    suspend fun createCrew(body: CrewCreateBody): CrewDto =
        transport.postJson("v1/crews", body, expected = 201)

    suspend fun updateCrew(crewId: String, body: CrewUpdateBody): CrewDto =
        transport.patchJson("v1/crews/${crewId.enc()}", body)

    suspend fun joinCrew(crewId: String): MembershipStateDto =
        transport.postJson<MembershipStateDto>("v1/crews/${crewId.enc()}/join", expected = 202)

    suspend fun leaveCrew(crewId: String) {
        transport.post("v1/crews/${crewId.enc()}/leave", expected = 204)
    }

    suspend fun crewMembers(crewId: String): CrewMembersPage =
        transport.getJson("v1/crews/${crewId.enc()}/members")

    suspend fun crewRequests(crewId: String): CrewMembersPage =
        transport.getJson("v1/crews/${crewId.enc()}/requests")

    suspend fun crewMemberAction(crewId: String, userId: String, action: String) {
        if (action == "remove") {
            transport.delete("v1/crews/${crewId.enc()}/members/${userId.enc()}")
        } else {
            transport.post(
                "v1/crews/${crewId.enc()}/members/${userId.enc()}/$action",
                expected = 204,
            )
        }
    }

    suspend fun inviteCrew(crewId: String, inviteeId: String): CrewInvitationDto =
        transport.postJson(
            "v1/crews/${crewId.enc()}/invitations",
            CrewInviteBody(inviteeId),
            expected = 201,
        )

    suspend fun myCrewInvitations(): CrewInvitationsPage =
        transport.getJson("v1/me/crew-invitations")

    suspend fun respondCrewInvitation(invitationId: String, accept: Boolean) {
        transport.post(
            "v1/crew-invitations/${invitationId.enc()}/${if (accept) "accept" else "decline"}",
            expected = 204,
        )
    }

    suspend fun crewChannels(crewId: String): ChannelsPage =
        transport.getJson("v1/crews/${crewId.enc()}/channels")

    suspend fun crewAvailability(crewId: String): CrewAvailabilityPage =
        transport.getJson("v1/crews/${crewId.enc()}/availability")

    suspend fun replaceCrewAvailability(
        crewId: String,
        windows: List<CrewAvailabilityDto>,
    ): CrewAvailabilityPage =
        transport.putJson(
            "v1/crews/${crewId.enc()}/availability",
            CrewAvailabilityBody(windows),
            expected = 200,
        )

    fun message(error: Throwable): String = when (error) {
        is ApiException -> error.problemDetail ?: when (error.status) {
            401, 403 -> "You do not have access to that community action."
            404 -> "That club, crew or item is no longer available."
            409 -> "That action conflicts with the current membership state."
            422 -> "Check the values you entered."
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
