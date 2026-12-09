package com.swolo.app.config

import com.swolo.core.common.BuildEnvironment
import com.swolo.core.common.EnvironmentValidator
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

class BuildEnvironmentTest {

    @Test
    fun `maps the three Gradle build types`() {
        assertEquals(BuildEnvironment.DEBUG, BuildEnvironment.fromBuildType("debug"))
        assertEquals(BuildEnvironment.CLOSED_TEST, BuildEnvironment.fromBuildType("closedTest"))
        assertEquals(BuildEnvironment.RELEASE, BuildEnvironment.fromBuildType("release"))
    }

    @Test
    fun `rejects an unknown build type`() {
        assertFailsWith<IllegalArgumentException> {
            BuildEnvironment.fromBuildType("benchmark")
        }
    }

    @Test
    fun `debug accepts the emulator host over cleartext`() {
        EnvironmentValidator.validate(
            environment = BuildEnvironment.DEBUG,
            apiBaseUrl = "http://10.0.2.2:3000",
            realtimeUrl = "ws://10.0.2.2:3001",
        )
    }

    @Test
    fun `debug rejects cleartext to a non-local host`() {
        assertFailsWith<IllegalArgumentException> {
            EnvironmentValidator.validate(
                environment = BuildEnvironment.DEBUG,
                apiBaseUrl = "http://api.example.com",
                realtimeUrl = "ws://api.example.com",
            )
        }
    }

    @Test
    fun `closed test and release require TLS`() {
        listOf(BuildEnvironment.CLOSED_TEST, BuildEnvironment.RELEASE).forEach { environment ->
            assertFailsWith<IllegalArgumentException> {
                EnvironmentValidator.validate(
                    environment = environment,
                    apiBaseUrl = "http://api.example.com",
                    realtimeUrl = "ws://api.example.com",
                )
            }
            EnvironmentValidator.validate(
                environment = environment,
                apiBaseUrl = "https://api.example.com",
                realtimeUrl = "wss://api.example.com",
            )
        }
    }

    @Test
    fun `rejects credentials and trailing slashes`() {
        assertFailsWith<IllegalArgumentException> {
            EnvironmentValidator.validate(
                environment = BuildEnvironment.RELEASE,
                apiBaseUrl = "https://token@api.example.com",
                realtimeUrl = "wss://api.example.com",
            )
        }
        assertFailsWith<IllegalArgumentException> {
            EnvironmentValidator.validate(
                environment = BuildEnvironment.RELEASE,
                apiBaseUrl = "https://api.example.com/",
                realtimeUrl = "wss://api.example.com",
            )
        }
    }
}
