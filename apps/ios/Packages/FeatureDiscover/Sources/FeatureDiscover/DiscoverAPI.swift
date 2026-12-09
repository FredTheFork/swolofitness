import Foundation
import SwoloNetworking
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

public struct ProfileSummary: Codable, Identifiable, Hashable, Sendable {
    public let userId: UUID
    public let username: String
    public let displayName: String
    public let avatarUrl: String?
    public let verifiedProfessional: Bool?

    public var id: UUID { userId }
}

public struct DiscoveryActivity: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let name: String
    public let nodeType: String?
    public let slug: String?
}

public struct Recommendation: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let profile: ProfileSummary
    public let score: Double
    public let reasons: [String]
    public let factors: [String: Double]?
    public let viewerFollowing: Bool?
    public let viewerFollowPending: Bool?
}

public struct SearchItem: Codable, Identifiable, Hashable, Sendable {
    public let type: String
    public let id: String
    public let title: String
    public let subtitle: String?
    public let deepLink: String
    public let city: String?
    public let countryCode: String?
    public let distanceKm: Double?
    public let startsAt: String?
    public let score: Double
    public let profile: ProfileSummary?
    public let avatarUrl: String?
}

public struct SearchPage: Codable, Sendable {
    public let data: [SearchItem]
    public let page: PageMeta
}

public struct RecommendationPage: Codable, Sendable {
    public let data: [Recommendation]
    public let page: PageMeta
}

public struct PageMeta: Codable, Hashable, Sendable {
    public let nextCursor: String?
    public let hasMore: Bool
    public let limit: Int
}

public struct GroupRecommendation: Codable, Identifiable, Hashable, Sendable {
    public let score: Double
    public let reasons: [String]
    public let members: [ProfileSummary]
    public let activity: DiscoveryActivity

    public var id: String {
        "\(activity.id.uuidString)-\(members.map(\.userId.uuidString).joined(separator: "-"))"
    }
}

public struct GroupsPage: Codable, Sendable {
    public let data: [GroupRecommendation]
}

public struct PartnerInvitation: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let direction: String?
    public let sender: ProfileSummary?
    public let recipient: ProfileSummary?
    public let profile: ProfileSummary?
    public let activity: DiscoveryActivity
    public let venue: DiscoveryActivity?
    public let startsAt: String
    public let level: String
    public let note: String?
    public let status: String
    public let createdAt: String

    public var counterpart: ProfileSummary? {
        profile ?? sender ?? recipient
    }
}

public struct InvitationsPage: Codable, Sendable {
    public let data: [PartnerInvitation]
    public let page: PageMeta
}

public struct ConnectionRequest: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let direction: String?
    public let profile: ProfileSummary?
    public let status: String
    public let message: String?
    public let createdAt: String?
}

public struct FollowRequest: Codable, Identifiable, Sendable {
    public let id: UUID
    public let requester: ProfileSummary
    public let createdAt: String
}

public struct FollowRequestPage: Codable, Sendable {
    public let data: [FollowRequest]
}

public struct ConnectionRequestPage: Codable, Sendable {
    public let data: [ConnectionRequest]
    public let page: PageMeta
}

public struct MemberConnection: Codable, Hashable, Sendable {
    public let profile: ProfileSummary?
    public let connectedAt: String?
}

public struct ConnectionsPage: Codable, Sendable {
    public let data: [MemberConnection]
    public let page: PageMeta
}

public struct SharedContext: Codable, Sendable {
    public let mutualConnectionCount: Int
    public let mutualConnections: [ProfileSummary]
    public let sharedClubs: [SharedClub]
    public let sharedVenues: [SharedVenue]
}

public struct SharedClub: Codable, Sendable {
    public let name: String
}

public struct SharedVenue: Codable, Sendable {
    public let name: String
    public let city: String?
}

public struct AvailabilityWindow: Codable, Hashable, Sendable {
    public var id: UUID?
    public var weekday: String
    public var startLocalTime: String
    public var endLocalTime: String
    public var timezone: String
    public var kind: String
    public var validFrom: String?
    public var validTo: String?

