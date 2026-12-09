import Foundation
import SwoloNetworking

public enum SocialProvider: String, Sendable {
    case apple
    case google
}

public struct SessionHTTPError: Error, Sendable, Equatable, LocalizedError {
    public let status: Int
    public let code: String?
    public let detail: String?
    public let issues: [APIProblemIssue]

    public init(
        status: Int,
        code: String?,
        detail: String? = nil,
        issues: [APIProblemIssue] = []
    ) {
        self.status = status
        self.code = code
        self.detail = detail
        self.issues = issues
    }

    /// The API names every refused field. Show those names instead of the
    /// generic `validation_failed` code, so the person can correct the form.
    public var errorDescription: String? {
        if !issues.isEmpty {
            let messages = issues.map { "\($0.field) \($0.message)" }
            return "The request failed: \(messages.joined(separator: "; "))."
        }
        if let detail, !detail.isEmpty, code != "validation_failed" {
            return "The request failed: \(detail)."
        }
        guard let code else { return "The request failed (HTTP \(status))." }
        return "The request failed: \(code.replacingOccurrences(of: "_", with: " "))."
    }
}

public struct CurrentUser: Decodable, Sendable {
    public let userID: UUID
    public let accountStatus: String
    public let emailVerified: Bool
    public let onboardingComplete: Bool

    enum CodingKeys: String, CodingKey {
        case userID = "user_id"
        case accountStatus = "account_status"
        case emailVerified = "email_verified"
        case onboardingComplete = "onboarding_complete"
    }
}

public protocol SessionAPI: Sendable {
    func register(_ request: RegisterRequest) async throws -> AuthTokens
    func login(email: String, password: String, device: DeviceInfo) async throws -> AuthTokens
    func refresh(refreshToken: String, deviceID: UUID) async throws -> AuthTokens
    func logout(accessToken: String) async throws
    func verifyEmail(token: String) async throws -> VerifyEmailResult
    func resendVerification(email: String) async throws
    func forgotPassword(email: String) async throws
    func resetPassword(token: String, newPassword: String) async throws
    func socialSignIn(provider: SocialProvider, request: SocialAuthRequest) async throws -> AuthTokens
    func currentUser(accessToken: String) async throws -> CurrentUser
}

public struct AuthAPIClient: SessionAPI {
    private let baseURL: URL
    private let transport: any HTTPTransport
    private let clientVersion: String
    private let language: String
    private let encoder: JSONEncoder
    private let decoder: JSONDecoder

    public init(
        baseURL: URL,
        transport: any HTTPTransport = URLSessionTransport(),
        clientVersion: String,
        language: String = Locale.current.swoloIdentifier
    ) {
        self.baseURL = baseURL
        self.transport = transport
        self.clientVersion = clientVersion
        self.language = language
        self.encoder = JSONEncoder()
        self.decoder = JSONDecoder()
    }

    public func register(_ request: RegisterRequest) async throws -> AuthTokens {
        // The API answers 201 Created. The shared send accepts every 2xx code,
        // so a create is never mistaken for a failed request.
        try await send(path: "v1/auth/register", method: "POST", body: try encoder.encode(request))
    }

    public func login(email: String, password: String, device: DeviceInfo) async throws -> AuthTokens {
        let body = LoginRequest(email: email, password: password, device: device)
        return try await send(path: "v1/auth/login", method: "POST", body: try encoder.encode(body))
    }

    public func refresh(refreshToken: String, deviceID: UUID) async throws -> AuthTokens {
        let body = ["refresh_token": refreshToken, "device_id": deviceID.uuidString]
        return try await send(
            path: "v1/auth/refresh",
            method: "POST",
            body: try JSONSerialization.data(withJSONObject: body)
        )
    }

    public func logout(accessToken: String) async throws {
        try await sendNoContent(path: "v1/auth/logout", method: "POST", token: accessToken)
    }

    public func verifyEmail(token: String) async throws -> VerifyEmailResult {
        let body = ["token": token]
        return try await send(
            path: "v1/auth/verify-email",
            method: "POST",
            body: try JSONSerialization.data(withJSONObject: body)
        )
    }

    public func resendVerification(email: String) async throws {
        let body = ["email": email]
        try await sendNoContent(
            path: "v1/auth/verify-email/resend",
            method: "POST",
            body: try JSONSerialization.data(withJSONObject: body)
        )
    }

    public func forgotPassword(email: String) async throws {
        let body = ["email": email]
        try await sendNoContent(
            path: "v1/auth/password/forgot",
            method: "POST",
            body: try JSONSerialization.data(withJSONObject: body)
        )
    }

    public func resetPassword(token: String, newPassword: String) async throws {
        let body = ["token": token, "new_password": newPassword]
        try await sendNoContent(
            path: "v1/auth/password/reset",
            method: "POST",
            body: try JSONSerialization.data(withJSONObject: body)
        )
    }

    public func socialSignIn(provider: SocialProvider, request: SocialAuthRequest) async throws -> AuthTokens {
        try await send(
            path: "v1/auth/\(provider.rawValue)",
            method: "POST",
            body: try encoder.encode(request)
        )
    }

    public func currentUser(accessToken: String) async throws -> CurrentUser {
        try await send(path: "v1/me", method: "GET", token: accessToken)
    }

    private func request(
        path: String,
        method: String,
        body: Data? = nil,
        token: String? = nil
    ) -> URLRequest {
        var request = URLRequest(url: baseURL.appending(path: path))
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
        if let token {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        return request
    }

    /// Any 2xx code is success. The API answers 200, 201, 202 and 204 for
    /// different operations, and pinning one code turned a valid create (201)
    /// into "The request failed (HTTP 201)".
    private func send<T: Decodable>(
        path: String,
        method: String,
        body: Data? = nil,
        token: String? = nil
    ) async throws -> T {
        let (data, response) = try await transport.data(
            for: request(path: path, method: method, body: body, token: token)
        )
        guard (200..<300).contains(response.httpStatusCode) else {
            throw problem(from: data, response: response)
        }
        return try decoder.decode(T.self, from: data)
    }

    private func sendNoContent(
        path: String,
        method: String,
        body: Data? = nil,
        token: String? = nil
    ) async throws {
        let (data, response) = try await transport.data(
            for: request(path: path, method: method, body: body, token: token)
        )
        guard (200..<300).contains(response.httpStatusCode) else {
            throw problem(from: data, response: response)
        }
    }

    private func problem(from data: Data, response: HTTPURLResponse) -> SessionHTTPError {
        let problem = try? decoder.decode(APIProblem.self, from: data)
        return SessionHTTPError(
            status: response.httpStatusCode,
            code: problem?.code,
            detail: problem?.detail,
            issues: problem?.errors ?? []
        )
    }
}
