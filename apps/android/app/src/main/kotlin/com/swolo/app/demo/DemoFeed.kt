package com.swolo.app.demo

import com.swolo.feature.feed.CommentDto
import com.swolo.feature.feed.CommentPage
import com.swolo.feature.feed.CursorDto
import com.swolo.feature.feed.FeedAuthorDto
import com.swolo.feature.feed.FeedPage
import com.swolo.feature.feed.PostDto

/**
 * TEMPORARY sample posts for TEST MODE. It answers the feed routes locally so
 * the Feed tab works with no server. Not used in release builds.
 */
object DemoFeed {
    private const val VIEWER = DemoState.VIEWER_ID
    private var counter = 0

    private val maya = FeedAuthorDto(
        userId = DemoState.MEMBER_ID,
        username = "maya_lifts",
        displayName = "Maya Chen",
    )
    private val tom = FeedAuthorDto(
        userId = "bbbbbbbb-bbbb-4bbb-8bbb-cccccccccccc",
        username = "tom_runs",
        displayName = "Tom Adeyemi",
    )
    private val alex = FeedAuthorDto(
        userId = "bbbbbbbb-bbbb-4bbb-8bbb-dddddddddddd",
        username = "alex_swims",
        displayName = "Alex Rivera",
    )

    private var posts = mutableListOf(
        seeded(
            id = DemoState.POST_ID,
            author = maya,
            body = "Leg day done. The squat rack at Riverside Strength was free " +
                "for once. Anyone training there tomorrow morning?",
            hours = -2,
            reactions = 12,
            comments = 3,
        ),
        seeded(
            id = "66666666-6666-4666-8666-777777777777",
            author = tom,
            body = "Easy 5k along the canal at 9am on Saturday. All paces welcome.",
            hours = -6,
            reactions = 8,
            comments = 2,
        ),
        seeded(
            id = "66666666-6666-4666-8666-888888888888",
            author = alex,
            body = "First full 1k in the pool without stopping. It took a month.",
            hours = -26,
            reactions = 31,
            comments = 6,
            saved = true,
        ),
    )

    private var commentCounter = 0
    private var comments = mutableMapOf(
        DemoState.POST_ID to mutableListOf(
            comment(DemoState.POST_ID, maya, "I am in for 7am."),
            comment(DemoState.POST_ID, tom, "Save me a rack."),
        ),
        "66666666-6666-4666-8666-888888888888" to mutableListOf(
            comment("66666666-6666-4666-8666-888888888888", tom, "Huge progress."),
        ),
    )

    fun handle(call: DemoCall, state: DemoState): DemoReply? {
        val segments = call.segments()
        if (segments.firstOrNull() != "v1") return null

        if (segments.getOrNull(1) == "feed") {
            if (call.method != "GET") return null
            val scope = segments.getOrNull(2) ?: return null
            val data = if (scope == "saved") {
                posts.filter { it.viewerSaved }
            } else {
                posts
            }
            return DemoReply(
                body = toJson(FeedPage(data = data, page = CursorDto(hasMore = false))),
            )
        }

        if (segments.getOrNull(1) == "content" && segments.getOrNull(2) == "saved") {
            return DemoReply(
                body = toJson(
                    FeedPage(
                        data = posts.filter { it.viewerSaved },
                        page = CursorDto(hasMore = false),
                    ),
                ),
            )
        }

        if (segments.getOrNull(1) == "posts") return postRoutes(call, segments)
        if (segments.getOrNull(1) == "comments") {
            if (call.method == "DELETE" && segments.size == 3) {
                val id = segments[2]
                comments = comments
                    .mapValues { (_, list) -> list.filterNot { it.id == id }.toMutableList() }
                    .toMutableMap()
                return DemoReply(204)
            }
            return null
        }
        if (segments.getOrNull(1) == "reports" && call.method == "POST") {
            return DemoReply(201, toJson(mapOf("id" to nextId("eeeeeeee-eeee-4eee-8eee-"))))
        }
        if (segments.getOrNull(1) == "mutes" && call.method == "POST" && segments.size == 3) {
            return DemoReply(204)
        }
        if (segments.getOrNull(1) == "blocks" && call.method == "POST" && segments.size == 3) {
            return DemoReply(204)
        }
        return null
    }

