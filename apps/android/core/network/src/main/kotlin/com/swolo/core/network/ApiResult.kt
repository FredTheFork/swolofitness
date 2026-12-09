package com.swolo.core.network

import com.swolo.core.common.AppError

/** The only result shape a repository exposes to domain code. */
sealed interface ApiResult<out T> {
    data class Success<T>(val value: T) : ApiResult<T>
    data class Failure(val error: AppError) : ApiResult<Nothing>
}
