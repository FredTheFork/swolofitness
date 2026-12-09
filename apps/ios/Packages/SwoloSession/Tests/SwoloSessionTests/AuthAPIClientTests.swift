import Foundation
import SwoloNetworking
import XCTest
@testable import SwoloSession

private struct StubTransport: HTTPTransport {
    let status: Int
    let body: Data

    func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        let url = request.url ?? URL(string: "https://api.example.invalid")!
        let response = HTTPURLResponse(
            url: url,
            statusCode: status,
            httpVersion: "HTTP/1.1",
            headerFields: ["Content-Type": "application/json"]
        )!
        return (body, response)
    }
}

final class AuthAPIClientTests: XCTestCase {
    private let baseURL = URL(string: "https://api.example.invalid")!

    private func client(status: Int, body: String) -> AuthAPIClient {
        AuthAPIClient(
            baseURL: baseURL,
            transport: StubTransport(status: status, body: Data(body.utf8)),
            clientVersion: "0.1.0",
            language: "en-GB"
        )
    }

    private func request() -> RegisterRequest {
        RegisterRequest(
            email: "member@example.com",
            password: "CorrectHorseBattery1",
            dateOfBirth: "1990-01-01",
            locale: "en-GB",
            timezone: "Europe/London",
            acceptedTermsVersion: "2026-01",
            acceptedPrivacyVersion: "2026-01",
            device: DeviceInfo(
                installationID: "installation-1",
                appVersion: "0.1.0",
                locale: "en-GB",
                timezone: "Europe/London"
            )
        )
    }

    private let tokenBody = """
    {"access_token":"header.payload.signature","refresh_token":"refresh","token_type":"Bearer","expires_in":900,"session_id":"22222222-2222-7222-8222-222222222222","device_id":"33333333-3333-7333-8333-333333333333","email_verified":false}
    """

    func testRegisterAccepts201Created() async throws {
        let tokens = try await client(status: 201, body: tokenBody).register(request())

        XCTAssertEqual(tokens.refreshToken, "refresh")
        XCTAssertFalse(tokens.emailVerified)
    }

    func testValidationErrorNamesTheRefusedField() async {
        let body = """
        {"title":"Bad Request","status":400,"code":"validation_failed","detail":"Request validation failed","errors":[{"field":"locale","code":"invalid_value","message":"must be a BCP-47 language tag"}]}
        """

        do {
            _ = try await client(status: 400, body: body).register(request())
            XCTFail("a 400 response must throw")
        } catch let error as SessionHTTPError {
            XCTAssertEqual(error.status, 400)
            XCTAssertEqual(error.issues.first?.field, "locale")
            XCTAssertTrue(
                error.localizedDescription.contains("locale must be a BCP-47 language tag")
            )
        } catch {
            XCTFail("unexpected error: \(error)")
        }
    }

    func testServerErrorIsStillRefused() async {
        do {
            _ = try await client(status: 500, body: #"{"code":"internal_error"}"#)
                .register(request())
            XCTFail("a 500 response must throw")
        } catch let error as SessionHTTPError {
            XCTAssertEqual(error.status, 500)
        } catch {
            XCTFail("unexpected error: \(error)")
        }
    }
}
