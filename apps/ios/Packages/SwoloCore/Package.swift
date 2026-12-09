// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "SwoloCore",
    platforms: [.iOS(.v17), .macOS(.v13)],
    products: [
        .library(name: "SwoloCore", targets: ["SwoloCore"])
    ],
    targets: [
        .target(
            name: "SwoloCore",
            dependencies: [],
            path: "Sources/SwoloCore"
        ),
        .testTarget(
            name: "SwoloCoreTests",
            dependencies: ["SwoloCore"],
            path: "Tests/SwoloCoreTests"
        )
    ],
    swiftLanguageModes: [.v6]
)
