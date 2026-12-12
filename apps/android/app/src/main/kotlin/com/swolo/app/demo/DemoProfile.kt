package com.swolo.app.demo

import com.swolo.feature.profile.Relationship
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/**
 * TEMPORARY sample data for TEST MODE.
 *
 * Serves the profile endpoint and the small viewer-to-member relationship so the
 * profile tab and a member profile open without a server. This file is part of
 * the debug-only demo sandbox and is deleted with it.
 */
object DemoProfile {

    fun handle(call: DemoCall, state: DemoState): DemoReply? {
        val segments = call.segments()
        if (segments.size < 3 || segments[0] != "v1") return null
        return when {
            segments[1] == "profiles" && segments.size == 3 ->
                profile(call, state, segments[2])
            segments[1] == "profiles" && segments.size == 4 && segments[3] == "posts" ->
                DemoReply(200, toJson(DemoPage(emptyList())))
            segments[1] == "users" && segments.size == 4 && segments[3] == "relationship" &&
                call.method == "GET" -> DemoReply(200, toJson(relationship(segments[2])))
            segments[1] == "users" && segments.size == 4 && segments[3] == "follow" ->
                follow(call, segments[2])
            else -> null
        }
    }

    private fun profile(call: DemoCall, state: DemoState, handle: String): DemoReply? {
        if (call.method != "GET" && call.method != "PATCH") return null
        val username = handle.trim().trimStart('@')
        val isViewer = username.equals(state.username, ignoreCase = true) || username == "me"
        return DemoReply(
            status = 200,
            body = toJson(if (isViewer) viewer(state) else member(username)),
        )
    }

    private fun follow(call: DemoCall, userId: String): DemoReply? = when (call.method) {
        "POST" -> {
            DemoMemberState.setFollowing(userId, true)
            DemoReply(204)
        }
        "DELETE" -> {
            DemoMemberState.setFollowing(userId, false)
            DemoReply(204)
        }
        else -> null
    }

    private fun relationship(userId: String): Relationship {
        val blocked = DemoMemberState.isBlocked(userId)
        return Relationship(
            following = DemoMemberState.isFollowing(userId),
            blockedByViewer = blocked,
            canMessage = !blocked,
        )
    }

    private fun viewer(state: DemoState): DemoProfilePayload = DemoProfilePayload(
        userId = DemoState.VIEWER_ID,
        username = state.username,
        displayName = state.displayName,
        bio = "Training for a first half marathon. Gym most mornings, coffee after.",
        city = "Leeds",
        region = "West Yorkshire",
        countryCode = "GB",
        timezone = java.util.TimeZone.getDefault().id,
        sections = DemoSections(
            clubs = 2,
            crews = 1,
            connections = 6,
            posts = 3,
            upcomingActivities = 2,
            completedCommunityEvents = 4,
        ),
        activities = listOf(
            DemoActivity(slug = "strength-training", level = "intermediate", favourite = true),
            DemoActivity(slug = "running", level = "beginner", favourite = false),
        ),
    )

    private fun member(username: String): DemoProfilePayload = DemoProfilePayload(
        userId = DemoState.MEMBER_ID,
        username = username.ifBlank { "sam_runs" },
        displayName = "Sam Rivera",
        bio = "Weekend runner and weekend climber. Happy to share a session.",
        city = "Manchester",
        region = "Greater Manchester",
        countryCode = "GB",
        timezone = "Europe/London",
        sections = DemoSections(
            clubs = 1,
            crews = 2,
            connections = 12,
            posts = 8,
            upcomingActivities = 1,
            completedCommunityEvents = 9,
        ),
        activities = listOf(
            DemoActivity(slug = "running", level = "advanced", favourite = true),
            DemoActivity(slug = "climbing", level = "intermediate", favourite = false),
        ),
    )
}

/**
 * The relationship and block flags for the seeded member. Shared with
 * [DemoSafety] so a block made on a member profile disappears from the safety
 * list, and the reverse.
 */
internal object DemoMemberState {
    private val followed = mutableSetOf<String>()
    private val blocked = mutableSetOf<String>()
    private var counter = 0

    @Synchronized
    fun isFollowing(userId: String): Boolean = userId in followed

    @Synchronized
    fun setFollowing(userId: String, value: Boolean) {
        if (value) followed.add(userId) else followed.remove(userId)
    }

    @Synchronized
    fun isBlocked(userId: String): Boolean = userId in blocked

    @Synchronized
    fun setBlocked(userId: String, value: Boolean) {
        if (value) blocked.add(userId) else blocked.remove(userId)
    }

    /** Deterministic ids for sample rows; a random UUID would change on reload. */
    @Synchronized
    fun nextId(prefix: String): String = "$prefix-${++counter}"
}

@Serializable
private data class DemoProfilePayload(
    @SerialName("user_id") val userId: String,
    val username: String,
    @SerialName("display_name") val displayName: String,
    val bio: String? = null,
    val city: String? = null,
    val region: String? = null,
    @SerialName("country_code") val countryCode: String? = null,
    val timezone: String = "Europe/London",
    @SerialName("avatar_url") val avatarUrl: String? = null,
    val sections: DemoSections = DemoSections(),
    val activities: List<DemoActivity> = emptyList(),
)

@Serializable
private data class DemoSections(
    val clubs: Int = 0,
    val crews: Int = 0,
    val connections: Int = 0,
    val posts: Int = 0,
    @SerialName("upcoming_activities") val upcomingActivities: Int = 0,
    @SerialName("completed_community_events") val completedCommunityEvents: Int = 0,
)

@Serializable
private data class DemoActivity(
    @SerialName("activity_node_slug") val slug: String,
    @SerialName("experience_level") val level: String = "beginner",
    @SerialName("is_favourite") val favourite: Boolean = false,
)

@Serializable
private data class DemoPage(
    val data: List<String> = emptyList(),
    val page: DemoPageInfo = DemoPageInfo(),
)

@Serializable
private data class DemoPageInfo(
    @SerialName("next_cursor") val nextCursor: String? = null,
    @SerialName("has_more") val hasMore: Boolean = false,
    val limit: Int = 20,
)
