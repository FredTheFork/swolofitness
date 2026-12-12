package com.swolo.app.demo

import com.swolo.feature.billing.BillingCatalogue
import com.swolo.feature.billing.BillingMoney
import com.swolo.feature.billing.BillingProduct
import com.swolo.feature.billing.StoreEntitlement
import com.swolo.feature.billing.StoreVerifyResult
import com.swolo.feature.trainers.TrainerActivity
import com.swolo.feature.trainers.TrainerBooking
import com.swolo.feature.trainers.TrainerBookingPage
import com.swolo.feature.trainers.TrainerEntitlement
import com.swolo.feature.trainers.TrainerMoney
import com.swolo.feature.trainers.TrainerPage
import com.swolo.feature.trainers.TrainerPayout
import com.swolo.feature.trainers.TrainerPayoutPage
import com.swolo.feature.trainers.TrainerProfile
import com.swolo.feature.trainers.TrainerReview
import com.swolo.feature.trainers.TrainerReviewSummary
import com.swolo.feature.trainers.TrainerReviewsPage
import com.swolo.feature.trainers.ServiceList
import com.swolo.feature.trainers.SessionList
import com.swolo.feature.trainers.TrainerService
import com.swolo.feature.trainers.TrainerSession
import com.swolo.feature.trainers.TrainerSlot
import com.swolo.feature.trainers.TrainerSlotPage
import com.swolo.feature.trainers.TrainerSubscription
import com.swolo.feature.trainers.TrainerSubscriptionState
import com.swolo.feature.trainers.TrainerSummary

/**
 * TEMPORARY sample coaching data for TEST MODE, plus the product catalogue the
 * Account screen opens. No money moves: Google Play is not available in a demo
 * run, so every product has no store id and the purchase screen says so.
 */
object DemoTrainers {
    private val lock = Any()
    private var sequence = 100
    private val activities = listOf(
        TrainerActivity(DemoState.ACTIVITY_ID, "Strength training", "strength", "subcategory"),
        TrainerActivity(DemoState.ACTIVITY_TWO_ID, "Yoga", "yoga", "subcategory"),
    )
    private val coaches = listOf(
        profile(
            userId = DemoState.TRAINER_ID,
            username = "coach_maya",
            displayName = "Maya Patel",
            professionalName = "Maya Patel Coaching",
            headline = "Strength coaching for beginners and returners",
            specialities = activities.take(1),
        ),
        profile(
            userId = "aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbbbb",
            username = "yoga_ana",
            displayName = "Ana Ruiz",
            professionalName = "Ana Ruiz Yoga",
            headline = "Small yoga classes that fit a working week",
            specialities = activities.drop(1),
        ),
        profile(
            userId = "aaaaaaaa-aaaa-4aaa-8aaa-cccccccccccc",
            username = "coach_leo",
            displayName = "Leo Grant",
            professionalName = "Grant Barbell Club",
            headline = "Barbell technique and competition prep",
            specialities = activities.take(1),
        ),
    )
    private val clientBookings = mutableListOf(
        booking(
            id = "ffffffff-ffff-4fff-8fff-111111111111",
            trainer = summary(DemoState.TRAINER_ID, "coach_maya", "Maya Patel"),
            startsAt = demoTime(30),
            status = "confirmed",
        ),
    )
    private val trainerBookings = mutableListOf(
        booking(
            id = "ffffffff-ffff-4fff-8fff-222222222222",
            client = summary(DemoState.MEMBER_ID, "sam_lifts", "Sam Okoye"),
            startsAt = demoTime(52),
            status = "requested",
        ),
    )
    private var myProfile: TrainerProfile? = null
    private var subscription = TrainerSubscriptionState(
        subscription = TrainerSubscription(
            productId = "premium_monthly",
            state = "active",
            currentPeriodEnd = demoTime(720),
        ),
        entitlements = listOf(TrainerEntitlement(key = "premium_member", active = true)),
    )

