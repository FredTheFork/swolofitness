import Foundation

public enum SessionError: Error, Sendable, Equatable {
    case unauthenticated
    case invalidToken
    case api(SessionHTTPError)
    /// `detail` names the failing storage layer, for example `keychain -34018`.
    case storage(detail: String?)
}

public enum DeepLinkOutcome: Equatable, Sendable {
    case emailVerified
    case passwordReset(token: String)
}

extension SessionError: LocalizedError {
    public var errorDescription: String? {
        switch self {
        case .unauthenticated: return "Your session has ended. Sign in again."
        case .invalidToken: return "The server returned an invalid access token."
        case .api(let error): return error.localizedDescription
        case .storage(let detail):
            let base = "The session could not be saved securely on this device."
            guard let detail, !detail.isEmpty else { return base }
            return "\(base) (\(detail))"
        }
    }
}

/// Owns the only copy of the session in memory and the only path that reads or
/// writes credentials. Features receive short-lived access tokens through
/// `accessToken()` and never persist tokens themselves.
public actor SessionManager {
    private let api: any SessionAPI
    private let store: any SessionStore
    private let now: @Sendable () -> Date
    private let encoder = JSONEncoder()
    private let decoder = JSONDecoder()
    private var credentials: SessionCredentials?
    private var state: SessionState = .launching
    private var refreshTask: Task<SessionCredentials, Error>?
    private var continuations: [UUID: AsyncStream<SessionState>.Continuation] = [:]

    public init(
        api: any SessionAPI,
        store: any SessionStore,
        now: @escaping @Sendable () -> Date = Date.init
    ) {
        self.api = api
        self.store = store
        self.now = now
    }

    public var currentState: SessionState { state }

    public func states() -> AsyncStream<SessionState> {
        let id = UUID()
        let initial = state
        return AsyncStream { continuation in
            continuation.yield(initial)
            Task { await self.addContinuation(id, continuation) }
            continuation.onTermination = { [weak self] _ in
                Task { await self?.removeContinuation(id) }
            }
        }
    }

    private func addContinuation(_ id: UUID, _ continuation: AsyncStream<SessionState>.Continuation) {
        continuations[id] = continuation
        continuation.yield(state)
    }

    private func removeContinuation(_ id: UUID) {
        continuations[id] = nil
    }

    private func setState(_ next: SessionState) {
        state = next
        for continuation in continuations.values {
            continuation.yield(next)
        }
    }

    public func restore() async {
        setState(.launching)
        guard
            let data = try? store.load(),
            let restored = try? decoder.decode(SessionCredentials.self, from: data)
        else {
            credentials = nil
            setState(.unauthenticated)
            return
        }
        credentials = restored
        if restored.accessExpiresAt > now().addingTimeInterval(60) {
            setState(.authenticated(userID: restored.userID))
            return
        }
        do {
            _ = try await refreshCredentials()
        } catch {
            clearLocalSession()
        }
    }

    public func login(email: String, password: String, device: DeviceInfo) async throws {
        do {
            let tokens = try await api.login(email: email, password: password, device: device)
            try complete(tokens)
        } catch let error as SessionHTTPError {
            throw SessionError.api(error)
        }
    }

    public func register(_ request: RegisterRequest) async throws {
        do {
            let tokens = try await api.register(request)
            try complete(tokens)
        } catch let error as SessionHTTPError {
            throw SessionError.api(error)
        }
    }

    public func socialSignIn(
        provider: SocialProvider,
        request: SocialAuthRequest
    ) async throws {
        do {
            let tokens = try await api.socialSignIn(provider: provider, request: request)
            try complete(tokens)
        } catch let error as SessionHTTPError {
            throw SessionError.api(error)
        }
    }

    public func verifyEmail(token: String) async throws -> VerifyEmailResult {
        do {
            let result = try await api.verifyEmail(token: token)
            if var current = credentials, result.verified {
                current.emailVerified = true
                try persist(current)
                credentials = current
            }
            return result
        } catch let error as SessionHTTPError {
            throw SessionError.api(error)
        }
    }

    public func resendVerification(email: String) async throws {
        do {
            try await api.resendVerification(email: email)
        } catch let error as SessionHTTPError {
            throw SessionError.api(error)
        }
    }

    public func forgotPassword(email: String) async throws {
        do {
            try await api.forgotPassword(email: email)
        } catch let error as SessionHTTPError {
            throw SessionError.api(error)
        }
    }

    public func resetPassword(token: String, newPassword: String) async throws {
        do {
            try await api.resetPassword(token: token, newPassword: newPassword)
        } catch let error as SessionHTTPError {
            throw SessionError.api(error)
        }
    }

    /// Verifies or routes a deep link without requiring the app to have been
    /// running when the callback arrived.
    public func handleDeepLink(_ url: URL) async throws -> DeepLinkOutcome? {
        guard let link = SessionDeepLink.parse(url) else { return nil }
        switch link {
        case .verifyEmail(let token):
            _ = try await verifyEmail(token: token)
            return .emailVerified
        case .resetPassword(let token):
            return .passwordReset(token: token)
        }
    }

    public func accessToken() async throws -> String {
        guard let current = credentials else { throw SessionError.unauthenticated }
        if current.accessExpiresAt > now().addingTimeInterval(60) {
            return current.accessToken
        }
        return try await refreshCredentials().accessToken
    }

    public func logout() async {
        if let token = credentials?.accessToken {
            try? await api.logout(accessToken: token)
        }
        clearLocalSession()
    }

    private func complete(_ tokens: AuthTokens) throws {
        guard let userID = JWTSubject.userID(from: tokens.accessToken) else {
            throw SessionError.invalidToken
        }
        let next = SessionCredentials(
            userID: userID,
            accessToken: tokens.accessToken,
            refreshToken: tokens.refreshToken,
            sessionID: tokens.sessionID,
            deviceID: tokens.deviceID,
            emailVerified: tokens.emailVerified,
            accessExpiresAt: now().addingTimeInterval(TimeInterval(tokens.expiresIn))
        )
        try persist(next)
        credentials = next
        setState(.authenticated(userID: userID))
    }

    @discardableResult
    private func refreshCredentials() async throws -> SessionCredentials {
        guard let current = credentials else { throw SessionError.unauthenticated }
        if let refreshTask {
            return try await refreshTask.value
        }
        let api = self.api
        let now = self.now
        let task = Task {
            do {
                let tokens = try await api.refresh(
                    refreshToken: current.refreshToken,
                    deviceID: current.deviceID
                )
                guard let userID = JWTSubject.userID(from: tokens.accessToken) else {
                    throw SessionError.invalidToken
                }
                return SessionCredentials(
                    userID: userID,
                    accessToken: tokens.accessToken,
                    refreshToken: tokens.refreshToken,
                    sessionID: tokens.sessionID,
                    deviceID: tokens.deviceID,
                    emailVerified: tokens.emailVerified,
                    accessExpiresAt: now().addingTimeInterval(TimeInterval(tokens.expiresIn))
                )
            } catch let error as SessionHTTPError {
                throw SessionError.api(error)
            }
        }
        refreshTask = task
        do {
            let refreshed = try await task.value
            refreshTask = nil
            try persist(refreshed)
            credentials = refreshed
            setState(.authenticated(userID: refreshed.userID))
            return refreshed
        } catch {
            refreshTask = nil
            if let sessionError = error as? SessionError {
                switch sessionError {
                case .api(let httpError) where httpError.status == 401 || httpError.status == 403:
                    clearLocalSession()
                case .invalidToken:
                    clearLocalSession()
                default:
                    break
                }
            }
            throw error
        }
    }

    private func persist(_ next: SessionCredentials) throws {
        do {
            try store.save(encoder.encode(next))
        } catch {
            throw storageError(for: error)
        }
    }

    private func storageError(for error: Error) -> SessionError {
        if let keychain = error as? KeychainSessionError {
            return .storage(detail: "keychain \(keychain.status)")
        }
        if let failure = error as? SessionStorageFailure {
            return .storage(detail: failure.diagnostic)
        }
        return .storage(detail: nil)
    }

    private func clearLocalSession() {
        credentials = nil
        try? store.clear()
        setState(.unauthenticated)
    }
}

enum JWTSubject {
    static func userID(from token: String) -> UUID? {
        let parts = token.split(separator: ".")
        guard parts.count == 3 else { return nil }
        var payload = String(parts[1])
            .replacingOccurrences(of: "-", with: "+")
            .replacingOccurrences(of: "_", with: "/")
        while payload.count % 4 != 0 {
            payload.append("=")
        }
        guard
            let data = Data(base64Encoded: payload),
            let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
            let subject = object["sub"] as? String
        else {
            return nil
        }
        return UUID(uuidString: subject)
    }
}
