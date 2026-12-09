import XCTest
@testable import FeatureEvents

final class FeatureEventsTests: XCTestCase {
    func testModuleLoads() {
        XCTAssertFalse(FeatureEventsModule.name.isEmpty)
    }
}
