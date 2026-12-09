import CoreLocation
import Foundation
import SwoloSession
import SwiftUI

@MainActor
public final class VenuesModel: ObservableObject {
    @Published public private(set) var venues: [Venue] = []
    @Published public private(set) var markers: [VenueMapMarker] = []
    @Published public private(set) var taxonomy: [ActivityNode] = []
    @Published public private(set) var favouriteIDs: Set<UUID> = []
    @Published public private(set) var sharesSavedVenues = false
    @Published public private(set) var loading = false
    @Published public private(set) var selected: Venue?
    @Published public var query = ""
    @Published public var selectedType: String?
    @Published public var selectedActivityID: UUID?
    @Published public var radiusKm: Double = 25
    @Published public var sort = "relevance"
    @Published public var error: String?
    @Published public var notice: String?

    public static let venueTypes = [
        "gym", "independent_gym", "fitness_studio", "pilates_studio",
        "yoga_studio", "martial_arts", "swimming_pool", "running_track",
        "sports_centre", "climbing", "cycling", "outdoor_fitness",
        "public_sports", "other"
    ]

    private let api: VenuesAPI
    private let location = ForegroundLocation()
    private var lastCoordinate: CLLocationCoordinate2D?

    public init(baseURL: URL, session: SessionManager, clientVersion: String) {
        self.api = VenuesAPI(
            baseURL: baseURL,
            clientVersion: clientVersion,
            token: { try await session.accessToken() }
        )
    }

    public var selectedActivityName: String? {
        taxonomy.first { $0.id == selectedActivityID }?.name
    }

    public var selectedTypeLabel: String {
        selectedType?.replacingOccurrences(of: "_", with: " ").capitalized ?? "All venue types"
    }

    public func load() async {
        loading = true
        error = nil
        defer { loading = false }
        do {
            taxonomy = try await api.taxonomy()
            async let page = api.search(makeQuery())
            async let favourites = api.favourites()
            let result = try await page
            let saved = try await favourites
            venues = result.data
            markers = result.markers ?? []
            favouriteIDs = Set(saved.map(\.id))
            sharesSavedVenues = saved.contains { $0.favouriteVisibility == "public" }
        } catch {
            self.error = message(error)
        }
    }

    public func search() async {
        loading = true
        error = nil
        defer { loading = false }
        do {
            let page = try await api.search(makeQuery())
            let saved = try await api.favourites()
            venues = page.data
            markers = page.markers ?? []
            favouriteIDs = Set(saved.map(\.id))
            sharesSavedVenues = saved.contains { $0.favouriteVisibility == "public" }
        } catch {
            self.error = message(error)
        }
    }

    public func useCurrentLocation() async {
        do {
            let coordinate = try await location.request()
            lastCoordinate = coordinate
            await search()
        } catch {
            self.error = "Location is unavailable. You can still search by town, postcode or venue name."
            await search()
        }
    }

    public func clearLocation() {
        lastCoordinate = nil
        Task { await search() }
    }

    public func open(_ venue: Venue) async {
        await open(id: venue.id)
    }

    public func open(id: UUID) async {
        do {
            selected = try await api.detail(id: id)
        } catch {
            self.error = message(error)
        }
    }

    public func closeDetail() {
        selected = nil
    }

    public func isFavourite(_ venue: Venue) -> Bool {
        favouriteIDs.contains(venue.id)
    }

    public func toggleFavourite(_ venue: Venue) async {
        let favourite = !isFavourite(venue)
        do {
            try await api.setFavourite(venue.id, favourite: favourite)
            if favourite {
                favouriteIDs.insert(venue.id)
                notice = "Saved to favourite venues."
            } else {
                favouriteIDs.remove(venue.id)
                notice = "Removed from favourite venues."
            }
            if selected?.id == venue.id {
                selected = try? await api.detail(id: venue.id)
            }
        } catch {
            self.error = message(error)
        }
    }

    /// Explicitly publishes every saved venue as a matching signal. Turning it
    /// off returns every saved venue to private.
    public func setVenueSharing(_ share: Bool) async {
        do {
            try await api.setFavouriteVisibility(share ? "public" : "private")
            sharesSavedVenues = share
            notice = share
                ? "Saved venues can now contribute shared-venue reasons for matching."
                : "Saved venues are private again."
            if let selected { await open(selected) }
        } catch {
            self.error = message(error)
        }
    }

    public func claim(venueID: UUID, evidence: String, relationship: String) async -> Bool {
        do {
            try await api.claim(venueID: venueID, evidence: evidence, relationship: relationship)
            notice = "Claim submitted for administrative review."
            return true
        } catch {
            self.error = message(error)
            return false
        }
    }

    public func announce(venueID: UUID, title: String, body: String) async -> Bool {
        do {
            _ = try await api.announce(venueID: venueID, title: title, body: body)
            notice = "Announcement published."
            if let selected { await open(selected) }
            return true
        } catch {
            self.error = message(error)
            return false
        }
    }

    public func report(venueID: UUID, reason: String, detail: String) async -> Bool {
        do {
            try await api.report(venueID: venueID, reason: reason, detail: detail)
            notice = "Thanks. Our moderation team will review this venue."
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

    public func coordinate(of venue: Venue) -> CLLocationCoordinate2D {
        CLLocationCoordinate2D(latitude: venue.latitude, longitude: venue.longitude)
    }

    private func makeQuery() -> VenueQuery {
        var query = VenueQuery()
        query.text = self.query
        query.activityID = selectedActivityID
        query.venueType = selectedType
        // The server rejects relevance without text and distance without a
        // coordinate. Omit an inapplicable sort so the default browse works.
        let hasText = !query.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        if sort == "relevance" && !hasText {
            query.sort = nil
        } else if sort == "distance" && lastCoordinate == nil {
            query.sort = nil
        } else {
            query.sort = sort
        }
        if let lastCoordinate {
            query.latitude = lastCoordinate.latitude
            query.longitude = lastCoordinate.longitude
            query.radiusKm = radiusKm
        }
        return query
    }

    private func message(_ error: Error) -> String {
        (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
}
