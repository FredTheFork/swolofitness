package com.swolo.app.demo

import com.swolo.feature.messages.ConversationDto
import com.swolo.feature.messages.ConversationPage
import com.swolo.feature.messages.CursorDto
import com.swolo.feature.messages.InviteDto
import com.swolo.feature.messages.InvitePage
import com.swolo.feature.messages.MemberDto
import com.swolo.feature.messages.MessageDto
import com.swolo.feature.messages.MessagePage
import com.swolo.feature.messages.MessageRequestDto
import com.swolo.feature.messages.RequestPage

/**
 * TEMPORARY sample conversations for TEST MODE. It answers the message routes
 * locally so the Messages tab works with no server. Not used in release builds.
 */
object DemoMessages {
    private const val VIEWER = DemoState.VIEWER_ID
    private val maya = MemberDto(
        userId = DemoState.MEMBER_ID,
        username = "maya_lifts",
        displayName = "Maya Chen",
    )
    private val tom = MemberDto(
        userId = "bbbbbbbb-bbbb-4bbb-8bbb-cccccccccccc",
        username = "tom_runs",
        displayName = "Tom Adeyemi",
    )
    private var counter = 0

    private var conversations = mutableListOf(
        ConversationDto(
            id = DemoState.CONVERSATION_ID,
            kind = "direct",
            members = listOf(viewer(), maya),
            memberCount = 2,
            unreadCount = 1,
            lastMessageSeq = 3,
            lastReadSeq = 2,
            lastMessagePreview = "See you at the gym at six?",
            viewer = VIEWER,
        ),
        ConversationDto(
            id = "77777777-7777-4777-8777-888888888888",
            kind = "group",
            title = "Saturday run crew",
            members = listOf(viewer(), maya, tom),
            memberCount = 3,
            unreadCount = 0,
            lastMessageSeq = 2,
            lastReadSeq = 2,
            lastMessagePreview = "Tom: Easy 5k, 9am.",
            viewer = VIEWER,
        ),
        ConversationDto(
            id = "77777777-7777-4777-8777-999999999999",
            kind = "direct",
            members = listOf(viewer(), tom),
            memberCount = 2,
            unreadCount = 0,
            lastMessageSeq = 1,
            lastReadSeq = 1,
            lastMessagePreview = "Nice session today.",
            viewer = VIEWER,
        ),
    )

    private var messages = mutableListOf(
        message(DemoState.CONVERSATION_ID, 1, maya, "Morning! Are you training today?", -5),
        message(DemoState.CONVERSATION_ID, 2, viewer(), "Yes, legs at the gym after work.", -4),
        message(DemoState.CONVERSATION_ID, 3, maya, "See you at the gym at six?", -1),
        message("77777777-7777-4777-8777-888888888888", 1, viewer(), "Who is running this Saturday?", -26),
        message("77777777-7777-4777-8777-888888888888", 2, tom, "Easy 5k, 9am.", -25),
        message("77777777-7777-4777-8777-999999999999", 1, tom, "Nice session today.", -30),
    )

    private val requests = mutableListOf(
        MessageRequestDto(
            id = "77777777-7777-4777-8777-aaaaaaaaaaaa",
            conversationId = "77777777-7777-4777-8777-bbbbbbbbbbbb",
            requester = MemberDto(
                userId = "bbbbbbbb-bbbb-4bbb-8bbb-dddddddddddd",
                username = "alex_swims",
                displayName = "Alex Rivera",
            ),
            state = "pending",
            title = "Alex Rivera",
            preview = "Hi, we met at the pool. Want to swim laps sometime?",
            createdAt = demoTime(-9),
        ),
    )

    private val invites = mutableListOf(
        InviteDto(
            id = "77777777-7777-4777-8777-cccccccccccc",
            conversationId = "77777777-7777-4777-8777-999999999999",
            title = "Sunday climbing group",
            kind = "group",
            inviter = maya,
            expiresAt = demoTime(72),
        ),
    )

    fun handle(call: DemoCall, state: DemoState): DemoReply? {
        val segments = call.segments()
        if (segments.firstOrNull() != "v1") return null

        if (segments.getOrNull(1) == "conversations") return conversationRoutes(call, segments)
        if (segments.getOrNull(1) == "messages") return messageActions(call, segments)
        if (segments.getOrNull(1) == "message-requests") return requests(call, segments)
        if (segments.getOrNull(1) == "conversation-invites") return inviteActions(call, segments)
        if (segments.getOrNull(1) == "blocks" && segments.size == 3 && call.method == "POST") {
            return DemoReply(204)
        }
        return null
    }

