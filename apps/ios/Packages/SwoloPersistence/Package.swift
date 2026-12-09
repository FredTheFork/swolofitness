// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "SwoloPersistence",
    platforms: [.iOS(.v17)],
    products: [
        .library(name: "SwoloPersistence", targets: ["SwoloPersistence"])
    ],
    dependencies: [
        .package(path: "../SwoloCore")
    ],
    targets: [
        .target(
            name: "SwoloPersistence",
            dependencies: [
                .product(name: "SwoloCore", package: "SwoloCore")
            ],
            path: "Sources/SwoloPersistence"
        ),
        .testTarget(
            name: "SwoloPersistenceTests",
            dependencies: ["SwoloPersistence"],
            path: "Tests/SwoloPersistenceTests"
        )
    ],
    swiftLanguageModes: [.v6]
)
