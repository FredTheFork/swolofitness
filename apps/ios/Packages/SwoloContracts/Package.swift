// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "SwoloContracts",
    platforms: [.iOS(.v17)],
    products: [
        .library(name: "SwoloContracts", targets: ["SwoloContracts"])
    ],
    dependencies: [
        .package(path: "../SwoloCore")
    ],
    targets: [
        .target(
            name: "SwoloContracts",
            dependencies: [
                .product(name: "SwoloCore", package: "SwoloCore")
            ],
            path: "Sources/SwoloContracts"
        ),
        .testTarget(
            name: "SwoloContractsTests",
            dependencies: ["SwoloContracts"],
            path: "Tests/SwoloContractsTests"
        )
    ],
    swiftLanguageModes: [.v6]
)
