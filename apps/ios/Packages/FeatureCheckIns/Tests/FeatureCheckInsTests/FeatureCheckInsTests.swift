import XCTest
@testable import FeatureCheckIns

final class FeatureCheckInsTests: XCTestCase {
    func testModuleLoads() {
        XCTAssertFalse(FeatureCheckInsModule.name.isEmpty)
    }
}