    public init(
        id: UUID? = nil,
        weekday: String,
        startLocalTime: String,
        endLocalTime: String,
        timezone: String,
        kind: String = "recurring",
        validFrom: String? = nil,
        validTo: String? = nil
    ) {
        self.id = id
        self.weekday = weekday
        self.startLocalTime = startLocalTime
        self.endLocalTime = endLocalTime
        self.timezone = timezone
        self.kind = kind
        self.validFrom = validFrom
        self.validTo = validTo
    }
}

public struct AvailabilityPage: Codable, Sendable {
    public let data: [AvailabilityWindow]
}

public struct AvailabilityBody: Encodable, Sendable {
    public let data: [AvailabilityWindow]
}

public struct RoutineSignal: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let kind: String
    public let value: String
    public let confidence: Double
    public let sampleSize: Int
    public let computedAt: String?
}

public struct RoutineState: Codable, Sendable {
    public let enabled: Bool
    public let matchingEnabled: Bool
    public let visibility: String
    public let sampleThreshold: Int
    public let data: [RoutineSignal]
}

public struct LocationSetting: Codable, Sendable {
    public let city: String?
    public let region: String?
    public let countryCode: String?
    public let source: String?
    public let accuracyMetres: Int?
    public let hasCoordinates: Bool
    public let updatedAt: String?
}

public struct PrivacySettings: Codable, Sendable {
    public var discoverable: Bool
    public var followerApprovalRequired: Bool
    public var messagingPolicy: String
    public var availabilityVisibility: String
    public var checkinVisibility: String
    public var presenceVisibility: String
    public var matchingOptOut: Bool
    public var routineLearningEnabled: Bool
    public var profileVisibility: String?
}

public struct RoutinePatch: Encodable, Sendable {
    public var enabled: Bool?
    public var matchingEnabled: Bool?
    public var visibility: String?
}

public struct DiscoverAPIError: Error, LocalizedError, Sendable {
    public let status: Int
    public let code: String?

    public var errorDescription: String? {
        switch status {
        case 0: return "No connection. Check your network and try again."
        case 401, 403: return "Your session ended or this member is not available."
        case 404: return "That item is no longer available."
        case 409: return "That action conflicts with an existing request or invitation."
        case 422: return "Check the values you entered."
        case 429: return "Too many requests. Wait a moment and try again."
        default: return "The request failed (HTTP \(status))."
        }
    }
}

private struct APIProblem: Decodable {
    let code: String?
    let detail: String?
}

private struct ConnectionRequestBody: Encodable {
    let userId: UUID
    let message: String?
}

private struct FeedbackBody: Encodable {
    let kind: String
}

private struct GroupBody: Encodable {
    let activityNodeId: UUID
    let venueId: UUID?
    let startsAt: String?
    let size: Int
}

private struct InvitationBody: Encodable {
    let recipientId: UUID
    let activityNodeId: UUID
    let venueId: UUID?
    let startsAt: String
    let level: String
    let note: String?
}

private struct LocationBody: Encodable {
    let city: String
    let region: String?
    let countryCode: String?
}

public struct DiscoverAPI: Sendable {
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

    public func search(
        query: String,
        type: String = "all",
        city: String = "",
        activityID: UUID? = nil,
        availability: String = "any",
        sort: String = "relevance"
    ) async throws -> SearchPage {
        var items = [
            URLQueryItem(name: "q", value: query),
            URLQueryItem(name: "sort", value: sort),
            URLQueryItem(name: "limit", value: "30")
        ]
        if type != "all" { items.append(URLQueryItem(name: "types", value: type)) }
        let trimmedCity = city.trimmingCharacters(in: .whitespacesAndNewlines)
        if !trimmedCity.isEmpty { items.append(URLQueryItem(name: "city", value: trimmedCity)) }
        if let activityID {
            items.append(URLQueryItem(name: "activity_node_id", value: activityID.uuidString.lowercased()))
        }
        if availability != "any" {
            items.append(URLQueryItem(name: "availability", value: availability))
        }
        return try await send(path: "v1/search", query: items)
    }

    public func activitySearch(query: String) async throws -> [DiscoveryActivity] {
        struct Response: Decodable { let data: [DiscoveryActivity] }
        let response: Response = try await send(
            path: "v1/search/activities",
            query: [
                URLQueryItem(name: "q", value: query),
                URLQueryItem(name: "limit", value: "30")
            ]
        )
        return response.data
    }

