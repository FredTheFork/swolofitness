import CryptoKit
import Foundation
import SwoloNetworking
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

private struct FeedProblem: Decodable {
    let code: String?
    let detail: String?
}

private struct PostBody: Encodable {
    let body: String
    let visibility: String
    let mediaIds: [UUID]?
    let venueId: UUID?
    let clubId: UUID?
    let crewId: UUID?
    let eventId: UUID?
    let activityNodeId: UUID?
    let hashtags: [String]?
    let mentionUserIds: [UUID]?

    enum CodingKeys: String, CodingKey {
        case body, visibility, hashtags
        case mediaIds = "media_ids"
        case venueId = "venue_id"
        case clubId = "club_id"
        case crewId = "crew_id"
        case eventId = "event_id"
        case activityNodeId = "activity_node_id"
        case mentionUserIds = "mention_user_ids"
    }
}

private struct CommentBody: Encodable {
    let body: String
    let parentCommentId: UUID?

    enum CodingKeys: String, CodingKey {
        case body
        case parentCommentId = "parent_comment_id"
    }
}

private struct ReactionBody: Encodable {
    let reactionType: String
    enum CodingKeys: String, CodingKey { case reactionType = "reaction_type" }
}

private struct ShareBody: Encodable {
    let destinationConversationId: UUID?
    enum CodingKeys: String, CodingKey { case destinationConversationId = "destination_conversation_id" }
}

private struct TicketBody: Encodable {
    let purpose: String
    let contentType: String
    let byteSize: Int
    let checksumSha256: String

    enum CodingKeys: String, CodingKey {
        case purpose
        case contentType = "content_type"
        case byteSize = "byte_size"
        case checksumSha256 = "checksum_sha256"
    }
}

private struct Ticket: Decodable {
    let mediaId: UUID
    let uploadUrl: URL
    let headers: [String: String]

    enum CodingKeys: String, CodingKey {
        case mediaId = "media_id"
        case uploadUrl = "upload_url"
        case headers
    }
}

private struct MediaAsset: Decodable {
    let id: UUID
    let status: String
}

public struct ShareResult: Decodable, Sendable {
    public let postId: UUID
    public let shareCount: Int
    public let messageId: UUID?

    enum CodingKeys: String, CodingKey {
        case postId = "post_id"
        case shareCount = "share_count"
        case messageId = "message_id"
    }
}

public enum FeedAPIError: LocalizedError {
    case http(status: Int, detail: String?)
    case invalidData

    public var errorDescription: String? {
        switch self {
        case .http(let status, let detail): return detail ?? "The feed request failed (\(status))."
        case .invalidData: return "The server returned an unexpected feed response."
        }
    }
}

