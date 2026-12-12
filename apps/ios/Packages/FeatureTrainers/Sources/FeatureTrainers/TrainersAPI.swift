import CryptoKit
import Foundation
import SwoloNetworking
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

private struct TrainerAPIProblem: Decodable {
    let code: String?
    let detail: String?
}

private struct MediaTicketRequest: Encodable {
    let purpose: String
    let contentType: String
    let byteSize: Int
    let checksumSha256: String
}

private struct MediaTicket: Decodable {
    let mediaId: String
    let uploadUrl: String
    let headers: [String: String]
}

private struct QualificationInput: Encodable {
    let title: String
    let issuer: String
    let issuedAt: String?
    let expiresAt: String?
    let evidenceMediaId: String
}

public struct TrainersAPIError: LocalizedError, Sendable {
    public let status: Int
    public let code: String?
    public let detail: String?

    public var errorDescription: String? {
        detail ?? code?.replacingOccurrences(of: "_", with: " ") ?? "Request failed (\(status))"
    }
}

private struct TrainerBookingInput: Encodable {
    let serviceId: String
    let sessionId: String?
    let startsAt: String?
}

private struct TrainerReasonInput: Encodable {
    let reason: String
}

private struct TrainerAttendanceInput: Encodable {
    let status: String
}

private struct TrainerRescheduleInput: Encodable {
    let startsAt: String
    let endsAt: String
}

private struct TrainerReviewInput: Encodable {
    let rating: Int
    let body: String?
}

private struct TrainerSubscriptionCancelInput: Encodable {
    let immediate: Bool
}

public struct TrainerOrder: Decodable, Sendable {
    public let id: String
    public let productId: String
    public let state: String
    public let purchaseRail: String
    public let amount: TrainerMoney
}

public struct TrainerStoreProduct: Decodable, Sendable {
    public let id: String
    public let name: String
    public let price: TrainerMoney
    public let purchaseRail: String
    public let storeProductId: String?
}

public struct TrainersAPI: Sendable {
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

    public func taxonomy() async throws -> [TrainerActivity] {
        struct Response: Decodable { let data: [TrainerActivity] }
        let response: Response = try await send(path: "v1/taxonomy")
        return response.data.filter { $0.nodeType != "category" }
    }

    public func search(
        query text: String = "",
        activityID: String? = nil,
        serviceKind: String? = nil,
        maxPriceMinor: Int? = nil,
        beginnerFriendly: Bool = false,
        cursor: String? = nil
    ) async throws -> TrainerPage {
        var query: [URLQueryItem] = [URLQueryItem(name: "limit", value: "20")]
        if !text.isEmpty { query.append(URLQueryItem(name: "q", value: text)) }
        if let activityID { query.append(URLQueryItem(name: "activity_node_id", value: activityID)) }
        if let serviceKind { query.append(URLQueryItem(name: "service_kind", value: serviceKind)) }
        if let maxPriceMinor { query.append(URLQueryItem(name: "max_price_minor", value: String(maxPriceMinor))) }
        if beginnerFriendly { query.append(URLQueryItem(name: "beginner_friendly", value: "true")) }
        if let cursor { query.append(URLQueryItem(name: "cursor", value: cursor)) }
        return try await send(path: "v1/trainers", query: query)
    }

    public func profile(handle: String) async throws -> TrainerProfile {
        try await send(path: "v1/trainers/\(encode(handle))")
    }

    public func availability(handle: String, serviceID: String) async throws -> TrainerSlotsPage {
        try await send(
            path: "v1/trainers/\(encode(handle))/availability",
            query: [
                URLQueryItem(name: "service_id", value: serviceID),
                URLQueryItem(name: "days", value: "14")
            ]
        )
    }

    public func reviews(handle: String) async throws -> TrainerReviewsPage {
        try await send(path: "v1/trainers/\(encode(handle))/reviews")
    }

    public func mine() async throws -> TrainerProfile? {
        do {
            return try await send(path: "v1/professional/me")
        } catch let error as TrainersAPIError where error.status == 404 {
            return nil
        }
    }

