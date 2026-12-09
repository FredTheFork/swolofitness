import Foundation

/// Authentication state consumed by the app gate.
public enum SessionState: Sendable, Equatable {
    case launching
    case unauthenticated
    case authenticated(userID: UUID)
}
