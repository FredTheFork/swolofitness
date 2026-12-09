import XCTest
@testable import FeatureFeed

final class FeatureFeedTests: XCTestCase {
    func testModuleLoads() {
        XCTAssertFalse(FeatureFeedModule.name.isEmpty)
    }
}