    public func apply(_ input: TrainerApplicationInput) async throws -> TrainerProfile {
        try await send(
            path: "v1/professional/apply",
            method: "POST",
            body: try encoder().encode(input),
            accepting: 202
        )
    }

    public func myServices() async throws -> [TrainerService] {
        struct Response: Decodable { let data: [TrainerService] }
        do {
            let response: Response = try await send(path: "v1/professional/services")
            return response.data
        } catch let error as TrainersAPIError where error.status == 404 {
            return []
        }
    }

    public func createService(_ input: TrainerServiceInput) async throws -> TrainerService {
        try await send(
            path: "v1/professional/services",
            method: "POST",
            body: try encoder().encode(input),
            accepting: 201
        )
    }

    public func deleteService(_ id: String) async throws {
        try await sendNoContent(path: "v1/professional/services/\(id)", method: "DELETE")
    }

    public func sessions(trainerID: String) async throws -> [TrainerSession] {
        struct Response: Decodable { let data: [TrainerSession] }
        let response: Response = try await send(
            path: "v1/professional/sessions",
            query: [
                URLQueryItem(name: "trainer_id", value: trainerID),
                URLQueryItem(name: "limit", value: "50")
            ]
        )
        return response.data
    }

    public func createSession(_ input: TrainerSessionInput) async throws -> TrainerSession {
        try await send(
            path: "v1/professional/sessions",
            method: "POST",
            body: try encoder().encode(input),
            accepting: 201
        )
    }

    public func cancelSession(_ id: String, reason: String) async throws {
        try await sendNoContent(
            path: "v1/professional/sessions/\(id)/cancel",
            method: "POST",
            body: try encoder().encode(TrainerReasonInput(reason: reason))
        )
    }

    public func bookings(role: String) async throws -> TrainerBookingPage {
        try await send(
            path: "v1/professional/me/bookings",
            query: [
                URLQueryItem(name: "role", value: role),
                URLQueryItem(name: "scope", value: "all"),
                URLQueryItem(name: "limit", value: "50")
            ]
        )
    }

    public func createBooking(serviceID: String, sessionID: String? = nil, startsAt: String? = nil) async throws -> TrainerBooking {
        try await send(
            path: "v1/bookings",
            method: "POST",
            body: try encoder().encode(
                TrainerBookingInput(serviceId: serviceID, sessionId: sessionID, startsAt: startsAt)
            ),
            accepting: 201
        )
    }

    public func acceptBooking(_ id: String) async throws -> TrainerBooking {
        try await send(path: "v1/bookings/\(id)/accept", method: "POST")
    }

    public func attendance(_ id: String, status: String) async throws {
        try await sendNoContent(
            path: "v1/bookings/\(id)/attendance",
            method: "POST",
            body: try encoder().encode(TrainerAttendanceInput(status: status))
        )
    }

    public func rescheduleBooking(_ id: String, startsAt: String, endsAt: String) async throws -> TrainerBooking {
        try await send(
            path: "v1/bookings/\(id)/reschedule",
            method: "POST",
            body: try encoder().encode(TrainerRescheduleInput(startsAt: startsAt, endsAt: endsAt))
        )
    }

    public func declineBooking(_ id: String, reason: String) async throws {
        try await sendNoContent(
            path: "v1/bookings/\(id)/decline",
            method: "POST",
            body: try encoder().encode(TrainerReasonInput(reason: reason))
        )
    }

    public func cancelBooking(_ id: String, reason: String) async throws {
        try await sendNoContent(
            path: "v1/bookings/\(id)/cancel",
            method: "POST",
            body: try encoder().encode(TrainerReasonInput(reason: reason))
        )
    }

    public func reviewBooking(_ id: String, rating: Int, body: String?) async throws {
        try await sendNoContent(
            path: "v1/bookings/\(id)/review",
            method: "POST",
            body: try encoder().encode(TrainerReviewInput(rating: rating, body: body))
        )
    }

    public func replaceAvailability(_ input: TrainerAvailabilityInput) async throws {
        try await sendNoContent(
            path: "v1/professional/availability",
            method: "PUT",
            body: try encoder().encode(input)
        )
    }

