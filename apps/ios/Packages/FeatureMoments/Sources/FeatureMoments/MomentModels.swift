import Foundation

public struct MomentAuthor: Codable, Identifiable, Hashable, Sendable {
    public let userId: UUID
    public let username: String
    public let displayName: String
    public let avatarUrl: URL?
    public let verifiedProfessional: Bool

    enum CodingKeys: String, CodingKey {
        case userId = "user_id"
        case username
        case displayName = "display_name"
        case avatarUrl = "avatar_url"
        case verifiedProfessional = "verified_professional"
    }

    public var id: UUID { userId }
}

public struct MomentMedia: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let lens: String
    public let contentType: String
    public let width: Int?
    public let height: Int?
    public let durationMs: Int?
    public let url: URL?

    enum CodingKeys: String, CodingKey {
        case id, lens, width, height, url
        case contentType = "content_type"
        case durationMs = "duration_ms"
    }
}

public struct Moment: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let author: MomentAuthor?
    public let promptId: UUID?
    public let clubId: UUID?
    public let caption: String?
    public let captureMode: String
    public let visibility: String
    public let media: [MomentMedia]
    public let reactionCount: Int
    public let commentCount: Int
    public let viewerReacted: Bool
    public let capturedAt: Date
    public let createdAt: Date

    enum CodingKeys: String, CodingKey {
        case id, author, caption, visibility, media
        case promptId = "prompt_id"
        case clubId = "club_id"
        case captureMode = "capture_mode"
        case reactionCount = "reaction_count"
        case commentCount = "comment_count"
        case viewerReacted = "viewer_reacted"
        case capturedAt = "captured_at"
        case createdAt = "created_at"
    }
}

public struct MomentPage: Codable, Sendable {
    public let data: [Moment]
    public let page: MomentCursor
}

public struct MomentCursor: Codable, Sendable {
    public let nextCursor: String?
    public let hasMore: Bool
    public let limit: Int

    enum CodingKeys: String, CodingKey {
        case nextCursor = "next_cursor"
        case hasMore = "has_more"
        case limit
    }
}

public struct MomentPrompt: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let text: String
    public let activeFrom: Date
    public let activeTo: Date?
    public let audience: String

    enum CodingKeys: String, CodingKey {
        case id, text, audience
        case activeFrom = "active_from"
        case activeTo = "active_to"
    }
}

public struct MomentPromptPage: Codable, Sendable {
    public let data: MomentPrompt?
}

public struct MomentComment: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let author: MomentAuthor?
    public let body: String
    public let createdAt: Date

    enum CodingKeys: String, CodingKey {
        case id, author, body
        case createdAt = "created_at"
    }
}

public struct MomentCommentPage: Codable, Sendable {
    public let data: [MomentComment]
}

public struct CapturedMoment: Sendable {
    public let front: Data?
    public let rear: Data?
    public let mode: String
    public let capturedAt: Date

    public var media: [(Data, String)] {
        var result: [(Data, String)] = []
        if let front { result.append((front, "front")) }
        if let rear { result.append((rear, "rear")) }
        return result
    }
}
