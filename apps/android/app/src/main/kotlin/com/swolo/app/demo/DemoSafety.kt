package com.swolo.app.demo

import com.swolo.feature.safety.Appeal
import com.swolo.feature.safety.AppealPage
import com.swolo.feature.safety.BlockedMember
import com.swolo.feature.safety.BlockedPage
import com.swolo.feature.safety.PrivacyRequest
import com.swolo.feature.safety.PrivacyRequestPage
import com.swolo.feature.safety.ReportCreated
import com.swolo.feature.safety.SafetyProfile
import com.swolo.feature.safety.SafetyShare
import com.swolo.feature.safety.TrustedContact
import com.swolo.feature.safety.TrustedContactPage
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

/**
 * TEMPORARY sample data for TEST MODE.
 *
 * Serves reporting, blocking, trusted contacts, appeals and privacy requests so
 * the safety tab loads and reacts. These are sample rows, not moderation
 * decisions. This file is part of the debug-only demo sandbox.
 */
object DemoSafety {

    private val blockedMembers = mutableListOf(
        BlockedMember(
            profile = SafetyProfile(
                userId = BLOCKED_MEMBER_ID,
                username = "alex_chen",
                displayName = "Alex Chen",
            ),
            blockedAt = iso(-48),
            reason = "spam",
        ),
    )

    private val contacts = mutableListOf(
        TrustedContact(
            id = "trusted-contact-1",
            name = "Jamie Lee",
            relationship = "Friend",
            email = "jamie.lee@example.test",
            consentConfirmed = true,
            createdAt = iso(-240),
        ),
    )

    private val appeals = mutableListOf(
        Appeal(
            id = "appeal-1",
            decisionId = "decision-1",
            state = "upheld",
            body = "The post was a club announcement, not advertising.",
            resolutionNote = "Reviewed and upheld.",
            createdAt = iso(-120),
        ),
    )

    private val privacyRequests = mutableListOf(
        PrivacyRequest(
            id = "privacy-request-1",
            kind = "access",
            body = "Please send a copy of the data held about this demo account.",
            state = "completed",
            createdAt = iso(-168),
            resolvedAt = iso(-150),
        ),
    )

    fun handle(call: DemoCall, state: DemoState): DemoReply? {
        val s = call.segments()
        if (s.size < 2 || s[0] != "v1") return null
        val method = call.method
        return when {
            s.size == 3 && s[1] == "me" && s[2] == "blocks" && method == "GET" ->
                DemoReply(200, toJson(BlockedPage(blockedMembers.toList())))

            s.size == 3 && s[1] == "blocks" -> block(call, s[2])

            s.size == 3 && s[1] == "safety" && s[2] == "trusted-contacts" -> contactRoutes(call)

            s.size == 4 && s[1] == "safety" && s[2] == "trusted-contacts" && method == "DELETE" ->
                deleteContact(s[3])

            s.size == 4 && s[1] == "events" && s[3] == "safety-share" -> safetyShare(call, s[2])

            s.size == 2 && s[1] == "appeals" -> appealRoutes(call)

            s.size == 3 && s[1] == "privacy" && s[2] == "requests" -> privacyRoutes(call)

            s.size == 2 && s[1] == "reports" && method == "POST" ->
                DemoReply(
                    201,
                    toJson(ReportCreated(id = DemoMemberState.nextId("report"), state = "open")),
                )

            else -> null
        }
    }

    private fun block(call: DemoCall, userId: String): DemoReply? = when (call.method) {
        "POST" -> {
            if (blockedMembers.none { it.profile.userId == userId }) {
                val known = userId == DemoState.MEMBER_ID
                blockedMembers.add(
                    BlockedMember(
                        profile = SafetyProfile(
                            userId = userId,
                            username = if (known) "sam_runs" else "member",
                            displayName = if (known) "Sam Rivera" else "Member",
                        ),
                        blockedAt = iso(0),
                        reason = null,
                    ),
                )
            }
            DemoMemberState.setBlocked(userId, true)
            DemoReply(204)
        }
        "DELETE" -> {
            blockedMembers.removeAll { it.profile.userId == userId }
            DemoMemberState.setBlocked(userId, false)
            DemoReply(204)
        }
        else -> null
    }

