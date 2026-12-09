// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "FeatureCheckIns",
    platforms: [.iOS(.v17)],
    products: [
        .library(name: "FeatureCheckIns", targets: ["FeatureCheckIns"])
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
            name: "FeatureCheckIns",
            dependencies: [
                .product(name: "SwoloCore", package: "SwoloCore"),
                .product(name: "SwoloNetworking", package: "SwoloNetworking"),
                .product(name: "SwoloSession", package: "SwoloSession"),
                .product(name: "SwoloPlatform", package: "SwoloPlatform"),
                .product(name: "SwoloPersistence", package: "SwoloPersistence"),
                .product(name: "SwoloUI", package: "SwoloUI")
            ],
            path: "Sources/FeatureCheckIns"
        ),
        .testTarget(
            name: "FeatureCheckInsTests",
            dependencies: ["FeatureCheckIns"],
            path: "Tests/FeatureCheckInsTests"
        )
    ],
    swiftLanguageModes: [.v6]
)
