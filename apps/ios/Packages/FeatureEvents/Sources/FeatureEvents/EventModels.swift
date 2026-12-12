import Foundation

public struct EventProfile: Codable, Identifiable, Hashable, Sendable {
    public let userId: UUID
    public let username: String
    public let displayName: String
    public let avatarUrl: String?
    public let verifiedProfessional: Bool?

    public var id: UUID { userId }
}

public struct EventActivity: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let name: String
    public let slug: String?
}

public struct EventVenue: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let name: String
    public let slug: String?
    public let venueType: String?
    public let city: String?
    public let region: String?
    public let countryCode: String?
    public let latitude: Double?
    public let longitude: Double?
    public let verificationStatus: String?
}

public struct EventClub: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let name: String
    public let slug: String?
    public let privacyMode: String?
}

public struct EventCrew: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let name: String
    public let joinPolicy: String?
}

public struct EventMeetingPoint: Codable, Hashable, Sendable {
    public let latitude: Double
    public let longitude: Double
    public let approximate: Bool?
}

public struct EventPrice: Codable, Hashable, Sendable {
    public let amountMinor: Int
    public let currency: String

    public var label: String {
        let amount = Double(amountMinor) / 100
        return String(format: "%.2f %@", amount, currency)
    }
}

public struct CommunityEvent: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let seriesId: UUID?
    public let title: String
    public let description: String?
    public let activityNodeId: UUID?
    public let activity: EventActivity?
    public let organiser: EventProfile?
    public let organiserContactNote: String?
    public let clubId: UUID?
    public let club: EventClub?
    public let crewId: UUID?
    public let crew: EventCrew?
    public let venue: EventVenue?
    public let meetingPoint: EventMeetingPoint?
    public let startsAt: String
    public let endsAt: String?
    public let timezone: String?
    public let localStartTime: String?
    public let durationMinutes: Int?
    public let capacity: Int?
    public let waitlistEnabled: Bool?
    public let goingCount: Int
    public let waitlistCount: Int?
    public let visibility: String?
    public let joinPolicy: String?
    public let status: String
    public let isOpenInvite: Bool?
    public let isPaid: Bool?
    public let price: EventPrice?
    public let level: String?
    public let intensity: String?
    public let equipment: String?
    public let accessibilityNotes: String?
    public let accessibilityVerified: Bool?
    public let cancellationPolicy: String?
    public let recap: String?
    public let allowMaybe: Bool?
    public let attendanceConfirmationRequired: Bool?
    public let beginnerFriendly: Bool?
    public let allAbilitiesWelcome: Bool?
    public let welcomeMessage: String?
    public let emergencyContactNote: String?
    public let viewerRsvpState: String?
    public let viewerWaitlistPosition: Int?
    public let viewerAttendanceState: String?
    public let cancelledAt: String?
    public let cancelledReason: String?
    public let createdAt: String?
    public let updatedAt: String?

    public var isFull: Bool {
        if let capacity { return goingCount >= capacity }
        return false
    }

    public var spotsRemaining: Int? {
        guard let capacity else { return nil }
        return max(0, capacity - goingCount)
    }

    public var locationLabel: String {
        if let venue {
            return [venue.name, venue.city].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
        }
        if let meetingPoint {
            return String(format: "%.3f, %.3f (approximate)", meetingPoint.latitude, meetingPoint.longitude)
        }
        return "Location shared by organiser"
    }

    public var isCancelled: Bool { status == "cancelled" }
}

public struct EventPage: Codable, Sendable {
    public let data: [CommunityEvent]
    public let page: EventPageMeta
}

public struct EventPageMeta: Codable, Hashable, Sendable {
    public let nextCursor: String?
    public let hasMore: Bool
    public let limit: Int
}

public struct EventOrder: Codable, Hashable, Sendable {
    public let id: String
    public let productId: String
    public let state: String
    public let purchaseRail: String
}

public struct EventStoreProduct: Codable, Hashable, Sendable {
    public let id: String
    public let name: String
    public let purchaseRail: String
    public let storeProductId: String?
}

public struct RsvpPayment: Codable, Hashable, Sendable {
    public let orderId: String
    public let amountMinor: Int
    public let currency: String
    public let status: String
}

public struct RsvpResult: Codable, Hashable, Sendable {
    public let state: String
    public let goingCount: Int
    public let waitlistPosition: Int?
    public let offerExpiresAt: String?
    /// Present when a priced event needs payment before the place is confirmed.
    public let payment: RsvpPayment?
}

public struct WaitlistResult: Codable, Hashable, Sendable {
    public let position: Int
    public let offerExpiresAt: String?
}

public struct EventAttendanceRecord: Codable, Identifiable, Hashable, Sendable {
    public let user: EventProfile?
    public let state: String
    public let recordedAt: String?
    public let recordedBy: UUID?

    public var id: String { "\(user?.userId.uuidString ?? "unknown")-\(state)" }
}

