import XCTest
@testable import SwoloSession

final class SwoloSessionTests: XCTestCase {
    func testAuthenticatedStateComparesByUserID() {
        let userID = UUID()
        XCTAssertEqual(
            SessionState.authenticated(userID: userID),
            SessionState.authenticated(userID: userID)
        )
    }
}
