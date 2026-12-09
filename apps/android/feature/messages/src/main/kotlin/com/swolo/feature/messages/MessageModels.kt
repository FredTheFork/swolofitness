package com.swolo.feature.messages

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class MemberDto(
    @SerialName("user_id") val userId: String,
    val username: String = "",
    @SerialName("display_name") val displayName: String = "",
    @SerialName("avatar_url") val avatarUrl: String? = null,
    @SerialName("verified_professional") val verifiedProfessional: Boolean = false,
    val role: String? = null,
)

@Serializable
data class ConversationDto(
    val id: String,
    val kind: String,
    val title: String? = null,
    val description: String? = null,
    @SerialName("avatar_url") val avatarUrl: String? = null,
    val members: List<MemberDto> = emptyList(),
    @SerialName("member_count") val memberCount: Int = 0,
    @SerialName("unread_count") val unreadCount: Int = 0,
    @SerialName("last_message_seq") val lastMessageSeq: Int = 0,
    @SerialName("last_read_seq") val lastReadSeq: Int = 0,
    @SerialName("last_message_preview") val lastMessagePreview: String? = null,
    @SerialName("muted_until") val mutedUntil: String? = null,
    @SerialName("notification_level") val notificationLevel: String = "all",
    val archived: Boolean = false,
    @SerialName("is_organiser_only") val isOrganiserOnly: Boolean = false,
    @SerialName("viewer_role") val viewerRole: String = "member",
    val viewer: String = "",
) {
    val displayTitle: String
        get() = title?.takeIf { it.isNotBlank() }
            ?: members.filter { it.userId != viewer }.joinToString(", ") { it.displayName }
                .ifBlank { "Conversation" }
    val isGroup: Boolean get() = kind != "direct"
}

@Serializable
data class ConversationPage(
    val data: List<ConversationDto> = emptyList(),
    val page: CursorDto = CursorDto(),
)

@Serializable
data class CursorDto(
    @SerialName("next_cursor") val nextCursor: String? = null,
    @SerialName("has_more") val hasMore: Boolean = false,
    val limit: Int = 20,
)

@Serializable
data class AttachmentDto(
    val id: String,
    @SerialName("content_type") val contentType: String = "",
    val width: Int? = null,
    val height: Int? = null,
    @SerialName("duration_ms") val durationMs: Int? = null,
    @SerialName("moderation_state") val moderationState: String = "",
    val url: String? = null,
) {
    val isVideo: Boolean get() = contentType.startsWith("video/")
}

@Serializable
data class MessageReactionDto(
    val reaction: String,
    val count: Int = 0,
    @SerialName("viewer_reacted") val viewerReacted: Boolean = false,
)

@Serializable
data class MessageDto(
    val id: String,
    @SerialName("conversation_id") val conversationId: String,
    val seq: Int,
    val sender: MemberDto? = null,
    val kind: String = "text",
    val body: String? = null,
    val attachments: List<AttachmentDto> = emptyList(),
    val reactions: List<MessageReactionDto> = emptyList(),
    @SerialName("reply_to_id") val replyToId: String? = null,
    @SerialName("moderation_state") val moderationState: String = "visible",
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("edited_at") val editedAt: String? = null,
    @SerialName("deleted_at") val deletedAt: String? = null,
) {
    val preview: String
        get() = deletedAt?.let { "Message deleted" }
            ?: body?.takeIf { it.isNotBlank() }
            ?: attachments.firstOrNull()?.let { if (it.isVideo) "[video]" else "[image]" }
            ?: "[message]"
}

@Serializable
data class MessagePage(
    val data: List<MessageDto> = emptyList(),
    val page: CursorDto = CursorDto(),
)

@Serializable
data class MessageRequestDto(
    val id: String,
    @SerialName("conversation_id") val conversationId: String,
    val requester: MemberDto? = null,
    val recipient: MemberDto? = null,
    val state: String = "pending",
    val title: String? = null,
    val preview: String? = null,
    @SerialName("created_at") val createdAt: String = "",
)

@Serializable
data class InviteDto(
    val id: String,
    @SerialName("conversation_id") val conversationId: String,
    val title: String? = null,
    val kind: String = "group",
    val inviter: MemberDto? = null,
    @SerialName("expires_at") val expiresAt: String = "",
)

@Serializable
data class RequestPage(val data: List<MessageRequestDto> = emptyList())

@Serializable
data class InvitePage(val data: List<InviteDto> = emptyList())

@Serializable
data class SendMessageBody(
    @SerialName("client_message_id") val clientMessageId: String,
    val kind: String,
    val body: String? = null,
    @SerialName("attachment_media_ids") val attachmentMediaIds: List<String>? = null,
    @SerialName("reply_to_id") val replyToId: String? = null,
)

@Serializable
data class CreateConversationBody(
    val kind: String,
    @SerialName("member_ids") val memberIds: List<String>,
    val subject: String? = null,
)

@Serializable
data class ReadBody(@SerialName("last_read_seq") val lastReadSeq: Int)

@Serializable
data class ArchiveBody(val archived: Boolean)

@Serializable
data class MuteBody(val muted: Boolean)

@Serializable
data class ReactionBody(val reaction: String = "like", val active: Boolean = true)

@Serializable
data class TicketBody(
    val purpose: String,
    @SerialName("content_type") val contentType: String,
    @SerialName("byte_size") val byteSize: Int,
    @SerialName("checksum_sha256") val checksumSha256: String,
)

@Serializable
data class UploadTicket(
    @SerialName("media_id") val mediaId: String,
    @SerialName("upload_url") val uploadUrl: String,
    val headers: Map<String, String> = emptyMap(),
)

@Serializable
data class MediaAsset(
    val id: String,
    val status: String,
)
