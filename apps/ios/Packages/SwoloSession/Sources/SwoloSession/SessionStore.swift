import Foundation
import Security
import SwoloPlatform

public protocol SessionStore: Sendable {
    func load() throws -> Data?
    func save(_ data: Data) throws
    func clear() throws
}

public enum KeychainSessionError: Error, Equatable {
    case unexpectedStatus(OSStatus)
}

/// Keychain-backed credential storage. The item is device-only and becomes
/// available after first unlock, so a backup never restores a session elsewhere.
public struct KeychainSessionStore: SessionStore {
    private let service: String
    private let account: String

    public init(
        service: String = (Bundle.main.bundleIdentifier ?? "com.swolo.app")
            + PlatformServices.keychainServiceSuffix,
        account: String = "session"
    ) {
        self.service = service
        self.account = account
    }

    public func load() throws -> Data? {
        var query = baseQuery
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess else { throw KeychainSessionError.unexpectedStatus(status) }
        return result as? Data
    }

    public func save(_ data: Data) throws {
        try clear()
        var query = baseQuery
        query[kSecValueData as String] = data
        query[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        let status = SecItemAdd(query as CFDictionary, nil)
        guard status == errSecSuccess else { throw KeychainSessionError.unexpectedStatus(status) }
    }

    public func clear() throws {
        let status = SecItemDelete(baseQuery as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else {
            throw KeychainSessionError.unexpectedStatus(status)
        }
    }

    private var baseQuery: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
    }
}
