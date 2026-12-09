package com.swolo.core.model

import java.util.UUID

private fun requireUuid(value: String): String {
    require(runCatching { UUID.fromString(value) }.isSuccess) {
        "Expected a UUID, got '$value'."
    }
    return value
}

@JvmInline
value class UserId private constructor(val value: String) {
    companion object {
        fun parse(value: String): UserId = UserId(requireUuid(value))
    }
}

@JvmInline
value class VenueId private constructor(val value: String) {
    companion object {
        fun parse(value: String): VenueId = VenueId(requireUuid(value))
    }
}

@JvmInline
value class EventId private constructor(val value: String) {
    companion object {
        fun parse(value: String): EventId = EventId(requireUuid(value))
    }
}

@JvmInline
value class ClubId private constructor(val value: String) {
    companion object {
        fun parse(value: String): ClubId = ClubId(requireUuid(value))
    }
}

@JvmInline
value class ConversationId private constructor(val value: String) {
    companion object {
        fun parse(value: String): ConversationId = ConversationId(requireUuid(value))
    }
}
