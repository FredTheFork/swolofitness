import CryptoKit
import Foundation
import SwoloNetworking
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

private struct APIProblem: Decodable {
    let code: String?
    let detail: String?
}

private struct PageQuery: Encodable {
    let cursor: String?
    let limit: Int?
}

private struct SendBody: Encodable {
    let clientMessageId: String
    let kind: String
    let body: String?
    let attachmentMediaIds: [UUID]?
    let replyToId: UUID?

    enum CodingKeys: String, CodingKey {
        case clientMessageId = "client_message_id"
        case kind, body
        case attachmentMediaIds = "attachment_media_ids"
        case replyToId = "reply_to_id"
    }
}

private struct CreateConversationBody: Encodable {
    let kind: String
    let memberIds: [UUID]
    let subject: String?

    enum CodingKeys: String, CodingKey {
        case kind
        case memberIds = "member_ids"
        case subject
    }
}

private struct ReadBody: Encodable {
    let lastReadSeq: Int
    enum CodingKeys: String, CodingKey { case lastReadSeq = "last_read_seq" }
}

private struct DeliveredBody: Encodable {
    let lastDeliveredSeq: Int
    enum CodingKeys: String, CodingKey { case lastDeliveredSeq = "last_delivered_seq" }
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
    let variants: [MediaVariant]?
}

private struct MediaVariant: Decodable {
    let kind: String
}

private struct RequestPage: Decodable { let data: [MessageRequest] }
private struct InvitePage: Decodable { let data: [ConversationInvite] }

public enum MessageAPIError: LocalizedError {
    case http(status: Int, detail: String?)
    case invalidData

    public var errorDescription: String? {
        switch self {
        case .http(let status, let detail):
            return detail ?? "The messaging request failed (\(status))."
        case .invalidData:
            return "The server returned an unexpected messaging response."
        }
    }
}

