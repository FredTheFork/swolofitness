package com.swolo.feature.safety

import com.swolo.core.network.ApiException
import com.swolo.core.network.ApiTransport
import java.net.URLEncoder
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.serialization.encodeToString

@Singleton
class SafetyRepository @Inject constructor(private val transport: ApiTransport) {

    suspend fun report(body: ReportBody): ReportCreated =
        transport.postJson("v1/reports", body, expected = 201)

    suspend fun blocked(): BlockedPage = transport.getJson("v1/me/blocks")

    suspend fun unblock(userId: String) {
        transport.delete("v1/blocks/${encode(userId)}")
    }

    suspend fun block(userId: String) {
        transport.post("v1/blocks/${encode(userId)}", expected = 204)
    }

    suspend fun trustedContacts(): TrustedContactPage =
        transport.getJson("v1/safety/trusted-contacts")

    suspend fun addTrustedContact(body: TrustedContactBody): TrustedContact =
        transport.postJson("v1/safety/trusted-contacts", body, expected = 201)

    suspend fun deleteTrustedContact(id: String) {
        transport.delete("v1/safety/trusted-contacts/${encode(id)}")
    }

    suspend fun shareEvent(eventId: String, contactId: String): SafetyShare =
        transport.postJson(
            "v1/events/${encode(eventId)}/safety-share",
            SafetyShareBody(contactId),
            expected = 201,
        )

    suspend fun revokeShare(eventId: String) {
        transport.delete("v1/events/${encode(eventId)}/safety-share")
    }

    suspend fun appeals(): AppealPage = transport.getJson("v1/appeals")

    suspend fun createAppeal(body: AppealBody): Appeal =
        transport.postJson("v1/appeals", body, expected = 201)

    suspend fun privacyRequests(): PrivacyRequestPage =
        transport.getJson("v1/privacy/requests")

    suspend fun createPrivacyRequest(body: PrivacyRequestBody): PrivacyRequest =
        transport.postJson("v1/privacy/requests", body, expected = 202)

    fun message(error: Throwable): String = when (error) {
        is ApiException -> error.problemDetail ?: when (error.status) {
            401, 403 -> "Your session has ended or this action is not permitted."
            404 -> "That item is no longer available."
            409 -> "That action conflicts with an existing request."
            422 -> "Check the values you entered."
            429 -> "Too many requests. Wait and try again."
            0 -> "No connection. Check your network and try again."
            else -> "The request failed (${error.status})."
        }
        else -> error.message ?: "The request failed."
    }

    private fun encode(value: String): String = URLEncoder.encode(value, "UTF-8")
}
