import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// The transport seam. `URLSessionTransport` lands with the first authenticated
/// feature; tests substitute a URLProtocol-backed implementation.
public protocol HTTPTransport: Sendable {
    func data(for request: URLRequest) async throws -> (Data, HTTPURLResponse)
}
