package com.swolo.feature.auth

import com.swolo.core.network.ApiFieldIssue
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

data class AuthEnvironment(
    val apiBaseUrl: String,
    val appVersion: String,
    val locale: String,
    val timezone: String,
    val installationId: String,
) {
    fun device(): DeviceInfo = DeviceInfo(
        installationId = installationId,
        platform = "android",
        appVersion = appVersion,
        locale = locale,
        timezone = timezone,
    )
}

@Serializable
data class DeviceInfo(
    @SerialName("installation_id") val installationId: String,
    val platform: String,
    @SerialName("app_version") val appVersion: String,
    val locale: String,
    val timezone: String,
    @SerialName("push_token") val pushToken: String? = null,
)

@Serializable
data class RegisterRequest(
    val email: String,
    val password: String,
    @SerialName("date_of_birth") val dateOfBirth: String,
    val locale: String,
    val timezone: String,
    @SerialName("accepted_terms_version") val acceptedTermsVersion: String,
    @SerialName("accepted_privacy_version") val acceptedPrivacyVersion: String,
    val device: DeviceInfo,
)

@Serializable
data class LoginRequest(
    val email: String,
    val password: String,
    val device: DeviceInfo,
)

@Serializable
data class RefreshRequest(
    @SerialName("refresh_token") val refreshToken: String,
    @SerialName("device_id") val deviceId: String,
)

@Serializable
data class SocialAuthRequest(
    @SerialName("identity_token") val identityToken: String,
    val nonce: String? = null,
    @SerialName("date_of_birth") val dateOfBirth: String? = null,
    @SerialName("accepted_terms_version") val acceptedTermsVersion: String? = null,
    @SerialName("accepted_privacy_version") val acceptedPrivacyVersion: String? = null,
    val device: DeviceInfo,
)

@Serializable
data class AuthTokens(
    @SerialName("access_token") val accessToken: String,
    @SerialName("refresh_token") val refreshToken: String,
    @SerialName("token_type") val tokenType: String,
    @SerialName("expires_in") val expiresIn: Long,
    @SerialName("session_id") val sessionId: String,
    @SerialName("device_id") val deviceId: String,
    @SerialName("email_verified") val emailVerified: Boolean,
)

@Serializable
data class VerifyEmailResult(
    val verified: Boolean,
    @SerialName("email_changed") val emailChanged: Boolean,
)

@Serializable
data class SessionCredentials(
    val userId: String,
    val accessToken: String,
    val refreshToken: String,
    val sessionId: String,
    val deviceId: String,
    val emailVerified: Boolean,
    val accessExpiresAtEpochMillis: Long,
)

sealed interface SessionState {
    data object Launching : SessionState
    data object Unauthenticated : SessionState
    data class Authenticated(val userId: String) : SessionState
}

enum class SocialProvider(val path: String) {
    Apple("apple"),
    Google("google"),
}

sealed interface AuthDeepLink {
    data class VerifyEmail(val token: String) : AuthDeepLink
    data class ResetPassword(val token: String) : AuthDeepLink

    companion object {
        fun parse(raw: String): AuthDeepLink? {
            val uri = runCatching { java.net.URI(raw) }.getOrNull() ?: return null
            val scheme = uri.scheme?.lowercase()
            val host = uri.host?.lowercase()
            val custom = scheme == "swolo" && host == "auth"
            val universal = scheme == "https" && host == "swolo.app" && uri.path.startsWith("/auth/")
            if (!custom && !universal) return null
            val path = uri.path.trimEnd('/').substringAfterLast('/')
            val token = parseQuery(uri.rawQuery)["token"]?.takeIf { it.isNotBlank() } ?: return null
            return when (path) {
                "verify-email" -> VerifyEmail(token)
                "reset-password" -> ResetPassword(token)
                else -> null
            }
        }

        private fun parseQuery(query: String?): Map<String, String> =
            query.orEmpty()
                .split('&')
                .filter { it.contains('=') }
                .associate {
                    val (key, value) = it.split('=', limit = 2)
                    java.net.URLDecoder.decode(key, Charsets.UTF_8.name()) to
                        java.net.URLDecoder.decode(value, Charsets.UTF_8.name())
                }
    }
}

sealed class SessionException(message: String, val code: String? = null) : Exception(message) {
    data object Unauthenticated : SessionException("The session has ended; sign in again")
    data object InvalidToken : SessionException("The access token is malformed")
    data object Storage : SessionException("Session credentials could not be stored")
    data class Api(
        val status: Int,
        val apiCode: String?,
        val issues: List<ApiFieldIssue> = emptyList(),
    ) : SessionException("Authentication request failed with status $status", apiCode)
}
