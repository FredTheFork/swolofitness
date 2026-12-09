import XCTest
@testable import FeatureSafety

final class FeatureSafetyTests: XCTestCase {
    func testModuleLoads() {
        XCTAssertFalse(FeatureSafetyModule.name.isEmpty)
    }
}
