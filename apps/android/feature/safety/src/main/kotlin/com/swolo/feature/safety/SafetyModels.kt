package com.swolo.feature.safety

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class SafetyProfile(
    @SerialName("user_id") val userId: String,
    val username: String,
    @SerialName("display_name") val displayName: String,
    @SerialName("avatar_url") val avatarUrl: String? = null,
)

@Serializable
data class BlockedMember(
    val profile: SafetyProfile,
    @SerialName("blocked_at") val blockedAt: String,
    val reason: String? = null,
)

@Serializable
data class BlockedPage(val data: List<BlockedMember> = emptyList())

@Serializable
data class ReportBody(
    @SerialName("target_type") val targetType: String,
    @SerialName("target_id") val targetId: String,
    val reason: String,
    val detail: String? = null,
)

@Serializable
data class ReportCreated(
    val id: String,
    val state: String = "open",
)

@Serializable
data class TrustedContact(
    val id: String,
    val name: String,
    val relationship: String? = null,
    val email: String? = null,
    val phone: String? = null,
    @SerialName("consent_confirmed") val consentConfirmed: Boolean = false,
    @SerialName("created_at") val createdAt: String = "",
)

@Serializable
data class TrustedContactPage(val data: List<TrustedContact> = emptyList())

@Serializable
data class TrustedContactBody(
    val name: String,
    val relationship: String? = null,
    val email: String? = null,
    val phone: String? = null,
)

@Serializable
data class SafetyShare(
    val id: String,
    @SerialName("event_id") val eventId: String,
    @SerialName("trusted_contact_id") val trustedContactId: String,
    @SerialName("share_expires_at") val shareExpiresAt: String? = null,
    @SerialName("revoked_at") val revokedAt: String? = null,
)

@Serializable
data class SafetyShareBody(@SerialName("trusted_contact_id") val trustedContactId: String)

@Serializable
data class Appeal(
    val id: String,
    @SerialName("decision_id") val decisionId: String,
    val state: String = "open",
    val body: String = "",
    @SerialName("resolution_note") val resolutionNote: String? = null,
    @SerialName("created_at") val createdAt: String = "",
)

@Serializable
data class AppealPage(val data: List<Appeal> = emptyList())

@Serializable
data class AppealBody(
    @SerialName("decision_id") val decisionId: String,
    val body: String,
)

@Serializable
data class PrivacyRequest(
    val id: String,
    val kind: String,
    val body: String,
    val state: String,
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("resolved_at") val resolvedAt: String? = null,
)

@Serializable
data class PrivacyRequestPage(val data: List<PrivacyRequest> = emptyList())

@Serializable
data class PrivacyRequestBody(
    val kind: String,
    val body: String,
)

val REPORT_TARGET_TYPES = listOf(
    "user", "profile", "post", "comment", "message", "moment",
    "club", "crew", "event", "venue", "professional", "booking_review",
)

val REPORT_REASONS = listOf(
    "harassment",
    "spam",
    "hate_speech",
    "threats",
    "bullying",
    "scam",
    "impersonation",
    "sexual_content",
    "non_consensual_imagery",
    "dangerous_meetup",
    "illegal_content",
    "intellectual_property",
    "other",
)

val PRIVACY_KINDS = listOf(
    "access", "correction", "erasure", "portability", "objection",
    "restriction", "complaint", "other",
)
