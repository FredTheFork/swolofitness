import XCTest
@testable import SwoloContracts

final class SwoloContractsTests: XCTestCase {
    func testRealtimePathMatchesBackendContract() {
        XCTAssertEqual(RealtimeProtocol.path, "/v1/socket")
        XCTAssertEqual(RealtimeProtocol.envelopeVersion, 1)
    }
}