public struct FeedAPI: Sendable {
    private let baseURL: URL
    private let transport: any HTTPTransport
    private let token: @Sendable () async throws -> String
    private let clientVersion: String
    private let language: String
    private let decoder: JSONDecoder
    private let encoder: JSONEncoder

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
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .custom { decoder in
            let value = try decoder.singleValueContainer().decode(String.self)
            if let date = ISO8601DateFormatter.fractional.date(from: value)
                ?? ISO8601DateFormatter.standard.date(from: value) {
                return date
            }
            throw DecodingError.dataCorrupted(.init(
                codingPath: decoder.codingPath,
                debugDescription: "Invalid ISO-8601 date"
            ))
        }
        self.decoder = decoder
        self.encoder = JSONEncoder()
    }

    public func feed(_ scope: String, cursor: String? = nil) async throws -> FeedPage {
        var query: [URLQueryItem] = []
        if let cursor { query.append(URLQueryItem(name: "cursor", value: cursor)) }
        // Saved posts live on the content controller; every other scope is a
        // feed scope. Both return the same item shape and privacy rules.
        let path = scope == "saved" ? "v1/content/saved" : "v1/feed/\(scope)"
        return try await send(path: path, query: query)
    }

    public func createPost(
        body: String,
        visibility: String,
        mediaIds: [UUID],
        venueId: UUID? = nil,
        clubId: UUID? = nil,
        crewId: UUID? = nil,
        eventId: UUID? = nil,
        activityNodeId: UUID? = nil,
        hashtags: [String] = [],
        mentionUserIds: [UUID] = []
    ) async throws -> SocialPost {
        try await send(
            path: "v1/posts",
            method: "POST",
            body: PostBody(
                body: body,
                visibility: visibility,
                mediaIds: mediaIds.isEmpty ? nil : mediaIds,
                venueId: venueId,
                clubId: clubId,
                crewId: crewId,
                eventId: eventId,
                activityNodeId: activityNodeId,
                hashtags: hashtags.isEmpty ? nil : hashtags,
                mentionUserIds: mentionUserIds.isEmpty ? nil : mentionUserIds
            ),
            expected: 201
        )
    }

    public func deletePost(_ id: UUID) async throws {
        _ = try await request(path: "v1/posts/\(id.uuidString)", method: "DELETE", expected: 204)
    }

    public func hidePost(_ id: UUID) async throws {
        _ = try await request(path: "v1/posts/\(id.uuidString)/hide", method: "POST", expected: 204)
    }

    public func react(_ id: UUID, reaction: String = "like") async throws {
        _ = try await request(
            path: "v1/posts/\(id.uuidString)/reactions",
            method: "POST",
            body: try encoder.encode(ReactionBody(reactionType: reaction)),
            expected: 204
        )
    }

    public func unreact(_ id: UUID, reaction: String = "like") async throws {
        _ = try await request(
            path: "v1/posts/\(id.uuidString)/reactions/\(reaction)",
            method: "DELETE",
            expected: 204
        )
    }

    public func save(_ id: UUID, saved: Bool) async throws {
        _ = try await request(
            path: "v1/posts/\(id.uuidString)/save",
            method: saved ? "POST" : "DELETE",
            expected: 204
        )
    }

    public func share(_ id: UUID, conversationId: UUID) async throws -> ShareResult {
        try await send(
            path: "v1/posts/\(id.uuidString)/share",
            method: "POST",
            body: ShareBody(destinationConversationId: conversationId),
            expected: 201
        )
    }

    public func comments(_ postId: UUID) async throws -> [PostComment] {
        let page: CommentPage = try await send(path: "v1/posts/\(postId.uuidString)/comments")
        return page.data
    }

    public func comment(_ postId: UUID, body: String, parentId: UUID? = nil) async throws -> PostComment {
        try await send(
            path: "v1/posts/\(postId.uuidString)/comments",
            method: "POST",
            body: CommentBody(body: body, parentCommentId: parentId),
            expected: 201
        )
    }

    public func deleteComment(_ id: UUID) async throws {
        _ = try await request(path: "v1/comments/\(id.uuidString)", method: "DELETE", expected: 204)
    }

    public func block(userId: UUID) async throws {
        _ = try await request(path: "v1/blocks/\(userId.uuidString)", method: "POST", expected: 204)
    }

    public func mute(userId: UUID) async throws {
        _ = try await request(path: "v1/mutes/\(userId.uuidString)", method: "POST", expected: 204)
    }

    public func report(targetType: String, targetId: UUID, reason: String, detail: String? = nil) async throws {
        struct Body: Encodable {
            let targetType: String
            let targetId: UUID
            let reason: String
            let detail: String?
            enum CodingKeys: String, CodingKey {
                case reason, detail
                case targetType = "target_type"
                case targetId = "target_id"
            }
        }
        _ = try await request(
            path: "v1/reports",
            method: "POST",
            body: try encoder.encode(Body(
                targetType: targetType,
                targetId: targetId,
                reason: reason,
                detail: detail
            )),
            expected: 201
        )
    }

    public func upload(data: Data, contentType: String) async throws -> UUID {
        let digest = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
        let ticket: Ticket = try await send(
            path: "v1/media/uploads",
            method: "POST",
            body: TicketBody(
                purpose: "post",
                contentType: contentType,
                byteSize: data.count,
                checksumSha256: digest
            ),
            expected: 201,
            headers: ["Idempotency-Key": UUID().uuidString]
        )
        var request = URLRequest(url: ticket.uploadUrl)
        request.httpMethod = "PUT"
        for (name, value) in ticket.headers { request.setValue(value, forHTTPHeaderField: name) }
        if request.value(forHTTPHeaderField: "Content-Type") == nil {
            request.setValue(contentType, forHTTPHeaderField: "Content-Type")
        }
        request.httpBody = data
        let (_, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            throw FeedAPIError.http(status: (response as? HTTPURLResponse)?.statusCode ?? 0, detail: "Upload failed")
        }
        let asset: MediaAsset = try await send(
            path: "v1/media/\(ticket.mediaId.uuidString)/complete",
            method: "POST",
            expected: 202
        )
        guard asset.status == "ready" else { throw FeedAPIError.invalidData }
        return asset.id
    }

    private func send<T: Decodable>(
        path: String,
        query: [URLQueryItem] = [],
        method: String = "GET",
        body: (any Encodable)? = nil,
        expected: Int = 200,
        headers: [String: String] = [:]
    ) async throws -> T {
        let data = try await request(
            path: path,
            query: query,
            method: method,
            body: body.map { try? encoder.encode($0) } ?? nil,
            expected: expected,
            headers: headers
        )
        do { return try decoder.decode(T.self, from: data) }
        catch { throw FeedAPIError.invalidData }
    }

    private func request(
        path: String,
        query: [URLQueryItem] = [],
        method: String,
        body: Data? = nil,
        expected: Int,
        headers: [String: String] = [:]
    ) async throws -> Data {
        var components = URLComponents(
            url: baseURL.appendingPathComponent(path),
            resolvingAgainstBaseURL: false
        )
        if !query.isEmpty { components?.queryItems = query }
        guard let url = components?.url else { throw FeedAPIError.invalidData }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("Bearer \(try await token())", forHTTPHeaderField: "Authorization")
        request.setValue("ios", forHTTPHeaderField: "X-Platform")
        request.setValue(clientVersion, forHTTPHeaderField: "X-Client-Version")
        request.setValue(language, forHTTPHeaderField: "Accept-Language")
        for (name, value) in headers { request.setValue(value, forHTTPHeaderField: name) }
        if let body {
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        let (data, response) = try await transport.data(for: request)
        guard response.isSuccess else {
            let problem = try? decoder.decode(FeedProblem.self, from: data)
            throw FeedAPIError.http(status: response.httpStatusCode, detail: problem?.detail)
        }
        return data
    }
}

private extension ISO8601DateFormatter {
    static var fractional: ISO8601DateFormatter {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }

    static var standard: ISO8601DateFormatter {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime]
        return formatter
    }
}
