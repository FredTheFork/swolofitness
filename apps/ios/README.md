# SWOLO iOS — Phase 2 scaffold

Native Swift/SwiftUI application scaffold for iOS 17+, built with Swift 6 language
mode and strict concurrency. Phase 2 contains **no product feature screens**;
the app only validates its build configuration and shows an empty shell. Product
functionality starts in the owning phases (see `docs/ROADMAP.md`).

## Structure

```
apps/ios/
  Swolo.xcworkspace/                 Xcode workspace
  SwoloApp/
    SwoloApp.xcodeproj/              app, unit-test and UI-test targets
    SwoloApp/                        app target and composition root
    SwoloAppTests/                   XCTest unit tests
    SwoloAppUITests/                 launch smoke test
    Config/                          Base/Debug/ClosedTest/Release xcconfigs
  Packages/
    SwoloCore/ ... SwoloTestSupport/ nine core packages
    FeatureAuth/ ... FeatureSettings/ fourteen feature packages
```

The app target is the only composition root. Feature packages may depend only on
core packages, never on another feature. `SwoloPersistence` never imports
`SwoloNetworking`; `SwoloUI` contains no feature, network or persistence code.
The rules are recorded in IOS_ARCHITECTURE.md §3.1 and in each package's
`Package.swift`.

## Requirements

- macOS with **Xcode 26 or later** and the iOS 26 SDK (the current App Store
  toolchain requirement; see IOS_ARCHITECTURE.md §2).
- A simulator runtime for iOS 17+.
- A free Apple Personal Team only if you install on a registered personal
  device. No paid Apple Developer Program account is required for simulator
  builds. Remote iOS testers are not supported at zero cost (AL-12); that waits
  for TestFlight at 18B.

## Open and build

```bash
cd apps/ios
open Swolo.xcworkspace
```

Select the `SwoloApp` scheme and an iOS simulator, then Run. From the command
line on macOS:

```bash
xcodebuild -version
xcodebuild -workspace Swolo.xcworkspace \
  -scheme SwoloApp -configuration Debug \
  -destination 'platform=iOS Simulator,name=iPhone 17' \
  CODE_SIGNING_ALLOWED=NO build
```

The simulator name depends on the installed runtime. List destinations with:

```bash
xcodebuild -workspace Swolo.xcworkspace -scheme SwoloApp -showdestinations
```

Run app tests (the scheme includes both test targets):

```bash
xcodebuild test -workspace Swolo.xcworkspace \
  -scheme SwoloApp -configuration Debug \
  -destination 'platform=iOS Simulator,name=iPhone 17'
```

Run package unit tests from each package directory, or let the app scheme
build the dependencies. A package that imports SwiftUI cannot be tested with
`swift test` on Linux.

## Free simulator build with GitHub Actions

No Mac is required to compile and launch the simulator app. The hosted macOS
job in [`.github/workflows/ios.yml`](../../.github/workflows/ios.yml) runs on
GitHub's `macos-26-intel` image, builds the `SwoloApp` scheme for the simulator,
launches it, and uploads these artifacts:

- `SwoloApp-ios-simulator` — a zipped `.app` that can be opened in a simulator
  or uploaded to Appetize;
- `SwoloApp-ios-simulator-launch` — a screenshot after a simulator launch;
- `SwoloApp-ios-xcode-log` — the full `xcodebuild` output.

The job runs on pushes to `main` that change `apps/ios/**`, and can be started
manually from the **Actions** tab. Standard GitHub-hosted runners are free for
public repositories. A green run on 2026-12-09 built, packaged, uploaded and
launched the app ([run 48305517948](https://github.com/FredTheFork/swolofitness/actions/runs/48305517948)).

Download the `.app` from the run's **Artifacts** section while signed in to
GitHub, or from the public [latest simulator release](https://github.com/FredTheFork/swolofitness/releases/tag/ios-simulator-latest)
without signing in. Unzip `SwoloApp-ios-simulator.zip`, then drag `SwoloApp.app`
onto a booted iOS Simulator or upload the zip to Appetize. This artifact is **not**
a signed iPhone build and cannot be installed on a physical iPhone or uploaded to
TestFlight.

## Configurations and transport

| Configuration | Bundle id | API | Use |
|---|---|---|---|
| Debug | `com.swolo.app.debug` | `http://localhost:3000`, `ws://localhost:3001` | Simulator and developer-owned devices |
| ClosedTest | `com.swolo.app.closedtest` | placeholder tunnel hosts | Environment B, registered devices only |
| Release | `com.swolo.app` | placeholder HTTPS/WSS hosts | 18C only; not activated |

The values live in `Config/*.xcconfig`, are injected through `Info.plist`, and are
validated at launch by `AppConfiguration`. Release refuses plaintext HTTP/WS and
has no fallback to development hosts. The placeholder `.invalid` hosts are
deliberately unreachable; set real values only after the owner approves 18B/18C.

For a personal device on the LAN, use the Mac's LAN address in a local override
xcconfig or the closed-test tunnel; never commit a live address or tunnel URL.

## Signing and capabilities

`DEVELOPMENT_TEAM` is intentionally empty. Select your Personal Team in Xcode
for a device build; do not commit a team identifier. `SwoloApp.entitlements` is
empty at Phase 2. Push, associated domains and App Attest require an Apple
Developer Program account, a registered app and/or a production domain, so they
are enabled at 18B/18C with their provisioning profiles.

## Verification status

The hosted CI job now verifies package resolution, compile, asset-catalog and
privacy-manifest processing, `.app` packaging and a simulator launch. The last
successful run is linked above.

Still unverified on this Linux host and in CI:

- both XCTest targets (`xcodebuild test`);
- behaviour of every screen after the launch screen;
- device install/signing with a Personal Team;
- App Store validation (deferred to 18C).

## Linux-side checks actually performed

- Swift 6.1.2 parsed all 23 `Package.swift` manifests (`swift package dump-package`).
- The eight Foundation-only core packages built and their 9 XCTest cases passed
  with `swift test` (SwiftUI-dependent packages cannot build on Linux).
- `AppConfiguration.swift` type-checked and a standalone harness exercised
  debug URL resolution and release plaintext rejection successfully.
- The `.pbxproj` parsed with an OpenStep/Xcode project parser; the three targets
  were read back. All plist, privacy-manifest, entitlement, scheme, workspace and
  asset-catalog JSON files parsed with standard XML/JSON parsers.
- `AppIcon-1024.png` is a neutral Phase 2 placeholder, not brand design.

None of this is an iOS compile, and no simulator or device was run.
