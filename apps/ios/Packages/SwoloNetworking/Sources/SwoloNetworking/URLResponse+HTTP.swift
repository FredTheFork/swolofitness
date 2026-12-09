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
}
