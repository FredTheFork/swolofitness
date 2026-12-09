import Foundation

/// The three supported build environments. CI is a disposable local run, not a
/// fourth environment (COST_ZERO_DEVELOPMENT_PLAN.md).
public enum AppEnvironment: String, Sendable, Equatable, CaseIterable {
    case debug
    case closedTest = "closed-test"
    case release

    public var isDevelopment: Bool {
        self != .release
    }
}
