import Foundation

/// Port for Keychain-backed secrets. The concrete store is added in Phase 4 and
/// is not available to features that should use `SwoloSession`.
public protocol KeychainStoring: Sendable {
    func data(for account: String) throws -> Data?
    func set(_ data: Data, for account: String) throws
    func remove(account: String) throws
}
