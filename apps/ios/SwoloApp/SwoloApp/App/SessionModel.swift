import Combine
import Foundation
import SwoloNetworking
import SwoloSession

/// Bridges the actor-based session layer into SwiftUI and owns the only app
/// composition of the API client and Keychain store.
@MainActor
final class SessionModel: ObservableObject {
    @Published private(set) var state: SessionState = .launching
    @Published private(set) var errorMessage: String?
    @Published var pendingResetToken: String?

    let manager: SessionManager
    let account: AccountAPIClient
    let device: DeviceInfo

    private var observation: Task<Void, Never>?

    init(configuration: AppConfiguration) {
        let defaults = UserDefaults.standard
        let installationID: String
        if let existing = defaults.string(forKey: "swolo.installation.id") {
            installationID = existing
        } else {
            let created = UUID().uuidString
            defaults.set(created, forKey: "swolo.installation.id")
            installationID = created
        }
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String
            ?? "0.1.0"
        let device = DeviceInfo(
            installationID: installationID,
            appVersion: version,
            locale: Locale.current.swoloIdentifier,
            timezone: TimeZone.current.identifier
        )
        let manager = SessionManager(
            api: AuthAPIClient(
                baseURL: configuration.apiBaseURL,
                clientVersion: version
            ),
            store: ResilientSessionStore(
                primary: KeychainSessionStore(),
                fallback: FileSessionStore()
            )
        )
        self.device = device
        self.manager = manager
        self.account = AccountAPIClient(
            baseURL: configuration.apiBaseURL,
            clientVersion: version,
            token: { try await manager.accessToken() }
        )
        observation = Task { [weak self] in
            guard let self else { return }
            for await next in await self.manager.states() {
                self.state = next
            }
        }
        Task { await manager.restore() }
    }

    func handle(_ url: URL) {
        Task {
            do {
                let outcome = try await manager.handleDeepLink(url)
                if case .passwordReset(let token) = outcome {
                    pendingResetToken = token
                }
                errorMessage = nil
            } catch {
                errorMessage = error.localizedDescription
            }
        }
    }

    func signOut() async {
        await manager.logout()
        pendingResetToken = nil
    }

}
