package com.swolo.core.common

import java.time.Duration

/**
 * Typed application error. Presentation maps these to copy; networking is the only
 * layer allowed to inspect HTTP status codes and problem codes.
 */
sealed interface AppError {
    val traceId: String?

    data object Offline : AppError {
        override val traceId: String? = null
    }

    data object Timeout : AppError {
        override val traceId: String? = null
    }

    data object Unauthenticated : AppError {
        override val traceId: String? = null
    }

    data class Forbidden(override val traceId: String? = null) : AppError

    /** The backend uses 404 for both absence and concealment. */
    data object Concealed : AppError {
        override val traceId: String? = null
    }

    data class Conflict(
        val code: String,
        val detail: String? = null,
        override val traceId: String? = null,
    ) : AppError

    data class Validation(
        val fields: List<FieldError>,
        override val traceId: String? = null,
    ) : AppError

    data class RateLimited(
        val retryAfter: Duration,
        override val traceId: String? = null,
    ) : AppError

    data class UpgradeRequired(
        val minimumVersion: String,
        override val traceId: String? = null,
    ) : AppError

    data class Server(override val traceId: String? = null) : AppError

    data object Decoding : AppError {
        override val traceId: String? = null
    }
}

data class FieldError(
    val field: String,
    val message: String,
)
