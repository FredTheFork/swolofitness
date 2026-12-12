package com.swolo.app.demo

import com.swolo.feature.moments.MomentAuthorDto
import com.swolo.feature.moments.MomentCommentDto
import com.swolo.feature.moments.MomentCommentPage
import com.swolo.feature.moments.MomentDto
import com.swolo.feature.moments.MomentMediaDto
import com.swolo.feature.moments.MomentPage
import com.swolo.feature.moments.PromptDto
import com.swolo.feature.moments.PromptPage

/**
 * TEMPORARY sample Moments for TEST MODE. Images have no URL, so the UI shows
 * its own empty-photo treatment and never opens a network connection.
 */
object DemoMoments {
    private val lock = Any()
    private var seeded = false
    private var sequence = 0
    private val moments = mutableListOf<MomentDto>()
    private val comments = mutableMapOf<String, MutableList<MomentCommentDto>>()

    fun handle(call: DemoCall, state: DemoState): DemoReply? = synchronized(lock) {
        ensureSeeded()
        val s = call.segments()
        when {
            s == listOf("v1", "moments") && call.method == "GET" ->
                DemoReply(
                    200,
                    toJson(MomentPage(data = moments.toList())),
                )

            s == listOf("v1", "moments", "prompt") && call.method == "GET" ->
                DemoReply(200, toJson(PromptPage(prompt())))

            s == listOf("v1", "moments") && call.method == "POST" ->
                publish(call)

            s.size == 4 && s[0] == "v1" && s[1] == "moments" &&
                s[3] == "reactions" && call.method == "POST" ->
                react(s[2])

            s.size == 4 && s[0] == "v1" && s[1] == "moments" &&
                s[3] == "comments" && call.method == "GET" ->
                DemoReply(200, toJson(MomentCommentPage(comments[s[2]].orEmpty().toList())))

            s.size == 4 && s[0] == "v1" && s[1] == "moments" &&
                s[3] == "comments" && call.method == "POST" ->
                comment(s[2], call)

            s.size == 3 && s[0] == "v1" && s[1] == "moment-comments" &&
                call.method == "DELETE" -> {
                comments.values.forEach { list -> list.removeAll { it.id == s[2] } }
                DemoReply(204)
            }

            s.size == 3 && s[0] == "v1" && s[1] == "moments" && call.method == "DELETE" -> {
                moments.removeAll { it.id == s[2] }
                comments.remove(s[2])
                DemoReply(204)
            }

            // Reports are shared by several surfaces and are owned by the
            // fallback handler.
            else -> null
        }
    }

    private fun ensureSeeded() {
        if (seeded) return
        seeded = true
        moments += MomentDto(
            id = DemoState.MOMENT_ID,
            author = viewer(),
            caption = "Sunrise run along the river. Cold, but worth it.",
            captureMode = "dual",
            visibility = "followers",
            media = listOf(
                MomentMediaDto(id = "demo-moment-media-1", lens = "rear"),
                MomentMediaDto(id = "demo-moment-media-2", lens = "front"),
            ),
            reactionCount = 12,
            commentCount = 2,
            capturedAt = demoTime(-3),
            createdAt = demoTime(-3),
        )
        moments += MomentDto(
            id = nextId(),
            author = author("sam_lifts", "Sam Okoye"),
            caption = "New deadlift best. The bar felt light today.",
            captureMode = "single",
            visibility = "connections",
            media = listOf(MomentMediaDto(id = "demo-moment-media-3", lens = "rear")),
            reactionCount = 7,
            commentCount = 0,
            capturedAt = demoTime(-9),
            createdAt = demoTime(-9),
        )
        moments += MomentDto(
            id = nextId(),
            author = author("yoga_ana", "Ana Ruiz"),
            caption = "Five minutes of breathing before the class.",
            captureMode = "single",
            visibility = "public",
            media = listOf(MomentMediaDto(id = "demo-moment-media-4", lens = "front")),
            reactionCount = 3,
            commentCount = 1,
            capturedAt = demoTime(-22),
            createdAt = demoTime(-22),
        )
        comments[DemoState.MOMENT_ID] = mutableListOf(
            MomentCommentDto(
                id = nextId(),
                author = author("sam_lifts", "Sam Okoye"),
                body = "That view is worth the alarm.",
                createdAt = demoTime(-2),
            ),
        )
    }

    private fun publish(call: DemoCall): DemoReply {
        val created = MomentDto(
            id = nextId(),
            author = viewer(),
            caption = call.bodyString("caption"),
            captureMode = call.bodyString("capture_mode") ?: "single",
            visibility = call.bodyString("visibility") ?: "followers",
            media = listOf(MomentMediaDto(id = "demo-moment-media-new", lens = "rear")),
            capturedAt = demoTime(0),
            createdAt = demoTime(0),
        )
        moments.add(0, created)
        return DemoReply(201, toJson(created))
    }

    private fun react(id: String): DemoReply {
        val index = moments.indexOfFirst { it.id == id }
        if (index >= 0) {
            val current = moments[index]
            moments[index] = current.copy(
                viewerReacted = !current.viewerReacted,
                reactionCount = (current.reactionCount + if (current.viewerReacted) -1 else 1)
                    .coerceAtLeast(0),
            )
        }
        return DemoReply(204)
    }

    private fun comment(momentId: String, call: DemoCall): DemoReply {
        val created = MomentCommentDto(
            id = nextId(),
            author = viewer(),
            body = call.bodyString("body") ?: "Nice one.",
            createdAt = demoTime(0),
        )
        comments.getOrPut(momentId) { mutableListOf() }.add(created)
        val index = moments.indexOfFirst { it.id == momentId }
        if (index >= 0) {
            moments[index] = moments[index].copy(commentCount = moments[index].commentCount + 1)
        }
        return DemoReply(201, toJson(created))
    }

    private fun prompt(): PromptDto = PromptDto(
        id = "demo-prompt-1",
        text = "Show the view from your last session.",
        activeFrom = demoTime(-24),
        activeTo = demoTime(24),
        audience = "public",
    )

    private fun viewer() = MomentAuthorDto(
        userId = DemoState.VIEWER_ID,
        username = "demo_member",
        displayName = "Demo Member",
    )

    private fun author(username: String, displayName: String) = MomentAuthorDto(
        userId = DemoState.MEMBER_ID,
        username = username,
        displayName = displayName,
    )

    private fun nextId(): String = "88888888-8888-4888-8888-%012d".format(++sequence)
}
