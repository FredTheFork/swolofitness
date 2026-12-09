import Foundation

public struct CommunityProfile: Codable, Identifiable, Hashable, Sendable {
    public let userId: UUID
    public let username: String
    public let displayName: String
    public let avatarUrl: String?
    public let verifiedProfessional: Bool?

    public var id: UUID { userId }

    public init(
        userId: UUID,
        username: String,
        displayName: String,
        avatarUrl: String? = nil,
        verifiedProfessional: Bool? = nil
    ) {
        self.userId = userId
        self.username = username
        self.displayName = displayName
        self.avatarUrl = avatarUrl
        self.verifiedProfessional = verifiedProfessional
    }
}

public struct CommunityActivity: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let name: String
    public let nodeType: String?
    public let slug: String?

    public init(id: UUID, name: String, nodeType: String? = nil, slug: String? = nil) {
        self.id = id
        self.name = name
        self.nodeType = nodeType
        self.slug = slug
    }
}

public struct CommunityVenue: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let name: String
    public let city: String?
    public let slug: String?
}

public struct ClubRules: Codable, Hashable, Sendable {
    public let version: Int
    public let body: String
}

public struct Club: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let name: String
    public let slug: String?
    public let description: String?
    public let avatarUrl: String?
    public let privacyMode: String
    public let memberCount: Int
    public let activities: [CommunityActivity]?
    public let operatingCity: String?
    public let operatingCountryCode: String?
    public let operatingArea: String?
    public let beginnerFriendly: Bool?
    public let allAbilitiesWelcome: Bool?
    public let welcomeMessage: String?
    public let contactEmail: String?
    public let websiteUrl: String?
    public let rules: ClubRules?
    public let venues: [CommunityVenue]?
    public let trainers: [CommunityProfile]?
    public let organiser: CommunityProfile?
    public var viewerMembership: String?
    public let viewerRole: String?
    public let viewerPermissions: [String]?
    public let createdAt: String?
    public let updatedAt: String?

    public var isMember: Bool { viewerMembership == "active" }
    public var permissionSet: Set<String> { Set(viewerPermissions ?? []) }

    public func can(_ permission: String) -> Bool {
        viewerRole == "owner" || permissionSet.contains(permission)
    }

    public var locationLabel: String {
        [operatingCity, operatingArea, operatingCountryCode]
            .compactMap { $0 }
            .filter { !$0.isEmpty }
            .joined(separator: " · ")
    }
}

public struct ClubPage: Codable, Sendable {
    public let data: [Club]
    public let page: CommunityPageMeta
}

public struct CommunityPageMeta: Codable, Hashable, Sendable {
    public let nextCursor: String?
    public let hasMore: Bool
    public let limit: Int
}

public struct ClubMemberRecord: Codable, Identifiable, Hashable, Sendable {
    public let user: CommunityProfile?
    public let role: String
    public let status: String
    public let joinedAt: String?
    public let isNewcomer: Bool?
    public let newcomerBuddy: CommunityProfile?

    public var id: String {
        "\(user?.userId.uuidString ?? "unknown")-\(role)-\(status)"
    }

    private enum CodingKeys: String, CodingKey {
        case user
        case role
        case status
        case joinedAt
        case isNewcomer
        case newcomerBuddy
    }
}

public struct ClubMemberPage: Codable, Sendable {
    public let data: [ClubMemberRecord]
    public let page: CommunityPageMeta
}

public struct ClubInvitation: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let clubId: UUID
    public let clubName: String
    public let inviter: CommunityProfile?
    public let invitee: CommunityProfile?
    public let status: String
    public let expiresAt: String
    public let createdAt: String
}

public struct ClubInvitationPage: Codable, Sendable {
    public let data: [ClubInvitation]
}

public struct ClubPermission: Codable, Identifiable, Hashable, Sendable {
    public let role: String
    public let permissionKey: String
    public let allowed: Bool

    public var id: String { "\(role)-\(permissionKey)" }
}

public struct CommunityChannel: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let kind: String
    public let name: String
    public let visibility: String
    public let allowedRoles: [String]?
    public let conversationId: UUID?
    public let description: String?
    public let activityNodeId: UUID?
    public let eventId: UUID?
    public let isArchived: Bool?
    public let createdAt: String?
}

public struct CommunityMessage: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let conversationId: UUID?
    public let seq: Int?
    public let sender: CommunityProfile?
    public let kind: String?
    public let body: String?
    public let replyToId: UUID?
    public let createdAt: String?
    public let editedAt: String?
}