    fun handle(call: DemoCall, state: DemoState): DemoReply? = synchronized(lock) {
        val s = call.segments()
        if (s.size < 2 || s[0] != "v1") return null
        when (s[1]) {
            "trainers" -> trainers(call, s)
            "professional" -> professional(call, s)
            "bookings" -> bookings(call, s)
            "subscriptions" -> subscriptions(call, s)
            "payouts" -> if (s.size == 2 && call.method == "GET") {
                DemoReply(200, toJson(TrainerPayoutPage(payouts())))
            } else {
                null
            }
            "products" -> products(call, s)
            "store" -> if (s == listOf("v1", "store", "verify") && call.method == "POST") {
                // TEST MODE ONLY. This confirms a sample entitlement without a
                // store receipt; it must never exist in a build a user can get.
                DemoReply(
                    200,
                    toJson(
                        StoreVerifyResult(
                            state = "active",
                            orderId = "DEMO-ORDER-1",
                            entitlements = listOf(StoreEntitlement("premium_member", true)),
                        ),
                    ),
                )
            } else {
                null
            }
            else -> null
        }
    }

    // --------------------------------------------------------------- Discovery

    private fun trainers(call: DemoCall, s: List<String>): DemoReply? = when {
        s.size == 2 && call.method == "GET" -> {
            val query = call.param("q").orEmpty().lowercase()
            val found = coaches.filter {
                query.isBlank() ||
                    it.professionalName.lowercase().contains(query) ||
                    it.headline.orEmpty().lowercase().contains(query)
            }
            DemoReply(200, toJson(TrainerPage(found.map(::withSessions))))
        }
        s.size == 3 && call.method == "GET" -> {
            val found = coaches.firstOrNull { it.username == s[2] }
            if (found == null) {
                demoProblem(404, "not_found", "That trainer is not listed.")
            } else {
                DemoReply(200, toJson(withSessions(found)))
            }
        }
        s.size == 4 && s[3] == "availability" && call.method == "GET" -> {
            val found = coaches.firstOrNull { it.username == s[2] }
            if (found == null) {
                demoProblem(404, "not_found", "That trainer is not listed.")
            } else {
                val serviceId = call.param("service_id") ?: found.services.first().id
                DemoReply(
                    200,
                    toJson(
                        TrainerSlotPage(
                            serviceId = serviceId,
                            durationMinutes = 60,
                            data = listOf(
                                slot(24, 25),
                                slot(48, 49),
                                slot(72, 73),
                            ),
                        ),
                    ),
                )
            }
        }
        s.size == 4 && s[3] == "reviews" && call.method == "GET" -> {
            val found = coaches.firstOrNull { it.username == s[2] }
            if (found == null) {
                demoProblem(404, "not_found", "That trainer is not listed.")
            } else {
                DemoReply(
                    200,
                    toJson(
                        TrainerReviewsPage(
                            data = listOf(
                                TrainerReview(
                                    id = "review-1",
                                    bookingId = "DEMO-BOOKING-1",
                                    rating = 5,
                                    body = "Clear cues and a plan I could follow.",
                                    createdAt = demoTime(-240),
                                ),
                                TrainerReview(
                                    id = "review-2",
                                    bookingId = "DEMO-BOOKING-2",
                                    rating = 4,
                                    body = "Good session. The gym was busy at 6pm.",
                                    createdAt = demoTime(-520),
                                ),
                            ),
                            summary = TrainerReviewSummary(count = 18, average = 4.8),
                        ),
                    ),
                )
            }
        }
        else -> null
    }

    // ------------------------------------------------------------ Professional

