import XCTest
@testable import FeatureMessages

final class FeatureMessagesTests: XCTestCase {
    func testModuleLoads() {
        XCTAssertFalse(FeatureMessagesModule.name.isEmpty)
    }
}
