package com.swolo.app.demo

import com.swolo.core.network.AccessTokenProvider
import com.swolo.core.network.ApiEnvironment
import com.swolo.core.network.ApiTransport
import com.swolo.feature.auth.DeviceInfo
import com.swolo.feature.auth.HttpAuthApi
import com.swolo.feature.auth.LoginRequest
import com.swolo.feature.communities.CommunitiesRepository
import com.swolo.feature.discover.DiscoverRepository
import com.swolo.feature.feed.FeedRepository
import com.swolo.feature.messages.ConversationPage
import com.swolo.feature.venues.VenueQuery
import com.swolo.feature.venues.VenuesRepository
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import org.junit.jupiter.api.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue
import kotlinx.serialization.decodeFromString

/**
 * Runs TEST MODE without a device: the demo interceptor answers the same
 * requests the repositories make, and each reply is decoded by the real client
 * DTOs. A change that breaks a route or a field fails here.
 */
class DemoBackendTest {
    private val client = OkHttpClient.Builder()
        .addInterceptor(DemoInterceptor(DemoState()))
        .build()

    private val transport = ApiTransport(
        environment = ApiEnvironment("https://demo.invalid", "0.1.0", "en"),
        tokens = object : AccessTokenProvider {
            override suspend fun accessToken(): String = "demo"
        },
        client = client,
    )

    @Test
    fun `auth accepts any credentials`() {
        val api = HttpAuthApi("https://demo.invalid", "0.1.0", "en", client)
        val tokens = runBlocking {
            api.login(
                LoginRequest(
                    email = "anyone@example.test",
                    password = "any-password",
                    device = DeviceInfo("", "android", "", "en", "UTC"),
                ),
            )
        }
        assertEquals(true, tokens.emailVerified)
        assertTrue(tokens.accessToken.split('.').size == 3)
        assertNotNull(tokens.refreshToken)
    }

    @Test
    fun `me opens the shell`(): Unit = runBlocking {
        val body = transport.get("v1/me")
        val me = transport.json.decodeFromString<TestMe>(body)
        assertTrue(me.emailVerified)
        assertTrue(me.profile.username.isNotBlank())
    }

    @Test
    fun `feed has posts`(): Unit = runBlocking {
        val page = FeedRepository(transport).feed("home")
        assertTrue(page.data.isNotEmpty(), "feed should show sample posts")
        assertNotNull(page.data.first().author)
    }

    @Test
    fun `venues have results and a detail`(): Unit = runBlocking {
        val venues = VenuesRepository(transport)
        val page = venues.search(VenueQuery(q = "London"))
        assertTrue(page.data.isNotEmpty())
        val detail = venues.detail(page.data.first().id)
        assertEquals(page.data.first().id, detail.id)
    }

    @Test
    fun `discover has people`(): Unit = runBlocking {
        val page = DiscoverRepository(transport).people()
        assertTrue(page.data.isNotEmpty())
        assertTrue(page.data.first().profile.username.isNotBlank())
    }

    @Test
    fun `clubs and crews have results`(): Unit = runBlocking {
        val repository = CommunitiesRepository(transport)
        assertTrue(repository.clubs("browse").data.isNotEmpty())
        assertTrue(repository.crews("mine").data.isNotEmpty())
    }

    @Test
    fun `messages have conversations`(): Unit = runBlocking {
        val page = transport.json.decodeFromString<ConversationPage>(
            transport.get("v1/conversations?archived=false"),
        )
        assertTrue(page.data.isNotEmpty())
        assertNotNull(page.data.first().lastMessagePreview)
    }

    @Test
    fun `every tab route answers`(): Unit = runBlocking {
        val routes = listOf(
            "v1/checkins/me",
            "v1/moments",
            "v1/events?period=upcoming&limit=30",
            "v1/trainers?limit=30",
            "v1/notifications/preferences",
            "v1/me/blocks",
            "v1/legal",
            "v1/products?platform=android",
        )
        routes.forEach { route ->
            val status = runCatching { transport.get(route) }
            assertTrue(
                status.isSuccess,
                "route $route failed: ${status.exceptionOrNull()?.message}",
            )
        }
    }

    @kotlinx.serialization.Serializable
    private data class TestMe(
        val profile: TestProfile,
        @kotlinx.serialization.SerialName("email_verified") val emailVerified: Boolean,
        @kotlinx.serialization.SerialName("onboarding_complete") val onboardingComplete: Boolean,
    )

    @kotlinx.serialization.Serializable
    private data class TestProfile(val username: String)
}
