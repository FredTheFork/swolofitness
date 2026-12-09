package com.swolo.feature.auth

import java.util.Base64
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotNull
import kotlin.test.assertTrue
import kotlinx.coroutines.test.runTest

private class InMemoryStore : SessionStore {
    var value: String? = null
    override suspend fun load(): String? = value
    override suspend fun save(value: String) {
        this.value = value
    }
    override suspend fun clear() {
        value = null
    }
}

private class FakeApi : SessionApi {
    var refreshCalls = 0
    var logoutCalls = 0
    var verifyCalls = 0
    var failRefresh = false
    var failLogout = false
    var expiresIn = 900L
    val userId = "11111111-1111-7111-8111-111111111111"

    private fun tokens(refresh: String = "refresh-1") = AuthTokens(
        accessToken = jwt(userId),
        refreshToken = refresh,
        tokenType = "Bearer",
        expiresIn = expiresIn,
        sessionId = "22222222-2222-7222-8222-222222222222",
        deviceId = "33333333-3333-7333-8333-333333333333",
        emailVerified = false,
    )

    override suspend fun register(request: RegisterRequest): AuthTokens = tokens()
    override suspend fun login(request: LoginRequest): AuthTokens = tokens()
    override suspend fun refresh(refreshToken: String, deviceId: String): AuthTokens {
        refreshCalls += 1
        if (failRefresh) throw SessionException.Api(401, "invalid_credentials")
        return tokens("refresh-${refreshCalls + 1}")
    }
    override suspend fun logout(accessToken: String) {
        logoutCalls += 1
        if (failLogout) throw SessionException.Api(500, "internal_error")
    }
    override suspend fun verifyEmail(token: String): VerifyEmailResult {
        verifyCalls += 1
        return VerifyEmailResult(verified = true, emailChanged = false)
    }
    override suspend fun resendVerification(email: String) = Unit
    override suspend fun forgotPassword(email: String) = Unit
    override suspend fun resetPassword(token: String, newPassword: String) = Unit
    override suspend fun socialSignIn(provider: SocialProvider, request: SocialAuthRequest): AuthTokens = tokens()

    companion object {
        fun jwt(userId: String): String {
            val encoder = Base64.getUrlEncoder().withoutPadding()
            val header = encoder.encodeToString("""{"alg":"HS256"}""".toByteArray())
            val payload = encoder.encodeToString("""{"sub":"$userId"}""".toByteArray())
            return "$header.$payload.signature"
        }
    }
}

class SessionManagerTest {
    private val environment = AuthEnvironment(
        apiBaseUrl = "https://api.example.invalid",
        appVersion = "0.1.0",
        locale = "en-GB",
        timezone = "Europe/London",
        installationId = "installation-1",
    )

    private fun manager(
        api: FakeApi = FakeApi(),
        store: InMemoryStore = InMemoryStore(),
        clock: () -> Long = { 1_000L },
    ) = SessionManager(api, store, environment, clock)

    @Test
    fun loginPersistsCredentialsAndPublishesAuthenticated() = runTest {
        val store = InMemoryStore()
        val api = FakeApi()
        val manager = manager(api, store)
        manager.login("member@example.com", "CorrectHorseBattery1")

        assertEquals(SessionState.Authenticated(api.userId), manager.state.value)
        assertNotNull(store.value)
        assertTrue(store.value!!.contains("accessToken"))
    }

    @Test
    fun restoreRefreshesAnExpiredAccessToken() = runTest {
        val api = FakeApi()
        val store = InMemoryStore()
        val first = manager(api, store)
        first.login("member@example.com", "CorrectHorseBattery1")

        val now = 1_000L + 901_000L
        val restored = manager(api, store) { now }
        restored.restore()
        assertEquals(1, api.refreshCalls)
        assertEquals(SessionState.Authenticated(api.userId), restored.state.value)
    }

    @Test
    fun clearsASessionWhenRefreshFails() = runTest {
        val api = FakeApi().apply { failRefresh = true }
        val store = InMemoryStore()
        val first = manager(api, store)
        first.login("member@example.com", "CorrectHorseBattery1")

        val restored = manager(api, store) { 1_000_000L }
        restored.restore()
        assertEquals(SessionState.Unauthenticated, restored.state.value)
        assertEquals(null, store.value)
    }

    @Test
    fun logoutClearsLocallyEvenWhenTheServerFails() = runTest {
        val api = FakeApi().apply { failLogout = true }
        val store = InMemoryStore()
        val manager = manager(api, store)
        manager.login("member@example.com", "CorrectHorseBattery1")
        manager.logout()

        assertEquals(1, api.logoutCalls)
        assertEquals(SessionState.Unauthenticated, manager.state.value)
        assertEquals(null, store.value)
        assertFailsWith<SessionException.Unauthenticated> { manager.accessToken() }
    }

    @Test
    fun verificationUpdatesStoredEmailState() = runTest {
        val api = FakeApi()
        val store = InMemoryStore()
        val manager = manager(api, store)
        manager.login("member@example.com", "CorrectHorseBattery1")
        val result = manager.verifyEmail("token")

        assertTrue(result.verified)
        assertEquals(1, api.verifyCalls)
        assertTrue(store.value!!.contains("\"emailVerified\":true"))
    }

    @Test
    fun deepLinkParsingHandlesVerificationAndReset() {
        assertEquals(
            AuthDeepLink.VerifyEmail("abc"),
            AuthDeepLink.parse("swolo://auth/verify-email?token=abc"),
        )
        assertEquals(
            AuthDeepLink.ResetPassword("xyz"),
            AuthDeepLink.parse("swolo://auth/reset-password?token=xyz"),
        )
        assertEquals(
            AuthDeepLink.VerifyEmail("universal"),
            AuthDeepLink.parse("https://swolo.app/auth/verify-email?token=universal"),
        )
        assertEquals(null, AuthDeepLink.parse("https://example.com/auth/verify-email?token=nope"))
    }
}
