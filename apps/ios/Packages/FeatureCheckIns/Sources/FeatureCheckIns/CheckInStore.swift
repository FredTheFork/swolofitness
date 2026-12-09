import CoreLocation
import Foundation
import SwoloSession

@MainActor
public final class CheckInStore: ObservableObject {
    @Published public private(set) var venues: [CheckInVenue] = []
    @Published public private(set) var history: [CheckIn] = []
    @Published public private(set) var status: ActiveStatus?
    @Published public private(set) var loading = false
    @Published public private(set) var busy = false
    @Published public var error: String?
    @Published public var notice: String?

    private let api: CheckInAPI

    public init(baseURL: URL, session: SessionManager, clientVersion: String) {
        self.api = CheckInAPI(
            baseURL: baseURL,
            clientVersion: clientVersion,
            token: { try await session.accessToken() }
        )
    }

    public var activeCheckIn: CheckIn? { history.first(where: \.active) }

    public func load() async {
        loading = true
        error = nil
        defer { loading = false }
        do {
            async let venues = api.venues()
            async let history = api.history()
            async let status = api.status()
            self.venues = try await venues
            self.history = try await history
            self.status = try await status
        } catch {
            self.error = friendly(error)
        }
    }

    public func checkIn(
        venue: CheckInVenue,
        visibility: String,
        location: CLLocationCoordinate2D?,
        duration: Int,
        note: String?
    ) async {
        busy = true
        error = nil
        defer { busy = false }
        do {
            _ = try await api.create(
                venueId: venue.id,
                visibility: visibility,
                latitude: location?.latitude,
                longitude: location?.longitude,
                durationMinutes: duration,
                note: note?.trimmingCharacters(in: .whitespacesAndNewlines)
            )
            notice = "Checked in at \(venue.name)."
            await load()
        } catch {
            self.error = friendly(error)
        }
    }

    public func cancel(_ checkin: CheckIn) async {
        busy = true
        defer { busy = false }
        do {
            try await api.cancel(checkin.id)
            await load()
        } catch {
            self.error = friendly(error)
        }
    }

    public func deleteHistory(_ checkin: CheckIn) async {
        do {
            try await api.deleteHistory(checkin.id)
            history.removeAll { $0.id == checkin.id }
            notice = "Removed from history and routine learning."
        } catch {
            self.error = friendly(error)
        }
    }

    public func setStatus(kind: String, audience: String, venueId: UUID?, note: String?, ttl: Int) async {
        busy = true
        defer { busy = false }
        do {
            status = try await api.setStatus(
                kind: kind,
                audience: audience,
                venueId: venueId,
                note: note,
                ttlMinutes: ttl
            )
            notice = "Active status updated."
        } catch {
            self.error = friendly(error)
        }
    }

    public func clearStatus() async {
        do {
            try await api.clearStatus()
            status = nil
            notice = "Active status cleared."
        } catch {
            self.error = friendly(error)
        }
    }

    private func friendly(_ error: Error) -> String {
        if let error = error as? CheckInAPIError { return error.localizedDescription }
        return error.localizedDescription
    }
}

@MainActor
final class ForegroundLocation: NSObject, ObservableObject, @preconcurrency CLLocationManagerDelegate {
    @Published private(set) var coordinate: CLLocationCoordinate2D?
    @Published private(set) var denied = false
    private let manager = CLLocationManager()
    private var continuation: CheckedContinuation<CLLocationCoordinate2D?, Never>?

    override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyHundredMeters
    }

    func request() async -> CLLocationCoordinate2D? {
        if let coordinate { return coordinate }
        let status = manager.authorizationStatus
        if status == .denied || status == .restricted {
            denied = true
            return nil
        }
        return await withCheckedContinuation { continuation in
            self.continuation = continuation
            if status == .notDetermined {
                manager.requestWhenInUseAuthorization()
            } else {
                manager.requestLocation()
            }
        }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if manager.authorizationStatus == .authorizedWhenInUse
            || manager.authorizationStatus == .authorizedAlways {
            manager.requestLocation()
        } else if manager.authorizationStatus == .denied {
            denied = true
            continuation?.resume(returning: nil)
            continuation = nil
        }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        coordinate = locations.last?.coordinate
        continuation?.resume(returning: coordinate)
        continuation = nil
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        continuation?.resume(returning: nil)
        continuation = nil
    }
}