public struct MessagePage: Codable, Sendable {
    public let data: [CommunityMessage]
    public let page: CommunityPageMeta
}

public struct CommunityPost: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let author: CommunityProfile?
    public let kind: String?
    public let body: String
    public let media: [CommunityMedia]?
    public let commentCount: Int?
    public let reactionCount: Int?
    public let viewerReacted: Bool?
    public let createdAt: String?
}

public struct CommunityMedia: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let url: String?
}

public struct PostPage: Codable, Sendable {
    public let data: [CommunityPost]
    public let page: CommunityPageMeta
}

public struct CommunityComment: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let author: CommunityProfile?
    public let body: String
    public let parentCommentId: UUID?
    public let createdAt: String?
}

public struct CommentPage: Codable, Sendable {
    public let data: [CommunityComment]
}

public struct CommunityMilestone: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let kind: String
    public let achievedAt: String
    public let payload: [String: CommunityJSONValue]?
    public let title: String?
    public let description: String?
}

public enum CommunityJSONValue: Codable, Hashable, Sendable {
    case string(String)
    case number(Double)
    case bool(Bool)
    case null
    case array([CommunityJSONValue])
    case object([String: CommunityJSONValue])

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
        } else if let value = try? container.decode([CommunityJSONValue].self) {
            self = .array(value)
        } else {
            self = .object(try container.decode([String: CommunityJSONValue].self))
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

public struct MilestonePage: Codable, Sendable {
    public let data: [CommunityMilestone]
}

public struct Crew: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let name: String
    public let description: String?
    public let activityNodeId: UUID
    public let activityName: String?
    public let clubId: UUID?
    public let memberCount: Int
    public let joinPolicy: String
    public let welcomeMessage: String?
    public let beginnerFriendly: Bool?
    public let allAbilitiesWelcome: Bool?
    public var viewerStatus: String
    public let viewerRole: String?
    public let createdBy: UUID?
    public let eventCount: Int?
    public let members: [CommunityProfile]?
    public let availability: [CrewAvailability]?
    public let createdAt: String?

    public var isMember: Bool { viewerStatus == "active" }
    public var isLeader: Bool { viewerRole == "leader" }
}

public struct CrewPage: Codable, Sendable {
    public let data: [Crew]
    public let page: CommunityPageMeta
}

public struct CrewMemberRecord: Codable, Identifiable, Hashable, Sendable {
    public let user: CommunityProfile?
    public let role: String
    public let status: String
    public let joinedAt: String?

    public var id: String { "\(user?.userId.uuidString ?? "unknown")-\(role)" }
}

public struct CrewMemberPage: Codable, Sendable {
    public let data: [CrewMemberRecord]
}

public struct CrewInvitation: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let crewId: UUID
    public let crewName: String?
    public let inviter: CommunityProfile?
    public let invitee: CommunityProfile?
    public let status: String
    public let expiresAt: String
    public let createdAt: String
}

public struct CrewInvitationPage: Codable, Sendable {
    public let data: [CrewInvitation]
}

public struct CrewAvailability: Codable, Identifiable, Hashable, Sendable {
    public var id: UUID?
    public var weekday: Int
    public var startLocalTime: String
    public var endLocalTime: String
    public var timezone: String
    public var note: String?

    public init(
        id: UUID? = nil,
        weekday: Int,
        startLocalTime: String,
        endLocalTime: String,
        timezone: String = TimeZone.current.identifier,
        note: String? = nil
    ) {
        self.id = id
        self.weekday = weekday
        self.startLocalTime = startLocalTime
        self.endLocalTime = endLocalTime
        self.timezone = timezone
        self.note = note
    }
}

public struct CrewAvailabilityPage: Codable, Sendable {
    public let data: [CrewAvailability]
}

public struct CommunityChannelPage: Codable, Sendable {
    public let data: [CommunityChannel]
}

public struct JoinState: Codable, Hashable, Sendable {
    public let state: String
    public let clubId: UUID?
    public let crewId: UUID?
}

public struct CommunityAPIError: Error, LocalizedError, Sendable {
    public let status: Int
    public let code: String?
    public let detail: String?

    public var errorDescription: String? {
        if let detail, !detail.isEmpty { return detail }
        switch status {
        case 0: return "No connection. Check your network and try again."
        case 401: return "Sign in again to continue."
        case 403: return "Your club role does not allow that action."
        case 404: return "That club, crew or post is no longer available."
        case 409: return "That action conflicts with the current membership state."
        case 422: return "Check the values you entered."
        case 429: return "Too many requests. Wait a moment and try again."
        default: return "The request failed (HTTP \(status))."
        }
    }
}
