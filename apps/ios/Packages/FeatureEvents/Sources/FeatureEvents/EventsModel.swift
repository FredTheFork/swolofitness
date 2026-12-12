import Foundation
import SwoloSession
import SwiftUI

@MainActor
public final class EventsModel: ObservableObject {
    @Published public private(set) var taxonomy: [EventActivity] = []
    @Published public private(set) var events: [CommunityEvent] = []
    @Published public private(set) var albums: [EventAlbum] = []
    @Published public private(set) var attendance: EventAttendanceLedger?
    @Published public private(set) var participants: [EventParticipant] = []
    @Published public private(set) var feedback: EventFeedbackSummary?
    @Published public private(set) var changes: [EventChange] = []
    @Published public private(set) var suggestions: [CommunityEvent] = []
    @Published public private(set) var seriesInfo: EventSeriesInfo?

    @Published public var selectedEvent: CommunityEvent?
    @Published public var showSeries = false
    @Published public var visibleToOthers = true

    @Published public private(set) var loading = false
    @Published public private(set) var detailLoading = false
    @Published public private(set) var busy = false
    @Published public private(set) var error: String?
    @Published public private(set) var notice: String?
    /// The order that holds a place at a priced event until payment is verified.
    @Published public private(set) var pendingOrderId: String?
    @Published public private(set) var paying = false

    @Published public var searchText = ""
    @Published public var activityID: UUID?
    @Published public var period = "upcoming"
    @Published public var openInvitesOnly = false
    @Published public var section = 0

    private let api: EventsAPI
    private let billing = StoreKitBilling()

    public init(baseURL: URL, session: SessionManager, clientVersion: String) {
        self.api = EventsAPI(
            baseURL: baseURL,
            clientVersion: clientVersion,
            token: { try await session.accessToken() }
        )
    }

    public var selectedActivityName: String? {
        taxonomy.first { $0.id == activityID }?.name
    }

    public func load() async {
        loading = true
        error = nil
        defer { loading = false }
        do {
            async let taxonomy = api.taxonomy()
            async let page = api.events(period: period)
            self.taxonomy = try await taxonomy
            events = try await page.data
        } catch {
            self.error = message(error)
        }
    }

    public func search() async {
        loading = true
        error = nil
        defer { loading = false }
        do {
            events = try await api.events(
                query: searchText,
                activityID: activityID,
                openInvite: openInvitesOnly ? true : nil,
                period: period
            ).data
        } catch {
            self.error = message(error)
        }
    }

    public func openEvent(_ id: UUID) async {
        detailLoading = true
        error = nil
        defer { detailLoading = false }
        do {
            selectedEvent = try await api.event(id)
            await loadParticipants()
            // Post-event panels are optional. A permissions failure in one
            // must not hide the event itself or the other panels.
            albums = (try? await api.albums(id)) ?? []
            feedback = try? await api.feedback(eventID: id)
            changes = (try? await api.changes(eventID: id)) ?? []
            suggestions = (try? await api.suggestions(id)) ?? []
            attendance = nil
            participants = []
        } catch {
            self.error = message(error)
        }
    }

    public func reloadSelectedEvent() async {
        guard let event = selectedEvent else { return }
        do {
            selectedEvent = try await api.event(event.id)
            await loadParticipants()
        } catch {
            self.error = message(error)
        }
    }

    /// Visible participants are available to every member who can view the
    /// event. The attendance ledger is a separate organiser-only request.
    public func loadParticipants() async {
        guard let event = selectedEvent else { return }
        do {
            participants = try await api.participants(event.id).data
        } catch {
            participants = []
        }
    }

    public func closeEvent() {
        selectedEvent = nil
        albums = []
        attendance = nil
        participants = []
        feedback = nil
        changes = []
        suggestions = []
        seriesInfo = nil
        showSeries = false
    }

