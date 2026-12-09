package com.swolo.core.common

import java.net.URI
import java.net.URISyntaxException
import java.util.Locale

/**
 * Validates the endpoints compiled into a variant before the app makes a request.
 *
 * This is a fail-fast configuration guard, not a security boundary: the backend
 * still enforces authentication, authorisation and transport security. It exists so
 * a release build cannot silently ship pointing at a cleartext development server.
 */
object EnvironmentValidator {
    private val loopbackHosts = setOf("10.0.2.2", "localhost", "127.0.0.1")

    fun validate(
        environment: BuildEnvironment,
        apiBaseUrl: String,
        realtimeUrl: String,
    ) {
        val api = parse(apiBaseUrl, "API_BASE_URL", setOf("http", "https"))
        val realtime = parse(realtimeUrl, "REALTIME_URL", setOf("ws", "wss"))

        require(api.rawPath.isBlank() || api.rawPath == "/") {
            "API_BASE_URL must be an origin without a path; requests append /v1 themselves."
        }
        require(realtime.rawPath.isBlank() || realtime.rawPath == "/") {
            "REALTIME_URL must be an origin without a path."
        }

        if (environment.permitsCleartext) {
            require(
                api.scheme.equals("https", ignoreCase = true) ||
                    isLocalCleartextHost(api.host),
            ) {
                "Debug API_BASE_URL may use http only for 10.0.2.2, localhost or 127.0.0.1."
            }
            require(
                realtime.scheme.equals("wss", ignoreCase = true) ||
                    isLocalCleartextHost(realtime.host),
            ) {
                "Debug REALTIME_URL may use ws only for 10.0.2.2, localhost or 127.0.0.1."
            }
        } else {
            require(api.scheme.equals("https", ignoreCase = true)) {
                "${environment.buildTypeName} API_BASE_URL must use https."
            }
            require(realtime.scheme.equals("wss", ignoreCase = true)) {
                "${environment.buildTypeName} REALTIME_URL must use wss."
            }
        }
    }

    private fun parse(rawUrl: String, name: String, schemes: Set<String>): URI {
        require(rawUrl.isNotBlank()) { "$name must not be blank." }
        require(!rawUrl.endsWith("/")) { "$name must not end with a trailing slash." }

        val uri = try {
            URI(rawUrl)
        } catch (exception: URISyntaxException) {
            throw IllegalArgumentException("$name is not a valid URI.", exception)
        }

        require(uri.scheme != null && uri.scheme.lowercase(Locale.ROOT) in schemes) {
            "$name must use one of: ${schemes.joinToString()}."
        }
        require(uri.host != null) { "$name must include a host." }
        require(uri.userInfo == null) { "$name must not contain credentials." }
        require(uri.rawQuery == null) { "$name must not contain a query string." }
        require(uri.rawFragment == null) { "$name must not contain a fragment." }
        return uri
    }

    private fun isLocalCleartextHost(host: String?): Boolean =
        host?.lowercase(Locale.ROOT) in loopbackHosts
}
