import XCTest
@testable import FeatureTrainers

final class FeatureTrainersTests: XCTestCase {
    func testModuleLoads() {
        XCTAssertFalse(FeatureTrainersModule.name.isEmpty)
    }
}