    public func rsvp(_ state: String) async {
        guard let event = selectedEvent else { return }
        busy = true
        error = nil
        defer { busy = false }
        do {
            let result = try await api.rsvp(event.id, state: state)
            if result.state == "waitlisted", let position = result.waitlistPosition {
                notice = "The event is full. You are number \(position) on the waitlist."
            } else if result.state == "pending_payment" {
                pendingOrderId = result.payment?.orderId
                notice = "Your place is held while payment is completed. Complete it below."
            } else if result.state == "requested" {
                notice = "Join request sent. The organiser will review it."
            } else {
                notice = "RSVP updated to \(result.state.replacingOccurrences(of: "_", with: " "))."
            }
            await reloadSelectedEvent()
        } catch {
            self.error = message(error)
        }
    }

    /// Completes a held place at a priced event. Apple's signed transaction is
    /// verified by the server before the RSVP becomes `going`.
    public func payPendingPlace() async {
        guard let orderID = pendingOrderId, !paying else { return }
        paying = true
        error = nil
        defer { paying = false }
        do {
            let order = try await api.order(id: orderID)
            guard order.purchaseRail == "storekit" else {
                error = "This event is paid outside the App Store. Use the organiser's payment link."
                return
            }
            let product = try await api.storeProduct(id: order.productId)
            guard let storeProductID = product.storeProductId, !storeProductID.isEmpty else {
                error = "This event is not configured for App Store purchase yet."
                return
            }
            let receipt = try await billing.purchase(storeProductID: storeProductID)
            try await api.verifyStorePurchase(productId: product.id, receipt: receipt)
            pendingOrderId = nil
            await reloadSelectedEvent()
            notice = "Payment verified. Your place is confirmed when the server reports it."
        } catch {
            self.error = message(error)
        }
    }

    public func withdraw() async {
        guard let event = selectedEvent else { return }
        busy = true
        defer { busy = false }
        do {
            try await api.withdraw(event.id)
            notice = "You withdrew from the event."
            await reloadSelectedEvent()
        } catch {
            self.error = message(error)
        }
    }

    public func joinWaitlist() async {
        guard let event = selectedEvent else { return }
        busy = true
        defer { busy = false }
        do {
            let result = try await api.joinWaitlist(event.id)
            notice = "You joined the waitlist at position \(result.position)."
            await reloadSelectedEvent()
        } catch {
            self.error = message(error)
        }
    }

    public func leaveWaitlist() async {
        guard let event = selectedEvent else { return }
        busy = true
        defer { busy = false }
        do {
            try await api.leaveWaitlist(event.id)
            notice = "You left the waitlist."
            await reloadSelectedEvent()
        } catch {
            self.error = message(error)
        }
    }

    public func confirmAttendance() async {
        guard let event = selectedEvent else { return }
        busy = true
        defer { busy = false }
        do {
            _ = try await api.confirmAttendance(event.id)
            notice = "Attendance confirmed. This is separate from your RSVP."
            await reloadSelectedEvent()
        } catch {
            self.error = message(error)
        }
    }

    public func loadAttendance() async {
        guard let event = selectedEvent else { return }
        do {
            attendance = try await api.attendance(event.id)
            participants = try await api.participants(event.id).data
        } catch {
            self.error = message(error)
        }
    }

    public func connectWith(_ participant: EventParticipant) async {
        guard let userID = participant.user?.userId else { return }
        busy = true
        defer { busy = false }
        do {
            try await api.requestConnection(userID)
            notice = "Connection request sent."
        } catch {
            self.error = message(error)
        }
    }

    public func recordAttendance(state: String, userID: UUID? = nil) async {
        guard let event = selectedEvent else { return }
        busy = true
        defer { busy = false }
        do {
            _ = try await api.recordAttendance(
                eventID: event.id,
                state: state,
                userID: userID
            )
            await loadAttendance()
            notice = "Attendance recorded."
        } catch {
            self.error = message(error)
        }
    }

    public func setVisibility(visible: Bool) async {
        guard let event = selectedEvent else { return }
        busy = true
        defer { busy = false }
        do {
            try await api.setVisibility(event.id, visible: visible)
            visibleToOthers = visible
            notice = visible
                ? "You are visible in the participant list."
                : "You are hidden from other participants."
            await reloadSelectedEvent()
        } catch {
            self.error = message(error)
        }
    }