    private fun conversationRoutes(call: DemoCall, segments: List<String>): DemoReply? {
        // /v1/conversations
        if (segments.size == 2) {
            return when (call.method) {
                "GET" -> {
                    val archived = call.param("archived") == "true"
                    DemoReply(
                        body = toJson(
                            ConversationPage(
                                data = conversations.filter { it.archived == archived },
                                page = CursorDto(),
                            ),
                        ),
                    )
                }
                "POST" -> {
                    val kind = call.bodyString("kind") ?: "direct"
                    val created = ConversationDto(
                        id = nextId("77777777-7777-4777-8777-"),
                        kind = kind,
                        title = call.bodyString("subject"),
                        members = listOf(viewer(), maya),
                        memberCount = 2,
                        viewer = VIEWER,
                    )
                    conversations = (mutableListOf(created) + conversations).toMutableList()
                    DemoReply(201, toJson(created))
                }
                else -> null
            }
        }

        val id = segments.getOrNull(2) ?: return null
        val conversation = conversations.firstOrNull { it.id == id }
        if (segments.size == 3) {
            return when (call.method) {
                "GET" -> conversation?.let { DemoReply(body = toJson(it)) }
                "PATCH" -> {
                    val updated = conversation
                    if (updated == null) {
                        demoProblem(404, "not_found", "That conversation is not available.")
                    } else {
                        val next = updated.copy(title = call.bodyString("subject") ?: updated.title)
                        conversations = conversations.map { if (it.id == id) next else it }.toMutableList()
                        DemoReply(body = toJson(next))
                    }
                }
                else -> null
            }
        }

        val action = segments.getOrNull(3) ?: return null
        return when (action) {
            "messages" -> when (call.method) {
                "GET" -> {
                    val before = call.param("before_seq")?.toIntOrNull()
                    val after = call.param("after_seq")?.toIntOrNull()
                    val page = messages
                        .filter { it.conversationId == id }
                        .filter { before == null || it.seq < before }
                        .filter { after == null || it.seq > after }
                        .sortedBy { it.seq }
                    DemoReply(body = toJson(MessagePage(data = page, page = CursorDto())))
                }
                "POST" -> {
                    val text = call.bodyString("body").orEmpty()
                    val kind = call.bodyString("kind") ?: "text"
                    val seq = (messages.filter { it.conversationId == id }.maxOfOrNull { it.seq } ?: 0) + 1
                    val created = MessageDto(
                        id = nextId("77777777-7777-4777-8777-"),
                        conversationId = id,
                        seq = seq,
                        sender = viewer(),
                        kind = kind,
                        body = text,
                        createdAt = demoTime(),
                    )
                    messages = (messages + created).toMutableList()
                    val updated = conversation?.copy(
                        lastMessageSeq = seq,
                        lastReadSeq = seq,
                        lastMessagePreview = text,
                        unreadCount = 0,
                    )
                    if (updated != null) {
                        conversations = conversations.map { if (it.id == id) updated else it }.toMutableList()
                    }
                    DemoReply(201, toJson(created))
                }
                else -> null
            }
            "read" -> DemoReply(204)
            "leave" -> {
                conversations = conversations.filterNot { it.id == id }.toMutableList()
                DemoReply(204)
            }
            "archive" -> {
                val archived = call.bodyString("archived") == "true"
                conversations = conversations
                    .map { if (it.id == id) it.copy(archived = archived) else it }
                    .toMutableList()
                DemoReply(204)
            }
            "mute" -> DemoReply(204)
            "members" -> DemoReply(204)
            "invites" -> DemoReply(201, toJson(mapOf("id" to nextId("77777777-7777-4777-8777-"))))
            else -> null
        }
    }

    private fun messageActions(call: DemoCall, segments: List<String>): DemoReply? {
        val id = segments.getOrNull(2) ?: return null
        if (segments.size == 3 && call.method == "DELETE") {
            messages = messages.filterNot { it.id == id }.toMutableList()
            return DemoReply(204)
        }
        if (segments.size == 3 && call.method == "PATCH") {
            val body = call.bodyString("body") ?: return DemoReply(204)
            val existing = messages.firstOrNull { it.id == id } ?: return DemoReply(204)
            val updated = existing.copy(body = body, editedAt = demoTime())
            messages = messages.map { if (it.id == id) updated else it }.toMutableList()
            return DemoReply(body = toJson(updated))
        }
        if (segments.getOrNull(3) == "reactions" && call.method == "PATCH") {
            return DemoReply(204)
        }
        return null
    }

    private fun requests(call: DemoCall, segments: List<String>): DemoReply? {
        if (segments.size == 2 && call.method == "GET") {
            return DemoReply(body = toJson(RequestPage(data = requests.toList())))
        }
        if (segments.size == 4) {
            val id = segments[2]
            requests.removeAll { it.id == id }
            return DemoReply(204)
        }
        return null
    }

    private fun inviteActions(call: DemoCall, segments: List<String>): DemoReply? {
        if (segments.size == 2 && call.method == "GET") {
            return DemoReply(body = toJson(InvitePage(data = invites.toList())))
        }
        if (segments.size >= 4) {
            val id = segments[2]
            val action = segments[3]
            val invite = invites.firstOrNull { it.id == id }
            if (action == "decline") {
                invites.removeAll { it.id == id }
                return DemoReply(204)
            }
            if (action == "accept") {
                invites.removeAll { it.id == id }
                val conversation = conversations.firstOrNull { it.id == invite?.conversationId }
                return if (invite != null && conversation != null) {
                    DemoReply(201, toJson(conversation))
                } else {
                    demoProblem(404, "not_found", "That invitation is no longer available.")
                }
            }
        }
        return null
    }

    private fun viewer() = MemberDto(
        userId = VIEWER,
        username = "demo_member",
        displayName = "Demo Member",
    )

    private fun message(
        conversationId: String,
        seq: Int,
        sender: MemberDto,
        body: String,
        hours: Long,
    ) = MessageDto(
        id = "$conversationId-$seq",
        conversationId = conversationId,
        seq = seq,
        sender = sender,
        body = body,
        createdAt = demoTime(hours),
    )

    private fun nextId(prefix: String): String {
        counter += 1
        return prefix + counter.toString().padStart(12, '0')
    }
}
