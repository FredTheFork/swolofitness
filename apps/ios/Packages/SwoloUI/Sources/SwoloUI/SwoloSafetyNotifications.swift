import Foundation

/// A request to open another member's profile. Feature packages post this
/// without knowing how the app shell presents profiles, which keeps the route
/// working from every avatar and name.
public struct SwoloMemberLink: Hashable, Sendable {
    public let username: String

    public init(username: String) {
        self.username = username
    }
}

/// A prefilled report request from a piece of content. The target id is taken
/// from the item the person tapped, so no one has to type a UUID.
public struct SwoloReportLink: Hashable, Sendable {
    public let targetType: String
    public let targetId: String
    public let label: String

    public init(targetType: String, targetId: String, label: String = "") {
        self.targetType = targetType
        self.targetId = targetId
        self.label = label
    }
}

public extension Notification.Name {
    static let swoloOpenMember = Notification.Name("swolo.open.member")
    static let swoloReport = Notification.Name("swolo.report")
}
