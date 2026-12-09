import Foundation

/// Authentication links are handled without a web session. A verification link
/// can complete even when the app was terminated before the callback returned.
public enum SessionDeepLink: Equatable, Sendable {
    case verifyEmail(token: String)
    case resetPassword(token: String)

    public static func parse(_ url: URL) -> SessionDeepLink? {
        let scheme = url.scheme?.lowercased()
        let isCustomScheme = scheme == "swolo" && url.host?.lowercased() == "auth"
        let isUniversalLink = scheme == "https"
            && url.host?.lowercased() == "swolo.app"
            && url.path.hasPrefix("/auth/")
        guard isCustomScheme || isUniversalLink else { return nil }

        let path = url.pathComponents.last?.lowercased()
        let token = URLComponents(url: url, resolvingAgainstBaseURL: false)?
            .queryItems?
            .first(where: { $0.name == "token" })?
            .value
        guard let token, !token.isEmpty else { return nil }

        switch path {
        case "verify-email":
            return .verifyEmail(token: token)
        case "reset-password":
            return .resetPassword(token: token)
        default:
            return nil
        }
    }
}