    private fun postRoutes(call: DemoCall, segments: List<String>): DemoReply? {
        if (segments.size == 2) {
            if (call.method != "POST") return null
            val body = call.bodyString("body").orEmpty().trim()
            if (body.isBlank()) {
                return demoProblem(422, "validation_failed", "Write something first.")
            }
            val created = seeded(
                id = nextId("66666666-6666-4666-8666-"),
                author = FeedAuthorDto(
                    userId = VIEWER,
                    username = "demo_member",
                    displayName = "Demo Member",
                ),
                body = body,
                hours = 0,
                reactions = 0,
                comments = 0,
            )
            posts = (mutableListOf(created) + posts).toMutableList()
            return DemoReply(201, toJson(created))
        }

        val id = segments.getOrNull(2) ?: return null
        val post = posts.firstOrNull { it.id == id }
        if (segments.size == 3) {
            if (call.method == "DELETE") {
                posts = posts.filterNot { it.id == id }.toMutableList()
                return DemoReply(204)
            }
            return null
        }

        val action = segments.getOrNull(3) ?: return null
        return when (action) {
            "reactions" -> {
                val reacting = call.method == "POST"
                posts = posts
                    .map {
                        if (it.id != id) {
                            it
                        } else {
                            val previous = it.reactionCounts["like"] ?: 0
                            val next = if (reacting) previous else (previous - 1).coerceAtLeast(0)
                            it.copy(
                                viewerReacted = reacting,
                                reactionCounts = mapOf("like" to next),
                            )
                        }
                    }
                    .toMutableList()
                DemoReply(204)
            }
            "save" -> {
                val saving = call.method == "POST"
                posts = posts
                    .map { if (it.id == id) it.copy(viewerSaved = saving) else it }
                    .toMutableList()
                DemoReply(204)
            }
            "hide" -> {
                posts = posts.filterNot { it.id == id }.toMutableList()
                DemoReply(204)
            }
            "share" -> DemoReply(201, toJson(mapOf("id" to nextId("eeeeeeee-eeee-4eee-8eee-"))))
            "comments" -> when (call.method) {
                "GET" -> DemoReply(
                    body = toJson(
                        CommentPage(data = comments[id].orEmpty().toList()),
                    ),
                )
                "POST" -> {
                    val text = call.bodyString("body").orEmpty().trim()
                    if (text.isBlank()) {
                        demoProblem(422, "validation_failed", "Write a comment first.")
                    } else {
                        val created = comment(id, viewerAuthor(), text)
                        comments = comments.toMutableMap().apply {
                            put(id, (get(id).orEmpty() + created).toMutableList())
                        }
                        posts = posts
                            .map {
                                if (it.id == id) it.copy(commentCount = it.commentCount + 1) else it
                            }
                            .toMutableList()
                        DemoReply(201, toJson(created))
                    }
                }
                else -> null
            }
            else -> null
        }
    }

    private fun viewerAuthor() = FeedAuthorDto(
        userId = VIEWER,
        username = "demo_member",
        displayName = "Demo Member",
    )

    private fun seeded(
        id: String,
        author: FeedAuthorDto,
        body: String,
        hours: Long,
        reactions: Int,
        comments: Int,
        saved: Boolean = false,
    ) = PostDto(
        id = id,
        author = author,
        body = body,
        visibility = "public",
        reactionCounts = mapOf("like" to reactions),
        commentCount = comments,
        sharedCount = if (reactions > 0) 1 else 0,
        viewerSaved = saved,
        createdAt = demoTime(hours),
    )

    private fun comment(postId: String, author: FeedAuthorDto, body: String): CommentDto {
        commentCounter += 1
        return CommentDto(
            id = "66666666-6666-4666-8666-c" + commentCounter.toString().padStart(11, '0'),
            postId = postId,
            body = body,
            createdAt = demoTime(),
            author = author,
        )
    }

    private fun nextId(prefix: String): String {
        counter += 1
        return prefix + counter.toString().padStart(12, '0')
    }
}
