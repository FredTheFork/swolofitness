import Foundation

/// A typed application error that can cross concurrency boundaries.
///
/// Presentation maps ``category`` to user-facing copy; transport and domain
/// layers never expose raw server messages.
public struct AppError: Error, Sendable, Equatable {
    public enum Category: String, Sendable, Equatable {
        case configuration
        case transport
        case authentication
        case authorisation
        case validation
        case conflict
        case rateLimited
        case server
        case unknown
    }

    public let category: Category
    public let code: String?
    public let traceID: String?

    public init(category: Category, code: String? = nil, traceID: String? = nil) {
        self.category = category
        self.code = code
        self.traceID = traceID
    }
}