    public func recommendations(cursor: String? = nil) async throws -> RecommendationPage {
        var query: [URLQueryItem] = []
        if let cursor { query.append(URLQueryItem(name: "cursor", value: cursor)) }
        return try await send(path: "v1/recommendations/people", query: query)
    }

    public func feedback(recommendationID: UUID, kind: String = "not_for_me") async throws {
        let body = try encoder().encode(FeedbackBody(kind: kind))
        try await sendNoContent(
            path: "v1/recommendations/\(recommendationID.uuidString.lowercased())/feedback",
            method: "POST",
            body: body
        )
    }

    public func partnerSearch(
        activityID: UUID,
        venueID: UUID?,
        startsAt: String?,
        level: String
    ) async throws -> RecommendationPage {
        var query = [
            URLQueryItem(name: "activity_node_id", value: activityID.uuidString),
            URLQueryItem(name: "level", value: level)
        ]
        if let venueID { query.append(URLQueryItem(name: "venue_id", value: venueID.uuidString)) }
        if let startsAt, !startsAt.isEmpty {
            query.append(URLQueryItem(name: "starts_at", value: startsAt))
        }
        return try await send(path: "v1/partner-search", query: query)
    }

    public func groups(
        activityID: UUID,
        venueID: UUID?,
        startsAt: String?,
        size: Int
    ) async throws -> GroupsPage {
        let body = try encoder().encode(
            GroupBody(
                activityNodeId: activityID,
                venueId: venueID,
                startsAt: startsAt?.isEmpty == true ? nil : startsAt,
                size: size
            )
        )
        return try await send(path: "v1/recommendations/groups", method: "POST", body: body)
    }

    public func invitations(direction: String) async throws -> InvitationsPage {
        try await send(
            path: "v1/partner-invitations",
            query: [URLQueryItem(name: "direction", value: direction)]
        )
    }

    public func createInvitation(
        recipientID: UUID,
        activityID: UUID,
        venueID: UUID?,
        startsAt: String,
        level: String,
        note: String?
    ) async throws -> PartnerInvitation {
        let body = try encoder().encode(
            InvitationBody(
                recipientId: recipientID,
                activityNodeId: activityID,
                venueId: venueID,
                startsAt: startsAt,
                level: level,
                note: note?.isEmpty == true ? nil : note
            )
        )
        return try await send(
            path: "v1/partner-invitations",
            method: "POST",
            body: body,
            accepting: 201
        )
    }

    public func acceptInvitation(_ id: UUID) async throws {
        try await sendNoContent(
            path: "v1/partner-invitations/\(id.uuidString.lowercased())/accept",
            method: "POST"
        )
    }

    public func declineInvitation(_ id: UUID) async throws {
        try await sendNoContent(
            path: "v1/partner-invitations/\(id.uuidString.lowercased())/decline",
            method: "POST"
        )
    }

    public func withdrawInvitation(_ id: UUID) async throws {
        try await sendNoContent(
            path: "v1/partner-invitations/\(id.uuidString.lowercased())",
            method: "DELETE"
        )
    }

    /// Returns the HTTP status: 202 means the follow is pending approval.
    public func follow(_ userID: UUID) async throws -> Int {
        try await sendNoContent(
            path: "v1/users/\(userID.uuidString.lowercased())/follow",
            method: "POST",
            accepting: [202, 204]
        )
    }

    public func requestConnection(_ userID: UUID) async throws {
        let body = try encoder().encode(ConnectionRequestBody(userId: userID, message: nil))
        try await sendNoContent(
            path: "v1/connections/requests",
            method: "POST",
            body: body,
            accepting: [201]
        )
    }

    public func unfollow(_ userID: UUID) async throws {
        try await sendNoContent(
            path: "v1/users/\(userID.uuidString.lowercased())/follow",
            method: "DELETE"
        )
    }

    public func connectionRequests(direction: String) async throws -> ConnectionRequestPage {
        try await send(
            path: "v1/connections/requests",
            query: [URLQueryItem(name: "direction", value: direction)]
        )
    }

    public func connections() async throws -> ConnectionsPage {
        try await send(path: "v1/connections")
    }

    public func sharedContext(userID: UUID) async throws -> SharedContext {
        try await send(path: "v1/connections/\(userID.uuidString.lowercased())/shared")
    }

