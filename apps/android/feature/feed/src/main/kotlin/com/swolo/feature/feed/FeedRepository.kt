package com.swolo.feature.feed

import com.swolo.core.network.ApiException
import com.swolo.core.network.ApiTransport
import java.net.URLEncoder
import java.security.MessageDigest
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class FeedRepository @Inject constructor(private val transport: ApiTransport) {
    suspend fun feed(scope: String, cursor: String? = null): FeedPage {
        val suffix = cursor?.let { "?cursor=${encode(it)}" } ?: ""
        return transport.getJson("v1/feed/${encode(scope)}$suffix")
    }

    /** Posts this member saved. The API reuses the feed item shape. */
    suspend fun saved(cursor: String? = null): FeedPage {
        val suffix = cursor?.let { "?cursor=${encode(it)}" } ?: ""
        return transport.getJson("v1/content/saved$suffix")
    }

    suspend fun createPost(
        body: String,
        visibility: String,
        media: List<Pair<ByteArray, String>>,
        venueId: String? = null,
        clubId: String? = null,
        crewId: String? = null,
        eventId: String? = null,
        activityNodeId: String? = null,
        hashtags: List<String> = emptyList(),
        mentionUserIds: List<String> = emptyList(),
    ): PostDto {
        val mediaIds = media.map { (bytes, contentType) -> upload(bytes, contentType) }
        return transport.postJson(
            "v1/posts",
            CreatePostBody(
                body = body,
                visibility = visibility,
                mediaIds = mediaIds.ifEmpty { null },
                venueId = venueId,
                clubId = clubId,
                crewId = crewId,
                eventId = eventId,
                activityNodeId = activityNodeId,
                hashtags = hashtags.ifEmpty { null },
                mentionUserIds = mentionUserIds.ifEmpty { null },
            ),
            expected = 201,
        )
    }

    suspend fun upload(bytes: ByteArray, contentType: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
            .joinToString("") { "%02x".format(it) }
        val ticket: UploadTicket = transport.postJson(
            "v1/media/uploads",
            TicketBody("post", contentType, bytes.size, digest),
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

    suspend fun react(post: PostDto) {
        if (post.viewerReacted) {
            transport.delete("v1/posts/${encode(post.id)}/reactions/like")
        } else {
            transport.post(
                "v1/posts/${encode(post.id)}/reactions",
                transport.json.encodeToString(ReactionBody()),
                expected = 204,
            )
        }
    }

    suspend fun save(post: PostDto) {
        if (post.viewerSaved) {
            transport.delete("v1/posts/${encode(post.id)}/save")
        } else {
            transport.post("v1/posts/${encode(post.id)}/save", expected = 204)
        }
    }

    suspend fun hide(post: PostDto) {
        transport.post("v1/posts/${encode(post.id)}/hide", expected = 204)
    }

    suspend fun delete(post: PostDto) {
        transport.delete("v1/posts/${encode(post.id)}")
    }

    suspend fun share(post: PostDto, conversationId: String) {
        transport.post(
            "v1/posts/${encode(post.id)}/share",
            transport.json.encodeToString(ShareBody(conversationId)),
            expected = 201,
        )
    }

    suspend fun comments(postId: String): List<CommentDto> =
        transport.getJson<CommentPage>("v1/posts/${encode(postId)}/comments").data

    suspend fun comment(postId: String, body: String, parentId: String? = null): CommentDto =
        transport.postJson(
            "v1/posts/${encode(postId)}/comments",
            CommentBody(body, parentId),
            expected = 201,
        )

    suspend fun deleteComment(commentId: String) {
        transport.delete("v1/comments/${encode(commentId)}")
    }

    suspend fun mute(userId: String) {
        transport.post("v1/mutes/${encode(userId)}", expected = 204)
    }

    suspend fun block(userId: String) {
        transport.post("v1/blocks/${encode(userId)}", expected = 204)
    }

    suspend fun report(post: PostDto) {
        transport.post(
            "v1/reports",
            transport.json.encodeToString(
                ReportBody("post", post.id, "inappropriate"),
            ),
            expected = 201,
        )
    }

    fun message(error: Throwable): String {
        if (error is ApiException) {
            error.problemDetail?.let { return it }
            return when (error.status) {
                401 -> "Your session ended. Sign in again."
                403 -> "You cannot see this content."
                404 -> "That post is no longer available."
                422 -> "The post was rejected by the baseline moderation check."
                429 -> "Too many requests. Wait a moment and try again."
                0 -> "No connection. Check your network and try again."
                else -> "The feed request failed (${error.status})."
            }
        }
        return error.message ?: "The feed request failed."
    }

    private fun encode(value: String): String = URLEncoder.encode(value, "UTF-8")

    @kotlinx.serialization.Serializable
    private data class ReportBody(
        @kotlinx.serialization.SerialName("target_type") val targetType: String,
        @kotlinx.serialization.SerialName("target_id") val targetId: String,
        val reason: String,
    )
}
