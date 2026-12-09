import Foundation
import SwoloNetworking
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

public struct Venue: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let name: String
    public let slug: String?
    public let venueType: String
    public let description: String?
    public let addressLine1: String?
    public let addressLine2: String?
    public let city: String
    public let region: String?
    public let postalCode: String?
    public let countryCode: String?
    public let latitude: Double
    public let longitude: Double
    public let contactEmail: String?
    public let contactPhone: String?
    public let websiteUrl: String?
    public let verificationStatus: String
    public let claimStatus: String?
    public let activities: [ActivityNode]?
    public let distanceBand: String?
    public let isFavourite: Bool?
    public let favouriteVisibility: String?
    public let viewerCanManage: Bool?
    public let clubs: [VenueClub]?
    public let trainers: [VenueTrainer]?
    public let upcomingEvents: [VenueEvent]?
    public let community: VenueCommunity?
    public let announcements: [VenueAnnouncement]?
}

public struct VenueAnnouncement: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let title: String
    public let body: String
    public let createdAt: String?
}

public struct ActivityNode: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let name: String
    public let nodeType: String?
    public let slug: String?
}

public struct VenueClub: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let name: String
    public let slug: String?
    public let privacyMode: String?
    public let memberCount: Int?
}

public struct VenueTrainer: Codable, Hashable, Sendable {
    public let profile: ProfileSummary?
    public let professionalName: String
    public let specialities: [String]?
    public let verificationStatus: String?
}

public struct ProfileSummary: Codable, Identifiable, Hashable, Sendable {
    public let userId: UUID
    public let username: String
    public let displayName: String
    public let avatarUrl: String?
    public let verifiedProfessional: Bool?

    public var id: UUID { userId }
}

public struct VenueEvent: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let title: String
    public let startsAt: String
    public let endsAt: String?
}

public struct VenueCommunity: Codable, Hashable, Sendable {
    public let activeCheckinCount: Int?
    public let recentCheckins: [VenueCheckin]?
    public let recentPosts: [VenuePost]?
    public let announcements: [VenueAnnouncement]?
}

public struct VenueCheckin: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let verification: String?
    public let profile: ProfileSummary?
}

public struct VenuePost: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let body: String
    public let author: ProfileSummary?
}

public struct PageMeta: Codable, Hashable, Sendable {
    public let nextCursor: String?
    public let hasMore: Bool
    public let limit: Int
}

public struct VenuesPage: Codable, Sendable {
    public let data: [Venue]
    public let page: PageMeta
    public let markers: [VenueMapMarker]?
}

public struct VenueMapMarker: Codable, Identifiable, Sendable {
    public let kind: String
    public let id: UUID
    public let name: String
    public let latitude: Double
    public let longitude: Double
    public let venueID: UUID
    public let venueName: String
    public let startsAt: String?

    private enum CodingKeys: String, CodingKey {
        case kind, id, name, latitude, longitude
        // The decoder applies .convertFromSnakeCase, so explicit keys must use
        // the converted camel-case spelling, not the raw wire spelling.
        case venueID = "venueId"
        case venueName = "venueName"
        case startsAt = "startsAt"
    }
}

public struct FavouritesPage: Codable, Sendable {
    public let data: [Venue]
}

public struct VenueQuery: Sendable {
    public var text: String = ""
    public var activityID: UUID?
    public var venueType: String?
    public var radiusKm: Double?
    public var sort: String?
    public var latitude: Double?
    public var longitude: Double?

    public init() {}
}

public struct VenueAPIError: Error, LocalizedError, Sendable {
    public let status: Int
    public let code: String?

    public var errorDescription: String? {
        switch status {
        case 0: return "No connection. Check your network and try again."
        case 401, 403: return "Your session ended or this venue is not available."
        case 404: return "That venue is no longer listed."
        case 422: return "Check the search or form values."
        case 429: return "Too many requests. Wait a moment and try again."
        default: return "The request failed (HTTP \(status))."
        }
    }
}

private struct APIProblem: Decodable {
    let code: String?
    let detail: String?
}

private struct FavouriteBody: Encodable {
    let venueIds: [UUID]
    let visibility: String?
}

private struct ClaimBody: Encodable {
    let evidence: String
    let relationship: String
}

private struct ReportBody: Encodable {
    let reasonCode: String
    let detail: String?
}

private struct AnnouncementBody: Encodable {
    let title: String
    let body: String
}

/// The iOS venue boundary. It speaks only the shared API contract; MapKit is
/// used for rendering and every venue/place result comes from SWOLO.
public struct VenuesAPI: Sendable {
    private let baseURL: URL
    private let transport: any HTTPTransport
    private let token: @Sendable () async throws -> String
    private let clientVersion: String
    private let language: String

    public init(
        baseURL: URL,
        transport: any HTTPTransport = URLSessionTransport(),
        clientVersion: String,
        language: String = Locale.current.identifier,
        token: @escaping @Sendable () async throws -> String
    ) {
        self.baseURL = baseURL
        self.transport = transport
        self.clientVersion = clientVersion
        self.language = language
        self.token = token
    }

