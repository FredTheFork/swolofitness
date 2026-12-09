package com.swolo.feature.auth

import com.swolo.core.network.ApiFieldIssue
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

interface SessionApi {
    suspend fun register(request: RegisterRequest): AuthTokens
    suspend fun login(request: LoginRequest): AuthTokens
    suspend fun refresh(refreshToken: String, deviceId: String): AuthTokens
    suspend fun logout(accessToken: String)
    suspend fun verifyEmail(token: String): VerifyEmailResult
    suspend fun resendVerification(email: String)
    suspend fun forgotPassword(email: String)
    suspend fun resetPassword(token: String, newPassword: String)
    suspend fun socialSignIn(provider: SocialProvider, request: SocialAuthRequest): AuthTokens
}

@Serializable
private data class Problem(
    val code: String? = null,
    val detail: String? = null,
    val errors: List<ApiFieldIssue> = emptyList(),
)

@Serializable
private data class ForgotRequest(val email: String)

@Serializable
private data class ResetRequest(
    val token: String,
    @SerialName("new_password") val newPassword: String,
)

@Serializable
private data class TokenRequest(val token: String)

class HttpAuthApi(
    private val baseUrl: String,
    private val clientVersion: String,
    private val language: String,
    private val client: OkHttpClient = defaultClient(),
) : SessionApi {
    private val json = Json { ignoreUnknownKeys = true; explicitNulls = false }
    private val root = baseUrl.trimEnd('/')

    override suspend fun register(request: RegisterRequest): AuthTokens =
        post("v1/auth/register", json.encodeToString(request), expected = 201)

    override suspend fun login(request: LoginRequest): AuthTokens =
        post("v1/auth/login", json.encodeToString(request), expected = 200)

    override suspend fun refresh(refreshToken: String, deviceId: String): AuthTokens =
        post(
            "v1/auth/refresh",
            json.encodeToString(RefreshRequest(refreshToken, deviceId)),
            expected = 200,
        )

    override suspend fun logout(accessToken: String) {
        request("v1/auth/logout", "POST", null, accessToken, 204)
    }

    override suspend fun verifyEmail(token: String): VerifyEmailResult {
        val body = request("v1/auth/verify-email", "POST", json.encodeToString(TokenRequest(token)), null, 200)
        return json.decodeFromString(body)
    }

    override suspend fun resendVerification(email: String) {
        request(
            "v1/auth/verify-email/resend",
            "POST",
            json.encodeToString(ForgotRequest(email)),
            null,
            202,
        )
    }

    override suspend fun forgotPassword(email: String) {
        request("v1/auth/password/forgot", "POST", json.encodeToString(ForgotRequest(email)), null, 202)
    }

    override suspend fun resetPassword(token: String, newPassword: String) {
        request(
            "v1/auth/password/reset",
            "POST",
            json.encodeToString(ResetRequest(token, newPassword)),
            null,
            204,
        )
    }

    override suspend fun socialSignIn(
        provider: SocialProvider,
        request: SocialAuthRequest,
    ): AuthTokens = post(
        "v1/auth/${provider.path}",
        json.encodeToString(request),
        expected = 200,
    )

    private suspend fun post(path: String, body: String, expected: Int): AuthTokens {
        val response = request(path, "POST", body, null, expected)
        return json.decodeFromString(response)
    }

    /**
     * Any 2xx code is success. The API answers 200, 201, 202 and 204 for
     * different operations, and pinning one code turned a valid create (201)
     * into a failed request.
     */
    private suspend fun request(
        path: String,
        method: String,
        body: String?,
        accessToken: String?,
        expected: Int,
    ): String = withContext(Dispatchers.IO) {
        val builder = Request.Builder()
            .url("$root/$path")
            .header("Accept", "application/json")
            .header("X-Platform", "android")
            .header("X-Client-Version", clientVersion)
            .header("Accept-Language", language)
        if (body != null) {
            builder.header("Content-Type", "application/json")
        }
        if (accessToken != null) {
            builder.header("Authorization", "Bearer $accessToken")
        }
        when (method) {
            "POST" -> builder.post((body ?: "").toRequestBody(JSON_MEDIA))
            else -> error("Unsupported method $method")
        }
        try {
            client.newCall(builder.build()).execute().use { response ->
                val payload = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    val problem = runCatching { json.decodeFromString<Problem>(payload) }.getOrNull()
                    throw SessionException.Api(
                        response.code,
                        problem?.code,
                        problem?.errors ?: emptyList(),
                    )
                }
                payload
            }
        } catch (error: SessionException) {
            throw error
        } catch (error: IOException) {
            throw SessionException.Api(0, "network_unavailable")
        }
    }

    private companion object {
        val JSON_MEDIA = "application/json".toMediaType()

        fun defaultClient(): OkHttpClient = OkHttpClient.Builder()
            .callTimeout(30, TimeUnit.SECONDS)
            .connectTimeout(10, TimeUnit.SECONDS)
            .build()
    }
}