    private fun professional(call: DemoCall, s: List<String>): DemoReply? = when {
        s == listOf("v1", "professional", "me") && call.method == "GET" ->
            myProfile?.let { DemoReply(200, toJson(it)) }
                ?: demoProblem(404, "not_found", "You do not have a professional profile in TEST MODE.")

        s == listOf("v1", "professional", "me", "bookings") && call.method == "GET" ->
            DemoReply(
                200,
                toJson(
                    TrainerBookingPage(
                        data = if (call.param("role") == "trainer") {
                            trainerBookings.toList()
                        } else {
                            clientBookings.toList()
                        },
                    ),
                ),
            )

        s == listOf("v1", "professional", "apply") && call.method == "POST" -> {
            val created = coaches.first().copy(
                userId = DemoState.VIEWER_ID,
                username = state0(call),
                displayName = "Demo Member",
                professionalName = "Demo Coaching",
                status = "pending_review",
                services = listOf(
                    service(
                        id = "eeeeeeee-eeee-4eee-8eee-333333333333",
                        title = "Introductory coaching session",
                        kind = "one_to_one",
                        priceMinor = 3500,
                    ),
                ),
                upcomingSessions = emptyList(),
            )
            myProfile = created
            DemoReply(202, toJson(created))
        }

        s == listOf("v1", "professional", "services") && call.method == "GET" ->
            DemoReply(200, toJson(ServiceList(myProfile?.services.orEmpty())))

        s == listOf("v1", "professional", "services") && call.method == "POST" -> {
            val title = call.bodyString("title") ?: "Coaching session"
            val service = service(
                id = "eeeeeeee-eeee-4eee-8eee-%012d".format(++sequence),
                title = title,
                kind = call.bodyString("kind") ?: "one_to_one",
                priceMinor = 3500,
            )
            myProfile = myProfile?.let { it.copy(services = it.services + service) }
            DemoReply(201, toJson(service))
        }

        s.size == 4 && s[2] == "services" && call.method == "DELETE" -> {
            myProfile = myProfile?.let { current ->
                current.copy(services = current.services.filterNot { it.id == s[3] })
            }
            DemoReply(204)
        }

        s == listOf("v1", "professional", "sessions") && call.method == "GET" ->
            DemoReply(
                200,
                toJson(
                    SessionList(
                        if (myProfile == null) {
                            emptyList()
                        } else {
                            listOf(session("12121212-1212-4212-8212-999999999999"))
                        },
                    ),
                ),
            )

        s == listOf("v1", "professional", "sessions") && call.method == "POST" -> {
            val created = session(
                id = "12121212-1212-4212-8212-%012d".format(++sequence),
                startsAt = call.bodyString("starts_at") ?: demoTime(72),
            )
            myProfile = myProfile?.let { it.copy(upcomingSessions = it.upcomingSessions + created) }
            DemoReply(201, toJson(created))
        }

        s.size == 5 && s[2] == "sessions" && s[4] == "cancel" && call.method == "POST" ->
            DemoReply(200, "{}")

        s == listOf("v1", "professional", "availability") && call.method == "PUT" ->
            DemoReply(200, "{}")

        else -> null
    }

    // ---------------------------------------------------------------- Bookings

    private fun bookings(call: DemoCall, s: List<String>): DemoReply? = when {
        s == listOf("v1", "bookings") && call.method == "POST" -> {
            val created = booking(
                id = "ffffffff-ffff-4fff-8fff-%012d".format(++sequence),
                trainer = summary(DemoState.TRAINER_ID, "coach_maya", "Maya Patel"),
                startsAt = call.bodyString("starts_at") ?: demoTime(48),
                status = "requested",
            )
            clientBookings.add(created)
            DemoReply(201, toJson(created))
        }

        s.size == 4 && s[1] == "bookings" && s[3] == "accept" && call.method == "POST" ->
            updateBooking(s[2], "confirmed")

        s.size == 4 && s[1] == "bookings" && s[3] == "attendance" && call.method == "POST" -> {
            updateBooking(s[2], "completed")
            DemoReply(204)
        }

        s.size == 4 && s[1] == "bookings" && s[3] == "reschedule" && call.method == "POST" -> {
            val moved = applyBooking(s[2]) { current ->
                current.copy(
                    startsAt = call.bodyString("starts_at") ?: demoTime(96),
                    endsAt = call.bodyString("ends_at") ?: demoTime(97),
                    status = "requested",
                )
            }
            if (moved == null) {
                demoProblem(404, "not_found", "That booking is no longer available.")
            } else {
                DemoReply(200, toJson(moved))
            }
        }

        s.size == 4 && s[1] == "bookings" && s[3] == "decline" && call.method == "POST" ->
            updateBooking(s[2], "declined")

        s.size == 4 && s[1] == "bookings" && s[3] == "cancel" && call.method == "POST" ->
            updateBooking(s[2], "cancelled")

        s.size == 4 && s[1] == "bookings" && s[3] == "review" && call.method == "POST" ->
            DemoReply(201, "{}")

        else -> null
    }

