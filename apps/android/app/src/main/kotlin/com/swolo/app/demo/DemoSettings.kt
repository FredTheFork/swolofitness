package com.swolo.app.demo

import com.swolo.feature.settings.AccountSession
import com.swolo.feature.settings.CategoryPreference
import com.swolo.feature.settings.Consent
import com.swolo.feature.settings.ConsentList
import com.swolo.feature.settings.CursorPage
import com.swolo.feature.settings.DeletionScheduled
import com.swolo.feature.settings.ExportCreated
import com.swolo.feature.settings.ExportStatus
import com.swolo.feature.settings.InviteCode
import com.swolo.feature.settings.LegalDocument
import com.swolo.feature.settings.LegalLink
import com.swolo.feature.settings.NotificationItem
import com.swolo.feature.settings.NotificationPage
import com.swolo.feature.settings.NotificationPreferences
import com.swolo.feature.settings.QuietHours
import com.swolo.feature.settings.SessionList
import com.swolo.feature.settings.UnreadCount
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

/**
 * TEMPORARY sample data for TEST MODE.
 *
 * Serves the account settings, alerts screen and legal screen so they open and
 * react without a server. Every value here is sample data; nothing is sent
 * anywhere. This file is part of the debug-only demo sandbox.
 */
object DemoSettings {

    private val sessions = mutableListOf(
        AccountSession(
            id = "demo-session-1",
            platform = "android",
            appVersion = "0.1.0-debug",
            createdAt = iso(-6),
            lastUsedAt = iso(0),
            current = true,
        ),
        AccountSession(
            id = "demo-session-2",
            platform = "ios",
            appVersion = "0.1.0",
            createdAt = iso(-72),
            lastUsedAt = iso(-48),
            current = false,
        ),
    )

    private val consents = mutableListOf(
        Consent("terms", "2026-01", true),
        Consent("privacy", "2026-01", true),
        Consent("marketing", "2026-01", false),
        Consent("analytics", "2026-01", false),
    )

    private val CATEGORIES = listOf(
        "social",
        "communities",
        "events",
        "messages",
        "trainers",
        "marketing",
        "safety",
        "matching",
    )

    private var preferences = NotificationPreferences(
        categories = CATEGORIES.map { CategoryPreference(category = it) },
        quietHours = QuietHours(),
    )

    private val notifications = mutableListOf(
        NotificationItem(
            id = "notification-1",
            type = "event.reminder",
            category = "events",
            subjectType = "event",
            subjectId = DemoState.EVENT_ID,
            payload = mapOf("preview" to "Morning run starts in two hours at Hyde Park."),
            deepLink = "swolo://event/${DemoState.EVENT_ID}",
            readAt = null,
            createdAt = iso(-2),
        ),
        NotificationItem(
            id = "notification-2",
            type = "message.new",
            category = "messages",
            subjectType = "conversation",
            subjectId = DemoState.CONVERSATION_ID,
            payload = mapOf("preview" to "Sam: see you at the track on Saturday?"),
            deepLink = "swolo://conversation/${DemoState.CONVERSATION_ID}",
            readAt = null,
            createdAt = iso(-5),
        ),
        NotificationItem(
            id = "notification-3",
            type = "club.announcement",
            category = "communities",
            subjectType = "club",
            subjectId = DemoState.CLUB_ID,
            payload = mapOf("preview" to "New session added on Thursday evening."),
            deepLink = "swolo://club/${DemoState.CLUB_ID}",
            readAt = iso(-20),
            createdAt = iso(-26),
        ),
    )

    private var invitesCreated = 0

    fun handle(call: DemoCall, state: DemoState): DemoReply? {
        val s = call.segments()
        if (s.size < 2 || s[0] != "v1") return null
        val method = call.method
        return when {
            s[1] == "notifications" -> notificationRoutes(call, s)
            s.size == 3 && s[1] == "me" && s[2] == "sessions" && method == "GET" ->
                DemoReply(200, toJson(SessionList(sessions.toList())))
            s.size == 4 && s[1] == "me" && s[2] == "sessions" && method == "DELETE" ->
                revokeSession(s[3])
            s.size == 3 && s[1] == "me" && s[2] == "consents" -> consentRoutes(call)
            s.size == 3 && s[1] == "me" && s[2] == "export" && method == "POST" ->
                DemoReply(202, toJson(ExportCreated(exportId = "export-demo-1")))
            s.size == 4 && s[1] == "me" && s[2] == "export" && method == "GET" ->
                DemoReply(200, toJson(ExportStatus(state = "ready")))
            s.size == 3 && s[1] == "me" && s[2] == "deactivate" && method == "POST" ->
                DemoReply(204)
            s.size == 3 && s[1] == "me" && s[2] == "delete" && method == "POST" ->
                DemoReply(202, toJson(DeletionScheduled(scheduledFor = iso(24 * 30))))
            s.size == 2 && s[1] == "invites" && method == "POST" -> createInvite()
            s.size == 2 && s[1] == "legal" && method == "GET" ->
                DemoReply(200, toJson(legal()))
            else -> null
        }
    }

