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

private struct RsvpBody: Encodable {
    let state: String
}

private struct CancelBody: Encodable {
    let scope: String
    let reason: String
}

private struct AttendanceBody: Encodable {
    let state: String
    let userId: UUID?
}

private struct VisibilityBody: Encodable {
    let visibleToOthers: Bool
}

private struct RecapBody: Encodable {
    let recap: String
}

private struct AlbumBody: Encodable {
    let title: String
    let description: String?
}

private struct AlbumItemBody: Encodable {
    let mediaId: UUID
    let position: Int?
}

private struct FeedbackBody: Encodable {
    let rating: Int
    let body: String?
}

private struct ReportBody: Encodable {
    let reason: String
    let detail: String?
}

private struct InviteBody: Encodable {
    let inviteeId: UUID
}

private struct MediaUploadRequestBody: Encodable {
    let purpose: String
    let contentType: String
    let byteSize: Int
    let checksumSha256: String
}

private struct MediaUploadTicket: Decodable {
    let mediaId: UUID
    let uploadUrl: String
    let headers: [String: String]?
}

public struct EventsAPI: Sendable {
    private let baseURL: URL
    private let transport: any HTTPTransport
    private let token: @Sendable () async throws -> String
    private let clientVersion: String
    private let language: String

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
    }

    public func taxonomy() async throws -> [EventActivity] {
        struct Response: Decodable { let data: [EventActivity] }
        let response: Response = try await send(
            path: "v1/taxonomy",
            query: [URLQueryItem(name: "locale", value: "en")]
        )
        return response.data
    }

    public func events(
        query text: String = "",
        activityID: UUID? = nil,
        clubID: UUID? = nil,
        crewID: UUID? = nil,
        openInvite: Bool? = nil,
        period: String? = nil,
        from: String? = nil,
        to: String? = nil,
        latitude: Double? = nil,
        longitude: Double? = nil,
        radiusKm: Double? = nil,
        cursor: String? = nil
    ) async throws -> EventPage {
        var query: [URLQueryItem] = []
        if !text.isEmpty { query.append(URLQueryItem(name: "q", value: text)) }
        if let activityID { query.append(URLQueryItem(name: "activity_node_id", value: activityID.uuidString)) }
        if let clubID { query.append(URLQueryItem(name: "club_id", value: clubID.uuidString)) }
        if let crewID { query.append(URLQueryItem(name: "crew_id", value: crewID.uuidString)) }
        if let openInvite { query.append(URLQueryItem(name: "open_invite", value: openInvite ? "true" : "false")) }
        if let period { query.append(URLQueryItem(name: "period", value: period)) }
        if let from, !from.isEmpty { query.append(URLQueryItem(name: "from", value: from)) }
        if let to, !to.isEmpty { query.append(URLQueryItem(name: "to", value: to)) }
        if let latitude { query.append(URLQueryItem(name: "latitude", value: String(latitude))) }
        if let longitude { query.append(URLQueryItem(name: "longitude", value: String(longitude))) }
        if let radiusKm { query.append(URLQueryItem(name: "radius_km", value: String(radiusKm))) }
        if let cursor { query.append(URLQueryItem(name: "cursor", value: cursor)) }
        return try await send(path: "v1/events", query: query)
    }

    public func event(_ id: UUID) async throws -> CommunityEvent {
        try await send(path: "v1/events/\(id.uuidString.lowercased())")
    }

    public func events(ids: [UUID]) async throws -> [CommunityEvent] {
        struct Response: Decodable { let data: [CommunityEvent] }
        let body = try encoder().encode(["ids": ids])
        let response: Response = try await send(
            path: "v1/events/by-ids",
            method: "POST",
            body: body
        )
        return response.data
    }

    public func create(_ input: EventCreateInput) async throws -> CommunityEvent {
        let body = try encoder().encode(input)
        return try await send(path: "v1/events", method: "POST", body: body, accepting: 201)
    }

    public func createSeries(
        event: EventCreateInput,
        rrule: String,
        startsOn: String,
        endsOn: String?,
        timezone: String
    ) async throws -> EventSeriesInfo {
        let body = try encoder().encode(
            EventSeriesCreateBody(
                event: event,
                rrule: rrule,
                startsOn: startsOn,
                endsOn: endsOn,
                timezone: timezone
            )
        )
        return try await send(path: "v1/events/series", method: "POST", body: body, accepting: 201)
    }

    public func update(_ id: UUID, patch: EventPatch) async throws -> CommunityEvent {
        let body = try encoder().encode(patch)
        return try await send(
            path: "v1/events/\(id.uuidString.lowercased())",
            method: "PATCH",
            body: body
        )
    }

    public func cancel(_ id: UUID, scope: String, reason: String) async throws {
        let body = try encoder().encode(CancelBody(scope: scope, reason: reason))
        try await sendNoContent(
            path: "v1/events/\(id.uuidString.lowercased())/cancel",
            method: "POST",
            body: body
        )
    }

    public func rsvp(_ id: UUID, state: String) async throws -> RsvpResult {
        let body = try encoder().encode(RsvpBody(state: state))
        return try await send(
            path: "v1/events/\(id.uuidString.lowercased())/rsvp",
            method: "POST",
            body: body,
            accepting: 201
        )
    }

    public func order(id: String) async throws -> EventOrder {
        try await send(path: "v1/orders/\(id)")
    }

    public func storeProduct(id: String) async throws -> EventStoreProduct {
        try await send(
            path: "v1/products/\(id)",
            query: [URLQueryItem(name: "platform", value: "ios")]
        )
    }

    public func verifyStorePurchase(
        productId: String,
        receipt: String,
        orderId: String? = nil
    ) async throws {
        struct Body: Encodable {
            let provider: String
            let receipt: String
            let productId: String
            let orderId: String?
        }
        try await sendNoContent(
            path: "v1/store/verify",
            method: "POST",
            body: try encoder().encode(
                Body(
                    provider: "apple",
                    receipt: receipt,
                    productId: productId,
                    orderId: orderId
                )
            )
        )
    }

    public func withdraw(_ id: UUID) async throws {
        try await sendNoContent(
            path: "v1/events/\(id.uuidString.lowercased())/rsvp",
            method: "DELETE"
        )
    }

    public func joinWaitlist(_ id: UUID) async throws -> WaitlistResult {
        try await send(
            path: "v1/events/\(id.uuidString.lowercased())/waitlist",
            method: "POST",
            accepting: 201
        )
    }

    public func leaveWaitlist(_ id: UUID) async throws {
        try await sendNoContent(
            path: "v1/events/\(id.uuidString.lowercased())/waitlist",
            method: "DELETE"
        )
    }

    public func acceptJoinRequest(eventID: UUID, userID: UUID) async throws {
        try await sendNoContent(
            path: "v1/events/\(eventID.uuidString.lowercased())/rsvp/\(userID.uuidString.lowercased())/accept",
            method: "POST"
        )
    }

    public func rejectJoinRequest(eventID: UUID, userID: UUID) async throws {
        try await sendNoContent(
            path: "v1/events/\(eventID.uuidString.lowercased())/rsvp/\(userID.uuidString.lowercased())/reject",
            method: "POST"
        )
    }

    public func confirmAttendance(_ id: UUID) async throws -> EventAttendanceRecord {
        try await send(
            path: "v1/events/\(id.uuidString.lowercased())/attendance/confirm",
            method: "POST",
            accepting: 201
        )
    }

    public func recordAttendance(
        eventID: UUID,
        state: String,
        userID: UUID? = nil
    ) async throws -> EventAttendanceRecord {
        let body = try encoder().encode(AttendanceBody(state: state, userId: userID))
        return try await send(
            path: "v1/events/\(eventID.uuidString.lowercased())/attendance",
            method: "POST",
            body: body,
            accepting: 201
        )
    }

    public func attendance(_ id: UUID) async throws -> EventAttendanceLedger {
        try await send(path: "v1/events/\(id.uuidString.lowercased())/attendance")
    }

    public func participants(_ id: UUID) async throws -> EventParticipantPage {
        try await send(path: "v1/events/\(id.uuidString.lowercased())/participants")
    }

    public func requestConnection(_ userID: UUID) async throws {
        let body = try encoder().encode(EventConnectionBody(userId: userID))
        _ = try await sendNoContent(
            path: "v1/connections/requests",
            method: "POST",
            body: body
        )
    }

    public func setVisibility(_ id: UUID, visible: Bool) async throws {
        let body = try encoder().encode(VisibilityBody(visibleToOthers: visible))
        try await sendNoContent(
            path: "v1/events/\(id.uuidString.lowercased())/visibility",
            method: "PATCH",
            body: body
        )
    }

    public func setRecap(_ id: UUID, recap: String) async throws -> CommunityEvent {
        let body = try encoder().encode(RecapBody(recap: recap))
        return try await send(
            path: "v1/events/\(id.uuidString.lowercased())/recap",
            method: "POST",
            body: body,
            accepting: 201
        )
    }

    public func albums(_ id: UUID) async throws -> [EventAlbum] {
        let response: EventAlbumPage = try await send(
            path: "v1/events/\(id.uuidString.lowercased())/albums"
        )
        return response.data
    }

    public func createAlbum(eventID: UUID, title: String, description: String) async throws -> EventAlbum {
        let body = try encoder().encode(
            AlbumBody(title: title, description: description.isEmpty ? nil : description)
        )
        return try await send(
            path: "v1/events/\(eventID.uuidString.lowercased())/albums",
            method: "POST",
            body: body,
            accepting: 201
        )
    }

    public func addAlbumItem(
        eventID: UUID,
        albumID: UUID,
        mediaID: UUID,
        position: Int = 0
    ) async throws {
        let body = try encoder().encode(AlbumItemBody(mediaId: mediaID, position: position))
        try await sendNoContent(
            path: "v1/events/\(eventID.uuidString.lowercased())/albums/\(albumID.uuidString.lowercased())/items",
            method: "POST",
            body: body
        )
    }

    public func uploadEventPhoto(_ data: Data) async throws -> UUID {
        let checksum = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
        let body = try encoder().encode(
            MediaUploadRequestBody(
                purpose: "event",
                contentType: "image/jpeg",
                byteSize: data.count,
                checksumSha256: checksum
            )
        )
        let ticket: MediaUploadTicket = try await send(
            path: "v1/media/uploads",
            method: "POST",
            body: body,
            accepting: 201
        )
        guard let uploadURL = URL(string: ticket.uploadUrl) else {
            throw EventAPIError(status: 0, code: "invalid_upload_url", detail: nil)
        }
        var upload = URLRequest(url: uploadURL)
        upload.httpMethod = "PUT"
        upload.httpBody = data
        upload.setValue("image/jpeg", forHTTPHeaderField: "Content-Type")
        for (name, value) in ticket.headers ?? [:] {
            upload.setValue(value, forHTTPHeaderField: name)
        }
        let (_, response) = try await transport.data(for: upload)
        guard (200..<300).contains(response.httpStatusCode) else {
            throw EventAPIError(status: response.httpStatusCode, code: "upload_failed", detail: nil)
        }
        try await sendNoContent(
            path: "v1/media/\(ticket.mediaId.uuidString.lowercased())/complete",
            method: "POST"
        )
        return ticket.mediaId
    }

    public func submitFeedback(eventID: UUID, rating: Int, body: String) async throws {
        let payload = try encoder().encode(
            FeedbackBody(rating: rating, body: body.isEmpty ? nil : body)
        )
        try await sendNoContent(
            path: "v1/events/\(eventID.uuidString.lowercased())/feedback",
            method: "POST",
            body: payload
        )
    }

    public func feedback(eventID: UUID) async throws -> EventFeedbackSummary {
        try await send(path: "v1/events/\(eventID.uuidString.lowercased())/feedback")
    }

    public func changes(eventID: UUID) async throws -> [EventChange] {
        let response: EventChangePage = try await send(
            path: "v1/events/\(eventID.uuidString.lowercased())/changes"
        )
        return response.data
    }

    public func report(eventID: UUID, reason: String, detail: String) async throws {
        let payload = try encoder().encode(
            ReportBody(reason: reason, detail: detail.isEmpty ? nil : detail)
        )
        try await sendNoContent(
            path: "v1/events/\(eventID.uuidString.lowercased())/report",
            method: "POST",
            body: payload
        )
    }

    public func invite(eventID: UUID, userID: UUID) async throws {
        let body = try encoder().encode(InviteBody(inviteeId: userID))
        try await sendNoContent(
            path: "v1/events/\(eventID.uuidString.lowercased())/invitations",
            method: "POST",
            body: body
        )
    }

    public func respondToInvitation(eventID: UUID, accept: Bool) async throws {
        try await sendNoContent(
            path: "v1/events/\(eventID.uuidString.lowercased())/invitations/\(accept ? "accept" : "decline")",
            method: "POST"
        )
    }

    public func suggestions(_ id: UUID) async throws -> [CommunityEvent] {
        struct Response: Decodable { let data: [CommunityEvent] }
        let response: Response = try await send(
            path: "v1/events/\(id.uuidString.lowercased())/suggestions"
        )
        return response.data
    }

    public func series(_ id: UUID) async throws -> EventSeriesInfo {
        try await send(path: "v1/events/series/\(id.uuidString.lowercased())")
    }

    public func updateSeries(_ id: UUID, patch: EventSeriesPatch) async throws -> EventSeriesInfo {
        let body = try encoder().encode(patch)
        return try await send(
            path: "v1/events/series/\(id.uuidString.lowercased())",
            method: "PATCH",
            body: body
        )
    }

    public func cancelSeries(_ id: UUID, reason: String) async throws {
        let body = try encoder().encode(CancelBody(scope: "series", reason: reason))
        try await sendNoContent(
            path: "v1/events/series/\(id.uuidString.lowercased())/cancel",
            method: "POST",
            body: body
        )
    }

    // MARK: - Transport

    private func encoder() -> JSONEncoder {
        let encoder = JSONEncoder()
        encoder.keyEncodingStrategy = .convertToSnakeCase
        return encoder
    }

    private func decoder() -> JSONDecoder {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return decoder
    }

    private func request(
        path: String,
        method: String,
        query: [URLQueryItem],
        body: Data?
    ) async throws -> URLRequest {
        var components = URLComponents(
            url: baseURL.appending(path: path),
            resolvingAgainstBaseURL: false
        )
        if !query.isEmpty { components?.queryItems = query }
        guard let url = components?.url else {
            throw EventAPIError(status: 0, code: "invalid_url", detail: nil)
        }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.httpBody = body
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if body != nil {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        for (name, value) in RequestHeaders.clientHeaders(
            clientVersion: clientVersion,
            language: language
        ) {
            request.setValue(value, forHTTPHeaderField: name)
        }
        request.setValue("Bearer \(try await token())", forHTTPHeaderField: "Authorization")
        return request
    }

    private func send<T: Decodable>(
        path: String,
        method: String = "GET",
        query: [URLQueryItem] = [],
        body: Data? = nil,
        accepting expected: Int = 200
    ) async throws -> T {
        let urlRequest = try await request(path: path, method: method, query: query, body: body)
        let (data, response) = try await transport.data(for: urlRequest)
        guard response.isSuccess else {
            throw problem(data: data, response: response)
        }
        return try decoder().decode(T.self, from: data)
    }

    @discardableResult
    private func sendNoContent(
        path: String,
        method: String,
        body: Data? = nil
    ) async throws -> Int {
        let urlRequest = try await request(path: path, method: method, query: [], body: body)
        let (data, response) = try await transport.data(for: urlRequest)
        guard response.isSuccess else {
            throw problem(data: data, response: response)
        }
        return response.httpStatusCode
    }

    private func problem(data: Data, response: HTTPURLResponse) -> EventAPIError {
        let problem = try? decoder().decode(APIProblem.self, from: data)
        return EventAPIError(
            status: response.httpStatusCode,
            code: problem?.code,
            detail: problem?.detail
        )
    }
}
