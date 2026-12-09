import Foundation

public struct ProfileSummary: Codable, Identifiable, Hashable, Sendable {
    public let userId: UUID
    public let username: String
    public let displayName: String
    public let avatarUrl: URL?
    public let verifiedProfessional: Bool
    public let role: String?

    enum CodingKeys: String, CodingKey {
        case userId = "user_id"
        case username
        case displayName = "display_name"
        case avatarUrl = "avatar_url"
        case verifiedProfessional = "verified_professional"
        case role
    }

    public var id: UUID { userId }
}

public struct Conversation: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let kind: String
    public let title: String?
    public let description: String?
    public let avatarUrl: URL?
    public let members: [ProfileSummary]
    public let memberCount: Int
    public let unreadCount: Int
    public let lastMessageSeq: Int
    public let lastReadSeq: Int
    public let lastMessagePreview: String?
    public let mutedUntil: Date?
    public let notificationLevel: String
    public let archived: Bool
    public let isOrganiserOnly: Bool
    public let createdAt: Date
    public let updatedAt: Date
    public let viewerRole: String
    public let viewer: UUID

    enum CodingKeys: String, CodingKey {
        case id, kind, title, description, members
        case avatarUrl = "avatar_url"
        case memberCount = "member_count"
        case unreadCount = "unread_count"
        case lastMessageSeq = "last_message_seq"
        case lastReadSeq = "last_read_seq"
        case lastMessagePreview = "last_message_preview"
        case mutedUntil = "muted_until"
        case notificationLevel = "notification_level"
        case archived
        case isOrganiserOnly = "is_organiser_only"
        case createdAt = "created_at"
        case updatedAt = "updated_at"
        case viewerRole = "viewer_role"
        case viewer
    }

    public var displayTitle: String {
        if let title, !title.isEmpty { return title }
        let others = members.filter { $0.userId != viewer }
        let names = others.map(\.displayName).filter { !$0.isEmpty }
        return names.isEmpty ? "Conversation" : names.joined(separator: ", ")
    }

    public var isGroup: Bool { kind != "direct" }
}

public struct MessageAttachment: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let contentType: String
    public let width: Int?
    public let height: Int?
    public let durationMs: Int?
    public let moderationState: String
    public let url: URL?

    enum CodingKeys: String, CodingKey {
        case id, width, height, url
        case contentType = "content_type"
        case durationMs = "duration_ms"
        case moderationState = "moderation_state"
    }

    public var isVideo: Bool { contentType.hasPrefix("video/") }
}

public struct MessageReaction: Codable, Hashable, Sendable {
    public let reaction: String
    public let count: Int
    public let viewerReacted: Bool

    enum CodingKeys: String, CodingKey {
        case reaction, count
        case viewerReacted = "viewer_reacted"
    }
}

public struct Message: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let conversationId: UUID
    public let seq: Int
    public let clientMessageId: String
    public let sender: ProfileSummary?
    public let kind: String
    public let body: String?
    public let attachments: [MessageAttachment]
    public let reactions: [MessageReaction]
    public let replyToId: UUID?
    public let moderationState: String
    public let createdAt: Date
    public let editedAt: Date?
    public let deletedAt: Date?

    enum CodingKeys: String, CodingKey {
        case id, seq, sender, kind, body, attachments, reactions
        case conversationId = "conversation_id"
        case clientMessageId = "client_message_id"
        case replyToId = "reply_to_id"
        case moderationState = "moderation_state"
        case createdAt = "created_at"
        case editedAt = "edited_at"
        case deletedAt = "deleted_at"
    }

    public var preview: String {
        if deletedAt != nil { return "Message deleted" }
        if let body, !body.isEmpty { return body }
        if !attachments.isEmpty { return attachments[0].isVideo ? "[video]" : "[image]" }
        return "[message]"
    }
}

public struct MessageRequest: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let conversationId: UUID
    public let requester: ProfileSummary?
    public let recipient: ProfileSummary?
    public let state: String
    public let title: String?
    public let preview: String?
    public let createdAt: Date

    enum CodingKeys: String, CodingKey {
        case id, requester, recipient, state, title, preview
        case conversationId = "conversation_id"
        case createdAt = "created_at"
    }
}

public struct ConversationInvite: Codable, Identifiable, Hashable, Sendable {
    public let id: UUID
    public let conversationId: UUID
    public let title: String?
    public let kind: String
    public let inviter: ProfileSummary?
    public let expiresAt: Date

    enum CodingKeys: String, CodingKey {
        case id, title, kind, inviter
        case conversationId = "conversation_id"
        case expiresAt = "expires_at"
    }
}

public struct MessagePage: Codable, Sendable {
    public let data: [Message]
    public let page: CursorPage
}

public struct ConversationPage: Codable, Sendable {
    public let data: [Conversation]
    public let page: CursorPage
}

public struct CursorPage: Codable, Sendable {
    public let nextCursor: String?
    public let hasMore: Bool
    public let limit: Int

    enum CodingKeys: String, CodingKey {
        case nextCursor = "next_cursor"
        case hasMore = "has_more"
        case limit
    }
}
