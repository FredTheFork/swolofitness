package com.swolo.app.demo

import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.contentOrNull

/**
 * One request taken over by the local demo backend instead of the network.
 *
 * @param method upper-case HTTP method.
 * @param path encoded path with no query string, for example `/v1/events`.
 * @param query decoded query values, keyed by name.
 * @param body request JSON, or null when the request has no body.
 */
data class DemoCall(
    val method: String,
    val path: String,
    val query: Map<String, String> = emptyMap(),
    val body: String? = null,
) {
    fun param(name: String): String? = query[name]
    fun segments(): List<String> = path.split('/').filter { it.isNotEmpty() }

    /** Reads a string field from the request body without a typed DTO. */
    fun bodyString(name: String): String? {
        val text = body ?: return null
        return runCatching {
            val element = DemoJsonFormat.parseToJsonElement(text)
            val objectValue = element as? kotlinx.serialization.json.JsonObject ?: return null
            objectValue[name] as? kotlinx.serialization.json.JsonPrimitive
        }.getOrNull()?.contentOrNull
    }
}

/**
 * One reply from the demo backend.
 *
 * @param status HTTP status code the client sees.
 * @param body JSON text, empty for 204 replies.
 */
data class DemoReply(val status: Int = 200, val body: String = "")

internal val DemoJsonFormat = Json {
    encodeDefaults = true
    explicitNulls = false
    ignoreUnknownKeys = true
}

/** Serialises a real client DTO, so the demo reply keeps the contract's shape. */
internal inline fun <reified T> toJson(value: T): String = DemoJsonFormat.encodeToString(value)

/** Standard problem body the clients already decode into `ApiException`. */
fun demoProblem(status: Int, code: String, detail: String): DemoReply =
    DemoReply(
        status,
        toJson(
            DemoProblem(
                type = "about:blank",
                title = code,
                status = status,
                code = code,
                detail = detail,
            ),
        ),
    )

@kotlinx.serialization.Serializable
private data class DemoProblem(
    val type: String,
    val title: String,
    val status: Int,
    val code: String,
    val detail: String,
)

/** RFC 3339 instant with seconds, the form `Instant.parse` accepts in the UI. */
fun demoTime(hoursFromNow: Long = 0): String =
    java.time.Instant.now()
        .plus(java.time.Duration.ofHours(hoursFromNow))
        .truncatedTo(java.time.temporal.ChronoUnit.SECONDS)
        .toString()
