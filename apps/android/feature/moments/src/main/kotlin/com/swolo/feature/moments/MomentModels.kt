package com.swolo.feature.moments

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class MomentAuthorDto(
    @SerialName("user_id") val userId: String,
    val username: String = "",
    @SerialName("display_name") val displayName: String = "",
    @SerialName("avatar_url") val avatarUrl: String? = null,
    @SerialName("verified_professional") val verifiedProfessional: Boolean = false,
)

@Serializable
data class MomentMediaDto(
    val id: String,
    val lens: String = "",
    @SerialName("content_type") val contentType: String = "image/jpeg",
    val width: Int? = null,
    val height: Int? = null,
    @SerialName("duration_ms") val durationMs: Int? = null,
    val url: String? = null,
)

@Serializable
data class MomentDto(
    val id: String,
    val author: MomentAuthorDto? = null,
    @SerialName("prompt_id") val promptId: String? = null,
    @SerialName("club_id") val clubId: String? = null,
    val caption: String? = null,
    @SerialName("capture_mode") val captureMode: String = "single",
    val visibility: String = "followers",
    val media: List<MomentMediaDto> = emptyList(),
    @SerialName("reaction_count") val reactionCount: Int = 0,
    @SerialName("comment_count") val commentCount: Int = 0,
    @SerialName("viewer_reacted") val viewerReacted: Boolean = false,
    @SerialName("captured_at") val capturedAt: String = "",
    @SerialName("created_at") val createdAt: String = "",
)

@Serializable
data class MomentPage(
    val data: List<MomentDto> = emptyList(),
    val page: CursorDto = CursorDto(),
)

@Serializable
data class CursorDto(
    @SerialName("next_cursor") val nextCursor: String? = null,
    @SerialName("has_more") val hasMore: Boolean = false,
    val limit: Int = 20,
)

@Serializable
data class PromptDto(
    val id: String,
    val text: String,
    @SerialName("active_from") val activeFrom: String = "",
    @SerialName("active_to") val activeTo: String? = null,
    val audience: String = "public",
)

@Serializable
data class PromptPage(val data: PromptDto? = null)

@Serializable
data class MomentCommentDto(
    val id: String,
    val author: MomentAuthorDto? = null,
    val body: String,
    @SerialName("created_at") val createdAt: String = "",
)

@Serializable
data class MomentCommentPage(val data: List<MomentCommentDto> = emptyList())

@Serializable
data class CreateMomentBody(
    @SerialName("capture_mode") val captureMode: String,
    @SerialName("media_ids") val mediaIds: List<String>,
    @SerialName("media_lenses") val mediaLenses: List<String>,
    val visibility: String,
    val caption: String? = null,
    @SerialName("captured_at") val capturedAt: String,
    @SerialName("prompt_id") val promptId: String? = null,
    @SerialName("club_id") val clubId: String? = null,
)

@Serializable
data class MomentCommentBody(val body: String)

@Serializable
data class MomentReactionBody(val reaction: String = "like", val active: Boolean = true)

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

data class CapturedMoment(
    val front: ByteArray?,
    val rear: ByteArray?,
    val mode: String,
    val capturedAt: String,
)
