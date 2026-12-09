package com.swolo.feature.moments

import com.swolo.core.network.ApiException
import com.swolo.core.network.ApiTransport
import java.net.URLEncoder
import java.security.MessageDigest
import java.time.Instant
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class MomentRepository @Inject constructor(private val transport: ApiTransport) {
    suspend fun list(clubId: String? = null, cursor: String? = null): MomentPage {
        val params = buildList {
            clubId?.let { add("club_id=${encode(it)}") }
            cursor?.let { add("cursor=${encode(it)}") }
        }
        val suffix = if (params.isEmpty()) "" else params.joinToString(prefix = "?", separator = "&")
        return transport.getJson("v1/moments$suffix")
    }

    suspend fun prompt(clubId: String? = null): PromptDto? {
        val suffix = clubId?.let { "?club_id=${encode(it)}" } ?: ""
        return transport.getJson<PromptPage>("v1/moments/prompt$suffix").data
    }

    suspend fun publish(
        capture: CapturedMoment,
        visibility: String,
        caption: String?,
        promptId: String?,
        clubId: String?,
    ): MomentDto {
        val media = buildList {
            capture.front?.let { add(it to "front") }
            capture.rear?.let { add(it to "rear") }
        }
        require(media.isNotEmpty()) { "A Moment needs at least one photo" }
        val ids = media.map { (bytes, _) -> upload(bytes) }
        return transport.postJson(
            "v1/moments",
            CreateMomentBody(
                captureMode = capture.mode,
                mediaIds = ids,
                mediaLenses = media.map { it.second },
                visibility = visibility,
                caption = caption?.trim()?.ifBlank { null },
                capturedAt = capture.capturedAt,
                promptId = promptId,
                clubId = clubId,
            ),
            expected = 201,
        )
    }

    suspend fun upload(bytes: ByteArray): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
            .joinToString("") { "%02x".format(it) }
        val ticket: UploadTicket = transport.postJson(
            "v1/media/uploads",
            TicketBody("moment", "image/jpeg", bytes.size, digest),
            expected = 201,
        )
        transport.upload(ticket.uploadUrl, bytes, "image/jpeg")
        val asset: MediaAsset = transport.postJson(
            "v1/media/${encode(ticket.mediaId)}/complete",
            expected = 202,
        )
        check(asset.status == "ready") { "Moment photo is still processing" }
        return asset.id
    }

    suspend fun react(id: String, active: Boolean = true) {
        transport.post(
            "v1/moments/${encode(id)}/reactions",
            transport.json.encodeToString(MomentReactionBody(active = active)),
            expected = 204,
        )
    }

    suspend fun comments(id: String): List<MomentCommentDto> =
        transport.getJson<MomentCommentPage>("v1/moments/${encode(id)}/comments").data

    suspend fun comment(id: String, body: String): MomentCommentDto =
        transport.postJson(
            "v1/moments/${encode(id)}/comments",
            MomentCommentBody(body),
            expected = 201,
        )

    suspend fun deleteComment(id: String) {
        transport.delete("v1/moment-comments/${encode(id)}")
    }

    suspend fun delete(id: String) {
        transport.delete("v1/moments/${encode(id)}")
    }

    suspend fun report(id: String) {
        transport.post(
            "v1/reports",
            transport.json.encodeToString(
                ReportBody("moment", id, "inappropriate"),
            ),
            expected = 201,
        )
    }

    fun message(error: Throwable): String {
        if (error is ApiException) {
            error.problemDetail?.let { return it }
            return when (error.status) {
                401 -> "Your session ended. Sign in again."
                403 -> "This Moment is not available to you."
                404 -> "That Moment is no longer available."
                422 -> "The Moment was rejected by the baseline moderation check."
                429 -> "Too many requests. Wait a moment and try again."
                0 -> "No connection. Check your network and try again."
                else -> "The Moments request failed (${error.status})."
            }
        }
        return error.message ?: "The Moments request failed."
    }

    fun now(): String = Instant.now().toString()

    private fun encode(value: String): String = URLEncoder.encode(value, "UTF-8")

    @kotlinx.serialization.Serializable
    private data class ReportBody(
        @kotlinx.serialization.SerialName("target_type") val targetType: String,
        @kotlinx.serialization.SerialName("target_id") val targetId: String,
        val reason: String,
    )
}
