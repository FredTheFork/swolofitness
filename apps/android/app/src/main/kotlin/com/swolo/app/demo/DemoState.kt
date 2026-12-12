package com.swolo.app.demo

import android.content.Context

/**
 * The few values the demo backend remembers between requests and launches.
 *
 * TEMPORARY: this store exists only so the tester's onboarding answers survive a
 * restart during an Android Studio session. It holds no real account data.
 */
class DemoState internal constructor(
    private val store: Store,
) {
    constructor(context: Context) : this(
        AndroidStore(
            context.applicationContext.getSharedPreferences("swolo.demo", Context.MODE_PRIVATE),
        ),
    )

    /** JVM-test constructor: the memory store keeps the checks free of a device. */
    internal constructor() : this(MemoryStore())

    var onboardingComplete: Boolean
        get() = store.getBoolean("onboarding_complete", true)
        set(value) = store.putBoolean("onboarding_complete", value)

    var displayName: String
        get() = store.getString("display_name", "Demo Member").orEmpty()
        set(value) = store.putString("display_name", value)

    var username: String
        get() = store.getString("username", "demo_member").orEmpty()
        set(value) = store.putString("username", value)

    fun reset() = store.clear()

    internal interface Store {
        fun getBoolean(key: String, fallback: Boolean): Boolean
        fun putBoolean(key: String, value: Boolean)
        fun getString(key: String, fallback: String): String?
        fun putString(key: String, value: String)
        fun clear()
    }

    private class AndroidStore(
        private val prefs: android.content.SharedPreferences,
    ) : Store {
        override fun getBoolean(key: String, fallback: Boolean): Boolean =
            prefs.getBoolean(key, fallback)

        override fun putBoolean(key: String, value: Boolean) {
            prefs.edit().putBoolean(key, value).apply()
        }

        override fun getString(key: String, fallback: String): String? =
            prefs.getString(key, fallback)

        override fun putString(key: String, value: String) {
            prefs.edit().putString(key, value).apply()
        }

        override fun clear() {
            prefs.edit().clear().apply()
        }
    }

    private class MemoryStore : Store {
        private val values = mutableMapOf<String, Any>()
        override fun getBoolean(key: String, fallback: Boolean): Boolean =
            values[key] as? Boolean ?: fallback

        override fun putBoolean(key: String, value: Boolean) {
            values[key] = value
        }

        override fun getString(key: String, fallback: String): String? =
            values[key] as? String ?: fallback

        override fun putString(key: String, value: String) {
            values[key] = value
        }

        override fun clear() {
            values.clear()
        }
    }

    companion object {
        /** One stable id for the signed-in demo member. */
        const val VIEWER_ID = "11111111-1111-4111-8111-111111111111"

        /** Stable ids the seeded data uses for clubs, venues, events and people. */
        const val VENUE_ID = "22222222-2222-4222-8222-222222222222"
        const val VENUE_TWO_ID = "22222222-2222-4222-8222-333333333333"
        const val CLUB_ID = "33333333-3333-4333-8333-333333333333"
        const val CREW_ID = "44444444-4444-4444-8444-444444444444"
        const val EVENT_ID = "55555555-5555-4555-8555-555555555555"
        const val POST_ID = "66666666-6666-4666-8666-666666666666"
        const val CONVERSATION_ID = "77777777-7777-4777-8777-777777777777"
        const val MOMENT_ID = "88888888-8888-4888-8888-888888888888"
        const val CHECKIN_ID = "99999999-9999-4999-8999-999999999999"
        const val TRAINER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
        const val MEMBER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
        const val ACTIVITY_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
        const val ACTIVITY_TWO_ID = "cccccccc-cccc-4ccc-8ccc-dddddddddddd"
        const val CHANNEL_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"
    }
}
