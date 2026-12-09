// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "FeatureSafety",
    platforms: [.iOS(.v17)],
    products: [
        .library(name: "FeatureSafety", targets: ["FeatureSafety"])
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
            name: "FeatureSafety",
            dependencies: [
                .product(name: "SwoloCore", package: "SwoloCore"),
                .product(name: "SwoloNetworking", package: "SwoloNetworking"),
                .product(name: "SwoloSession", package: "SwoloSession"),
                .product(name: "SwoloPlatform", package: "SwoloPlatform"),
                .product(name: "SwoloPersistence", package: "SwoloPersistence"),
                .product(name: "SwoloUI", package: "SwoloUI")
            ],
            path: "Sources/FeatureSafety"
        ),
        .testTarget(
            name: "FeatureSafetyTests",
            dependencies: ["FeatureSafety"],
            path: "Tests/FeatureSafetyTests"
        )
    ],
    swiftLanguageModes: [.v6]
)
