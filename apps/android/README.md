# SWOLO Android

Native Kotlin + Jetpack Compose client for the product phases recorded in
[`docs/PHASE_PROGRESS.md`](../../docs/PHASE_PROGRESS.md): authentication, the
five-destination shell (Feed, Explore, Moments, Messages, Profile), venues and
maps, communities and crews, events, coaching, messaging, check-ins, Moments,
account/settings, notifications, onboarding and safety. It uses
`docs/architecture/ANDROID_ARCHITECTURE.md` as its architecture authority.

Hosted GitHub Actions builds the debug APK and drives it on a Pixel emulator
with Maestro in the debug-only TEST MODE; no local SDK, emulator or JDK is
needed to see it run. See [Remote emulator preview](#remote-emulator-preview-github-actions--maestro).

## Status

| Item | Status |
|---|---|
| Gradle project, wrapper, version catalog, convention plugins | Implemented |
| Compose app shell, five-destination navigation and feature screens | Implemented |
| Debug / closedTest / release variants and endpoint validation | Implemented |
| Module graph and executable `checkArchitecture` boundary check | Implemented |
| Build (`assembleDebug`, `assembleClosedTest`, unsigned `assembleRelease`) | **Verified** with Temurin JDK 17 and Android SDK 36, and in the hosted `android.yml` build job |
| Unit tests, lint and architecture checks | **Verified** in the hosted `android.yml` build job |
| Emulator UI preview (Maestro + debug TEST MODE) | **Verified** in hosted CI — run [#16](https://github.com/FredTheFork/swolofitness/actions/runs/50093067487), 4/4 flows passed and 14 screenshots captured |
| Compose instrumentation smoke test (`connectedDebugAndroidTest`) | Not run; still needs a runner or workstation with an emulator |
| Signed release/closedTest build | Deferred to 18A; no signing material is committed |

## Prerequisites

- JDK 17 (Android Studio's bundled JDK is acceptable)
- Android Studio current stable
- Android SDK **API 36** and Build Tools **36.0.0**
- No Google Maps key, Firebase project, Play Console account or paid service

`compileSdk` and `targetSdk` are 36; `minSdk` is 26. Versions are pinned in
[`gradle/libs.versions.toml`](gradle/libs.versions.toml). The Gradle wrapper is
pinned to 8.13 with its published SHA-256 checksum. AGP 8.10.1 is the verified
toolchain for this scaffold; Lint reports newer majors, but toolchain upgrades are
dedicated changes with a full build, never bundled into feature work.

## Build and test

Run from `apps/android/`:

```bash
./gradlew --version
./gradlew :app:assembleDebug
./gradlew :app:testDebugUnitTest
./gradlew checkArchitecture
```

With an emulator or connected device:

```bash
./gradlew :app:connectedDebugAndroidTest
```

The instrumentation test starts `MainActivity` through the real app process and
asserts that the native shell renders. It does not call a backend.

## Remote emulator preview (GitHub Actions + Maestro)

[`.github/workflows/android.yml`](../../.github/workflows/android.yml) has two
jobs on GitHub's free `ubuntu-24.04` runners:

- **Assemble, unit tests, lint and boundaries** runs
  `:app:assembleDebug`, the debug unit tests, lint, architecture checks and the
  closedTest/release builds, and uploads the `swolo-android-debug` APK.
- **Emulator UI test and screenshots** builds the debug APK with
  `-Pswolo.demoMode=true`, boots a Pixel 6 / API 36 emulator, installs the APK
  and runs the Maestro flows in [`.maestro/flows/android/`](../../.maestro/flows/android).
  It uploads the 7-day `android-preview` artifact (14 screenshots, JUnit XML,
  Maestro log).

TEST MODE is the existing compile-time `DemoMode`; only debug builds compiled
with `-Pswolo.demoMode=true` can enter it, and `release`/`closedTest` cannot.
The email sign-in screen accepts any credentials, the app signs in once at
launch, and all data is local synthetic sample data. Release behaviour and
production auth are unchanged.

Latest verified run: [Android #16](https://github.com/FredTheFork/swolofitness/actions/runs/50093067487)
(commit `575e7e4`, 2026-12-17) passed all four Maestro flows and captured the
14 screen IDs shared with iOS (`welcome`, `signin`, `feed`, `explore`,
`explore-people`, `explore-places`, `explore-clubs`, `explore-events`,
`explore-coaching`, `moments`, `messages`, `profile`, `checkins`, `account`).

[`.github/workflows/mobile-preview.yml`](../../.github/workflows/mobile-preview.yml)
combines the latest iOS and Android previews into one gallery: the rolling
[`mobile-preview-latest`](https://github.com/FredTheFork/swolofitness/releases/tag/mobile-preview-latest)
release (`mobile-preview.zip`, works offline) and, once repository **Settings →
Pages → Build and deployment → Source: GitHub Actions** is set,
<https://fredthefork.github.io/swolofitness/>. A screenshot is one frame driven
by scripted interactions; it is not physical-device verification or full
button-by-button coverage.

## Test in Appetize

The `appetize` workflow builds this debug APK and the iOS Simulator app in one
run, then publishes both to the
[`appetize-latest` release](https://github.com/FredTheFork/swolofitness/releases/tag/appetize-latest).
Upload `SwoloApp-debug.apk` at <https://appetize.io/upload>. Appetize runs the
app in its own cloud, so a build that points at `10.0.2.2` or `localhost`
cannot reach your API. Run the workflow with the two origins printed by
`./scripts/dev-tunnel`. Full steps, account verification and limits:
[`docs/APPETIZE_TESTING.md`](../../docs/APPETIZE_TESTING.md).

## Build variants and endpoints

| Variant | Application ID | Default API / realtime |
|---|---|---|
| `debug` | `com.swolo.app.debug` | `http://10.0.2.2:3000`, `ws://10.0.2.2:3001` |
| `closedTest` | `com.swolo.app.closedtest` | `https://api.closedtest.invalid`, `wss://api.closedtest.invalid` |
| `release` | `com.swolo.app` | `https://api.invalid`, `wss://api.invalid` |

The `.invalid` origins are deliberate placeholders until the domain decision at
18B. Override them without editing source:

```bash
./gradlew :app:assembleClosedTest \
  -Pswolo.closedTestApiBaseUrl=https://your-quick-tunnel.example \
  -Pswolo.closedTestRealtimeUrl=wss://your-quick-tunnel.example

./gradlew :app:assembleDebug \
  -Pswolo.debugApiBaseUrl=http://localhost:3000 \
  -Pswolo.debugRealtimeUrl=ws://localhost:3001
```

Physical devices using a loopback URL need:

```bash
adb reverse tcp:3000 tcp:3000
adb reverse tcp:3001 tcp:3001
```

`SwoloApplication` validates the compiled endpoints at startup. Non-debug builds
must use `https`/`wss`; debug cleartext is accepted only for `10.0.2.2`,
`localhost` or `127.0.0.1`. The debug network security config permits cleartext
only for those hosts; the release config forbids it. LAN-IP cleartext is not
allowed by the checked-in config; use `adb reverse` or provide TLS.

## Module graph

```
:app
:core:model :core:common :core:network :core:database :core:datastore
:core:crypto :core:platform :core:navigation :core:ui :core:analytics :core:testing
:feature:auth … :feature:trainers
```

- `:app` may depend on all features; features never depend on one another.
- A feature depends only on `:core:*`.
- `:core:ui` has no network, database, datastore, crypto or platform dependency.
- `checkArchitecture` fails the build when a rule is broken.
- Feature modules are registered now so their boundaries compile; they contain no
  screens, fake data or placeholder actions until their owning phase.

`build-logic/` holds the `swolo.android.application`, `.library`, `.compose`,
`.hilt`, `.serialization` and `.feature` convention plugins. Plugin versions in
`build-logic/build.gradle.kts` must match the version catalog; they are updated in
the same commit.

## Security notes

- No keystore, password, API key, `google-services.json` or production host is
  committed.
- `closedTest` is signed with the local debug key in Phase 2 only. It is **not** a
  distributable release artifact; 18A supplies a local release keystore and 18B
  supplies Play upload signing.
- `release` has R8 and resource shrinking enabled and no signing config, so
  `assembleRelease` produces an unsigned artifact until 18A.
- The manifest requests camera, foreground location and notifications because
  the product phases need them, but no runtime permission is requested until the
  feature that needs it. There is no background location, contacts, storage or
  advertising-ID permission.
- `allowBackup="false"`; no local cache, draft, outbox or token store exists yet.

## Verification evidence

On a Linux workspace with Temurin JDK 17 and Android SDK 36, the following passed:

```text
./gradlew :app:assembleDebug                 BUILD SUCCESSFUL
./gradlew :app:assembleClosedTest            BUILD SUCCESSFUL
./gradlew :app:assembleRelease               BUILD SUCCESSFUL (unsigned APK)
./gradlew :app:testDebugUnitTest             BUILD SUCCESSFUL (6 tests, 0 failures)
./gradlew checkArchitecture                  BUILD SUCCESSFUL
./gradlew :app:lintDebug                     BUILD SUCCESSFUL (0 errors, 13 warnings)
```

The Lint warnings are dependency-update notices, the Gradle wrapper version and
one advisory about the API-26 launcher-icon folder; there are no source, manifest,
resource or API-level errors. The release build produced
`app-release-unsigned.apk`, which is expected until 18A signing.

## Not verified

The hosted emulator preview verifies that the debug TEST MODE build builds,
installs, launches and passes four scripted Maestro flows for 14 main screens.
The following are **not** claimed as passing:

- Android Studio import/sync and IDE inspection.
- `connectedDebugAndroidTest` and the Compose instrumentation smoke test.
- Physical-device installation, launch, performance, camera/photo picker,
  location, permission dialogs, notifications and purchase sheets.
- Tablet, landscape and non-Pixel-6 emulator sizes or API levels.
- Signed `closedTest`/`release` installation and upgrade behaviour.
- Real-backend navigation; the emulator preview uses TEST MODE sample data only.
- 16 KB native page-size compatibility runtime check (re-check before adding
  FCM/CameraX/MapLibre and at submission).
- A test-mode-only `TEST MODE` overlay pill can overlap a top-right icon in some
  preview screenshots; it does not exist in non-TEST-MODE builds.
