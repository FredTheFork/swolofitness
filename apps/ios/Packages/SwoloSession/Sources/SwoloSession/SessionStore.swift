import Foundation
import Security
import SwoloPlatform

public protocol SessionStore: Sendable {
    func load() throws -> Data?
    func save(_ data: Data) throws
    func clear() throws
}

public enum KeychainSessionError: Error, Equatable, Sendable {
    case unexpectedStatus(OSStatus)

    public var status: OSStatus {
        switch self {
        case .unexpectedStatus(let status): return status
        }
    }
}

/// Every store in the chain failed. `reasons` is diagnostic text for the
/// message the person sees, so a screenshot names the failing layer.
public struct SessionStorageFailure: Error, Equatable, Sendable {
    public let reasons: [String]

    public init(reasons: [String]) {
        self.reasons = reasons
    }

    public var diagnostic: String {
        reasons.joined(separator: "; ")
    }
}

/// Keychain-backed credential storage. The item is device-only and becomes
/// available after first unlock, so a backup never restores a session elsewhere.
///
/// A Simulator binary with no code signature has no `application-identifier`
/// entitlement, and every Keychain call then fails with
/// `errSecMissingEntitlement (-34018)`. `save` therefore retries the weaker
/// accessibility classes and reports the last status, so
/// `ResilientSessionStore` can fall back instead of blocking sign-in.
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
        let accessibilityLevels: [String] = [
            kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly as String,
            kSecAttrAccessibleWhenUnlockedThisDeviceOnly as String,
            kSecAttrAccessibleWhenUnlocked as String
        ]
        var lastStatus = errSecSuccess
        for accessibility in accessibilityLevels {
            let status = write(data, accessibility: accessibility)
            if status == errSecSuccess { return }
            lastStatus = status
            // A locked or unavailable keychain can succeed with a weaker class.
            // Any other status is final: retrying would not change it.
            guard status == errSecInteractionNotAllowed || status == errSecNotAvailable else {
                break
            }
        }
        throw KeychainSessionError.unexpectedStatus(lastStatus)
    }

    public func clear() throws {
        let status = SecItemDelete(baseQuery as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else {
            throw KeychainSessionError.unexpectedStatus(status)
        }
    }

    private func write(_ data: Data, accessibility: String) -> OSStatus {
        let attributes: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: accessibility
        ]
        let update = SecItemUpdate(baseQuery as CFDictionary, attributes as CFDictionary)
        if update == errSecSuccess { return errSecSuccess }
        if update != errSecItemNotFound { return update }
        var add = baseQuery
        add.merge(attributes) { _, new in new }
        return SecItemAdd(add as CFDictionary, nil)
    }

    private var baseQuery: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
    }
}

/// File-backed credential storage used only when the Keychain cannot be
/// written, for example in an unsigned Simulator build. The file sits in
/// Application Support, is protected until first unlock, is excluded from
/// backups and is deleted when a Keychain write succeeds.
public struct FileSessionStore: SessionStore {
    private let directory: URL

    public init(directory: URL? = nil) {
        self.directory = directory ?? Self.defaultDirectory
    }

    public func load() throws -> Data? {
        guard FileManager.default.fileExists(atPath: fileURL.path) else { return nil }
        return try Data(contentsOf: fileURL)
    }

    public func save(_ data: Data) throws {
        try FileManager.default.createDirectory(
            at: directory,
            withIntermediateDirectories: true
        )
        #if os(iOS)
        try data.write(
            to: fileURL,
            options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]
        )
        #else
        try data.write(to: fileURL, options: [.atomic])
        #endif
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        var target = fileURL
        #if os(iOS)
        try target.setResourceValues(values)
        #else
        // The package tests run on macOS; a temporary volume may not carry the
        // backup attribute. The iOS build always sets it.
        try? target.setResourceValues(values)
        #endif
    }

    public func clear() throws {
        guard FileManager.default.fileExists(atPath: fileURL.path) else { return }
        try FileManager.default.removeItem(at: fileURL)
    }

    private var fileURL: URL {
        directory.appendingPathComponent("session.json", isDirectory: false)
    }

    private static var defaultDirectory: URL {
        let base = FileManager.default.urls(
            for: .applicationSupportDirectory,
            in: .userDomainMask
        ).first ?? FileManager.default.temporaryDirectory
        return base.appendingPathComponent(
            Bundle.main.bundleIdentifier ?? "com.swolo.app",
            isDirectory: true
        )
    }
}

/// Keeps the session in the Keychain and uses the protected file only when the
/// Keychain refuses the write. A later successful read from the Keychain is
/// authoritative, and a recovered Keychain absorbs and clears the file copy.
public struct ResilientSessionStore: SessionStore {
    private let primary: any SessionStore
    private let fallback: any SessionStore

    public init(primary: any SessionStore, fallback: any SessionStore) {
        self.primary = primary
        self.fallback = fallback
    }

    public func load() throws -> Data? {
        if let data = try? primary.load() {
            return data
        }
        guard let data = try fallback.load() else { return nil }
        if (try? primary.save(data)) != nil {
            try? fallback.clear()
        }
        return data
    }

    public func save(_ data: Data) throws {
        do {
            try primary.save(data)
            try? fallback.clear()
        } catch {
            do {
                try fallback.save(data)
            } catch let fallbackError {
                throw SessionStorageFailure(reasons: [
                    Self.reason(for: error),
                    Self.reason(for: fallbackError)
                ])
            }
        }
    }

    public func clear() throws {
        var reasons: [String] = []
        do {
            try primary.clear()
        } catch let primaryError {
            reasons.append(Self.reason(for: primaryError))
        }
        do {
            try fallback.clear()
        } catch let fallbackError {
            reasons.append(Self.reason(for: fallbackError))
        }
        if !reasons.isEmpty {
            throw SessionStorageFailure(reasons: reasons)
        }
    }

    private static func reason(for error: Error) -> String {
        if let keychain = error as? KeychainSessionError {
            return "keychain \(keychain.status)"
        }
        return error.localizedDescription
    }
}
