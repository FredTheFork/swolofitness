import XCTest
@testable import SwoloApp

final class AppConfigurationTests: XCTestCase {
    private let validValues = [
        "SwoloConfiguration": "Debug",
        "SwoloAPIBaseURL": "http://localhost:3000",
        "SwoloRealtimeURL": "ws://localhost:3001",
        "SwoloMapStyleURL": "/v1/map/style.json"
    ]

    func testLoadsValidDebugConfiguration() throws {
        let configuration = try AppConfiguration(values: validValues)

        XCTAssertEqual(configuration.environment, .debug)
        XCTAssertEqual(configuration.apiBaseURL.absoluteString, "http://localhost:3000")
        XCTAssertEqual(configuration.realtimeURL.absoluteString, "ws://localhost:3001")
        XCTAssertEqual(
            try XCTUnwrap(configuration.mapStyleURL).absoluteString,
            "http://localhost:3000/v1/map/style.json"
        )
    }

    func testMapStyleURLIsOptional() throws {
        var values = validValues
        values.removeValue(forKey: "SwoloMapStyleURL")

        let configuration = try AppConfiguration(values: values)
        XCTAssertNil(configuration.mapStyleURL)
    }

    func testReleaseRejectsPlaintextTransport() {
        var values = validValues
        values["SwoloConfiguration"] = "Release"
        values["SwoloAPIBaseURL"] = "http://api.example.invalid"
        values["SwoloRealtimeURL"] = "wss://realtime.example.invalid"

        XCTAssertThrowsError(try AppConfiguration(values: values)) { error in
            XCTAssertEqual(
                error as? AppConfiguration.ConfigurationError,
                .incompatibleScheme(key: "SwoloAPIBaseURL", value: "http://api.example.invalid")
            )
        }
    }

    func testRejectsMissingKey() {
        var values = validValues
        values.removeValue(forKey: "SwoloRealtimeURL")

        XCTAssertThrowsError(try AppConfiguration(values: values)) { error in
            XCTAssertEqual(
                error as? AppConfiguration.ConfigurationError,
                .missing(key: "SwoloRealtimeURL")
            )
        }
    }

    func testRejectsUnknownEnvironment() {
        var values = validValues
        values["SwoloConfiguration"] = "Staging"

        XCTAssertThrowsError(try AppConfiguration(values: values)) { error in
            XCTAssertEqual(
                error as? AppConfiguration.ConfigurationError,
                .unknownEnvironment("Staging")
            )
        }
    }

    func testAbsoluteMapStyleURLMustUseHTTP() {
        var values = validValues
        values["SwoloMapStyleURL"] = "map://fixture/style.json"

        XCTAssertThrowsError(try AppConfiguration(values: values)) { error in
            XCTAssertEqual(
                error as? AppConfiguration.ConfigurationError,
                .incompatibleScheme(key: "SwoloMapStyleURL", value: "map://fixture/style.json")
            )
        }
    }

    func testReleaseRejectsPlaintextMapStyle() {
        var values = validValues
        values["SwoloConfiguration"] = "Release"
        values["SwoloAPIBaseURL"] = "https://api.example.invalid"
        values["SwoloRealtimeURL"] = "wss://realtime.example.invalid"
        values["SwoloMapStyleURL"] = "http://tiles.example.invalid/style.json"

        XCTAssertThrowsError(try AppConfiguration(values: values)) { error in
            XCTAssertEqual(
                error as? AppConfiguration.ConfigurationError,
                .incompatibleScheme(
                    key: "SwoloMapStyleURL",
                    value: "http://tiles.example.invalid/style.json"
                )
            )
        }
    }
}
