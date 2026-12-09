package com.swolo.core.network

import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

/** Configuration shared by every authenticated HTTP repository. */
data class ApiEnvironment(
    val baseUrl: String,
    val appVersion: String,
    val locale: String,
)

/** The only way a repository obtains a bearer token. */
interface AccessTokenProvider {
    suspend fun accessToken(): String
}

class ApiException(
    val status: Int,
    val problemCode: String?,
    val problemDetail: String?,
    val issues: List<ApiFieldIssue> = emptyList(),
) : IOException("API request failed with status $status")

/** One refused field from the API's `errors` list. */
@kotlinx.serialization.Serializable
data class ApiFieldIssue(
    val field: String = "",
    val code: String? = null,
    val message: String = "",
)

/**
 * A small authenticated JSON transport for Phase 4 account surfaces. Repositories
 * parse the returned JSON into their own DTOs, so they never depend on another
 * feature module and never hold credentials.
 */
class ApiTransport(
    private val environment: ApiEnvironment,
    private val tokens: AccessTokenProvider,
    private val client: OkHttpClient = defaultClient(),
) {
    val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        explicitNulls = true
    }
    private val root = environment.baseUrl.trimEnd('/')

    suspend fun get(path: String): String = request("GET", path, null, 200)

    /** Uploads to a pre-signed storage URL; the bearer token must not be sent there. */
    suspend fun upload(url: String, bytes: ByteArray, contentType: String) {
        withContext(Dispatchers.IO) {
            val request = Request.Builder()
                .url(url)
                .put(bytes.toRequestBody(contentType.toMediaType()))
                .build()
            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) {
                    throw ApiException(response.code, null, "Upload failed")
                }
            }
        }
    }

    suspend fun post(path: String, body: String? = null, expected: Int = 200): String =
        request("POST", path, body, expected)

    suspend fun postIdempotent(path: String, body: String? = null, expected: Int = 200): String {
        // Reuse the key across one automatic retry so a lost response cannot
        // turn into a duplicate export or deletion request.
        val key = java.util.UUID.randomUUID().toString()
        var lastError: Throwable? = null
        repeat(2) { attempt ->
            try {
                return request(
                    "POST",
                    path,
                    body,
                    expected,
                    mapOf("Idempotency-Key" to key),
                )
            } catch (error: Throwable) {
                lastError = error
                val retryable = when (error) {
                    is ApiException -> error.status == 0 || error.status >= 500
                    is IOException -> true
                    else -> false
                }
                if (!retryable || attempt == 1) throw error
            }
        }
        throw lastError ?: IllegalStateException("Idempotent request failed")
    }

    suspend fun patch(path: String, body: String, expected: Int = 200): String =
        request("PATCH", path, body, expected)

    suspend fun put(path: String, body: String? = null, expected: Int = 204): String =
        request("PUT", path, body, expected)

    suspend fun delete(path: String, expected: Int = 204): String =
        request("DELETE", path, null, expected)

    suspend inline fun <reified T> getJson(path: String): T =
        json.decodeFromString(get(path))

    suspend inline fun <reified T, reified B> postJson(path: String, body: B, expected: Int = 200): T =
        json.decodeFromString(post(path, json.encodeToString(body), expected))

    suspend inline fun <reified T> postJson(path: String, expected: Int = 200): T =
        json.decodeFromString(post(path, null, expected))

    suspend inline fun <reified T, reified B> patchJson(path: String, body: B): T =
        json.decodeFromString(patch(path, json.encodeToString(body)))

    suspend inline fun <reified T, reified B> putJson(path: String, body: B, expected: Int = 200): T =
        json.decodeFromString(put(path, json.encodeToString(body), expected))

    /**
     * Any 2xx code is success. The API answers 200, 201, 202 and 204 for
     * different operations, and pinning one code turned a valid create (201)
     * into a failed request. `expected` records the contract's success status
     * for the call site only.
     */
    private suspend fun request(
        method: String,
        path: String,
        body: String?,
        expected: Int,
        headers: Map<String, String> = emptyMap(),
    ): String = withContext(Dispatchers.IO) {
        val token = tokens.accessToken()
        val payload = body
        val builder = Request.Builder()
            .url("$root/${path.trimStart('/')}")
            .header("Accept", "application/json")
            .header("Authorization", "Bearer $token")
            .header("X-Platform", "android")
            .header("X-Client-Version", environment.appVersion)
            .header("Accept-Language", environment.locale)
        headers.forEach { (name, value) -> builder.header(name, value) }
        if (payload != null) {
            builder.header("Content-Type", "application/json")
            builder.method(method, payload.toRequestBody(JSON_MEDIA))
        } else {
            builder.method(method, if (method == "POST" || method == "PUT" || method == "PATCH") {
                "".toRequestBody(JSON_MEDIA)
            } else {
                null
            })
        }
        try {
            client.newCall(builder.build()).execute().use { response ->
                val text = response.body?.string().orEmpty()
                if (!response.isSuccessful) {
                    val problem = runCatching { json.decodeFromString<Problem>(text) }.getOrNull()
                    throw ApiException(
                        response.code,
                        problem?.code,
                        problem?.detail,
                        problem?.errors ?: emptyList(),
                    )
                }
                text
            }
        } catch (error: ApiException) {
            throw error
        } catch (error: IOException) {
            throw ApiException(0, "network_unavailable", error.message)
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

@kotlinx.serialization.Serializable
private data class Problem(
    val code: String? = null,
    val detail: String? = null,
    val errors: List<ApiFieldIssue> = emptyList(),
)
