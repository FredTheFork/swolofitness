import XCTest
@testable import FeatureSettings

final class FeatureSettingsTests: XCTestCase {
    func testModuleLoads() {
        XCTAssertFalse(FeatureSettingsModule.name.isEmpty)
    }
}