    private fun updateBooking(id: String, status: String): DemoReply {
        val updated = applyBooking(id) { it.copy(status = status) }
        return if (updated == null) {
            demoProblem(404, "not_found", "That booking is no longer available.")
        } else {
            DemoReply(200, toJson(updated))
        }
    }

    private fun applyBooking(
        id: String,
        change: (TrainerBooking) -> TrainerBooking,
    ): TrainerBooking? {
        val clientIndex = clientBookings.indexOfFirst { it.id == id }
        if (clientIndex >= 0) {
            val next = change(clientBookings[clientIndex])
            clientBookings[clientIndex] = next
            return next
        }
        val trainerIndex = trainerBookings.indexOfFirst { it.id == id }
        if (trainerIndex >= 0) {
            val next = change(trainerBookings[trainerIndex])
            trainerBookings[trainerIndex] = next
            return next
        }
        return null
    }

    // -------------------------------------------------------- Premium and store

    private fun subscriptions(call: DemoCall, s: List<String>): DemoReply? = when {
        s == listOf("v1", "subscriptions", "me") && call.method == "GET" ->
            DemoReply(200, toJson(subscription))
        s == listOf("v1", "subscriptions", "me", "cancel") && call.method == "POST" -> {
            subscription = subscription.copy(
                subscription = subscription.subscription?.copy(state = "cancelled"),
                entitlements = emptyList(),
            )
            DemoReply(200, "{}")
        }
        else -> null
    }

    private fun payouts(): List<TrainerPayout> {
        val gross = TrainerMoney(48_000, "GBP")
        val commission = TrainerMoney(7_200, "GBP")
        return listOf(
            TrainerPayout(
                id = "payout-1",
                periodStart = demoTime(-720),
                periodEnd = demoTime(-384),
                gross = gross,
                commission = commission,
                net = TrainerMoney(40_800, "GBP"),
                state = "paid",
            ),
            TrainerPayout(
                id = "payout-2",
                periodStart = demoTime(-384),
                periodEnd = demoTime(-48),
                gross = TrainerMoney(24_000, "GBP"),
                commission = TrainerMoney(3_600, "GBP"),
                net = TrainerMoney(20_400, "GBP"),
                state = "pending",
            ),
        )
    }

    private fun products(call: DemoCall, s: List<String>): DemoReply? = when {
        s == listOf("v1", "products") && call.method == "GET" ->
            DemoReply(200, toJson(BillingCatalogue(catalogue())))

        s.size == 3 && s[1] == "products" && call.method == "GET" -> {
            val product = catalogue().firstOrNull { it.id == s[2] }
            if (product == null) {
                demoProblem(404, "not_found", "That product is not on sale.")
            } else {
                DemoReply(200, toJson(product))
            }
        }

        else -> null
    }

    private fun catalogue(): List<BillingProduct> = listOf(
        BillingProduct(
            id = "premium_monthly",
            kind = "subscription",
            name = "SWOLO Premium · monthly",
            price = BillingMoney(799, "GBP"),
            purchaseRail = "play_billing",
            // No store id: a demo run has no Google Play connection, and the
            // purchase screen must say that instead of faking a purchase.
            storeProductId = null,
        ),
        BillingProduct(
            id = "pt_session",
            kind = "one_to_one",
            name = "One-to-one coaching session",
            price = BillingMoney(3500, "GBP"),
            purchaseRail = "play_billing",
            storeProductId = null,
        ),
    )

