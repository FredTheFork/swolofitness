import XCTest
@testable import FeatureAuth

final class FeatureAuthTests: XCTestCase {
    func testModuleLoads() {
        XCTAssertFalse(FeatureAuthModule.name.isEmpty)
    }
}
