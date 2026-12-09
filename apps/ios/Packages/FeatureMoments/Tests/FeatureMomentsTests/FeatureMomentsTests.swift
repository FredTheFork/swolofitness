import XCTest
@testable import FeatureMoments

final class FeatureMomentsTests: XCTestCase {
    func testModuleLoads() {
        XCTAssertFalse(FeatureMomentsModule.name.isEmpty)
    }
}