    private fun notificationRoutes(call: DemoCall, s: List<String>): DemoReply? {
        val method = call.method
        if (s.size == 3 && s[2] == "preferences") {
            return when (method) {
                "GET" -> DemoReply(200, toJson(preferences))
                "PUT" -> {
                    val next = runCatching {
                        DemoJsonFormat.decodeFromString<NotificationPreferences>(
                            call.body.orEmpty(),
                        )
                    }.getOrNull() ?: return demoProblem(
                        422,
                        "validation_failed",
                        "The notification preferences could not be read.",
                    )
                    preferences = next
                    DemoReply(200, toJson(preferences))
                }
                else -> null
            }
        }
        if (s.size == 3 && s[2] == "unread-count" && method == "GET") {
            return DemoReply(200, toJson(UnreadCount(unread = notifications.count { it.readAt == null })))
        }
        if (s.size == 3 && s[2] == "read-all" && method == "POST") {
            val now = iso(0)
            for (index in notifications.indices) {
                if (notifications[index].readAt == null) {
                    notifications[index] = notifications[index].copy(readAt = now)
                }
            }
            return DemoReply(204)
        }
        if (s.size == 4 && s[3] == "read" && method == "POST") {
            val index = notifications.indexOfFirst { it.id == s[2] }
            if (index >= 0 && notifications[index].readAt == null) {
                notifications[index] = notifications[index].copy(readAt = iso(0))
            }
            return DemoReply(204)
        }
        if (s.size == 2 && method == "GET") {
            return DemoReply(
                200,
                toJson(NotificationPage(data = notifications.toList(), page = CursorPage())),
            )
        }
        return null
    }

    private fun revokeSession(sessionId: String): DemoReply? {
        val session = sessions.firstOrNull { it.id == sessionId } ?: return DemoReply(204)
        if (session.current) {
            return demoProblem(409, "conflict", "The current session cannot be revoked here.")
        }
        sessions.removeAll { it.id == sessionId }
        return DemoReply(204)
    }

    private fun consentRoutes(call: DemoCall): DemoReply? = when (call.method) {
        "GET" -> DemoReply(200, toJson(ConsentList(consents.toList())))
        "PUT" -> {
            val type = bodyValue(call, "consent_type")
            if (type.isNullOrBlank()) {
                demoProblem(422, "validation_failed", "A consent type is required.")
            } else {
                val version = bodyValue(call, "version") ?: "2026-01"
                val granted = bodyValue(call, "granted")?.toBooleanStrictOrNull() ?: true
                val index = consents.indexOfFirst { it.consentType == type }
                val entry = Consent(type, version, granted)
                if (index >= 0) consents[index] = entry else consents.add(entry)
                DemoReply(200, toJson(ConsentList(consents.toList())))
            }
        }
        else -> null
    }

    private fun createInvite(): DemoReply {
        invitesCreated += 1
        val code = "SWOLO-DEMO-$invitesCreated"
        return DemoReply(
            201,
            toJson(
                InviteCode(
                    id = DemoMemberState.nextId("invite"),
                    code = code,
                    shareUrl = "swolo://invite/$code",
                    deepLink = "swolo://invite/$code",
                    maxUses = 5,
                    uses = 0,
                    remainingUses = 5,
                    expiresAt = iso(24 * 30),
                ),
            ),
        )
    }

    /**
     * The real links are not published in this demo environment, so each row
     * states that instead of opening a dead page.
     */
    private fun legal(): LegalDocument = LegalDocument(
        terms = LegalLink(path = "/legal/terms", published = false),
        privacy = LegalLink(path = "/legal/privacy", published = false),
        communityGuidelines = LegalLink(path = "/legal/community-guidelines", published = false),
        support = LegalLink(path = "/support", published = false),
        accountDeletion = LegalLink(path = "/account/delete", published = false),
    )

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

}
