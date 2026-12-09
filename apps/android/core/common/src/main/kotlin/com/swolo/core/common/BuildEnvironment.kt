package com.swolo.core.common

/**
 * The three build classes defined in `docs/architecture/ANDROID_ARCHITECTURE.md` §22.
 *
 * Debug is the only class allowed to speak cleartext, and only to a loopback or
 * emulator host. Closed testing and release must use TLS, matching the production
 * environment guard in `docs/LOCAL_DEV_INFRASTRUCTURE.md` §9.
 */
enum class BuildEnvironment(val buildTypeName: String) {
    DEBUG("debug"),
    CLOSED_TEST("closedTest"),
    RELEASE("release"),
    ;

    val permitsCleartext: Boolean
        get() = this == DEBUG

    companion object {
        fun fromBuildType(buildType: String): BuildEnvironment =
            entries.firstOrNull { it.buildTypeName.equals(buildType, ignoreCase = true) }
                ?: throw IllegalArgumentException(
                    "Unknown Android build type '$buildType'. Expected one of " +
                        entries.joinToString { it.buildTypeName } + ".",
                )
    }
}