    public func search(_ query: VenueQuery) async throws -> VenuesPage {
        var items: [URLQueryItem] = []
        if !query.text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            items.append(URLQueryItem(name: "q", value: query.text))
        }
        if let activityID = query.activityID {
            items.append(URLQueryItem(name: "activity_node_id", value: activityID.uuidString))
        }
        if let venueType = query.venueType {
            items.append(URLQueryItem(name: "venue_type", value: venueType))
        }
        if let radiusKm = query.radiusKm {
            items.append(URLQueryItem(name: "radius_km", value: String(radiusKm)))
        }
        if let sort = query.sort {
            items.append(URLQueryItem(name: "sort", value: sort))
        }
        if let latitude = query.latitude, let longitude = query.longitude {
            items.append(URLQueryItem(name: "latitude", value: String(latitude)))
            items.append(URLQueryItem(name: "longitude", value: String(longitude)))
        }
        return try await send(path: "v1/venues", query: items)
    }

    public func detail(id: UUID) async throws -> Venue {
        try await send(path: "v1/venues/\(id.uuidString.lowercased())")
    }

    public func taxonomy() async throws -> [ActivityNode] {
        struct Response: Decodable { let data: [ActivityNode] }
        let response: Response = try await send(path: "v1/taxonomy", query: [
            URLQueryItem(name: "locale", value: "en")
        ])
        return response.data
    }

    public func favourites() async throws -> [Venue] {
        let response: FavouritesPage = try await send(path: "v1/me/favourite-venues")
        return response.data
    }

    public func isFavourite(_ venueID: UUID) async throws -> Bool {
        try await favourites().contains { $0.id == venueID }
    }

    public func setFavourite(_ venueID: UUID, favourite: Bool) async throws {
        var ids = try await favourites().map(\.id)
        if favourite {
            if !ids.contains(venueID) { ids.append(venueID) }
        } else {
            ids.removeAll { $0 == venueID }
        }
        let body = try encoder().encode(FavouriteBody(venueIds: ids, visibility: nil))
        try await sendNoContent(path: "v1/me/favourite-venues", method: "PUT", body: body)
    }

    /// Applies one visibility to every saved venue. The caller must opt in
    /// explicitly; venue history is private by default.
    public func setFavouriteVisibility(_ visibility: String) async throws {
        let ids = try await favourites().map(\.id)
        let body = try encoder().encode(
            FavouriteBody(venueIds: ids, visibility: visibility)
        )
        try await sendNoContent(path: "v1/me/favourite-venues", method: "PUT", body: body)
    }

    public func claim(venueID: UUID, evidence: String, relationship: String) async throws {
        let body = try encoder().encode(
            ClaimBody(evidence: evidence, relationship: relationship)
        )
        try await sendNoContent(
            path: "v1/venues/\(venueID.uuidString.lowercased())/claim",
            method: "POST",
            body: body,
            accepting: 202
        )
    }

    public func announce(
        venueID: UUID,
        title: String,
        body: String
    ) async throws -> VenueAnnouncement {
        let payload = try encoder().encode(AnnouncementBody(title: title, body: body))
        return try await send(
            path: "v1/venues/\(venueID.uuidString.lowercased())/announcements",
            method: "POST",
            body: payload,
            accepting: 201
        )
    }

    public func report(venueID: UUID, reason: String, detail: String?) async throws {
        let body = try encoder().encode(
            ReportBody(reasonCode: reason, detail: detail?.isEmpty == true ? nil : detail)
        )
        try await sendNoContent(
            path: "v1/venues/\(venueID.uuidString.lowercased())/report",
            method: "POST",
            body: body,
            accepting: 201
        )
    }

    private func encoder() -> JSONEncoder {
        let encoder = JSONEncoder()
        encoder.keyEncodingStrategy = .convertToSnakeCase
        return encoder
    }

    private func decoder() -> JSONDecoder {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return decoder
    }

    private func request(
        path: String,
        method: String,
        query: [URLQueryItem],
        body: Data?
    ) async throws -> URLRequest {
        var components = URLComponents(
            url: baseURL.appending(path: path),
            resolvingAgainstBaseURL: false
        )
        if !query.isEmpty { components?.queryItems = query }
        guard let url = components?.url else {
            throw VenueAPIError(status: 0, code: "invalid_url")
        }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.httpBody = body
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if body != nil {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        for (name, value) in RequestHeaders.clientHeaders(
            clientVersion: clientVersion,
            language: language
        ) {
            request.setValue(value, forHTTPHeaderField: name)
        }
        request.setValue("Bearer \(try await token())", forHTTPHeaderField: "Authorization")
        return request
    }

    private func send<T: Decodable>(
        path: String,
        method: String = "GET",
        query: [URLQueryItem] = [],
        body: Data? = nil,
        accepting expected: Int = 200
    ) async throws -> T {
        let urlRequest = try await request(path: path, method: method, query: query, body: body)
        let (data, response) = try await transport.data(for: urlRequest)
        guard response.httpStatusCode == expected else {
            throw problem(data: data, response: response)
        }
        return try decoder().decode(T.self, from: data)
    }

    private func sendNoContent(
        path: String,
        method: String,
        body: Data? = nil,
        accepting expected: Int = 204
    ) async throws {
        let urlRequest = try await request(path: path, method: method, query: [], body: body)
        let (data, response) = try await transport.data(for: urlRequest)
        guard response.httpStatusCode == expected else {
            throw problem(data: data, response: response)
        }
    }

    private func problem(data: Data, response: HTTPURLResponse) -> VenueAPIError {
        let problem = try? decoder().decode(APIProblem.self, from: data)
        return VenueAPIError(status: response.httpStatusCode, code: problem?.code)
    }
}
