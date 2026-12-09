import XCTest
@testable import FeatureProfile

final class FeatureProfileTests: XCTestCase {
    func testModuleLoads() {
        XCTAssertFalse(FeatureProfileModule.name.isEmpty)
    }
}
