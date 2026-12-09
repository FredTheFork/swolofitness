import Foundation

/// Standard headers required on every member API request (IOS_ARCHITECTURE §7.2).
public enum RequestHeaders {
    public static let platform = "ios"

    public static func clientHeaders(clientVersion: String, language: String) -> [String: String] {
        [
            "X-Platform": platform,
            "X-Client-Version": clientVersion,
            "Accept-Language": language
        ]
    }
}
