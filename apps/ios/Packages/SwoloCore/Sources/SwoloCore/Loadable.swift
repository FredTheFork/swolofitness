/// Presentation state shared by list and detail screens.
///
/// A cached value is shown alongside loading or failure so the UI can offer a
/// refresh instead of replacing usable content with a spinner (IOS_ARCHITECTURE §4.1).
public enum Loadable<Value: Sendable>: Sendable {
    case idle
    case loading(cached: Value?)
    case loaded(Value)
    case failed(AppError, cached: Value?)
}
