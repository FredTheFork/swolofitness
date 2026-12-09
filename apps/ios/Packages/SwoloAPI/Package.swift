// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "SwoloAPI",
    platforms: [.iOS(.v17)],
    products: [
        .library(name: "SwoloAPI", targets: ["SwoloAPI"])
    ],
    dependencies: [
        .package(path: "../SwoloCore")
    ],
    targets: [
        .target(
            name: "SwoloAPI",
            dependencies: [
                .product(name: "SwoloCore", package: "SwoloCore")
            ],
            path: "Sources/SwoloAPI"
        ),
        .testTarget(
            name: "SwoloAPITests",
            dependencies: ["SwoloAPI"],
            path: "Tests/SwoloAPITests"
        )
    ],
    swiftLanguageModes: [.v6]
)