    public func acceptJoinRequest(_ participant: EventParticipant) async {
        guard let user = participant.user else { return }
        await acceptJoinRequest(userID: user.userId)
    }

    public func rejectJoinRequest(_ participant: EventParticipant) async {
        guard let user = participant.user else { return }
        await rejectJoinRequest(userID: user.userId)
    }

    public func acceptJoinRequest(userID: UUID) async {
        guard let event = selectedEvent else { return }
        do {
            try await api.acceptJoinRequest(eventID: event.id, userID: userID)
            await reloadSelectedEvent()
            await loadAttendance()
            notice = "Join request accepted."
        } catch {
            self.error = message(error)
        }
    }

    public func rejectJoinRequest(userID: UUID) async {
        guard let event = selectedEvent else { return }
        do {
            try await api.rejectJoinRequest(eventID: event.id, userID: userID)
            await reloadSelectedEvent()
            await loadAttendance()
            notice = "Join request rejected."
        } catch {
            self.error = message(error)
        }
    }

    public func publishRecap(_ recap: String) async {
        guard let event = selectedEvent else { return }
        guard !recap.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        busy = true
        defer { busy = false }
        do {
            selectedEvent = try await api.setRecap(event.id, recap: recap)
            notice = "Recap published and participants notified."
        } catch {
            self.error = message(error)
        }
    }

    public func createAlbum(title: String, description: String) async -> Bool {
        guard let event = selectedEvent else { return false }
        guard !title.trimmingCharacters(in: .whitespaces).isEmpty else { return false }
        busy = true
        defer { busy = false }
        do {
            let album = try await api.createAlbum(
                eventID: event.id,
                title: title,
                description: description
            )
            albums.append(album)
            notice = "Shared album created."
            return true
        } catch {
            self.error = message(error)
            return false
        }
    }

    public func addAlbumItem(album: EventAlbum, mediaID: UUID) async -> Bool {
        guard let event = selectedEvent else { return false }
        busy = true
        defer { busy = false }
        do {
            try await api.addAlbumItem(eventID: event.id, albumID: album.id, mediaID: mediaID)
            albums = try await api.albums(event.id)
            notice = "Photo added to the shared album."
            return true
        } catch {
            self.error = message(error)
            return false
        }
    }

    public func uploadAlbumPhoto(album: EventAlbum, data: Data) async -> Bool {
        guard let event = selectedEvent else { return false }
        busy = true
        defer { busy = false }
        do {
            let mediaID = try await api.uploadEventPhoto(data)
            try await api.addAlbumItem(eventID: event.id, albumID: album.id, mediaID: mediaID)
            albums = try await api.albums(event.id)
            notice = "Photo added to the shared album."
            return true
        } catch {
            self.error = message(error)
            return false
        }
    }

    public func loadFeedback() async {
        guard let event = selectedEvent else { return }
        do {
            feedback = try await api.feedback(eventID: event.id)
        } catch {
            self.error = message(error)
        }
    }

    public func submitFeedback(rating: Int, body: String) async {
        guard let event = selectedEvent else { return }
        busy = true
        defer { busy = false }
        do {
            try await api.submitFeedback(eventID: event.id, rating: rating, body: body)
            feedback = try await api.feedback(eventID: event.id)
            notice = "Thanks for the feedback."
        } catch {
            self.error = message(error)
        }
    }

    public func report(reason: String, detail: String) async {
        guard let event = selectedEvent else { return }
        do {
            try await api.report(eventID: event.id, reason: reason, detail: detail)
            notice = "Report sent for review."
        } catch {
            self.error = message(error)
        }
    }

    public func invite(userID: UUID) async -> Bool {
        guard let event = selectedEvent else { return false }
        do {
            try await api.invite(eventID: event.id, userID: userID)
            notice = "Event invitation sent."
            return true
        } catch {
            self.error = message(error)
            return false
        }
    }

    public func respondToInvitation(accept: Bool) async {
        guard let event = selectedEvent else { return }
        do {
            try await api.respondToInvitation(eventID: event.id, accept: accept)
            notice = accept ? "Invitation accepted." : "Invitation declined."
            await reloadSelectedEvent()
        } catch {
            self.error = message(error)
        }
    }

