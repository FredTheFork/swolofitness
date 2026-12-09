import XCTest
@testable import SwoloPersistence

final class SwoloPersistenceTests: XCTestCase {
    func testDatabaseNamesAreDistinct() {
        XCTAssertNotEqual(
            SwoloPersistence.cacheDatabaseName,
            SwoloPersistence.stateDatabaseName
        )
    }
}
