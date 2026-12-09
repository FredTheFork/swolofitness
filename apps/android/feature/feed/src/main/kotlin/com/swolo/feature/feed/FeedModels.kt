package com.swolo.feature.feed

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class FeedAuthorDto(
    @SerialName("user_id") val userId: String,
    val username: String = "",
    @SerialName("display_name") val displayName: String = "",
    @SerialName("avatar_url") val avatarUrl: String? = null,
    @SerialName("verified_professional") val verifiedProfessional: Boolean = false,
    val muted: Boolean? = null,
)

@Serializable
data class MediaVariantDto(
    val kind: String,
    val url: String,
    val width: Int? = null,
    val height: Int? = null,
)

@Serializable
data class PostMediaDto(
    val id: String,
    @SerialName("content_type") val contentType: String = "",
    val width: Int? = null,
    val height: Int? = null,
    @SerialName("duration_ms") val durationMs: Int? = null,
    @SerialName("moderation_state") val moderationState: String = "",
    val url: String? = null,
    val variants: List<MediaVariantDto> = emptyList(),
) {
    val isVideo: Boolean get() = contentType.startsWith("video/")
    val posterUrl: String? get() = variants.firstOrNull { it.kind == "poster" || it.kind == "thumb" }?.url
    val playbackUrl: String? get() = variants.firstOrNull { it.kind == "playback" }?.url ?: url
}

@Serializable
data class PostDto(
    val id: String,
    val author: FeedAuthorDto? = null,
    val body: String = "",
    val visibility: String = "public",
    val media: List<PostMediaDto> = emptyList(),
    @SerialName("club_id") val clubId: String? = null,
    @SerialName("crew_id") val crewId: String? = null,
    @SerialName("event_id") val eventId: String? = null,
    @SerialName("venue_id") val venueId: String? = null,
    @SerialName("activity_node_id") val activityNodeId: String? = null,
    val hashtags: List<String> = emptyList(),
    @SerialName("reaction_counts") val reactionCounts: Map<String, Int> = emptyMap(),
    @SerialName("comment_count") val commentCount: Int = 0,
    @SerialName("shared_count") val sharedCount: Int = 0,
    @SerialName("viewer_reacted") val viewerReacted: Boolean = false,
    @SerialName("viewer_saved") val viewerSaved: Boolean = false,
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("edited_at") val editedAt: String? = null,
) {
    val reactionTotal: Int get() = reactionCounts.values.sum()
}

@Serializable
data class FeedPage(
    val data: List<PostDto> = emptyList(),
    val page: CursorDto = CursorDto(),
)

@Serializable
data class CursorDto(
    @SerialName("next_cursor") val nextCursor: String? = null,
    @SerialName("has_more") val hasMore: Boolean = false,
    val limit: Int = 20,
)

@Serializable
data class CommentDto(
    val id: String,
    @SerialName("post_id") val postId: String,
    @SerialName("parent_comment_id") val parentCommentId: String? = null,
    val body: String,
    @SerialName("moderation_state") val moderationState: String = "",
    @SerialName("created_at") val createdAt: String = "",
    val author: FeedAuthorDto? = null,
)

@Serializable
data class CommentPage(val data: List<CommentDto> = emptyList())

@Serializable
data class CreatePostBody(
    val body: String,
    val visibility: String,
    @SerialName("media_ids") val mediaIds: List<String>? = null,
    @SerialName("venue_id") val venueId: String? = null,
    @SerialName("club_id") val clubId: String? = null,
    @SerialName("crew_id") val crewId: String? = null,
    @SerialName("event_id") val eventId: String? = null,
    @SerialName("activity_node_id") val activityNodeId: String? = null,
    val hashtags: List<String>? = null,
    @SerialName("mention_user_ids") val mentionUserIds: List<String>? = null,
)

@Serializable
data class CommentBody(
    val body: String,
    @SerialName("parent_comment_id") val parentCommentId: String? = null,
)

@Serializable
data class PostDraft(
    val body: String,
    val visibility: String,
    val media: List<Pair<ByteArray, String>>,
    val venueId: String? = null,
    val clubId: String? = null,
    val crewId: String? = null,
    val eventId: String? = null,
    val activityNodeId: String? = null,
    val hashtags: List<String> = emptyList(),
    val mentionUserIds: List<String> = emptyList(),
)

data class ReactionBody(@SerialName("reaction_type") val reactionType: String = "like")

@Serializable
data class ShareBody(@SerialName("destination_conversation_id") val conversationId: String? = null)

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
data class MediaAsset(val id: String, val status: String = "")
