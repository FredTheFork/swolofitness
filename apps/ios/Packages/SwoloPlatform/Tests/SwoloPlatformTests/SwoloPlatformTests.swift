import XCTest
@testable import SwoloPlatform

final class SwoloPlatformTests: XCTestCase {
    func testKeychainServiceSuffixIsNamespaced() {
        XCTAssertEqual(PlatformServices.keychainServiceSuffix, ".credentials")
    }
}
