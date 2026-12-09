import XCTest
@testable import FeatureDiscover

final class FeatureDiscoverTests: XCTestCase {
    func testModuleLoads() {
        XCTAssertFalse(FeatureDiscoverModule.name.isEmpty)
    }
}
