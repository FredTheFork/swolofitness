import Foundation
import XCTest
@testable import SwoloSession

private final class ProbeStore: SessionStore, @unchecked Sendable {
    private let lock = NSLock()
    private var data: Data?
    private let failSave: Bool
    private let failLoad: Bool
    private let failure: Error

    init(
        data: Data? = nil,
        failSave: Bool = false,
        failLoad: Bool = false,
        failure: Error = KeychainSessionError.unexpectedStatus(-34018)
    ) {
        self.data = data
        self.failSave = failSave
        self.failLoad = failLoad
        self.failure = failure
    }

    func load() throws -> Data? {
        if failLoad { throw failure }
        lock.lock()
        defer { lock.unlock() }
        return data
    }

    func save(_ value: Data) throws {
        if failSave { throw failure }
        lock.lock()
        defer { lock.unlock() }
        data = value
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

final class SessionStoreTests: XCTestCase {
    func testKeychainFailureFallsBackToTheFileStore() throws {
        let keychain = ProbeStore(failSave: true)
        let files = ProbeStore()
        let store = ResilientSessionStore(primary: keychain, fallback: files)
        let data = Data("session".utf8)

        try store.save(data)

        XCTAssertEqual(files.stored, data)
        XCTAssertNil(keychain.stored)
        XCTAssertEqual(try store.load(), data)
    }

    func testAWorkingKeychainClearsTheFileCopy() throws {
        let keychain = ProbeStore()
        let files = ProbeStore()
        let store = ResilientSessionStore(primary: keychain, fallback: files)
        let data = Data("session".utf8)

        try files.save(Data("stale".utf8))
        try store.save(data)

        XCTAssertEqual(keychain.stored, data)
        XCTAssertNil(files.stored)
    }

    func testLoadMovesAStoredFileSessionIntoTheKeychain() throws {
        let data = Data("session".utf8)
        let keychain = ProbeStore()
        let files = ProbeStore(data: data)
        let store = ResilientSessionStore(primary: keychain, fallback: files)

        XCTAssertEqual(try store.load(), data)
        XCTAssertEqual(keychain.stored, data)
        XCTAssertNil(files.stored)
    }

    func testLoadFallsBackWhenTheKeychainReadFails() throws {
        let data = Data("session".utf8)
        let keychain = ProbeStore(failSave: true, failLoad: true)
        let files = ProbeStore(data: data)
        let store = ResilientSessionStore(primary: keychain, fallback: files)

        XCTAssertEqual(try store.load(), data)
    }

    func testClearEmptiesBothLayers() throws {
        let data = Data("session".utf8)
        let keychain = ProbeStore(data: data)
        let files = ProbeStore(data: data)
        let store = ResilientSessionStore(primary: keychain, fallback: files)

        try store.clear()

        XCTAssertNil(keychain.stored)
        XCTAssertNil(files.stored)
        XCTAssertNil(try store.load())
    }

    func testAFailedSaveNamesTheKeychainStatus() {
        let store = ResilientSessionStore(
            primary: ProbeStore(failSave: true),
            fallback: ProbeStore(failSave: true)
        )

        XCTAssertThrowsError(try store.save(Data("session".utf8))) { error in
            guard let failure = error as? SessionStorageFailure else {
                return XCTFail("Expected SessionStorageFailure, got \(error)")
            }
            XCTAssertEqual(failure.reasons.first, "keychain -34018")
            XCTAssertEqual(failure.reasons.count, 2)
        }
    }

    func testFileStoreRoundTripsAndClears() throws {
        let directory = FileManager.default.temporaryDirectory
            .appendingPathComponent("swolo-session-\(UUID().uuidString)", isDirectory: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let store = FileSessionStore(directory: directory)
        let data = Data("session".utf8)

        try store.save(data)
        XCTAssertEqual(try store.load(), data)
        XCTAssertEqual(
            try FileManager.default.contentsOfDirectory(atPath: directory.path).count,
            1
        )

        try store.clear()
        XCTAssertNil(try store.load())
    }
}
