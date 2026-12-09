import XCTest
@testable import SwoloUI

final class SwoloUITests: XCTestCase {
    func testMinimumTouchTargetMeetsAppleGuidance() {
        XCTAssertGreaterThanOrEqual(SwoloUI.minimumTouchTarget, 44)
    }
}
