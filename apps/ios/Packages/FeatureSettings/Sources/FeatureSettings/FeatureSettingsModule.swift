/// Composition marker for the FeatureSettings feature package.
///
/// Feature packages may depend on core packages only. A feature never imports
/// another feature; cross-feature navigation is expressed by the app target.
public enum FeatureSettingsModule {
    public static let name = "FeatureSettings"
}