    public func followRequests() async throws -> FollowRequestPage {
        try await send(path: "v1/me/follow-requests")
    }

    public func respondFollowRequest(_ id: UUID, accept: Bool) async throws {
        try await sendNoContent(
            path: "v1/follow-requests/\(id.uuidString.lowercased())/\(accept ? "accept" : "decline")",
            method: "POST"
        )
    }

    public func acceptConnectionRequest(_ id: UUID) async throws {
        try await sendNoContent(
            path: "v1/connections/requests/\(id.uuidString.lowercased())/accept",
            method: "POST"
        )
    }

    public func declineConnectionRequest(_ id: UUID) async throws {
        try await sendNoContent(
            path: "v1/connections/requests/\(id.uuidString.lowercased())/decline",
            method: "POST"
        )
    }

    public func removeConnection(_ userID: UUID) async throws {
        try await sendNoContent(
            path: "v1/connections/\(userID.uuidString.lowercased())",
            method: "DELETE"
        )
    }

    public func block(_ userID: UUID) async throws {
        try await sendNoContent(
            path: "v1/blocks/\(userID.uuidString.lowercased())",
            method: "POST"
        )
    }

    public func mute(_ userID: UUID) async throws {
        try await sendNoContent(
            path: "v1/mutes/\(userID.uuidString.lowercased())",
            method: "POST"
        )
    }

    public func availability() async throws -> AvailabilityPage {
        try await send(path: "v1/me/availability")
    }

    public func setAvailability(_ windows: [AvailabilityWindow]) async throws -> AvailabilityPage {
        let body = try encoder().encode(AvailabilityBody(data: windows))
        return try await send(path: "v1/me/availability", method: "PUT", body: body)
    }

    public func routine() async throws -> RoutineState {
        try await send(path: "v1/me/routine")
    }

    public func updateRoutine(_ patch: RoutinePatch) async throws -> RoutineState {
        let body = try encoder().encode(patch)
        return try await send(path: "v1/me/routine", method: "PATCH", body: body)
    }

    public func resetRoutine() async throws {
        try await sendNoContent(path: "v1/me/routine", method: "DELETE")
    }

    public func removeSignal(_ id: UUID) async throws {
        try await sendNoContent(
            path: "v1/me/routine/signals/\(id.uuidString.lowercased())",
            method: "DELETE"
        )
    }

    public func location() async throws -> LocationSetting {
        try await send(path: "v1/me/location")
    }

    public func setLocation(city: String) async throws -> LocationSetting {
        let body = try encoder().encode(LocationBody(city: city, region: nil, countryCode: nil))
        return try await send(path: "v1/me/location", method: "PUT", body: body)
    }

    public func clearLocation() async throws {
        try await sendNoContent(path: "v1/me/location", method: "DELETE")
    }

    public func privacy() async throws -> PrivacySettings {
        try await send(path: "v1/me/privacy")
    }

    public func updatePrivacy(_ settings: PrivacySettings) async throws -> PrivacySettings {
        let body = try encoder().encode(settings)
        return try await send(path: "v1/me/privacy", method: "PUT", body: body)
    }

    public func taxonomy() async throws -> [DiscoveryActivity] {
        struct Response: Decodable { let data: [DiscoveryActivity] }
        let response: Response = try await send(
            path: "v1/taxonomy",
            query: [URLQueryItem(name: "locale", value: "en")]
        )
        return response.data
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
            throw DiscoverAPIError(status: 0, code: "invalid_url")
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

    @discardableResult
    private func sendNoContent(
        path: String,
        method: String,
        body: Data? = nil,
        accepting expected: Set<Int> = [204]
    ) async throws -> Int {
        let urlRequest = try await request(path: path, method: method, query: [], body: body)
        let (data, response) = try await transport.data(for: urlRequest)
        guard expected.contains(response.httpStatusCode) else {
            throw problem(data: data, response: response)
        }
        return response.httpStatusCode
    }

    private func problem(data: Data, response: HTTPURLResponse) -> DiscoverAPIError {
        let problem = try? decoder().decode(APIProblem.self, from: data)
        return DiscoverAPIError(status: response.httpStatusCode, code: problem?.code)
    }
}
