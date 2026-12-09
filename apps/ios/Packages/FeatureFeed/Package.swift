// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "FeatureFeed",
    platforms: [.iOS(.v17)],
    products: [
        .library(name: "FeatureFeed", targets: ["FeatureFeed"])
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
            name: "FeatureFeed",
            dependencies: [
                .product(name: "SwoloCore", package: "SwoloCore"),
                .product(name: "SwoloNetworking", package: "SwoloNetworking"),
                .product(name: "SwoloSession", package: "SwoloSession"),
                .product(name: "SwoloPlatform", package: "SwoloPlatform"),
                .product(name: "SwoloPersistence", package: "SwoloPersistence"),
                .product(name: "SwoloUI", package: "SwoloUI")
            ],
            path: "Sources/FeatureFeed"
        ),
        .testTarget(
            name: "FeatureFeedTests",
            dependencies: ["FeatureFeed"],
            path: "Tests/FeatureFeedTests"
        )
    ],
    swiftLanguageModes: [.v6]
)
