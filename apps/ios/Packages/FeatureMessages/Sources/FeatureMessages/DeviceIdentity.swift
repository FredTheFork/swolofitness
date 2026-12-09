import Foundation

/// A stable, non-secret installation identifier used in the socket hello.
/// It is stored in UserDefaults because it identifies an installation, not a
/// person, and never replaces the authenticated session.
enum DeviceIdentity {
    private static let key = "swolo.device.installation_id"

    @MainActor
    static func installationId() -> UUID {
        if let raw = UserDefaults.standard.string(forKey: key), let id = UUID(uuidString: raw) {
            return id
        }
        let id = UUID()
        UserDefaults.standard.set(id.uuidString, forKey: key)
        return id
    }
}
