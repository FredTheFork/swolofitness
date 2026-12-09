import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// URLProtocol base used by feature tests to exercise the real networking
/// pipeline without contacting a server. Test-only; never linked by the app.
open class TestURLProtocol: URLProtocol {
    public override class func canInit(with request: URLRequest) -> Bool { true }
    public override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    public override func startLoading() {
        client?.urlProtocol(self, didFailWithError: URLError(.notConnectedToInternet))
    }

    public override func stopLoading() {}
}
