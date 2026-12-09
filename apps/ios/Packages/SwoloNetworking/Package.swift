// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "SwoloNetworking",
    platforms: [.iOS(.v17), .macOS(.v13)],
    products: [
        .library(name: "SwoloNetworking", targets: ["SwoloNetworking"])
    ],
    dependencies: [
        .package(path: "../SwoloCore")
    ],
    targets: [
        .target(
            name: "SwoloNetworking",
            dependencies: [
                .product(name: "SwoloCore", package: "SwoloCore")
            ],
            path: "Sources/SwoloNetworking"
        ),
        .testTarget(
            name: "SwoloNetworkingTests",
            dependencies: ["SwoloNetworking"],
            path: "Tests/SwoloNetworkingTests"
        )
    ],
    swiftLanguageModes: [.v6]
)
