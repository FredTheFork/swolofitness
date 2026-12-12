package com.swolo.app

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class DeepLinkRoutingTest {
    @Test
    fun `each known host opens its own tab`() {
        assertEquals("messages", routeForLink("swolo://conversation/abc"))
        assertEquals("clubs", routeForLink("swolo://club/abc"))
        assertEquals("clubs", routeForLink("swolo://crew/abc"))
        assertEquals("events", routeForLink("swolo://event/abc"))
        assertEquals("trainers", routeForLink("swolo://booking/abc"))
        assertEquals("venues", routeForLink("swolo://venue/abc"))
        assertEquals("feed", routeForLink("swolo://post/abc"))
        assertEquals("safety", routeForLink("swolo://appeal/abc"))
        assertEquals("alerts", routeForLink("swolo://notifications"))
    }

    @Test
    fun `member handles open a profile and opaque ids fall back to discover`() {
        assertEquals("member/alex_runs", routeForLink("swolo://member/alex_runs"))
        assertEquals(
            "discover",
            routeForLink("swolo://member/0190f2f4-6a2c-7c3d-8e4f-1234567890ab"),
        )
        assertEquals("discover", routeForLink("https://example.test/anything"))
        assertEquals("discover", routeForLink(""))
    }

    @Test
    fun `host matching ignores case and query strings`() {
        assertEquals("messages", routeForLink("SWOLO://Message/abc?x=1"))
        assertEquals("events", routeForLink("swolo://event"))
    }

    @Test
    fun `shell route list and tab list stay aligned`() {
        assertEquals(14, shellRoutes.size)
        assertEquals(shellRoutes.distinct().size, shellRoutes.size)
        // Five primary destinations; every feature stays reachable beneath them.
        assertEquals(5, tabRoutes.size)
        assertEquals(tabRoutes.distinct().size, tabRoutes.size)
        assertTrue(shellRoutes.containsAll(tabRoutes))
    }

    @Test
    fun `every route maps to its owning primary destination`() {
        assertEquals(0, tabForRoute("feed"))
        assertEquals(0, tabForRoute("alerts"))
        assertEquals(1, tabForRoute("venues"))
        assertEquals(1, tabForRoute("discover"))
        assertEquals(1, tabForRoute("clubs"))
        assertEquals(1, tabForRoute("member/alex_runs"))
        assertEquals(2, tabForRoute("moments"))
        assertEquals(3, tabForRoute("messages"))
        assertEquals(4, tabForRoute("account"))
        assertEquals(4, tabForRoute("checkins"))
    }
}
