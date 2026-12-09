import XCTest
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import SwoloTestSupport

final class SwoloTestSupportTests: XCTestCase {
    func testProtocolAcceptsRequests() {
        let request = URLRequest(url: URL(string: "https://example.invalid")!)
        XCTAssertTrue(TestURLProtocol.canInit(with: request))
    }
}
