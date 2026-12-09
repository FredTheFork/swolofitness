import XCTest
@testable import FeatureOnboarding

final class FeatureOnboardingTests: XCTestCase {
    func testModuleLoads() {
        XCTAssertFalse(FeatureOnboardingModule.name.isEmpty)
    }
}