    // ----------------------------------------------------------------- Helpers

    private fun profile(
        userId: String,
        username: String,
        displayName: String,
        professionalName: String,
        headline: String,
        specialities: List<TrainerActivity>,
    ): TrainerProfile = TrainerProfile(
        userId = userId,
        username = username,
        displayName = displayName,
        professionalName = professionalName,
        headline = headline,
        bio = "Qualified coach. Small groups, clear progress.",
        status = "verified",
        verified = true,
        verifiedAt = demoTime(-2_000),
        verifiedUntil = demoTime(8_000),
        experienceYears = 8,
        operatingCity = "London",
        operatingCountryCode = "GB",
        operatingAreas = listOf("London", "Online"),
        specialities = specialities,
        services = listOf(
            service(
                id = "eeeeeeee-eeee-4eee-8eee-111111111111",
                title = "One-to-one session",
                kind = "one_to_one",
                priceMinor = 3500,
            ),
            service(
                id = "eeeeeeee-eeee-4eee-8eee-222222222222",
                title = "Small group strength class",
                kind = "group_session",
                priceMinor = 1200,
            ),
        ),
        reviews = TrainerReviewSummary(count = 18, average = 4.8),
    )

    private fun service(
        id: String,
        title: String,
        kind: String,
        priceMinor: Long,
    ): TrainerService = TrainerService(
        id = id,
        trainerId = DemoState.TRAINER_ID,
        kind = kind,
        title = title,
        description = "A coached session with a warm-up, the main work and a review.",
        durationMinutes = 60,
        capacity = if (kind == "group_session") 6 else 1,
        price = TrainerMoney(priceMinor, "GBP"),
        purchaseRail = "play_billing",
        beginnerFriendly = true,
        experienceLevel = "all_levels",
        isActive = true,
        activity = activities.first(),
    )

    private fun withSessions(profile: TrainerProfile): TrainerProfile = profile.copy(
        upcomingSessions = listOf(session("12121212-1212-4212-8212-111111111111")),
    )

    private fun session(
        id: String,
        startsAt: String = demoTime(72),
    ): TrainerSession = TrainerSession(
        id = id,
        serviceId = "eeeeeeee-eeee-4eee-8eee-222222222222",
        serviceTitle = "Small group strength class",
        professionalName = "Maya Patel Coaching",
        startsAt = startsAt,
        endsAt = endOf(startsAt),
        capacity = 6,
        booked = 4,
        spacesRemaining = 2,
        price = TrainerMoney(1200, "GBP"),
    )

    private fun booking(
        id: String,
        startsAt: String,
        status: String,
        trainer: TrainerSummary? = null,
        client: TrainerSummary? = null,
    ): TrainerBooking = TrainerBooking(
        id = id,
        serviceId = "eeeeeeee-eeee-4eee-8eee-111111111111",
        trainer = trainer,
        client = client,
        startsAt = startsAt,
        endsAt = endOf(startsAt),
        status = status,
        price = TrainerMoney(3500, "GBP"),
        serviceKind = "one_to_one",
    )

    private fun summary(
        userId: String,
        username: String,
        displayName: String,
    ): TrainerSummary = TrainerSummary(
        userId = userId,
        username = username,
        displayName = displayName,
    )

    private fun slot(startHours: Long, endHours: Long): TrainerSlot = TrainerSlot(
        startsAt = demoTime(startHours),
        endsAt = demoTime(endHours),
        timezone = "Europe/London",
    )

    private fun endOf(start: String): String = runCatching {
        java.time.OffsetDateTime.parse(start).plusHours(1).toString()
    }.getOrDefault(demoTime(1))

    private fun state0(call: DemoCall): String = call.bodyString("username") ?: "demo_member"
}
