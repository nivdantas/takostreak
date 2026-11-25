// swift-tools-version:6.0
import PackageDescription

let package = Package(
    name: "TakoKit",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "TakoKit", targets: ["TakoKit"])],
    targets: [
        .target(name: "TakoKit"),
        .testTarget(
            name: "TakoKitTests",
            dependencies: ["TakoKit"],
            resources: [.copy("Fixtures")]
        ),
    ]
)