    public func subscription() async throws -> TrainerSubscriptionState {
        try await send(path: "v1/subscriptions/me")
    }

    public func cancelSubscription(immediate: Bool = false) async throws {
        try await sendNoContent(
            path: "v1/subscriptions/me/cancel",
            method: "POST",
            body: try encoder().encode(TrainerSubscriptionCancelInput(immediate: immediate))
        )
    }

    public func payouts() async throws -> [TrainerPayout] {
        let response: TrainerPayoutPage = try await send(
            path: "v1/payouts",
            query: [URLQueryItem(name: "limit", value: "50")]
        )
        return response.data
    }

    // MARK: - Transport

    private func encode(_ value: String) -> String {
        value.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? value
    }

    /// Uploads evidence and submits a qualification for staff review. The app
    /// never marks a qualification verified; only a staff decision does that.
    public func submitQualification(
        title: String,
        issuer: String,
        issuedAt: String?,
        expiresAt: String?,
        evidence: Data,
        contentType: String
    ) async throws {
        let digest = SHA256.hash(data: evidence)
            .map { String(format: "%02x", $0) }
            .joined()
        let ticket: MediaTicket = try await send(
            path: "v1/media/uploads",
            method: "POST",
            body: try encoder().encode(
                MediaTicketRequest(
                    purpose: "verification",
                    contentType: contentType,
                    byteSize: evidence.count,
                    checksumSha256: digest
                )
            )
        )
        guard let uploadURL = URL(string: ticket.uploadUrl) else {
            throw TrainersAPIError(status: 0, code: "invalid_upload_url", detail: nil)
        }
        var upload = URLRequest(url: uploadURL)
        upload.httpMethod = "PUT"
        upload.httpBody = evidence
        for (name, value) in ticket.headers {
            upload.setValue(value, forHTTPHeaderField: name)
        }
        if upload.value(forHTTPHeaderField: "Content-Type") == nil {
            upload.setValue(contentType, forHTTPHeaderField: "Content-Type")
        }
        let (_, uploadResponse) = try await transport.data(for: upload)
        guard uploadResponse.isSuccess else {
            throw TrainersAPIError(
                status: uploadResponse.httpStatusCode,
                code: "upload_failed",
                detail: nil
            )
        }
        try await sendNoContent(path: "v1/media/\(ticket.mediaId)/complete", method: "POST")
        try await sendNoContent(
            path: "v1/professional/qualifications",
            method: "POST",
            body: try encoder().encode(
                QualificationInput(
                    title: title,
                    issuer: issuer,
                    issuedAt: issuedAt,
                    expiresAt: expiresAt,
                    evidenceMediaId: ticket.mediaId
                )
            )
        )
    }

    /// The order created with a paid booking. Its product id is the catalogue
    /// id the store-verification endpoint expects; the App Store id is separate.
    public func order(id: String) async throws -> TrainerOrder {
        try await send(path: "v1/orders/\(id)")
    }

    public func storeProduct(id: String) async throws -> TrainerStoreProduct {
        try await send(
            path: "v1/products/\(id)",
            query: [URLQueryItem(name: "platform", value: "ios")]
        )
    }

    /// Sends Apple's signed transaction to the API. Only the server decides
    /// that the booking or entitlement is paid.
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
            throw TrainersAPIError(status: 0, code: "invalid_url", detail: nil)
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

    private func sendNoContent(
        path: String,
        method: String,
        body: Data? = nil
    ) async throws {
        let urlRequest = try await request(path: path, method: method, query: [], body: body)
        let (data, response) = try await transport.data(for: urlRequest)
        guard response.isSuccess else {
            throw problem(data: data, response: response)
        }
    }

    private func problem(data: Data, response: HTTPURLResponse) -> TrainersAPIError {
        let problem = try? decoder().decode(TrainerAPIProblem.self, from: data)
        return TrainersAPIError(
            status: response.httpStatusCode,
            code: problem?.code,
            detail: problem?.detail
        )
    }
}