    public func cancelEvent(scope: String, reason: String) async -> Bool {
        guard let event = selectedEvent else { return false }
        guard !reason.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            error = "Give a cancellation reason so participants know what changed."
            return false
        }
        busy = true
        defer { busy = false }
        do {
            try await api.cancel(event.id, scope: scope, reason: reason)
            notice = scope == "series"
                ? "The series and its future sessions were cancelled."
                : "The event was cancelled and participants notified."
            await reloadSelectedEvent()
            await search()
            return true
        } catch {
            self.error = message(error)
            return false
        }
    }

    public func loadSeries() async {
        guard let series = selectedEvent?.seriesId else { return }
        busy = true
        defer { busy = false }
        do {
            seriesInfo = try await api.series(series)
            showSeries = true
        } catch {
            self.error = message(error)
        }
    }

    public func updateSeries(
        title: String,
        description: String,
        capacity: Int?,
        rrule: String,
        endsOn: String,
        notify: Bool
    ) async {
        guard let event = selectedEvent, let series = event.seriesId else { return }
        busy = true
        defer { busy = false }
        do {
            seriesInfo = try await api.updateSeries(
                series,
                patch: EventSeriesPatch(
                    rrule: rrule.isEmpty ? nil : rrule,
                    endsOn: endsOn.isEmpty ? nil : endsOn,
                    capacity: capacity,
                    description: description.isEmpty ? nil : description,
                    title: title.isEmpty ? nil : title,
                    notifyParticipants: notify
                )
            )
            notice = "Series updated. Future material changes were sent to participants."
            await reloadSelectedEvent()
        } catch {
            self.error = message(error)
        }
    }

    public func cancelSeries(reason: String) async -> Bool {
        guard let series = selectedEvent?.seriesId else { return false }
        guard !reason.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            error = "Give a cancellation reason."
            return false
        }
        busy = true
        defer { busy = false }
        do {
            try await api.cancelSeries(series, reason: reason)
            notice = "Series cancelled and participants notified."
            showSeries = false
            await search()
            return true
        } catch {
            self.error = message(error)
            return false
        }
    }

    public func editSelectedEvent(
        title: String,
        description: String,
        capacity: Int?,
        startsAt: String,
        venueID: UUID?,
        meetingLatitude: Double?,
        meetingLongitude: Double?,
        locationNotes: String,
        notify: Bool
    ) async {
        guard let event = selectedEvent else { return }
        busy = true
        defer { busy = false }
        do {
            _ = try await api.update(
                event.id,
                patch: EventPatch(
                    title: title,
                    description: description.isEmpty ? nil : description,
                    venueId: venueID,
                    meetingPointLatitude: meetingLatitude,
                    meetingPointLongitude: meetingLongitude,
                    startsAt: startsAt.isEmpty ? nil : startsAt,
                    capacity: capacity,
                    accessibilityNotes: locationNotes.isEmpty ? nil : locationNotes,
                    notifyParticipants: notify
                )
            )
            await reloadSelectedEvent()
            await search()
            notice = "Event updated. Participants were notified of material changes."
        } catch {
            self.error = message(error)
        }
    }

    public func createEvent(
        input: EventCreateInput,
        repeatWeekly: Bool,
        rrule: String,
        startsOn: String,
        endsOn: String
    ) async -> Bool {
        busy = true
        error = nil
        defer { busy = false }
        do {
            if repeatWeekly {
                let series = try await api.createSeries(
                    event: input,
                    rrule: rrule,
                    startsOn: startsOn,
                    endsOn: endsOn.isEmpty ? nil : endsOn,
                    timezone: input.timezone
                )
                notice = "\(series.instancesCreated ?? 0) sessions created."
            } else {
                _ = try await api.create(input)
                notice = "Event published."
            }
            await search()
            return true
        } catch {
            self.error = message(error)
            return false
        }
    }

    public func dismissMessages() {
        error = nil
        notice = nil
    }

    public func message(_ error: Error) -> String {
        (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
}
