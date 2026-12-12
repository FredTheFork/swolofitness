import Foundation
import SwoloSession
import SwiftUI

@MainActor
public final class TrainersModel: ObservableObject {
    @Published public private(set) var activities: [TrainerActivity] = []
    @Published public private(set) var trainers: [TrainerProfile] = []
    @Published public private(set) var selectedTrainer: TrainerProfile?
    @Published public private(set) var selectedServiceID: String?
    @Published public private(set) var slots: [TrainerSlot] = []
    @Published public private(set) var reviews: [TrainerReview] = []
    @Published public private(set) var mine: TrainerProfile?
    @Published public private(set) var myServices: [TrainerService] = []
    @Published public private(set) var mySessions: [TrainerSession] = []
    @Published public private(set) var clientBookings: [TrainerBooking] = []
    @Published public private(set) var trainerBookings: [TrainerBooking] = []
    @Published public private(set) var subscription: TrainerSubscriptionState?
    @Published public private(set) var payouts: [TrainerPayout] = []
    @Published public private(set) var purchasingBookingID: String?

    @Published public private(set) var loading = false
    @Published public private(set) var detailLoading = false
    @Published public private(set) var busy: String?
    @Published public private(set) var error: String?
    @Published public private(set) var notice: String?

    @Published public var searchText = ""
    @Published public var activityID: String?
    @Published public var beginnerOnly = false
    @Published public var section = 0

    private var cursor: String?
    private let api: TrainersAPI
    private let billing = StoreKitBilling()

    public init(baseURL: URL, session: SessionManager, clientVersion: String) {
        self.api = TrainersAPI(
            baseURL: baseURL,
            clientVersion: clientVersion,
            token: { try await session.accessToken() }
        )
    }

    public var hasMore: Bool { cursor != nil }

    /// Uploads evidence and submits a qualification. The refreshed profile
    /// still shows `self_reported` until a staff member verifies it.
    @discardableResult
    public func submitQualification(
        title: String,
        issuer: String,
        issuedAt: String?,
        expiresAt: String?,
        evidence: Data,
        contentType: String
    ) async -> Bool {
        busy = "qualification"
        error = nil
        notice = nil
        defer { busy = nil }
        do {
            try await api.submitQualification(
                title: title,
                issuer: issuer,
                issuedAt: issuedAt,
                expiresAt: expiresAt,
                evidence: evidence,
                contentType: contentType
            )
            mine = try await api.mine()
            notice = "Qualification submitted. Staff review decides the verified status."
            return true
        } catch {
            self.error = message(error)
            return false
        }
    }

    public func load() async {
        loading = true
        error = nil
        defer { loading = false }
        do {
            async let taxonomy = api.taxonomy()
            async let page = api.search(beginnerFriendly: beginnerOnly)
            async let profile = api.mine()
            activities = try await taxonomy
            let result = try await page
            trainers = result.data
            cursor = result.page.hasMore ? result.page.nextCursor : nil
            mine = try await profile
            if mine != nil { await loadBusiness() }
        } catch {
            self.error = message(error)
        }
    }

    public func search(loadMore: Bool = false) async {
        loading = true
        error = nil
        defer { loading = false }
        do {
            let page = try await api.search(
                query: searchText,
                activityID: activityID,
                beginnerFriendly: beginnerOnly,
                cursor: loadMore ? cursor : nil
            )
            trainers = loadMore ? trainers + page.data : page.data
            cursor = page.page.hasMore ? page.page.nextCursor : nil
        } catch {
            self.error = message(error)
        }
    }

    public func openTrainer(_ handle: String) async {
        detailLoading = true
        error = nil
        defer { detailLoading = false }
        do {
            let profile = try await api.profile(handle: handle)
            selectedTrainer = profile
            selectedServiceID = profile.services.first?.id
            reviews = (try? await api.reviews(handle: handle))?.data ?? []
            if let service = profile.services.first {
                await selectService(service)
            }
        } catch {
            self.error = message(error)
        }
    }

    public func closeTrainer() {
        selectedTrainer = nil
        selectedServiceID = nil
        slots = []
        reviews = []
    }

    public func selectService(_ service: TrainerService) async {
        selectedServiceID = service.id
        slots = []
        guard service.kind == "one_to_one", let trainer = selectedTrainer else { return }
        do {
            slots = try await api.availability(handle: trainer.username, serviceID: service.id).data
        } catch {
            // Availability may not be published yet; the profile remains usable.
            self.error = message(error)
        }
    }