public struct EventAttendanceSummary: Codable, Hashable, Sendable {
    public let going: Int
    public let confirmed: Int
    public let checkedIn: Int
    public let noShow: Int
    public let cancelled: Int
}

public struct EventAttendanceLedger: Codable, Sendable {
    public let data: [EventAttendanceRecord]
    public let summary: EventAttendanceSummary
}

struct EventConnectionBody: Encodable {
    let userId: UUID

    enum CodingKeys: String, CodingKey {
        case userId = "user_id"
    }
}

public struct EventParticipant: Codable, Identifiable, Hashable, Sendable {
    public let user: EventProfile?
    public let visibleToOthers: Bool?
    public let attendanceState: String?

    public var id: String { user?.userId.uuidString ?? "unknown-participant" }
}

public struct EventParticipantPage: Codable, Sendable {
    public let data: [EventParticipant]
    public let page: EventPageMeta
    public let totals: EventParticipantTotals?
}

public struct EventParticipantTotals: Codable, Hashable, Sendable {
    public let going: Int
    public let waitlist: Int
}

public struct EventAlbumItem: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let mediaId: UUID
    public let position: Int?
    public let url: String?
}

public struct EventAlbum: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let title: String
    public let description: String?
    public let createdBy: UUID?
    public let createdAt: String?
    public let items: [EventAlbumItem]?
}

public struct EventAlbumPage: Codable, Sendable {
    public let data: [EventAlbum]
}

public struct EventFeedbackSummary: Codable, Sendable {
    public let eventId: UUID
    public let average: Double?
    public let count: Int
    public let data: [EventFeedbackEntry]
    public let viewerIsOrganiser: Bool?
}

public struct EventFeedbackEntry: Codable, Hashable, Sendable {
    public let rating: Int
    public let body: String?
    public let createdAt: String?
}

public struct EventChange: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let changedBy: UUID?
    public let before: EventJSONValue?
    public let after: EventJSONValue?
    public let reason: String?
    public let createdAt: String?
}

public enum EventJSONValue: Codable, Hashable, Sendable {
    case string(String)
    case number(Double)
    case bool(Bool)
    case null
    case array([EventJSONValue])
    case object([String: EventJSONValue])

    public init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if container.decodeNil() {
            self = .null
        } else if let value = try? container.decode(Bool.self) {
            self = .bool(value)
        } else if let value = try? container.decode(Double.self) {
            self = .number(value)
        } else if let value = try? container.decode(String.self) {
            self = .string(value)
        } else if let value = try? container.decode([EventJSONValue].self) {
            self = .array(value)
        } else {
            self = .object(try container.decode([String: EventJSONValue].self))
        }
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        switch self {
        case .string(let value): try container.encode(value)
        case .number(let value): try container.encode(value)
        case .bool(let value): try container.encode(value)
        case .null: try container.encodeNil()
        case .array(let value): try container.encode(value)
        case .object(let value): try container.encode(value)
        }
    }
}

public struct EventChangePage: Codable, Sendable {
    public let data: [EventChange]
}

public struct EventSeriesInfo: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let title: String?
    public let rrule: String
    public let timezone: String
    public let startsOn: String
    public let endsOn: String?
    public let instancesCreated: Int?
    public let localStartTime: String?
    public let instances: [CommunityEvent]?
}

public struct EventCreateInput: Encodable, Sendable {
    public var title: String
    public var description: String?
    public var activityNodeId: UUID
    public var venueId: UUID?
    public var meetingPointLatitude: Double?
    public var meetingPointLongitude: Double?
    public var startsAt: String
    public var timezone: String
    public var durationMinutes: Int?
    public var capacity: Int?
    public var waitlistEnabled: Bool
    public var visibility: String
    public var joinPolicy: String
    public var clubId: UUID?
    public var crewId: UUID?
    public var level: String?
    public var intensity: String?
    public var equipment: String?
    public var accessibilityNotes: String?
    public var accessibilityVerified: Bool
    public var isOpenInvite: Bool
    public var priceAmountMinor: Int?
    public var priceCurrencyCode: String?
    public var cancellationPolicy: String?
    public var allowMaybe: Bool
    public var attendanceConfirmationRequired: Bool
    public var beginnerFriendly: Bool
    public var allAbilitiesWelcome: Bool
    public var welcomeMessage: String?
    public var emergencyContactNote: String?
    public var organiserContactNote: String?
}

public struct EventPatch: Encodable, Sendable {
    public var title: String?
    public var description: String?
    public var activityNodeId: UUID?
    public var venueId: UUID?
    public var meetingPointLatitude: Double?
    public var meetingPointLongitude: Double?
    public var startsAt: String?
    public var timezone: String?
    public var durationMinutes: Int?
    public var capacity: Int?
    public var waitlistEnabled: Bool?
    public var visibility: String?
    public var joinPolicy: String?
    public var level: String?
    public var intensity: String?
    public var equipment: String?
    public var accessibilityNotes: String?
    public var isOpenInvite: Bool?
    public var allowMaybe: Bool?
    public var attendanceConfirmationRequired: Bool?
    public var beginnerFriendly: Bool?
    public var allAbilitiesWelcome: Bool?
    public var welcomeMessage: String?
    public var cancellationPolicy: String?
    public var notifyParticipants: Bool?

