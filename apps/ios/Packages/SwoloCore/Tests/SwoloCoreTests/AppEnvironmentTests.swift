import XCTest
@testable import SwoloCore

final class AppEnvironmentTests: XCTestCase {
    func testReleaseIsNotDevelopment() {
        XCTAssertFalse(AppEnvironment.release.isDevelopment)
        XCTAssertTrue(AppEnvironment.debug.isDevelopment)
        XCTAssertTrue(AppEnvironment.closedTest.isDevelopment)
    }

    func testRawValueMatchesContract() {
        XCTAssertEqual(AppEnvironment.closedTest.rawValue, "closed-test")
    }
}
