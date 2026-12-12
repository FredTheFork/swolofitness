package com.swolo.app.demo

import com.swolo.app.BuildConfig

/**
 * TEMPORARY test facility, requested by the owner on 2026-12-11 so the app can
 * be opened and used in Android Studio with no server, no database and no email.
 *
 * `DEMO_MODE` is a compile-time constant from `BuildConfig`. It is `true` only
 * for the `debug` build type; `closedTest` and `release` set it to `false`, so a
 * shipped build cannot enter this path. The flag and this whole `demo` package
 * are removed when the temporary facility is deleted from the code.
 */
object DemoMode {
    /** Compile-time switch. False in every build a tester could mistake for the product. */
    val active: Boolean get() = BuildConfig.DEMO_MODE

    /** Shown on every screen so sample data is never taken for real data. */
    const val NOTICE = "TEST MODE · sample data · no server"

    /** Any address works; this one is only a label. */
    const val EMAIL = "demo@swolo.test"

    /** Any password works; this one is only a label. */
    const val PASSWORD = "demo-password"
}
