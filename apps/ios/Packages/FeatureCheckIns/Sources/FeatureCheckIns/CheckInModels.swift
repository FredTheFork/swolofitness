import Foundation

public struct CheckInVenue: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let name: String
    public let city: String?
    public let latitude: Double
    public let longitude: Double

    enum CodingKeys: String, CodingKey {
        case id, name, city, latitude, longitude
    }
}

public struct VenuePage: Codable, Sendable {
    public let data: [CheckInVenue]
}

public struct CheckInVenueRef: Codable, Hashable, Sendable {
    public let id: UUID
    public let name: String
}

public struct CheckIn: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let venue: CheckInVenueRef
    public let visibility: String
    public let verification: String
    public let note: String?
    public let active: Bool
    public let createdAt: Date
    public let expiresAt: Date
    public let endedAt: Date?
    public let endedReason: String?
    public let proximityDistanceM: Int?

    enum CodingKeys: String, CodingKey {
        case id, venue, visibility, verification, note, active
        case createdAt = "created_at"
        case expiresAt = "expires_at"
        case endedAt = "ended_at"
        case endedReason = "ended_reason"
        case proximityDistanceM = "proximity_distance_m"
    }
}

public struct CheckInPage: Codable, Sendable {
    public let data: [CheckIn]
}

public struct ActiveStatus: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let userId: UUID
    public let kind: String
    public let audience: String
    public let clubId: UUID?
    public let venueId: UUID?
    public let note: String?
    public let expiresAt: Date

    enum CodingKeys: String, CodingKey {
        case id, kind, audience, note
        case userId = "user_id"
        case clubId = "club_id"
        case venueId = "venue_id"
        case expiresAt = "expires_at"
    }
}

public struct ActiveStatusPage: Codable, Sendable {
    public let data: ActiveStatus?
}
