// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "SwoloUI",
    platforms: [.iOS(.v17)],
    products: [
        .library(name: "SwoloUI", targets: ["SwoloUI"])
    ],
    dependencies: [
        .package(path: "../SwoloCore")
    ],
    targets: [
        .target(
            name: "SwoloUI",
            dependencies: [
                .product(name: "SwoloCore", package: "SwoloCore")
            ],
            path: "Sources/SwoloUI"
        ),
        .testTarget(
            name: "SwoloUITests",
            dependencies: ["SwoloUI"],
            path: "Tests/SwoloUITests"
        )
    ],
    swiftLanguageModes: [.v6]
)
