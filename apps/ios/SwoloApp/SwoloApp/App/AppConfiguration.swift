import Foundation
import SwoloCore

/// Typed, validated build configuration.
///
/// Values come from the target's `.xcconfig`, are injected through Info.plist,
/// and are public client settings only. No secret is ever stored here
/// (IOS_ARCHITECTURE.md §10).
struct AppConfiguration: Sendable {
    enum ConfigurationError: Error, Equatable {
        case missing(key: String)
        case malformed(key: String, value: String)
        case incompatibleScheme(key: String, value: String)
        case unknownEnvironment(String)
        case unexpected
    }

    let environment: AppEnvironment
    let apiBaseURL: URL
    let realtimeURL: URL
    /// Optional: the shipped map uses MapKit. A style URL is read only when a
    /// future licensed vector basemap is configured; its absence is not an error.
    let mapStyleURL: URL?

    static func load(bundle: Bundle = .main) throws -> Self {
        var keys = [
            "SwoloConfiguration",
            "SwoloAPIBaseURL",
            "SwoloRealtimeURL"
        ]
        keys.append("SwoloMapStyleURL")
        var values: [String: String] = [:]
        for key in keys {
            guard let value = bundle.object(forInfoDictionaryKey: key) as? String,
                  !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                if key == "SwoloMapStyleURL" { continue }
                throw ConfigurationError.missing(key: key)
            }
            values[key] = value
        }
        return try Self(values: values)
    }

    init(values: [String: String]) throws {
        let environmentValue = try Self.required("SwoloConfiguration", in: values)
        guard let environment = Self.environment(from: environmentValue) else {
            throw ConfigurationError.unknownEnvironment(environmentValue)
        }

        let apiValue = try Self.required("SwoloAPIBaseURL", in: values)
        let apiURL = try Self.validatedURL(
            key: "SwoloAPIBaseURL",
            value: apiValue,
            schemes: environment == .release ? ["https"] : ["http", "https"]
        )

        let realtimeValue = try Self.required("SwoloRealtimeURL", in: values)
        let realtimeURL = try Self.validatedURL(
            key: "SwoloRealtimeURL",
            value: realtimeValue,
            schemes: environment == .release ? ["wss"] : ["ws", "wss"]
        )

        let mapValue = (values["SwoloMapStyleURL"] ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let mapURL: URL?
        if mapValue.isEmpty {
            mapURL = nil
        } else if mapValue.hasPrefix("/") {
            guard let resolved = URL(string: mapValue, relativeTo: apiURL)?.absoluteURL else {
                throw ConfigurationError.malformed(key: "SwoloMapStyleURL", value: mapValue)
            }
            mapURL = resolved
        } else {
            mapURL = try Self.validatedURL(
                key: "SwoloMapStyleURL",
                value: mapValue,
                schemes: environment == .release ? ["https"] : ["http", "https"]
            )
        }

        self.environment = environment
        self.apiBaseURL = apiURL
        self.realtimeURL = realtimeURL
        self.mapStyleURL = mapURL
    }

    private static func required(_ key: String, in values: [String: String]) throws -> String {
        guard let value = values[key]?.trimmingCharacters(in: .whitespacesAndNewlines),
              !value.isEmpty else {
            throw ConfigurationError.missing(key: key)
        }
        return value
    }

    private static func validatedURL(
        key: String,
        value: String,
        schemes: Set<String>
    ) throws -> URL {
        guard let url = URL(string: value), url.host != nil else {
            throw ConfigurationError.malformed(key: key, value: value)
        }
        guard let scheme = url.scheme?.lowercased(), schemes.contains(scheme) else {
            throw ConfigurationError.incompatibleScheme(key: key, value: value)
        }
        return url
    }

    private static func environment(from rawValue: String) -> AppEnvironment? {
        switch rawValue {
        case "Debug":
            return .debug
        case "ClosedTest":
            return .closedTest
        case "Release":
            return .release
        default:
            return nil
        }
    }
}