    private fun contactRoutes(call: DemoCall): DemoReply? = when (call.method) {
        "GET" -> DemoReply(200, toJson(TrustedContactPage(contacts.toList())))
        "POST" -> {
            val name = bodyValue(call, "name")
            if (name.isNullOrBlank()) {
                demoProblem(422, "validation_failed", "A contact name is required.")
            } else {
                val contact = TrustedContact(
                    id = DemoMemberState.nextId("trusted-contact"),
                    name = name,
                    relationship = bodyValue(call, "relationship"),
                    email = bodyValue(call, "email"),
                    phone = bodyValue(call, "phone"),
                    consentConfirmed = true,
                    createdAt = iso(0),
                )
                contacts.add(contact)
                DemoReply(201, toJson(contact))
            }
        }
        else -> null
    }

    private fun deleteContact(id: String): DemoReply {
        contacts.removeAll { it.id == id }
        return DemoReply(204)
    }

    private fun safetyShare(call: DemoCall, eventId: String): DemoReply? = when (call.method) {
        "POST" -> DemoReply(
            201,
            toJson(
                SafetyShare(
                    id = DemoMemberState.nextId("safety-share"),
                    eventId = eventId,
                    trustedContactId = bodyValue(call, "trusted_contact_id").orEmpty(),
                    shareExpiresAt = iso(48),
                ),
            ),
        )
        "DELETE" -> DemoReply(204)
        else -> null
    }

    private fun appealRoutes(call: DemoCall): DemoReply? = when (call.method) {
        "GET" -> DemoReply(200, toJson(AppealPage(appeals.toList())))
        "POST" -> {
            val decisionId = bodyValue(call, "decision_id")
            val body = bodyValue(call, "body")
            if (decisionId.isNullOrBlank() || body.isNullOrBlank()) {
                demoProblem(422, "validation_failed", "A decision and an explanation are required.")
            } else {
                val appeal = Appeal(
                    id = DemoMemberState.nextId("appeal"),
                    decisionId = decisionId,
                    state = "open",
                    body = body,
                    createdAt = iso(0),
                )
                appeals.add(0, appeal)
                DemoReply(201, toJson(appeal))
            }
        }
        else -> null
    }

    private fun privacyRoutes(call: DemoCall): DemoReply? = when (call.method) {
        "GET" -> DemoReply(200, toJson(PrivacyRequestPage(privacyRequests.toList())))
        "POST" -> {
            val body = bodyValue(call, "body")
            if (body.isNullOrBlank()) {
                demoProblem(422, "validation_failed", "A description is required.")
            } else {
                val request = PrivacyRequest(
                    id = DemoMemberState.nextId("privacy-request"),
                    kind = bodyValue(call, "kind") ?: "access",
                    body = body,
                    state = "received",
                    createdAt = iso(0),
                )
                privacyRequests.add(0, request)
                DemoReply(202, toJson(request))
            }
        }
        else -> null
    }

    private fun bodyValue(call: DemoCall, name: String): String? = runCatching {
        val body = DemoJsonFormat.parseToJsonElement(call.body.orEmpty()) as JsonObject
        (body[name] as? JsonPrimitive)?.contentOrNull
    }.getOrNull()

    private fun iso(hoursFromNow: Long): String =
        java.time.format.DateTimeFormatter.ISO_INSTANT.format(
            java.time.Instant.now()
                .plusSeconds(hoursFromNow * 3600)
                .truncatedTo(java.time.temporal.ChronoUnit.SECONDS),
        )

    private const val BLOCKED_MEMBER_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"
}
