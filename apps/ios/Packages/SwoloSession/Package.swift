// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "SwoloSession",
    platforms: [.iOS(.v17), .macOS(.v13)],
    products: [
        .library(name: "SwoloSession", targets: ["SwoloSession"])
    ],
    dependencies: [
        .package(path: "../SwoloCore"),
        .package(path: "../SwoloNetworking"),
        .package(path: "../SwoloPlatform")
    ],
    targets: [
        .target(
            name: "SwoloSession",
            dependencies: [
                .product(name: "SwoloCore", package: "SwoloCore"),
                .product(name: "SwoloNetworking", package: "SwoloNetworking"),
                .product(name: "SwoloPlatform", package: "SwoloPlatform")
            ],
            path: "Sources/SwoloSession"
        ),
        .testTarget(
            name: "SwoloSessionTests",
            dependencies: [
                "SwoloSession",
                .product(name: "SwoloNetworking", package: "SwoloNetworking")
            ],
            path: "Tests/SwoloSessionTests"
        )
    ],
    swiftLanguageModes: [.v6]
)
