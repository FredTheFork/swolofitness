package com.swolo.feature.messages

import android.content.Context
import com.swolo.core.network.AccessTokenProvider
import com.swolo.core.network.ApiException
import com.swolo.core.network.ApiTransport
import java.net.URLEncoder
import java.security.MessageDigest
import java.util.UUID
import javax.inject.Inject
import kotlinx.serialization.SerialName
import javax.inject.Singleton

@Singleton
class MessagesRepository @Inject constructor(
    private val transport: ApiTransport,
    private val tokens: AccessTokenProvider,
    @dagger.hilt.android.qualifiers.ApplicationContext private val context: Context,
) {
    suspend fun conversations(archived: Boolean): ConversationPage =
        transport.getJson("v1/conversations?archived=$archived")

    suspend fun conversation(id: String): ConversationDto =
        transport.getJson("v1/conversations/${encode(id)}")

    suspend fun messages(
        conversationId: String,
        beforeSeq: Int? = null,
        afterSeq: Int? = null,
        limit: Int = 50,
    ): MessagePage {
        val query = buildString {
            append("?limit=$limit")
            beforeSeq?.let { append("&before_seq=$it") }
            afterSeq?.let { append("&after_seq=$it") }
        }
        return transport.getJson("v1/conversations/${encode(conversationId)}/messages$query")
    }

    suspend fun sendText(conversationId: String, text: String, replyToId: String? = null): MessageDto =
        transport.postJson(
            "v1/conversations/${encode(conversationId)}/messages",
            SendMessageBody(
                clientMessageId = UUID.randomUUID().toString(),
                kind = "text",
                body = text,
                replyToId = replyToId,
            ),
            expected = 201,
        )

    suspend fun sendImage(conversationId: String, bytes: ByteArray, contentType: String): MessageDto {
        val mediaId = upload(bytes, contentType)
        return transport.postJson(
            "v1/conversations/${encode(conversationId)}/messages",
            SendMessageBody(
                clientMessageId = UUID.randomUUID().toString(),
                kind = if (contentType.startsWith("video/")) "video" else "image",
                attachmentMediaIds = listOf(mediaId),
            ),
            expected = 201,
        )
    }

    suspend fun upload(bytes: ByteArray, contentType: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
            .joinToString("") { "%02x".format(it) }
        val ticket: UploadTicket = transport.postJson(
            "v1/media/uploads",
            TicketBody("message", contentType, bytes.size, digest),
            expected = 201,
        )
        transport.upload(ticket.uploadUrl, bytes, contentType)
        val asset: MediaAsset = transport.postJson(
            "v1/media/${encode(ticket.mediaId)}/complete",
            expected = 202,
        )
        check(asset.status == "ready") { "Media is still processing" }
        return asset.id
    }

    suspend fun markRead(conversationId: String, seq: Int) {
        transport.post(
            "v1/conversations/${encode(conversationId)}/read",
            transport.json.encodeToString(ReadBody(seq)),
            expected = 204,
        )
    }

    suspend fun edit(messageId: String, body: String): MessageDto =
        transport.patchJson("v1/messages/${encode(messageId)}", mapOf("body" to body))

    suspend fun delete(messageId: String) {
        transport.delete("v1/messages/${encode(messageId)}")
    }

    suspend fun react(messageId: String, active: Boolean) {
        transport.patch(
            "v1/messages/${encode(messageId)}/reactions",
            transport.json.encodeToString(ReactionBody(active = active)),
            expected = 204,
        )
    }

    suspend fun requests(): List<MessageRequestDto> =
        transport.getJson<RequestPage>("v1/message-requests?direction=incoming").data

    suspend fun invites(): List<InviteDto> =
        transport.getJson<InvitePage>("v1/conversation-invites").data

    suspend fun acceptRequest(id: String) {
        transport.post("v1/message-requests/${encode(id)}/accept", expected = 204)
    }

    suspend fun declineRequest(id: String) {
        transport.post("v1/message-requests/${encode(id)}/decline", expected = 204)
    }

    suspend fun acceptInvite(id: String): ConversationDto =
        transport.postJson("v1/conversation-invites/${encode(id)}/accept", expected = 201)

    suspend fun declineInvite(id: String) {
        transport.post("v1/conversation-invites/${encode(id)}/decline", expected = 204)
    }

    suspend fun createDirect(memberId: String): ConversationDto =
        transport.postJson(
            "v1/conversations",
            CreateConversationBody("direct", listOf(memberId)),
            expected = 201,
        )

    suspend fun createGroup(subject: String, memberIds: List<String>): ConversationDto =
        transport.postJson(
            "v1/conversations",
            CreateConversationBody("group", memberIds, subject),
            expected = 201,
        )

    suspend fun addMember(conversationId: String, userId: String) {
        transport.post(
            "v1/conversations/${encode(conversationId)}/members",
            transport.json.encodeToString(MemberBody(userId)),
            expected = 204,
        )
    }

    suspend fun inviteMember(conversationId: String, userId: String) {
        transport.post(
            "v1/conversations/${encode(conversationId)}/invites",
            transport.json.encodeToString(MemberBody(userId)),
            expected = 201,
        )
    }

    suspend fun setRole(conversationId: String, userId: String, role: String) {
        transport.patch(
            "v1/conversations/${encode(conversationId)}/members/${encode(userId)}",
            transport.json.encodeToString(RoleBody(role)),
            expected = 204,
        )
    }

    suspend fun removeMember(conversationId: String, userId: String) {
        transport.delete("v1/conversations/${encode(conversationId)}/members/${encode(userId)}")
    }

    suspend fun updateConversation(conversationId: String, subject: String) {
        transport.patch(
            "v1/conversations/${encode(conversationId)}",
            transport.json.encodeToString(ConversationUpdateBody(subject)),
            expected = 200,
        )
    }

    suspend fun leave(id: String) {
        transport.post("v1/conversations/${encode(id)}/leave", expected = 204)
    }

    suspend fun archive(id: String, archived: Boolean) {
        transport.post(
            "v1/conversations/${encode(id)}/archive",
            transport.json.encodeToString(ArchiveBody(archived)),
            expected = 204,
        )
    }

    suspend fun mute(id: String, muted: Boolean) {
        transport.patch(
            "v1/conversations/${encode(id)}/mute",
            transport.json.encodeToString(MuteBody(muted)),
            expected = 204,
        )
    }

    suspend fun block(userId: String) {
        transport.post("v1/blocks/${encode(userId)}", expected = 204)
    }

    suspend fun report(targetType: String, targetId: String, reason: String) {
        transport.post(
            "v1/reports",
            transport.json.encodeToString(
                ReportBody(
                    targetType = targetType,
                    targetId = targetId,
                    reason = reason,
                ),
            ),
            expected = 201,
        )
    }

    suspend fun token(): String = tokens.accessToken()

    fun installationId(): String {
        val preferences = context.getSharedPreferences("swolo_socket", Context.MODE_PRIVATE)
        val existing = preferences.getString("installation_id", null)
        if (existing != null) return existing
        val created = UUID.randomUUID().toString()
        preferences.edit().putString("installation_id", created).apply()
        return created
    }

    fun message(error: Throwable): String {
        if (error is ApiException) {
            error.problemDetail?.let { return it }
            return when (error.status) {
                401 -> "Your session ended. Sign in again."
                403 -> "You do not have permission for this conversation."
                404 -> "That conversation is no longer available."
                409 -> "That action conflicts with a newer change. Refresh and try again."
                422 -> "Check the message and try again."
                429 -> "Too many messages. Wait a moment and try again."
                0 -> "No connection. Check your network and try again."
                else -> "The messaging request failed (${error.status})."
            }
        }
        return error.message ?: "The messaging request failed."
    }

    private fun encode(value: String): String = URLEncoder.encode(value, "UTF-8")

    @kotlinx.serialization.Serializable
    private data class MemberBody(@SerialName("user_id") val userId: String)

    @kotlinx.serialization.Serializable
    private data class RoleBody(val role: String)

    @kotlinx.serialization.Serializable
    private data class ConversationUpdateBody(val subject: String)

    @kotlinx.serialization.Serializable
    private data class ReportBody(
        @kotlinx.serialization.SerialName("target_type") val targetType: String,
        @kotlinx.serialization.SerialName("target_id") val targetId: String,
        val reason: String,
    )
}
