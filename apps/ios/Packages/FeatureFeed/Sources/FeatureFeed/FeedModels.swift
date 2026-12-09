import Foundation

public struct FeedAuthor: Codable, Identifiable, Hashable, Sendable {
    public let userId: UUID
    public let username: String
    public let displayName: String
    public let avatarUrl: URL?
    public let verifiedProfessional: Bool
    public let muted: Bool?

    enum CodingKeys: String, CodingKey {
        case userId = "user_id"
        case username
        case displayName = "display_name"
        case avatarUrl = "avatar_url"
        case verifiedProfessional = "verified_professional"
        case muted
    }

    public var id: UUID { userId }
}

public struct PostMediaVariant: Codable, Hashable, Sendable {
    public let kind: String
    public let url: URL
    public let width: Int?
    public let height: Int?

    public init(kind: String, url: URL, width: Int? = nil, height: Int? = nil) {
        self.kind = kind
        self.url = url
        self.width = width
        self.height = height
    }
}

public struct PostMedia: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let contentType: String
    public let width: Int?
    public let height: Int?
    public let durationMs: Int?
    public let moderationState: String
    public let url: URL?
    public let variants: [PostMediaVariant]?

    enum CodingKeys: String, CodingKey {
        case id, width, height, url, variants
        case contentType = "content_type"
        case durationMs = "duration_ms"
        case moderationState = "moderation_state"
    }

    public var isVideo: Bool { contentType.hasPrefix("video/") }

    public var posterUrl: URL? {
        variants?.first(where: { $0.kind == "poster" || $0.kind == "thumb" })?.url
    }

    public var playbackUrl: URL? {
        variants?.first(where: { $0.kind == "playback" })?.url ?? url
    }
}

public struct SocialPost: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let author: FeedAuthor?
    public let body: String
    public let visibility: String
    public let media: [PostMedia]
    public let clubId: UUID?
    public let crewId: UUID?
    public let eventId: UUID?
    public let venueId: UUID?
    public let activityNodeId: UUID?
    public let hashtags: [String]
    public let reactionCounts: [String: Int]
    public let commentCount: Int
    public let sharedCount: Int
    public let viewerReacted: Bool
    public let viewerSaved: Bool
    public let createdAt: Date
    public let editedAt: Date?

    enum CodingKeys: String, CodingKey {
        case id, author, body, visibility, media, hashtags
        case clubId = "club_id"
        case crewId = "crew_id"
        case eventId = "event_id"
        case venueId = "venue_id"
        case activityNodeId = "activity_node_id"
        case reactionCounts = "reaction_counts"
        case commentCount = "comment_count"
        case sharedCount = "shared_count"
        case viewerReacted = "viewer_reacted"
        case viewerSaved = "viewer_saved"
        case createdAt = "created_at"
        case editedAt = "edited_at"
    }

    public var reactionTotal: Int { reactionCounts.values.reduce(0, +) }
}

public struct PostComment: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let postId: UUID
    public let parentCommentId: UUID?
    public let body: String
    public let moderationState: String
    public let createdAt: Date
    public let editedAt: Date?
    public let author: FeedAuthor?

    enum CodingKeys: String, CodingKey {
        case id, body, author
        case postId = "post_id"
        case parentCommentId = "parent_comment_id"
        case moderationState = "moderation_state"
        case createdAt = "created_at"
        case editedAt = "edited_at"
    }
}

public struct FeedPage: Codable, Sendable {
    public let data: [SocialPost]
    public let page: FeedCursor
}

public struct FeedCursor: Codable, Sendable {
    public let nextCursor: String?
    public let hasMore: Bool
    public let limit: Int

    enum CodingKeys: String, CodingKey {
        case nextCursor = "next_cursor"
        case hasMore = "has_more"
        case limit
    }
}

public struct CommentPage: Codable, Sendable {
    public let data: [PostComment]
}