public struct MessageAPI: Sendable {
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
        let encoder = JSONEncoder()
        encoder.keyEncodingStrategy = .useDefaultKeys
        self.encoder = encoder
    }

    public func realtimeToken() async throws -> String {
        try await token()
    }

    public func conversations(archived: Bool = false, cursor: String? = nil) async throws -> ConversationPage {
        var query = [URLQueryItem(name: "archived", value: archived ? "true" : "false")]
        if let cursor { query.append(URLQueryItem(name: "cursor", value: cursor)) }
        return try await send(path: "v1/conversations", query: query)
    }

    public func conversation(_ id: UUID) async throws -> Conversation {
        try await send(path: "v1/conversations/\(id.uuidString)")
    }

    public func messages(_ conversationId: UUID, beforeSeq: Int? = nil, afterSeq: Int? = nil, limit: Int = 50) async throws -> MessagePage {
        var query: [URLQueryItem] = [URLQueryItem(name: "limit", value: String(limit))]
        if let beforeSeq { query.append(URLQueryItem(name: "before_seq", value: String(beforeSeq))) }
        if let afterSeq { query.append(URLQueryItem(name: "after_seq", value: String(afterSeq))) }
        return try await send(path: "v1/conversations/\(conversationId.uuidString)/messages", query: query)
    }

    public func sendText(_ conversationId: UUID, text: String, replyToId: UUID? = nil) async throws -> Message {
        try await send(
            path: "v1/conversations/\(conversationId.uuidString)/messages",
            method: "POST",
            body: SendBody(
                clientMessageId: UUID().uuidString.lowercased(),
                kind: "text",
                body: text,
                attachmentMediaIds: nil,
                replyToId: replyToId
            ),
            expected: 201
        )
    }

    public func sendMedia(_ conversationId: UUID, data: Data, contentType: String, replyToId: UUID? = nil) async throws -> Message {
        let mediaId = try await upload(data: data, contentType: contentType)
        let kind = contentType.hasPrefix("video/") ? "video" : "image"
        return try await send(
            path: "v1/conversations/\(conversationId.uuidString)/messages",
            method: "POST",
            body: SendBody(
                clientMessageId: UUID().uuidString.lowercased(),
                kind: kind,
                body: nil,
                attachmentMediaIds: [mediaId],
                replyToId: replyToId
            ),
            expected: 201
        )
    }

    public func upload(data: Data, contentType: String) async throws -> UUID {
        let digest = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
        let ticket: Ticket = try await send(
            path: "v1/media/uploads",
            method: "POST",
            body: TicketBody(
                purpose: "message",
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
            throw MessageAPIError.http(status: (response as? HTTPURLResponse)?.statusCode ?? 0, detail: "Upload failed")
        }
        let asset: MediaAsset = try await send(
            path: "v1/media/\(ticket.mediaId.uuidString)/complete",
            method: "POST",
            expected: 202
        )
        guard asset.status == "ready" else { throw MessageAPIError.invalidData }
        return asset.id
    }

    public func markRead(_ conversationId: UUID, seq: Int) async throws {
        _ = try await request(
            path: "v1/conversations/\(conversationId.uuidString)/read",
            method: "POST",
            body: encoder.encode(ReadBody(lastReadSeq: seq)),
            expected: 204
        )
    }

    public func markDelivered(_ conversationId: UUID, seq: Int) async throws {
        struct Response: Decodable { let lastDeliveredSeq: Int }
        let _: Response = try await send(
            path: "v1/conversations/\(conversationId.uuidString)/delivered",
            method: "POST",
            body: DeliveredBody(lastDeliveredSeq: seq),
            expected: 200
        )
    }

    public func edit(messageId: UUID, body: String) async throws -> Message {
        struct EditBody: Encodable { let body: String }
        return try await send(path: "v1/messages/\(messageId.uuidString)", method: "PATCH", body: EditBody(body: body))
    }

    public func delete(messageId: UUID) async throws {
        _ = try await request(path: "v1/messages/\(messageId.uuidString)", method: "DELETE", expected: 204)
    }

    public func requests(direction: String = "incoming") async throws -> [MessageRequest] {
        let page: RequestPage = try await send(
            path: "v1/message-requests",
            query: [URLQueryItem(name: "direction", value: direction)]
        )
        return page.data
    }

    public func acceptRequest(_ id: UUID) async throws {
        _ = try await request(path: "v1/message-requests/\(id.uuidString)/accept", method: "POST", expected: 204)
    }

    public func declineRequest(_ id: UUID) async throws {
        _ = try await request(path: "v1/message-requests/\(id.uuidString)/decline", method: "POST", expected: 204)
    }

    public func invites() async throws -> [ConversationInvite] {
        let page: InvitePage = try await send(path: "v1/conversation-invites")
        return page.data
    }

    public func acceptInvite(_ id: UUID) async throws -> Conversation {
        try await send(path: "v1/conversation-invites/\(id.uuidString)/accept", method: "POST", expected: 201)
    }

    public func declineInvite(_ id: UUID) async throws {
        _ = try await request(path: "v1/conversation-invites/\(id.uuidString)/decline", method: "POST", expected: 204)
    }

    public func createDirect(memberId: UUID) async throws -> Conversation {
        try await send(
            path: "v1/conversations",
            method: "POST",
            body: CreateConversationBody(kind: "direct", memberIds: [memberId], subject: nil),
            expected: 201
        )
    }

    public func createGroup(subject: String, memberIds: [UUID]) async throws -> Conversation {
        try await send(
            path: "v1/conversations",
            method: "POST",
            body: CreateConversationBody(kind: "group", memberIds: memberIds, subject: subject),
            expected: 201
        )
    }

    public func addMember(_ conversationId: UUID, userId: UUID) async throws {
        struct Body: Encodable {
            let userId: UUID
            enum CodingKeys: String, CodingKey { case userId = "user_id" }
        }
        _ = try await request(
            path: "v1/conversations/\(conversationId.uuidString)/members",
            method: "POST",
            body: encoder.encode(Body(userId: userId)),
            expected: 204
        )
    }

    public func setRole(_ conversationId: UUID, userId: UUID, role: String) async throws {
        struct Body: Encodable { let role: String }
        _ = try await request(
            path: "v1/conversations/\(conversationId.uuidString)/members/\(userId.uuidString)",
            method: "PATCH",
            body: encoder.encode(Body(role: role)),
            expected: 204
        )
    }

    public func removeMember(_ conversationId: UUID, userId: UUID) async throws {
        _ = try await request(
            path: "v1/conversations/\(conversationId.uuidString)/members/\(userId.uuidString)",
            method: "DELETE",
            expected: 204
        )
    }

    public func updateGroup(_ conversationId: UUID, subject: String) async throws -> Conversation {
        struct Body: Encodable { let subject: String }
        return try await send(
            path: "v1/conversations/\(conversationId.uuidString)",
            method: "PATCH",
            body: Body(subject: subject),
            expected: 200
        )
    }

    public func invite(_ conversationId: UUID, userId: UUID) async throws {
        struct Body: Encodable {
            let userId: UUID
            enum CodingKeys: String, CodingKey { case userId = "user_id" }
        }
        _ = try await request(
            path: "v1/conversations/\(conversationId.uuidString)/invites",
            method: "POST",
            body: encoder.encode(Body(userId: userId)),
            expected: 201
        )
    }

    public func leave(_ conversationId: UUID) async throws {
        _ = try await request(path: "v1/conversations/\(conversationId.uuidString)/leave", method: "POST", expected: 204)
    }

    public func archive(_ conversationId: UUID, archived: Bool) async throws {
        struct Body: Encodable { let archived: Bool }
        _ = try await request(
            path: "v1/conversations/\(conversationId.uuidString)/archive",
            method: "POST",
            body: encoder.encode(Body(archived: archived)),
            expected: 204
        )
    }

    public func mute(_ conversationId: UUID, muted: Bool) async throws {
        struct Body: Encodable { let muted: Bool }
        _ = try await request(
            path: "v1/conversations/\(conversationId.uuidString)/mute",
            method: "PATCH",
            body: encoder.encode(Body(muted: muted)),
            expected: 204
        )
    }

    public func block(userId: UUID) async throws {
        _ = try await request(path: "v1/blocks/\(userId.uuidString)", method: "POST", expected: 204)
    }

    public func report(targetType: String, targetId: UUID, reason: String) async throws {
        struct Body: Encodable {
            let targetType: String
            let targetId: UUID
            let reason: String
            enum CodingKeys: String, CodingKey {
                case reason
                case targetType = "target_type"
                case targetId = "target_id"
            }
        }
        _ = try await request(
            path: "v1/reports",
            method: "POST",
            body: encoder.encode(Body(targetType: targetType, targetId: targetId, reason: reason)),
            expected: 201
        )
    }

    public func react(messageId: UUID, reaction: String, active: Bool) async throws {
        struct Body: Encodable { let reaction: String; let active: Bool }
        _ = try await request(
            path: "v1/messages/\(messageId.uuidString)/reactions",
            method: "PATCH",
            body: encoder.encode(Body(reaction: reaction, active: active)),
            expected: 204
        )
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
        do {
            return try decoder.decode(T.self, from: data)
        } catch {
            throw MessageAPIError.invalidData
        }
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
        guard let url = components?.url else { throw MessageAPIError.invalidData }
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
        guard response.statusCode == expected else {
            let problem = try? decoder.decode(APIProblem.self, from: data)
            throw MessageAPIError.http(status: response.statusCode, detail: problem?.detail)
        }
        return data
    }
}

private extension ISO8601DateFormatter {
    static let fractional: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }()

    static let standard: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime]
        return formatter
    }()
}
