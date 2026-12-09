// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "SwoloPlatform",
    platforms: [.iOS(.v17), .macOS(.v13)],
    products: [
        .library(name: "SwoloPlatform", targets: ["SwoloPlatform"])
    ],
    dependencies: [
        .package(path: "../SwoloCore")
    ],
    targets: [
        .target(
            name: "SwoloPlatform",
            dependencies: [
                .product(name: "SwoloCore", package: "SwoloCore")
            ],
            path: "Sources/SwoloPlatform"
        ),
        .testTarget(
            name: "SwoloPlatformTests",
            dependencies: ["SwoloPlatform"],
            path: "Tests/SwoloPlatformTests"
        )
    ],
    swiftLanguageModes: [.v6]
)