    public init(
        title: String? = nil,
        description: String? = nil,
        activityNodeId: UUID? = nil,
        venueId: UUID? = nil,
        meetingPointLatitude: Double? = nil,
        meetingPointLongitude: Double? = nil,
        startsAt: String? = nil,
        timezone: String? = nil,
        durationMinutes: Int? = nil,
        capacity: Int? = nil,
        waitlistEnabled: Bool? = nil,
        visibility: String? = nil,
        joinPolicy: String? = nil,
        level: String? = nil,
        intensity: String? = nil,
        equipment: String? = nil,
        accessibilityNotes: String? = nil,
        isOpenInvite: Bool? = nil,
        allowMaybe: Bool? = nil,
        attendanceConfirmationRequired: Bool? = nil,
        beginnerFriendly: Bool? = nil,
        allAbilitiesWelcome: Bool? = nil,
        welcomeMessage: String? = nil,
        cancellationPolicy: String? = nil,
        notifyParticipants: Bool? = nil
    ) {
        self.title = title
        self.description = description
        self.activityNodeId = activityNodeId
        self.venueId = venueId
        self.meetingPointLatitude = meetingPointLatitude
        self.meetingPointLongitude = meetingPointLongitude
        self.startsAt = startsAt
        self.timezone = timezone
        self.durationMinutes = durationMinutes
        self.capacity = capacity
        self.waitlistEnabled = waitlistEnabled
        self.visibility = visibility
        self.joinPolicy = joinPolicy
        self.level = level
        self.intensity = intensity
        self.equipment = equipment
        self.accessibilityNotes = accessibilityNotes
        self.isOpenInvite = isOpenInvite
        self.allowMaybe = allowMaybe
        self.attendanceConfirmationRequired = attendanceConfirmationRequired
        self.beginnerFriendly = beginnerFriendly
        self.allAbilitiesWelcome = allAbilitiesWelcome
        self.welcomeMessage = welcomeMessage
        self.cancellationPolicy = cancellationPolicy
        self.notifyParticipants = notifyParticipants
    }
}

public struct EventSeriesPatch: Encodable, Sendable {
    public var rrule: String?
    public var endsOn: String?
    public var capacity: Int?
    public var description: String?
    public var title: String?
    public var venueId: UUID?
    public var level: String?
    public var intensity: String?
    public var accessibilityNotes: String?
    public var cancellationPolicy: String?
    public var allowMaybe: Bool?
    public var beginnerFriendly: Bool?
    public var allAbilitiesWelcome: Bool?
    public var notifyParticipants: Bool?

    public init(
        rrule: String? = nil,
        endsOn: String? = nil,
        capacity: Int? = nil,
        description: String? = nil,
        title: String? = nil,
        venueId: UUID? = nil,
        level: String? = nil,
        intensity: String? = nil,
        accessibilityNotes: String? = nil,
        cancellationPolicy: String? = nil,
        allowMaybe: Bool? = nil,
        beginnerFriendly: Bool? = nil,
        allAbilitiesWelcome: Bool? = nil,
        notifyParticipants: Bool? = nil
    ) {
        self.rrule = rrule
        self.endsOn = endsOn
        self.capacity = capacity
        self.description = description
        self.title = title
        self.venueId = venueId
        self.level = level
        self.intensity = intensity
        self.accessibilityNotes = accessibilityNotes
        self.cancellationPolicy = cancellationPolicy
        self.allowMaybe = allowMaybe
        self.beginnerFriendly = beginnerFriendly
        self.allAbilitiesWelcome = allAbilitiesWelcome
        self.notifyParticipants = notifyParticipants
    }
}

public struct EventSeriesCreateBody: Encodable, Sendable {
    public let event: EventCreateInput
    public let rrule: String
    public let startsOn: String
    public let endsOn: String?
    public let timezone: String
}

public struct EventAPIError: Error, LocalizedError, Sendable {
    public let status: Int
    public let code: String?
    public let detail: String?

    public var errorDescription: String? {
        if let detail, !detail.isEmpty { return detail }
        switch status {
        case 0: return "No connection. Check your network and try again."
        case 401: return "Sign in again to continue."
        case 403: return "Your role does not allow that event action."
        case 404: return "That event or series is no longer available."
        case 409: return "That action conflicts with the event's capacity or status."
        case 422: return "Check the values you entered."
        case 429: return "Too many requests. Wait a moment and try again."
        default: return "The request failed (HTTP \(status))."
        }
    }
}
