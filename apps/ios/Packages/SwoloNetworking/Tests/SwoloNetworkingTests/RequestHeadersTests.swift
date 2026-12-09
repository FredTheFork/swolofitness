import XCTest
@testable import SwoloNetworking

final class RequestHeadersTests: XCTestCase {
    func testClientHeadersIdentifyPlatformAndVersion() {
        let headers = RequestHeaders.clientHeaders(clientVersion: "1.2.3", language: "en-GB")
        XCTAssertEqual(headers["X-Platform"], "ios")
        XCTAssertEqual(headers["X-Client-Version"], "1.2.3")
        XCTAssertEqual(headers["Accept-Language"], "en-GB")
    }
}
