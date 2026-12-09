import CryptoKit
import Foundation
import SwoloNetworking
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

private struct MomentProblem: Decodable {
    let code: String?
    let detail: String?
}

private struct MomentCreateBody: Encodable {
    let captureMode: String
    let mediaIds: [UUID]
    let mediaLenses: [String]
    let visibility: String
    let caption: String?
    let capturedAt: String
    let promptId: UUID?
    let clubId: UUID?

    enum CodingKeys: String, CodingKey {
        case visibility, caption
        case captureMode = "capture_mode"
        case mediaIds = "media_ids"
        case mediaLenses = "media_lenses"
        case capturedAt = "captured_at"
        case promptId = "prompt_id"
        case clubId = "club_id"
    }
}

private struct CommentBody: Encodable {
    let body: String
}

private struct ReactionBody: Encodable {
    let reaction: String
    let active: Bool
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

public enum MomentAPIError: LocalizedError {
    case http(status: Int, detail: String?)
    case invalidData

    public var errorDescription: String? {
        switch self {
        case .http(let status, let detail): return detail ?? "The Moments request failed (\(status))."
        case .invalidData: return "The server returned an unexpected Moments response."
        }
    }
}

public struct MomentAPI: Sendable {
    private let baseURL: URL
    private let transport: any HTTPTransport
    private let token: @Sendable () async throws -> String
    private let clientVersion: String
    private let language: String
    private let decoder: JSONDecoder
    private let encoder = JSONEncoder()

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
    }

    public func list(clubId: UUID? = nil, cursor: String? = nil) async throws -> MomentPage {
        var query: [URLQueryItem] = []
        if let clubId { query.append(URLQueryItem(name: "club_id", value: clubId.uuidString)) }
        if let cursor { query.append(URLQueryItem(name: "cursor", value: cursor)) }
        return try await send(path: "v1/moments", query: query)
    }

    public func get(_ id: UUID) async throws -> Moment {
        try await send(path: "v1/moments/\(id.uuidString)")
    }

    public func prompt(clubId: UUID? = nil) async throws -> MomentPrompt? {
        var query: [URLQueryItem] = []
        if let clubId { query.append(URLQueryItem(name: "club_id", value: clubId.uuidString)) }
        let page: MomentPromptPage = try await send(path: "v1/moments/prompt", query: query)
        return page.data
    }

    public func publish(
        capture: CapturedMoment,
        visibility: String,
        caption: String,
        promptId: UUID?,
        clubId: UUID?
    ) async throws -> Moment {
        var ids: [UUID] = []
        var lenses: [String] = []
        for (data, lens) in capture.media {
            ids.append(try await upload(data: data))
            lenses.append(lens)
        }
        return try await send(
            path: "v1/moments",
            method: "POST",
            body: MomentCreateBody(
                captureMode: capture.mode,
                mediaIds: ids,
                mediaLenses: lenses,
                visibility: visibility,
                caption: caption.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : caption,
                capturedAt: ISO8601DateFormatter.fractional.string(from: capture.capturedAt),
                promptId: promptId,
                clubId: clubId
            ),
            expected: 201
        )
    }

    public func delete(_ id: UUID) async throws {
        _ = try await request(path: "v1/moments/\(id.uuidString)", method: "DELETE", expected: 204)
    }

    public func react(_ id: UUID, active: Bool = true) async throws {
        _ = try await request(
            path: "v1/moments/\(id.uuidString)/reactions",
            method: "POST",
            body: try encoder.encode(ReactionBody(reaction: "like", active: active)),
            expected: 204
        )
    }

    public func comments(_ id: UUID) async throws -> [MomentComment] {
        let page: MomentCommentPage = try await send(path: "v1/moments/\(id.uuidString)/comments")
        return page.data
    }

    public func comment(_ id: UUID, body: String) async throws -> MomentComment {
        try await send(
            path: "v1/moments/\(id.uuidString)/comments",
            method: "POST",
            body: CommentBody(body: body),
            expected: 201
        )
    }

    public func deleteComment(_ id: UUID) async throws {
        _ = try await request(path: "v1/moment-comments/\(id.uuidString)", method: "DELETE", expected: 204)
    }

    public func report(_ id: UUID, reason: String = "inappropriate") async throws {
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
            body: try encoder.encode(Body(targetType: "moment", targetId: id, reason: reason)),
            expected: 201
        )
    }

    public func upload(data: Data) async throws -> UUID {
        let contentType = "image/jpeg"
        let digest = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
        let ticket: Ticket = try await send(
            path: "v1/media/uploads",
            method: "POST",
            body: TicketBody(
                purpose: "moment",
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
        request.setValue(contentType, forHTTPHeaderField: "Content-Type")
        request.httpBody = data
        let (_, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            throw MomentAPIError.http(status: (response as? HTTPURLResponse)?.statusCode ?? 0, detail: "Upload failed")
        }
        let asset: MediaAsset = try await send(
            path: "v1/media/\(ticket.mediaId.uuidString)/complete",
            method: "POST",
            expected: 202
        )
        guard asset.status == "ready" else { throw MomentAPIError.invalidData }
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
        catch { throw MomentAPIError.invalidData }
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
        guard let url = components?.url else { throw MomentAPIError.invalidData }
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
            let problem = try? decoder.decode(MomentProblem.self, from: data)
            throw MomentAPIError.http(status: response.statusCode, detail: problem?.detail)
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
