import XCTest
@testable import FeatureCommunities

final class FeatureCommunitiesTests: XCTestCase {
    func testModuleLoads() {
        XCTAssertFalse(FeatureCommunitiesModule.name.isEmpty)
    }
}
