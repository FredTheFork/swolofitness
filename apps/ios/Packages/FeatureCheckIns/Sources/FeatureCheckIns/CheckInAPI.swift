import Foundation
import SwoloNetworking
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

private struct CheckInProblem: Decodable {
    let code: String?
    let detail: String?
}

private struct CheckInBody: Encodable {
    let venueId: UUID
    let visibility: String
    let verificationMethod: String
    let latitude: Double?
    let longitude: Double?
    let durationMinutes: Int?
    let note: String?

    enum CodingKeys: String, CodingKey {
        case venueId = "venue_id"
        case visibility
        case verificationMethod = "verification_method"
        case latitude, longitude
        case durationMinutes = "duration_minutes"
        case note
    }
}

private struct StatusBody: Encodable {
    let kind: String
    let audience: String
    let venueId: UUID?
    let note: String?
    let ttlMinutes: Int

    enum CodingKeys: String, CodingKey {
        case kind, audience, note
        case venueId = "venue_id"
        case ttlMinutes = "ttl_minutes"
    }
}

public enum CheckInAPIError: LocalizedError {
    case http(status: Int, detail: String?)
    case invalidData

    public var errorDescription: String? {
        switch self {
        case .http(let status, let detail): return detail ?? "The check-in request failed (\(status))."
        case .invalidData: return "The server returned an unexpected check-in response."
        }
    }
}

public struct CheckInAPI: Sendable {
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

    public func venues() async throws -> [CheckInVenue] {
        let page: VenuePage = try await send(
            path: "v1/venues",
            query: [URLQueryItem(name: "limit", value: "50")]
        )
        return page.data
    }

    public func history(state: String = "history") async throws -> [CheckIn] {
        let page: CheckInPage = try await send(
            path: "v1/checkins/me",
            query: [URLQueryItem(name: "state", value: state)]
        )
        return page.data
    }

    public func create(
        venueId: UUID,
        visibility: String,
        latitude: Double?,
        longitude: Double?,
        durationMinutes: Int,
        note: String?
    ) async throws -> CheckIn {
        try await send(
            path: "v1/checkins",
            method: "POST",
            body: CheckInBody(
                venueId: venueId,
                visibility: visibility,
                verificationMethod: latitude == nil ? "self_reported" : "proximity",
                latitude: latitude,
                longitude: longitude,
                durationMinutes: durationMinutes,
                note: note
            ),
            expected: 201
        )
    }

    public func cancel(_ id: UUID) async throws {
        _ = try await request(path: "v1/checkins/\(id.uuidString)", method: "DELETE", expected: 204)
    }

    public func deleteHistory(_ id: UUID) async throws {
        _ = try await request(path: "v1/checkins/\(id.uuidString)/history", method: "DELETE", expected: 204)
    }

    public func status() async throws -> ActiveStatus? {
        let page: ActiveStatusPage = try await send(path: "v1/me/active-status")
        return page.data
    }

    public func setStatus(
        kind: String,
        audience: String,
        venueId: UUID?,
        note: String?,
        ttlMinutes: Int
    ) async throws -> ActiveStatus? {
        let page: ActiveStatusPage = try await send(
            path: "v1/me/active-status",
            method: "PUT",
            body: StatusBody(
                kind: kind,
                audience: audience,
                venueId: venueId,
                note: note,
                ttlMinutes: ttlMinutes
            )
        )
        return page.data
    }

    public func clearStatus() async throws {
        _ = try await request(path: "v1/me/active-status", method: "DELETE", expected: 204)
    }

    private func send<T: Decodable>(
        path: String,
        query: [URLQueryItem] = [],
        method: String = "GET",
        body: (any Encodable)? = nil,
        expected: Int = 200
    ) async throws -> T {
        let data = try await request(
            path: path,
            query: query,
            method: method,
            body: body.map { try? encoder.encode($0) } ?? nil,
            expected: expected
        )
        do { return try decoder.decode(T.self, from: data) }
        catch { throw CheckInAPIError.invalidData }
    }

    private func request(
        path: String,
        query: [URLQueryItem] = [],
        method: String,
        body: Data? = nil,
        expected: Int
    ) async throws -> Data {
        var components = URLComponents(
            url: baseURL.appendingPathComponent(path),
            resolvingAgainstBaseURL: false
        )
        if !query.isEmpty { components?.queryItems = query }
        guard let url = components?.url else { throw CheckInAPIError.invalidData }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("Bearer \(try await token())", forHTTPHeaderField: "Authorization")
        request.setValue("ios", forHTTPHeaderField: "X-Platform")
        request.setValue(clientVersion, forHTTPHeaderField: "X-Client-Version")
        request.setValue(language, forHTTPHeaderField: "Accept-Language")
        if let body {
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        let (data, response) = try await transport.data(for: request)
        guard response.httpStatusCode == expected else {
            let problem = try? decoder.decode(CheckInProblem.self, from: data)
            throw CheckInAPIError.http(status: response.httpStatusCode, detail: problem?.detail)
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
