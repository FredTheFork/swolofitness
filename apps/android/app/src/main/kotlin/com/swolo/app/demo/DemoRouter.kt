package com.swolo.app.demo

/**
 * TEMPORARY local router for TEST MODE. The first handler that owns the path
 * answers; the fallback answers 404 for anything else. Order matters where two
 * client repositories share a path: safety before social, profile before
 * discovery, feed before communities.
 */
object DemoRouter {
    fun handle(call: DemoCall, state: DemoState): DemoReply =
        DemoAuth.handle(call, state)
            ?: DemoSettings.handle(call, state)
            ?: DemoSafety.handle(call, state)
            ?: DemoProfile.handle(call, state)
            ?: DemoFeed.handle(call, state)
            ?: DemoMessages.handle(call, state)
            ?: DemoVenues.handle(call, state)
            ?: DemoDiscover.handle(call, state)
            ?: DemoCommunities.handle(call, state)
            ?: DemoEvents.handle(call, state)
            ?: DemoCheckIns.handle(call, state)
            ?: DemoMoments.handle(call, state)
            ?: DemoTrainers.handle(call, state)
            ?: DemoAccount.handle(call, state)
            ?: DemoFallback.handle(call)
}
