package com.swolo.feature.auth

import java.util.Base64
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * The single owner of Android session state. Access tokens are only handed to
 * repositories through `accessToken()`; no feature stores credentials itself.
 */
class SessionManager(
    private val api: SessionApi,
    private val store: SessionStore,
    private val environment: AuthEnvironment,
    private val now: () -> Long = System::currentTimeMillis,
) {
    private val json = Json { ignoreUnknownKeys = true }
    private val refreshMutex = Mutex()
    private val _state = MutableStateFlow<SessionState>(SessionState.Launching)
    val state: StateFlow<SessionState> = _state.asStateFlow()

    private val _pendingResetToken = MutableStateFlow<String?>(null)
    val pendingResetToken: StateFlow<String?> = _pendingResetToken.asStateFlow()

    fun consumeResetToken() {
        _pendingResetToken.value = null
    }

    @Volatile
    private var credentials: SessionCredentials? = null

    suspend fun restore() {
        _state.value = SessionState.Launching
        val stored = runCatching { store.load() }.getOrNull()
        if (stored == null) {
            clearLocal()
            return
        }
        val restored = runCatching { json.decodeFromString<SessionCredentials>(stored) }.getOrNull()
        if (restored == null) {
            clearLocal()
            return
        }
        credentials = restored
        if (restored.accessExpiresAtEpochMillis > now() + REFRESH_SKEW_MILLIS) {
            _state.value = SessionState.Authenticated(restored.userId)
            return
        }
        try {
            refreshLocked()
        } catch (_: Exception) {
            clearLocal()
        }
    }

    suspend fun login(email: String, password: String) {
        val tokens = api.login(LoginRequest(email, password, environment.device()))
        complete(tokens)
    }

    suspend fun register(request: RegisterRequest) {
        val tokens = api.register(request.copy(device = environment.device()))
        complete(tokens)
    }

    suspend fun socialSignIn(provider: SocialProvider, request: SocialAuthRequest) {
        val tokens = api.socialSignIn(provider, request.copy(device = environment.device()))
        complete(tokens)
    }

    suspend fun verifyEmail(token: String): VerifyEmailResult {
        val result = api.verifyEmail(token)
        if (result.verified) {
            credentials?.let { current ->
                val next = current.copy(emailVerified = true)
                credentials = next
                store.save(json.encodeToString(next))
            }
        }
        return result
    }

    suspend fun resendVerification(email: String) = api.resendVerification(email)

    suspend fun forgotPassword(email: String) = api.forgotPassword(email)

    suspend fun resetPassword(token: String, newPassword: String) =
        api.resetPassword(token, newPassword)

    suspend fun handleDeepLink(raw: String): DeepLinkOutcome? {
        return when (val link = AuthDeepLink.parse(raw)) {
            is AuthDeepLink.VerifyEmail -> {
                verifyEmail(link.token)
                DeepLinkOutcome.EmailVerified
            }
            is AuthDeepLink.ResetPassword -> {
                _pendingResetToken.value = link.token
                DeepLinkOutcome.PasswordReset(link.token)
            }
            null -> null
        }
    }

    suspend fun accessToken(): String {
        val current = credentials ?: throw SessionException.Unauthenticated
        if (current.accessExpiresAtEpochMillis > now() + REFRESH_SKEW_MILLIS) {
            return current.accessToken
        }
        return refreshLocked().accessToken
    }

    suspend fun forceRefresh(): String = refreshLocked().accessToken

    suspend fun logout() {
        val token = credentials?.accessToken
        if (token != null) runCatching { api.logout(token) }
        clearLocal()
    }

    private suspend fun complete(tokens: AuthTokens) {
        val userId = JwtSubject.userId(tokens.accessToken) ?: throw SessionException.InvalidToken
        val next = SessionCredentials(
            userId = userId,
            accessToken = tokens.accessToken,
            refreshToken = tokens.refreshToken,
            sessionId = tokens.sessionId,
            deviceId = tokens.deviceId,
            emailVerified = tokens.emailVerified,
            accessExpiresAtEpochMillis = now() + tokens.expiresIn * 1_000,
        )
        runCatching { store.save(json.encodeToString(next)) }
            .getOrElse { throw SessionException.Storage }
        credentials = next
        _state.value = SessionState.Authenticated(userId)
    }

    private suspend fun refreshLocked(): SessionCredentials = refreshMutex.withLock {
        val current = credentials ?: throw SessionException.Unauthenticated
        if (current.accessExpiresAtEpochMillis > now() + REFRESH_SKEW_MILLIS) {
            return@withLock current
        }
        val tokens = try {
            api.refresh(current.refreshToken, current.deviceId)
        } catch (error: SessionException.Api) {
            if (error.status == 401 || error.status == 403) clearLocal()
            throw error
        }
        val userId = JwtSubject.userId(tokens.accessToken)
            ?: run {
                clearLocal()
                throw SessionException.InvalidToken
            }
        val next = SessionCredentials(
            userId = userId,
            accessToken = tokens.accessToken,
            refreshToken = tokens.refreshToken,
            sessionId = tokens.sessionId,
            deviceId = tokens.deviceId,
            emailVerified = tokens.emailVerified,
            accessExpiresAtEpochMillis = now() + tokens.expiresIn * 1_000,
        )
        store.save(json.encodeToString(next))
        credentials = next
        _state.value = SessionState.Authenticated(userId)
        next
    }

    private suspend fun clearLocal() {
        credentials = null
        runCatching { store.clear() }
        _state.value = SessionState.Unauthenticated
    }

    private companion object {
        const val REFRESH_SKEW_MILLIS = 60_000L
    }
}

sealed interface DeepLinkOutcome {
    data object EmailVerified : DeepLinkOutcome
    data class PasswordReset(val token: String) : DeepLinkOutcome
}

internal object JwtSubject {
    fun userId(token: String): String? {
        val parts = token.split('.')
        if (parts.size != 3) return null
        return runCatching {
            val payload = parseJson(parts[1])
            payload["sub"]?.jsonPrimitive?.content
        }.getOrNull()
    }

    private fun parseJson(segment: String): kotlinx.serialization.json.JsonObject {
        val padded = segment.replace('-', '+').replace('_', '/')
            .let { it + "=".repeat((4 - it.length % 4) % 4) }
        val bytes = Base64.getDecoder().decode(padded)
        return Json.parseToJsonElement(String(bytes, Charsets.UTF_8)).jsonObject
    }
}
