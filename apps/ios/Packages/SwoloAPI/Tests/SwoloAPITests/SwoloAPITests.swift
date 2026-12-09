import XCTest
@testable import SwoloAPI

final class SwoloAPITests: XCTestCase {
    func testContractVersionAndPrefixAreStable() {
        XCTAssertEqual(APIContract.version, "v1")
        XCTAssertEqual(APIContract.pathPrefix, "/v1")
    }
}
