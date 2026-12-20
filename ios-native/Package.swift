// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "DEWAdmin",
    platforms: [.iOS(.v16)],
    products: [
        .library(name: "DEWAdmin", targets: ["DEWAdmin"])
    ],
    targets: [
        .target(name: "DEWAdmin", path: "Sources")
    ],
    swiftLanguageModes: [.v5]
)
