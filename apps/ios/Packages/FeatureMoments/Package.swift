// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "FeatureMoments",
    platforms: [.iOS(.v17)],
    products: [
        .library(name: "FeatureMoments", targets: ["FeatureMoments"])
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
            name: "FeatureMoments",
            dependencies: [
                .product(name: "SwoloCore", package: "SwoloCore"),
                .product(name: "SwoloNetworking", package: "SwoloNetworking"),
                .product(name: "SwoloSession", package: "SwoloSession"),
                .product(name: "SwoloPlatform", package: "SwoloPlatform"),
                .product(name: "SwoloPersistence", package: "SwoloPersistence"),
                .product(name: "SwoloUI", package: "SwoloUI")
            ],
            path: "Sources/FeatureMoments"
        ),
        .testTarget(
            name: "FeatureMomentsTests",
            dependencies: ["FeatureMoments"],
            path: "Tests/FeatureMomentsTests"
        )
    ],
    swiftLanguageModes: [.v6]
)
