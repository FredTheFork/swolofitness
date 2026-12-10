import Foundation
import XCTest
@testable import SwoloSession

private final class MemoryStore: SessionStore, @unchecked Sendable {
    private let lock = NSLock()
    private var data: Data?

    func load() throws -> Data? {
        lock.lock()
        defer { lock.unlock() }
        return data
    }

    func save(_ data: Data) throws {
        lock.lock()
        defer { lock.unlock() }
        self.data = data
    }

    func clear() throws {
        lock.lock()
        defer { lock.unlock() }
        data = nil
    }

    var stored: Data? {
        lock.lock()
        defer { lock.unlock() }
        return data
    }
}

/// A store that always refuses the write, like an unsigned Simulator build
/// whose Keychain answers `errSecMissingEntitlement`.
private final class RejectingStore: SessionStore, @unchecked Sendable {
    func load() throws -> Data? { nil }
    func save(_ data: Data) throws { throw KeychainSessionError.unexpectedStatus(-34018) }
    func clear() throws {}
}

private final class FakeAPI: SessionAPI, @unchecked Sendable {
    private let lock = NSLock()
    private(set) var refreshCalls = 0
    private(set) var logoutCalls = 0
    private(set) var verifyCalls = 0
    var failRefresh = false
    var failLogout = false

    let userID = UUID(uuidString: "11111111-1111-7111-8111-111111111111")!

    /// `NSLock.lock()` is unavailable from an async context, so every test
    /// mutation goes through this synchronous helper.
    private func withState<T>(_ body: () -> T) -> T {
        lock.lock()
        defer { lock.unlock() }
        return body()
    }

    private func tokens(refresh: String = "refresh-1") -> AuthTokens {
        AuthTokens(
            accessToken: Self.jwt(userID: userID),
            refreshToken: refresh,
            tokenType: "Bearer",
            expiresIn: 900,
            sessionID: UUID(uuidString: "22222222-2222-7222-8222-222222222222")!,
            deviceID: UUID(uuidString: "33333333-3333-7333-8333-333333333333")!,
            emailVerified: false
        )
    }

    func register(_ request: RegisterRequest) async throws -> AuthTokens { tokens() }

    func login(email: String, password: String, device: DeviceInfo) async throws -> AuthTokens {
        tokens()
    }

    func refresh(refreshToken: String, deviceID: UUID) async throws -> AuthTokens {
        let (count, fail) = withState { () -> (Int, Bool) in
            refreshCalls += 1
            return (refreshCalls, failRefresh)
        }
        if fail { throw SessionHTTPError(status: 401, code: "invalid_credentials") }
        return tokens(refresh: "refresh-\(count + 1)")
    }

    func logout(accessToken: String) async throws {
        let fail = withState { () -> Bool in
            logoutCalls += 1
            return failLogout
        }
        if fail { throw SessionHTTPError(status: 500, code: "internal_error") }
    }

    func verifyEmail(token: String) async throws -> VerifyEmailResult {
        withState { verifyCalls += 1 }
        return VerifyEmailResult(verified: true, emailChanged: false)
    }

    func resendVerification(email: String) async throws {}
    func forgotPassword(email: String) async throws {}

    func resetPassword(token: String, newPassword: String) async throws {}

    func socialSignIn(provider: SocialProvider, request: SocialAuthRequest) async throws -> AuthTokens {
        tokens()
    }

    func currentUser(accessToken: String) async throws -> CurrentUser {
        throw SessionHTTPError(status: 401, code: "unauthorized")
    }