    public func book(slot: TrainerSlot) async {
        guard let serviceID = selectedServiceID else { return }
        await mutate("book") {
            let booking = try await self.api.createBooking(serviceID: serviceID, startsAt: slot.startsAt)
            await self.loadBookings()
            return "Requested · \(booking.status.replacingOccurrences(of: "_", with: " "))"
        }
    }

    public func book(session: TrainerSession) async {
        await mutate("book-session") {
            let booking = try await self.api.createBooking(serviceID: session.serviceId, sessionID: session.id)
            await self.loadBookings()
            return "Booked · \(booking.status.replacingOccurrences(of: "_", with: " "))"
        }
    }

    public var canPresentStorePurchases: Bool {
        if #available(iOS 15.0, *) {
            return billing.canMakePayments
        }
        return false
    }

    /// Completes the order created with a paid booking. Apple's signed
    /// transaction goes to the server; the client never marks the booking paid.
    public func purchase(booking: TrainerBooking) async {
        guard purchasingBookingID == nil, busy == nil else { return }
        guard let orderID = booking.orderId else {
            error = "This booking has no payment order. Ask the trainer to recreate it."
            return
        }
        purchasingBookingID = booking.id
        error = nil
        notice = nil
        defer { purchasingBookingID = nil }
        do {
            let order = try await api.order(id: orderID)
            guard order.purchaseRail == "storekit" else {
                error = order.purchaseRail == "external"
                    ? "This booking is paid outside the App Store. Open the payment link the trainer sent you."
                    : "This booking does not use App Store billing."
                return
            }
            let product = try await api.storeProduct(id: order.productId)
            guard let storeProductID = product.storeProductId, !storeProductID.isEmpty else {
                error = "This service is not configured for App Store purchase yet."
                return
            }
            let receipt = try await billing.purchase(storeProductID: storeProductID)
            try await api.verifyStorePurchase(productId: product.id, receipt: receipt)
            await loadBookings()
            subscription = try? await api.subscription()
            notice = "Payment verified. The booking status is now shown below."
        } catch {
            self.error = message(error)
        }
    }

    public func apply(
        name: String,
        headline: String,
        bio: String,
        specialities: Set<String>,
        experience: Int,
        country: String,
        city: String,
        businessName: String,
        businessEmail: String,
        businessPhone: String,
        operatingAreas: String
    ) async {
        await mutate("apply") {
            let profile = try await self.api.apply(
                TrainerApplicationInput(
                    professionalName: name.trimmingCharacters(in: .whitespacesAndNewlines),
                    bio: bio.trimmingCharacters(in: .whitespacesAndNewlines),
                    headline: headline.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty,
                    specialities: Array(specialities),
                    experienceYears: experience,
                    operatingCountryCode: country.uppercased(),
                    operatingCity: city.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty,
                    businessName: businessName.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty,
                    businessEmail: businessEmail.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty,
                    businessPhone: businessPhone.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty,
                    operatingAreas: Array(
                        operatingAreas
                            .split(separator: ",")
                            .map { String($0).trimmingCharacters(in: .whitespacesAndNewlines) }
                            .filter { !$0.isEmpty }
                            .prefix(20)
                    )
                )
            )
            self.mine = profile
            await self.loadBusiness()
            return "Application submitted · \(profile.status.replacingOccurrences(of: "_", with: " "))"
        }
    }

    public func createService(
        kind: String,
        activityID: String,
        title: String,
        description: String,
        minutes: Int,
        capacity: Int,
        price: String,
        currency: String
    ) async {
        await mutate("service") {
            let amount = Int((Double(price) ?? 0) * 100)
            _ = try await self.api.createService(
                TrainerServiceInput(
                    kind: kind,
                    activityNodeId: activityID,
                    title: title.trimmingCharacters(in: .whitespacesAndNewlines),
                    description: description.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty,
                    durationMinutes: minutes,
                    capacity: capacity,
                    price: amount > 0 ? TrainerMoney(amountMinor: amount, currency: currency.uppercased()) : nil,
                    cancellationPolicy: "flexible",
                    beginnerFriendly: true,
                    experienceLevel: "all_levels"
                )
            )
            await self.loadBusiness()
            return "Service published"
        }
    }

    public func deactivateService(_ id: String) async {
        await mutate("deactivate-service") {
            try await self.api.deleteService(id)
            await self.loadBusiness()
            return "Service removed from discovery"
        }
    }

    public func publishAvailability(start: String, end: String) async {
        await mutate("availability") {
            let zone = TimeZone.current.identifier
            try await self.api.replaceAvailability(
                TrainerAvailabilityInput(
                    windows: (1...7).map {
                        TrainerAvailabilityWindow(
                            weekday: $0,
                            startLocalTime: start,
                            endLocalTime: end,
                            timezone: zone
                        )
                    }
                )
            )
            return "Availability published in \(zone)"
        }
    }

    public func scheduleSession(serviceID: String, date: String, time: String, capacity: Int) async {
        await mutate("session") {
            let formatter = DateFormatter()
            formatter.locale = Locale(identifier: "en_US_POSIX")
            formatter.timeZone = .current
            formatter.dateFormat = "yyyy-MM-dd HH:mm"
            guard let local = formatter.date(from: "\(date) \(time)") else {
                throw TrainersAPIError(status: 0, code: "invalid_date", detail: "Use YYYY-MM-DD and HH:mm")
            }
            let iso = ISO8601DateFormatter().string(from: local)
            _ = try await self.api.createSession(
                TrainerSessionInput(
                    serviceId: serviceID,
                    startsAt: iso,
                    capacity: capacity,
                    recurrence: nil,
                    repeatWeeks: nil
                )
            )
            await self.loadBusiness()
            return "Session scheduled"
        }
    }

    public func loadBookings() async {
        do {
            async let client = api.bookings(role: "client")
            async let trainer = api.bookings(role: "trainer")
            clientBookings = try await client.data
            trainerBookings = try await trainer.data
        } catch {
            self.error = message(error)
        }
    }

    public func accept(_ booking: TrainerBooking) async {
        await mutate("accept") {
            _ = try await self.api.acceptBooking(booking.id)
            await self.loadBookings()
            return "Booking accepted"
        }
    }

    public func decline(_ booking: TrainerBooking) async {
        await mutate("decline") {
            try await self.api.declineBooking(booking.id, reason: "Declined by trainer")
            await self.loadBookings()
            return "Booking declined"
        }
    }

    public func cancel(_ booking: TrainerBooking) async {
        await mutate("cancel") {
            try await self.api.cancelBooking(booking.id, reason: "Cancelled by member")
            await self.loadBookings()
            return "Booking cancelled"
        }
    }

    public func markAttendance(_ booking: TrainerBooking, status: String) async {
        await mutate("attendance") {
            try await self.api.attendance(booking.id, status: status)
            await self.loadBookings()
            return status == "completed" ? "Attendance recorded" : "No-show recorded"
        }
    }

    public func reschedule(_ booking: TrainerBooking) async {
        await mutate("reschedule") {
            let parser = ISO8601DateFormatter()
            guard let start = parser.date(from: booking.startsAt),
                  let end = parser.date(from: booking.endsAt) else {
                throw TrainersAPIError(status: 0, code: "invalid_booking_time", detail: nil)
            }
            let movedStart = start.addingTimeInterval(86_400)
            let movedEnd = end.addingTimeInterval(86_400)
            _ = try await self.api.rescheduleBooking(
                booking.id,
                startsAt: parser.string(from: movedStart),
                endsAt: parser.string(from: movedEnd)
            )
            await self.loadBookings()
            return "Booking moved forward one day; the trainer must accept the new time"
        }
    }

    public func review(_ booking: TrainerBooking, rating: Int) async {
        await mutate("review") {
            try await self.api.reviewBooking(booking.id, rating: rating, body: nil)
            await self.loadBookings()
            return "Review submitted"
        }
    }

    public func loadSubscription() async {
        do {
            subscription = try await api.subscription()
            payouts = try await api.payouts()
        } catch {
            self.error = message(error)
        }
    }

    public func cancelSubscription() async {
        await mutate("cancel-subscription") {
            try await self.api.cancelSubscription()
            self.subscription = try await self.api.subscription()
            return "Subscription will end at the period end"
        }
    }

    public func dismissMessages() {
        error = nil
        notice = nil
    }

    public func loadBusiness() async {
        do {
            myServices = try await api.myServices()
            if let mine {
                mySessions = try await api.sessions(trainerID: mine.userId)
            }
        } catch {
            self.error = message(error)
        }
    }

    private func mutate(_ action: String, block: @escaping @MainActor () async throws -> String) async {
        guard busy == nil else { return }
        busy = action
        error = nil
        notice = nil
        defer { busy = nil }
        do {
            notice = try await block()
        } catch {
            self.error = message(error)
        }
    }

    private func message(_ error: Error) -> String {
        if let apiError = error as? TrainersAPIError {
            return apiError.errorDescription ?? "Request failed"
        }
        return error.localizedDescription
    }
}

private extension String {
    var nilIfEmpty: String? { isEmpty ? nil : self }
}
