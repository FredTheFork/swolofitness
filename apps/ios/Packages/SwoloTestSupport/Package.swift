// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "SwoloTestSupport",
    platforms: [.iOS(.v17)],
    products: [
        .library(name: "SwoloTestSupport", targets: ["SwoloTestSupport"])
    ],
    dependencies: [
        .package(path: "../SwoloCore"),
        .package(path: "../SwoloNetworking")
    ],
    targets: [
        .target(
            name: "SwoloTestSupport",
            dependencies: [
                .product(name: "SwoloCore", package: "SwoloCore"),
                .product(name: "SwoloNetworking", package: "SwoloNetworking")
            ],
            path: "Sources/SwoloTestSupport"
        ),
        .testTarget(
            name: "SwoloTestSupportTests",
            dependencies: ["SwoloTestSupport"],
            path: "Tests/SwoloTestSupportTests"
        )
    ],
    swiftLanguageModes: [.v6]
)
