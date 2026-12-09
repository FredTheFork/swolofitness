import XCTest
@testable import FeatureVenues

final class FeatureVenuesTests: XCTestCase {
    func testModuleLoads() {
        XCTAssertFalse(FeatureVenuesModule.name.isEmpty)
    }
}
