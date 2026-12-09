import XCTest

final class SwoloAppUITests: XCTestCase {
    func testLaunchReachesApplicationRoot() {
        let app = XCUIApplication()
        app.launch()

        XCTAssertTrue(app.staticTexts["app.title"].waitForExistence(timeout: 5))
    }
}
