// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "FeatureVenues",
    platforms: [.iOS(.v17)],
    products: [
        .library(name: "FeatureVenues", targets: ["FeatureVenues"])
    ],
    dependencies: [
        .package(path: "../SwoloCore"),
        .package(path: "../SwoloNetworking"),
        .package(path: "../SwoloSession"),
        .package(path: "../SwoloPlatform"),
        .package(path: "../SwoloPersistence"),
        .package(path: "../SwoloUI")
    ],
    targets: [
        .target(
            name: "FeatureVenues",
            dependencies: [
                .product(name: "SwoloCore", package: "SwoloCore"),
                .product(name: "SwoloNetworking", package: "SwoloNetworking"),
                .product(name: "SwoloSession", package: "SwoloSession"),
                .product(name: "SwoloPlatform", package: "SwoloPlatform"),
                .product(name: "SwoloPersistence", package: "SwoloPersistence"),
                .product(name: "SwoloUI", package: "SwoloUI")
            ],
            path: "Sources/FeatureVenues"
        ),
        .testTarget(
            name: "FeatureVenuesTests",
            dependencies: ["FeatureVenues"],
            path: "Tests/FeatureVenuesTests"
        )
    ],
    swiftLanguageModes: [.v6]
)
