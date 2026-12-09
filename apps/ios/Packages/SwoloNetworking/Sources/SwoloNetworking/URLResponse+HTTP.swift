import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

public extension URLResponse {
    /// Status code for HTTP responses; zero when a non-HTTP response reaches a
    /// caller, which is treated as a failed request by every API client.
    var httpStatusCode: Int {
        (self as? HTTPURLResponse)?.statusCode ?? 0
    }

    /// Any 2xx code is success. The API answers 200, 201, 202 and 204 for
    /// different operations, and pinning one code reports a valid create as a
    /// failed request.
    var isSuccess: Bool {
        (200..<300).contains(httpStatusCode)
    }
}
