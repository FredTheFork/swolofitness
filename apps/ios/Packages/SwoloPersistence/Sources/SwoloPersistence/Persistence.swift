/// Namespace for GRDB databases, migrations and cached read models.
///
/// Repositories live in the owning feature; this package never imports
/// `SwoloNetworking` (IOS_ARCHITECTURE §3.1 rule 4).
public enum SwoloPersistence {
    public static let cacheDatabaseName = "swolo-cache.db"
    public static let stateDatabaseName = "swolo-state.db"
}