    static func jwt(userID: UUID) -> String {
        let header = Data(#"{"alg":"HS256"}"#.utf8).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
        let payload = Data(#"{"sub":"\#(userID.uuidString)"}"#.utf8).base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
        return "\(header).\(payload).signature"
    }
}

final class SessionManagerTests: XCTestCase {
    private let device = DeviceInfo(
        installationID: "installation-1",
        appVersion: "0.1.0",
        locale: "en-GB",
        timezone: "Europe/London"
    )

    func testLoginPersistsCredentialsAndPublishesState() async throws {
        let api = FakeAPI()
        let store = MemoryStore()
        let manager = SessionManager(api: api, store: store)

        try await manager.login(
            email: "member@example.com",
            password: "CorrectHorseBattery1",
            device: device
        )

        let state = await manager.currentState
        XCTAssertEqual(state, .authenticated(userID: api.userID))
        XCTAssertNotNil(store.stored)
    }

    func testRestoreRefreshesAnExpiredAccessToken() async throws {
        let api = FakeAPI()
        let store = MemoryStore()
        let first = SessionManager(api: api, store: store)
        try await first.login(
            email: "member@example.com",
            password: "CorrectHorseBattery1",
            device: device
        )

        let later = Date(timeIntervalSince1970: 2_000_000_000)
        let restored = SessionManager(api: api, store: store, now: { later })
        await restored.restore()

        XCTAssertEqual(api.refreshCalls, 1)
        let state = await restored.currentState
        XCTAssertEqual(state, .authenticated(userID: api.userID))
    }

    func testFailedRefreshClearsTheSession() async throws {
        let api = FakeAPI()
        api.failRefresh = true
        let store = MemoryStore()
        let first = SessionManager(api: api, store: store)
        try await first.login(
            email: "member@example.com",
            password: "CorrectHorseBattery1",
            device: device
        )

        let later = Date(timeIntervalSince1970: 2_000_000_000)
        let restored = SessionManager(api: api, store: store, now: { later })
        await restored.restore()

        let state = await restored.currentState
        XCTAssertEqual(state, .unauthenticated)
        XCTAssertNil(store.stored)
    }

    func testLogoutClearsLocallyWhenServerFails() async throws {
        let api = FakeAPI()
        api.failLogout = true
        let store = MemoryStore()
        let manager = SessionManager(api: api, store: store)
        try await manager.login(
            email: "member@example.com",
            password: "CorrectHorseBattery1",
            device: device
        )
        await manager.logout()

        XCTAssertEqual(api.logoutCalls, 1)
        let state = await manager.currentState
        XCTAssertEqual(state, .unauthenticated)
        XCTAssertNil(store.stored)
    }

    func testVerificationUpdatesStoredEmailFlag() async throws {
        let api = FakeAPI()
        let store = MemoryStore()
        let manager = SessionManager(api: api, store: store)
        try await manager.login(
            email: "member@example.com",
            password: "CorrectHorseBattery1",
            device: device
        )

        let result = try await manager.verifyEmail(token: "token")

        XCTAssertTrue(result.verified)
        XCTAssertEqual(api.verifyCalls, 1)
        XCTAssertNotNil(store.stored)
        let object = try JSONSerialization.jsonObject(with: store.stored!) as? [String: Any]
        XCTAssertEqual(object?["emailVerified"] as? Bool, true)
    }

    func testAStorageFailureIsReportedWithTheKeychainStatus() async {
        let manager = SessionManager(api: FakeAPI(), store: RejectingStore())

        do {
            try await manager.login(
                email: "member@example.com",
                password: "CorrectHorseBattery1",
                device: device
            )
            XCTFail("Expected a storage error")
        } catch {
            XCTAssertEqual(
                error as? SessionError,
                SessionError.storage(detail: "keychain -34018")
            )
            XCTAssertTrue(
                error.localizedDescription.contains("keychain -34018"),
                error.localizedDescription
            )
        }
        let state = await manager.currentState
        XCTAssertEqual(state, .launching)
    }

    func testDeepLinksParseVerificationAndReset() {
        XCTAssertEqual(
            SessionDeepLink.parse(URL(string: "swolo://auth/verify-email?token=abc")!),
            .verifyEmail(token: "abc")
        )
        XCTAssertEqual(
            SessionDeepLink.parse(URL(string: "swolo://auth/reset-password?token=xyz")!),
            .resetPassword(token: "xyz")
        )
        XCTAssertEqual(
            SessionDeepLink.parse(URL(string: "https://swolo.app/auth/verify-email?token=universal")!),
            .verifyEmail(token: "universal")
        )
        XCTAssertNil(SessionDeepLink.parse(URL(string: "https://example.com/auth/verify-email?token=nope")!))
    }
}
