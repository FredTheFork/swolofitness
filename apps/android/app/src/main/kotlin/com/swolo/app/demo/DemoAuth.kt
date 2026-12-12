package com.swolo.app.demo

import com.swolo.feature.auth.AuthTokens
import com.swolo.feature.auth.VerifyEmailResult
import java.util.Base64

/**
 * TEMPORARY sample auth for TEST MODE. Every address and password succeeds and
 * the access token is unsigned. It never leaves the device, and this route
 * exists only while `DEMO_MODE` is compiled on (debug builds only).
 */
object DemoAuth {
    fun handle(call: DemoCall, state: DemoState): DemoReply? = when {
        call.method == "POST" && call.path in authPaths -> tokensReply(call.path)
        call.method == "POST" && call.path == "/v1/auth/logout" -> DemoReply(204)
        call.method == "POST" && call.path == "/v1/auth/verify-email" ->
            DemoReply(200, toJson(VerifyEmailResult(verified = true, emailChanged = false)))
        call.method == "POST" && call.path == "/v1/auth/verify-email/resend" -> DemoReply(202)
        call.method == "POST" && call.path == "/v1/auth/password/forgot" -> DemoReply(202)
        call.method == "POST" && call.path == "/v1/auth/password/reset" -> DemoReply(204)
        call.method == "GET" && call.path == "/v1/me" -> DemoReply(200, toJson(me(state)))
        else -> null
    }

    private fun tokensReply(path: String): DemoReply {
        val tokens = AuthTokens(
            accessToken = accessToken(),
            refreshToken = refreshToken(),
            tokenType = "Bearer",
            expiresIn = 3_600,
            sessionId = "00000000-0000-4000-8000-000000000001",
            deviceId = "00000000-0000-4000-8000-000000000002",
            emailVerified = true,
        )
        return DemoReply(if (path == "/v1/auth/register") 201 else 200, toJson(tokens))
    }

    private fun me(state: DemoState): MeBody = MeBody(
        profile = MeProfile(
            id = DemoState.VIEWER_ID,
            username = state.username,
            displayName = state.displayName,
            bio = "Testing SWOLO in Android Studio.",
            city = "London",
            region = "England",
            countryCode = "GB",
            timezone = "Europe/London",
            avatarUrl = null,
            verifiedProfessional = false,
            followerCount = 12,
            followingCount = 8,
            postCount = 3,
            viewer = true,
        ),
        onboardingComplete = state.onboardingComplete,
        emailVerified = true,
        accountStatus = "active",
    )

    /** `{header}.{payload}.` — three segments, so the client's subject reader accepts it. */
    private fun accessToken(): String {
        val now = System.currentTimeMillis() / 1_000
        val header = encode("""{"alg":"none","typ":"JWT"}""")
        val payload = encode(
            """{"sub":"${DemoState.VIEWER_ID}","iat":$now,"exp":${now + 3_600},"email_verified":true}""",
        )
        return "$header.$payload."
    }

    private fun refreshToken(): String = encode("""{"sub":"${DemoState.VIEWER_ID}","typ":"refresh"}""")

    private fun encode(value: String): String =
        Base64.getUrlEncoder().withoutPadding().encodeToString(value.toByteArray())

    private val authPaths = setOf(
        "/v1/auth/login",
        "/v1/auth/register",
        "/v1/auth/refresh",
        "/v1/auth/apple",
        "/v1/auth/google",
    )
}

@kotlinx.serialization.Serializable
private data class MeBody(
    val profile: MeProfile,
    @kotlinx.serialization.SerialName("onboarding_complete") val onboardingComplete: Boolean,
    @kotlinx.serialization.SerialName("email_verified") val emailVerified: Boolean,
    // The account screen decodes this field; without it every settings load fails.
    @kotlinx.serialization.SerialName("account_status") val accountStatus: String,
)

@kotlinx.serialization.Serializable
private data class MeProfile(
    @kotlinx.serialization.SerialName("user_id") val id: String,
    val username: String,
    @kotlinx.serialization.SerialName("display_name") val displayName: String,
    val bio: String? = null,
    val city: String? = null,
    val region: String? = null,
    @kotlinx.serialization.SerialName("country_code") val countryCode: String? = null,
    val timezone: String = "Europe/London",
    @kotlinx.serialization.SerialName("avatar_url") val avatarUrl: String? = null,
    @kotlinx.serialization.SerialName("verified_professional") val verifiedProfessional: Boolean = false,
    @kotlinx.serialization.SerialName("follower_count") val followerCount: Int = 0,
    @kotlinx.serialization.SerialName("following_count") val followingCount: Int = 0,
    @kotlinx.serialization.SerialName("post_count") val postCount: Int = 0,
    val viewer: Boolean = true,
)
