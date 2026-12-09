/// Composition marker for the FeatureMessages feature package.
///
/// Feature packages may depend on core packages only. A feature never imports
/// another feature; cross-feature navigation is expressed by the app target.
public enum FeatureMessagesModule {
    public static let name = "FeatureMessages"
}
