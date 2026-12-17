# SWOLO — Development Log

**Status**: append-only journal · **Last reviewed**: 2026-12-07 · **Authority**: the narrative record of each session

Append-only narrative of the build. **Newest first**: add new entries at the top of §1.

This is the "what actually happened" record — intent, decisions, surprises, loose ends. For authoritative status use [`PHASE_PROGRESS.md`](PHASE_PROGRESS.md). For defects use [`KNOWN_ISSUES.md`](KNOWN_ISSUES.md).

**Entry template**

```
### YYYY-MM-DD — <phase / focus>

**Intended**: what this session set out to do.
**Done**: what actually shipped, with evidence.
**Decisions**: anything added to DECISIONS.md, and why.
**Surprises**: what differed from the plan.
**Left undone**: what the next session must pick up, in order.
**Verification**: commands run and their results.
```

---

## 1. Entries

### 2026-12-17 — zero-cost remote iOS and Android UI previews with Maestro

**Intended**: give the owner a repeatable way to see the real native apps run and be driven on every change without installing Xcode, Android Studio, SDKs, JDKs or emulators on Windows, and without paid device farms.

**Done**: extended `ios.yml` with a test-only Python fixture API and a `Simulator UI test and screenshots` job that boots an iPhone Simulator and runs 11 Maestro flows; extended `android.yml` with an `emulator` job that boots a Pixel 6 / API 36 emulator and runs 4 Maestro flows against the debug-only TEST MODE build; added `mobile-preview.yml` to combine the newest preview artifacts into one gallery, publish the rolling `mobile-preview-latest` release zip and deploy GitHub Pages when enabled. Added the 14 shared screen IDs, the gallery template/generator (`docs/preview/combined/`, `scripts/build-mobile-preview.mjs`), and identical Freebuff/Claude Code skills at `.agents/skills/swolo-mobile-qa/SKILL.md` and `.claude/skills/swolo-mobile-qa/SKILL.md`. Fixed the Swift 6 `PhotosPicker` label closures that broke the iOS build, the Android TEST MODE sign-out loop (`demoEntered`), and the Android auth status-bar overlap.

**Decisions**: ADR-072 records the GitHub-hosted toolchain, test-only fixture/demo data, gallery pipeline and Pages fallback. No production auth, endpoint, schema or release behaviour changed.

**Surprises**: Maestro runs flows in non-deterministic order, so flow 05 ran first on a signed-out iOS simulator and failed; flow 01's `launchApp: clearState: true` then hit an unreachable XCUITest driver and every later flow failed. Flows are now order-independent (shared `subflows/sign-in.yaml`; flow 01 signs out through the UI when needed; no `clearState`). Maestro's iOS `hideKeyboard` also failed on the SwiftUI login form and tapped Resend verification instead; a downward swipe on the login ScrollView dismisses the keyboard. iOS Profile index labels render uppercase, so the Check-ins and Account flows match both cases. Successive hosted iOS runs exposed one blocker each: the fixture access token ended with an empty dot segment rejected by `String.split` (#40); a conditional `Allow` tap raced Maestro's auto-grant (#41); a notification alert blocked the hierarchy on a slow runner (#43); the Intel runner's software GL hit the 30 s XCTest snapshot limit and the 40 min step timeout killed the run before its retry (#44); the arm64 `macos-26` runner was not acquired after 15 min of free-capacity queueing (#45); and iOS 18+'s "Save Password?" sheet covered the Feed after the first in-app login (#46). Fixes: a three-part fixture token; Simulator builds skip the notification prompt; an optional `Not Now` tap after login; a one-time Maestro retry on driver disconnect or snapshot timeout; 45 min step / 70 min job on `macos-26-intel`; and contrast fixes on the prominent iOS buttons. iOS #47 then passed 11/11 flows with 14/14 screenshots.

**Left undone**: physical-device testing, iOS XCTest targets and signed archive/TestFlight, real-backend native flows, camera/photo pickers, push, purchases, tablet/landscape layouts, and enabling GitHub Pages (one-time repository setting).

**Verification**: iOS #47 (run 50152117249, commit `6a4f3f1`): COMPLETED SUCCESS (31m 54s); 11/11 Maestro flows (9m 19s), 14/14 screenshots; all 14 visually inspected; fixture log has one login POST and no `UNMATCHED` requests. Android #14 (run 50071031151, commit `9d3097a`): 4/4 Maestro flows, 14/14 screenshots. Android #16 (run 50093067487, commit `575e7e4`): 4/4 flows, 14/14 screenshots; all 14 visually inspected. Combined gallery `mobile-preview` #20 (run 50158261132): COMPLETED SUCCESS; both platforms passed with 14/14 screenshots each (generated 2026-12-17T21:09:47Z). The Pages URL returns 404 until **Settings → Pages → Build and deployment → Source: GitHub Actions** is set.

### 2026-12-12 — approved editorial style on every screen

**Intended**: take the owner-approved profile study (`docs/preview/profile/`) and make it the visual language of every screen on iOS and Android, without changing any feature.

**Done**: Replaced the mint/capsule token layer on both platforms with the editorial set: warm ink `#0A0A0B`, panels `#111112`/`#17171A`, cream paper `#ECE8DF`, tan `#C2B39A`, wine `#4B1B1E`, serif display type, uppercase mono metadata and tabular numerals. Radii are now 14 (card), 9 (control) and 6 (chip). Shared components were rebuilt: serif masthead with a hairline, flat hairline panels, 44 pt paper and hairline controls, mono chips, tan-ringed crest avatar, print tile (`ink`, `tan`, `paper`, `wine`) and a fixed five-target bottom bar with an outlined centre control. The profile screen on both platforms now follows the approved composition: handle bar, ringed portrait, a count row, a tan print tile with real season counts, serif name, location, bio, two actions and a horizontal index of real destinations, with the account sections below. Custom surfaces that had bypassed the tokens were moved onto them: the iOS auth panel, feed header and action controls, feed notice, message cards/bubbles/composer, community badges, trainer and event badges, iOS settings actions, and the Android filter chips, post actions, danger action and auth badge. Email verification is no longer drawn as an identity check mark; the photo picker target is 44 pt on both platforms, and the Android bottom inset now clears 3-button navigation. `docs/DESIGN_SYSTEM.md` was rewritten; ADR-071 records the decision.

**Left undone**: iOS compilation, launch and rendering — this host has no Xcode or Swift toolchain. A device or emulator render of the new Android style — the emulator binary here cannot start because the host has no X11 libraries and the user cannot install packages. Owner visual acceptance against the study.

**Verification**: `apps/android`: `./gradlew :app:assembleDebug` — `BUILD SUCCESSFUL` (53 s, 483 tasks). `:core:ui:compileDebugKotlin` and every feature module compile. No automated test covers visual style, so the build proves wiring and types only.

---

### 2026-12-12 — second reference set: five destinations, flat canvas

**Intended**: implement the new reference set across both native apps — layout, presentation and navigation, not only colour — without changing any feature.

**Done**: shared tokens re-based on flat ink, hairline surfaces, radius 26 and a 42 pt display face; the decorative gradient and canvas bloom removed; five destinations on both platforms behind one floating icon bar; Explore as a directory of people, places, clubs and crews, activities and coaching; a profile account card; full-bleed post photographs; a compact monogram hero. `docs/DESIGN_SYSTEM.md` records the system; the screen gallery and its twelve screenshots are in `docs/preview/`.

**Decisions**: ADR-070. It supersedes ADR-069's twelve-item scrolling bar and its gradient clause.

**Surprises**: a nested Explore tab host produced duplicate filter rows, so Explore became a plain directory. Every iOS feature view already owns a `NavigationStack`, so the Explore sections present as sheets.

**Left undone**: iOS compilation and rendering, which need Xcode; tablet and large-text passes; the map stays empty in test mode.

**Verification**: `./gradlew :app:assembleDebug :app:testDebugUnitTest -Pswolo.demoMode=true` succeeded. Twelve screens rendered on the 720x1600 emulator and were inspected; the bar exposes a label and a selected state for every tab.

---

### 2026-12-11 — Android Studio test mode with no server

**Intended**: the owner asked to open and use the app in Android Studio whenever they wish, with the simplest possible setup and temporary test functionality built into the code.

**Done**: debug builds now compile a `DEMO_MODE` flag that is `true` by default. `NetworkModule` installs `DemoInterceptor` on the one shared OkHttp client, so every request is answered inside the app by `DemoRouter`; no socket opens. The sandbox returns the real client DTOs for auth, `/v1/me`, taxonomy, profiles, venues, discovery, clubs, crews, events, messages, feed, check-ins, moments, trainers, products, safety, settings and legal. Login accepts any credentials and auto-signs-in once at launch, so the shell opens straight away. A **TEST MODE** badge is drawn on every screen. `closedTest` and `release` compile `DEMO_MODE=false`, so the sandbox is unreachable there. `docs/ANDROID_STUDIO.md` is the run guide, including the Java 17 Gradle JDK step, switching test mode off to use the real backend, how to remove the facility, and the list of things a test-mode pass does not prove. `AuthBindings` now takes the shared `OkHttpClient` instead of building its own, which is the only production-shaped change.

**Verification**: `:app:assembleDebug` BUILD SUCCESSFUL with `-Pswolo.demoMode=true`. `DemoBackendTest` (8 tests) passes: login, `/v1/me`, feed, venues plus detail, discover, clubs and crews, conversations, and the tab route list, all through `ApiTransport` and the real repositories with the interceptor installed. The app was installed on an Android 16 x86_64 emulator and opened into the **Profile** tab with the **TEST MODE** badge and no `AndroidRuntime` failure; a system-process ANR dialog from the software-rendered emulator covered part of that run.

**Surprises**: the emulator's System UI is slow under software rendering and raised "System UI isn't responding" dialogs while the app itself rendered. Gradle once lost its daemon during an emulator build, so a later build and test run was repeated with the emulator stopped; it passed.

**Left undone**: not every tab was opened on a device. The sample route list in the test covers the load-time calls of each tab, but deep actions (RSVP, upload, purchase) were not exercised on a device. The Windows PC path in `docs/ANDROID_STUDIO.md` was not run on Windows.

---

### 2026-12-11 — local Android emulator path for Windows testers

**Intended**: make the first Android test run work. The owner uploaded the APK to Appetize, waited in a queue, and got an error while Appetize downloaded the app.

**Found**: the Appetize **Free** plan allows 3-minute sessions, 30 minutes a month, a throttled queue and two active devices (pricing page, 2026-12-11). A full test pass cannot run there, and a queued start can fail while it loads the 58 MB APK. The APK itself is sound: every ABI (`arm64-v8a`, `armeabi-v7a`, `x86`, `x86_64`), `minSdk` 26, `targetSdk` 36, v2 signed, zip tested, `com.swolo.app.debug` with `MainActivity` as the launcher. Registration to `POST /v1/auth/verify-email` and the reset token path were already in the build.

**Done**: `scripts/android-emulator-windows.ps1` installs the Android command-line tools (and a private JDK 17 when Java is missing), the emulator and a system image, creates the `swolo-test` AVD, starts it, installs the APK and opens the app; it also sends a `swolo://` link to the app with `-VerifyLink`. `docs/ANDROID_EMULATOR_WINDOWS.md` documents the path, the Codespace origins the APK needs, the adb deep-link commands for verification and reset, and troubleshooting. `docs/APPETIZE_TESTING.md` §1.1 records the free-plan limits.

**Surprises**: the Appetize free plan, not the APK, is the blocker. A hosted emulator also cannot take a `swolo://` link from a browser, but `adb shell am start -a android.intent.action.VIEW -d …` on a local emulator can, so no paste path is needed there.

**Left undone**: no Windows computer ran the script. Registration, the verification mail, the paste path and the password reset were not run, because Mailpit is private to the Codespace owner and the Codespace stopped answering at 10:38.

**Verification**: an Android 16 `x86_64` emulator was started in the build environment (`/dev/kvm` was available) and `adb install -r -g` answered **Success** for the 58 MB APK; the launcher activity opened in 1.1 s with no `AndroidRuntime` failure; the welcome screen, **Create your account** and **Welcome back** drew; a sign-in attempt answered *That email and password do not match.*, a real `401` from the Codespace API, which proves the network path. One defect was found and fixed: **Resend verification** broke mid-word on a 320 dp screen, so the two sign-in links now stack; the rebuilt APK was reinstalled and the fix seen. `scripts/android-emulator-windows.ps1` parses under PowerShell 7.4; `commandlinetools-win-11076708_latest.zip` answers 200; the Temurin 17 Windows JDK link answers 200; `sdkmanager --list` offers `emulator`, `platform-tools` and both system images; `:app:assembleDebug` BUILD SUCCESSFUL with the Codespace origins in `BuildConfig`.

---

### 2026-12-11 — hosted-emulator testing path for verification mail

**Intended**: make the first Android test run possible on Appetize from a Windows PC, where the verification and reset links (`swolo://…`) cannot reach the hosted emulator.

**Done**: the Android **Verify your email** screen now has a *Verification link or token* field and a *Verify this link* button that calls the real `POST /v1/auth/verify-email`; the reset form accepts either the whole `swolo://auth/reset-password?token=…` link or the bare token, and **Forgot password** now offers *I already have a reset link* so the reset form is reachable without a deep link. `docs/APPETIZE_TESTING.md` §6 documents the paste path.

**Surprises**: the workspace toolchain (JDK, Android SDK) does not survive a restore, so the build needed a fresh JDK 17 and SDK 36 install before it could run.

**Left undone**: no Appetize session, emulator or device ran this build. The APK still has to be built with the public origins of a running backend; the default build points at `http://10.0.2.2:3000`.

**Verification**: `:app:assembleDebug` and `:app:testDebugUnitTest` — BUILD SUCCESSFUL (2026-12-11).

---

### 2026-12-10 — pre-publish implementation pass

**Intended**: work through `PRELAUNCH_AUDIT.md` and close the code-shaped blockers: production adapters, store billing, moderation, missing product features, contracts, infrastructure, client defects.

**Done**: S3/SQS/SES/Secrets adapters and `/metrics`; Apple and Google store verification with webhooks; booking-hold expiry; staff TOTP MFA and a server-rendered moderation console; licensed media screening with a fail-closed port; outbox relay; saved posts, invites, typing/presence, paid-event gating, password-free deletion, legal endpoint, receipts; OpenAPI parity at 361/361 routes; Dockerfile, Terraform, image/deploy workflows, migration/backup/restore scripts; Android navigation back stack, image decoding, theme, member profile, Play Billing catalogue and purchase screen, saved, legal, deletion, invites and typing; iOS Dynamic Type, ATS split, member profile, StoreKit 2, legal, deletion, invites and typing. Details and per-item status are in `PRELAUNCH_AUDIT.md` §17.

**Left undone**: iOS was never compiled; no device or emulator ran either app; the integration suite and migrations 0027–0030 never ran against PostgreSQL; no Docker build, restore drill, live store purchase, push delivery or AWS call happened. Attestation, offline cache, adaptive layouts, full localisation, Android qualification upload, crash reporting, venue editing and recurrence gaps remain. The Jest open handle remains.

**Verification**: `pnpm typecheck` pass; 77 API unit tests pass with 68 integration skipped; contract check pass (293 paths, 361 operations, parity 361/361); Android `assembleDebug` and unit tests BUILD SUCCESSFUL; `terraform validate` and `fmt -check` pass.

---

### 2026-12-10 — Visual design phase, second reference pass

**Intended**: re-check the whole app against the owner's four reference images, including what each surface looks like with no content and with content, and fix what did not reach the reference quality.

**Found** (by inspecting an HTML preview harness built from the native layout values, because neither app can be rendered here): the welcome screen put the headline directly under the wordmark with the photograph lost in a dark scrim; the profile header was a flat card with the page title repeated above it and six counts in cramped rows; Discover showed recommendations as grey bullet paragraphs and its primary Follow action was a grey chip; the Communities, Discover and crew lists showed blank space when empty; the iOS `SafetyCentreView` still used the stock `Form`; and the gradient call-to-action from reference 2 existed on neither platform.

**Done**:
- **Welcome** re-composed on both platforms to the reference order: wordmark, two-tone headline and body in the upper half, the photograph visible through the middle, actions anchored at the bottom. A five-stop scrim keeps the copy at full contrast at any image brightness. iOS uses a `GeometryReader` with weighted spacers; Android splits into a non-scrolling `WelcomeLayout` and a scrolling `FormLayout`.
- **Profile** now reads like the reference: a photographic header (blurred avatar on iOS; a gradient band on Android, whose module has no image loader), the identity card overlapping it by 46 pt, a 32 pt display name with `@username` beneath, a 3-line bio, activity tag chips and the six counts in equal columns. The empty account gets one explicit prompt instead of a repeated title. Android gained its missing `BottomBarInset`.
- **Discover**: reasons are chips (falling back to lines if any is longer than 40 characters), the primary Follow action is the reference's pastel gradient pill, and a followed member gets an explicit "Unfollow" chip so the label still states what a tap does. Empty state names the three profile fields that unlock matching.
- **Empty states**: 13 on Android communities, 13 across the two iOS community views, and one on each Discover. Copy says what to do next; privacy-limited lists keep a privacy message rather than an empty-list one.
- **Safety centre** moved onto the tokens with its guidance text word-for-word and every control preserved.

**Decisions**: the gradient is used once per screen, for the primary social action only (ADR-069 still holds: no other new colour). A followed member is shown as "Unfollow", not "Following", because a button must state its action.

**Verification**: Android `./gradlew :app:assembleDebug testDebugUnitTest --no-daemon` — `BUILD SUCCESSFUL`, APK 61,252,815 bytes; the full tree runs 18 unit tests, 0 failures. `swiftc -parse` over 117 Swift sources — no diagnostics. The HTML preview was screenshotted and inspected; it showed and then confirmed the welcome, profile (empty and loaded) and Discover compositions. **No iOS build and no device render exist**, so KI-51 remains open.

---

### 2026-12-10 — Visual design phase: the reference-derived SWOLO design system

**Intended**: apply the owner's seven supplied design references to the existing native applications — the appearance only, with every screen, workflow, endpoint and permission unchanged.

**Done**:

- **Design system, both platforms.** `SwoloUI/SwoloDesignSystem.swift` adds the palette (ink `0A0B0D`, elevated `141619`, raised `1B1E22`, paper `F3F4F1`, ice-mint accent `7BEEE0`), a compressed display type scale, 28 pt card / 18 pt control radii, screen and tab-bar insets, a canvas with one mint bloom, and the `swoloDisplay`/`swoloEyebrow`/`swoloCanvas`/`swoloPlainSurface` modifiers. `core/ui/theme/SwoloTheme.kt` mirrors the tokens and replaces the default Material scheme with a forced dark scheme, the same type scale and the same shapes. `SwoloUI/SwoloComponents.swift` and `core/ui/components/` add the shared surfaces: screen scaffold, header, card, paper card, section header, primary/secondary/icon buttons, chips, pill picker, field style, stat, avatar, notice, empty state, loading, hero backdrop and the floating tab bar.
- **Welcome hero.** The reference welcome screen is reproduced with one generated monochrome gym photograph per platform (`SwoloHero.imageset`, `drawable-nodpi/swolo_hero.jpg`), a gradient scrim, the compressed headline and two pill actions. All welcome, sign-in, registration, recovery and reset fields, validation and API calls are unchanged.
- **Navigation chrome.** The stock iOS tab bar and Android `ScrollableTabRow` are replaced by the reference floating glass capsule with icon targets. All destinations, tag indices, deep-link mappings, accessibility labels and the notification-token observer are unchanged; the bar scrolls because SWOLO has twelve to thirteen destinations.
- **Screens restyled**: seventeen iOS views (auth, verification, profile, onboarding, settings and notification inbox, discover, feed, venues, communities and crew detail, events and create event, trainers, messages, moments, check-ins) and eighteen Android surfaces (shell, auth, verification, splash, profile, discover, communities, trainers, messages, moments, check-ins, onboarding, settings, safety, notifications, feed, venues, events). Presentation only: every ViewModel/store call, form field, validation, permission gate, dialog, sheet and accessibility identifier was preserved; the Android changes compile against the same models and the two serialization tests still pass.
- **Documentation**: ADR-069, the `EXC-08` amendment, KI-51 and KI-52, the phase record, and the architecture notes on both platforms.

**Decisions**: **ADR-069** — adopt the reference direction as a shared token and component layer, amend `EXC-08` rather than delete it, forbid values outside the tokens, use photography only where the references do, and keep the functional exclusions (`EXC-01`, `EXC-05`) intact.

**Surprises**:

- The request contradicted `AGENTS.md` §2 / `EXC-08`, which deferred all visual design. Handled as an owner approval, not a silent exception: the exclusion is amended and the conflict is logged as KI-52.
- This environment has no Java, Android SDK or Xcode. A JDK 17 and Android SDK 36 were installed from tarballs under `/tmp` to obtain a real Android compile; Swift 6.0.3 for Linux was installed to obtain a syntax check. Xcode and SwiftUI cannot exist on Linux, so iOS type checking needs the hosted macOS workflow.
- A reviewer caught a genuine type error in the new `SwoloScreen`: an `AnyView?` was passed where a `View` was required. Fixed with a conditional inside the header builder. This is exactly the class of defect the missing iOS type check cannot catch, and the reason KI-51 is High.
- Each restyled Android screen paints its own `SwoloBackground`; the shell initially painted a second one, so the mint bloom doubled. The shell now supplies only the base ink and the floating bar.
- `SafetyCentreView` in the iOS settings file was deliberately left on stock `Form` styling because it is safety-critical and outside the screen briefs; it is the one remaining visually inconsistent surface.

**Audit pass**: an independent review found defects that this pass then fixed — the floating bar's inset was reserved twice (iOS `safeAreaInset` plus 96 pt of content padding in 15 screens; the padding is removed and the safe-area inset is the single owner), `AGENTS.md` and three architecture/index documents still forbade visual design, the phase record miscounted its own delivery, seven iOS buttons still used the system prominent style, four design-system symbols were dead, and the Android shell painted a duplicate canvas. The Android bar also now scrolls its active destination into view.

**Left undone**: the redesign has not been seen on a screen. The `ios` workflow must type-check and launch it; the debug APK must be installed on an emulator; the six reference-analogue surfaces need a recorded screenshot. `SafetyCentreView` still needs the tokens.

**Verification**: Android `./gradlew assembleDebug testDebugUnitTest` — result recorded in `PHASE_PROGRESS.md` §20.3. Swift 6.0.3 `swiftc -parse` over every Swift source under `apps/ios` — exit 0. No iOS build, no Android run, no screenshot: the visual result is **unverified** (KI-51).

---

### 2026-12-10 — iOS sign-in could not save the session

**Intended**: make iOS sign-in work in Appetize and make the signed-in flow testable end to end.

**Found**: the password was correct and the API returned the tokens. `SessionManager.complete` then wrote them to the Keychain and the write failed, so the app threw away a valid session and showed `The session could not be saved securely on this device.` The Appetize job builds with `CODE_SIGNING_ALLOWED=NO`. An unsigned Simulator binary carries no `application-identifier` entitlement, and every Keychain call then answers `errSecMissingEntitlement (-34018)`. The app had no second store, so no account could enter the app. `IOS_ARCHITECTURE.md` §10 already promised an `errSecInteractionNotAllowed` retry that the code did not implement.

**Done**:
- `KeychainSessionStore.save` updates an existing item and adds a missing one, keeps the device-only `AfterFirstUnlockThisDeviceOnly` class, and reports the exact status when it refuses.
- `FileSessionStore` keeps the session in Application Support with `completeFileProtectionUntilFirstUserAuthentication`, excluded from backups.
- `ResilientSessionStore` writes the Keychain first and falls back to that file only when the Keychain refuses. A later successful read moves the session back into the Keychain and deletes the file. Logout clears both.
- `SessionError.storage` carries the failing layer, so the message reads `... (keychain -34018)` and a screenshot names the cause.
- `SessionModel` composes the resilient store. The Appetize workflow signs the Simulator app ad hoc (no Apple team), rebuilds unsigned if that fails, and reports whether the binary carries `application-identifier`.
- New `SessionStoreTests` cover the fallback, the file-to-Keychain move, the clear path, the file round trip and the diagnostic message. `SessionManagerTests` adds the `.storage` mapping case.

**Decisions**: the Keychain stays the primary store. A protected, backup-excluded file is a second line of defence for builds where the Keychain cannot work, not a replacement; it is deleted as soon as a Keychain write succeeds. The storage error names its layer because a silent product message hid the real cause for a whole session.

**Surprises**: the defect was in the build configuration, not the API or the session logic. The same source works when the binary is signed. The hosted workflow had been producing an app that could never keep a session.

**Left undone**: no Keychain write has been observed yet. Read the Appetize build log for "carries application-identifier", then sign in, restart the app and check that it stays signed in. KI-50 tracks it.

**Verification**: `node scripts/check-docs.mjs`, `node scripts/check-architecture.mjs` and `node scripts/check-appetize-origins.mjs` pass locally, and both workflow files parse as YAML with the build shell block syntax-checked. No Swift or Xcode toolchain exists in this workspace, so the hosted workflows are the only compile and test evidence. Hosted `ios` run [48519700983](https://github.com/FredTheFork/swolofitness/actions/runs/48519700983) on `55a539c` passed **Test session package**, which compiled and ran `SessionStoreTests` and the updated `SessionManagerTests`, the simulator build, and the launch job that installed the signed app in an iPhone simulator and uploaded its screenshot. Its published `ios-simulator-latest` zip was downloaded here: it contains `_CodeSignature/CodeResources`, and `strings SwoloApp.app/SwoloApp` shows `<key>application-identifier</key><string>FAKETEAMID.com.swolo.app.debug</string>`, so the main workflow now publishes an app whose Keychain can work. Hosted `appetize` run [48517929992](https://github.com/FredTheFork/swolofitness/actions/runs/48517929992) passed all four jobs on `6dceace` and its published pair carries the same entitlement; its `SwoloAPIBaseURL` is `http://localhost:3000` because that run had no inputs, so it cannot sign in until the workflow runs again with the Codespace or tunnel origins. No Keychain write, Appetize session or device run is observed.

### 2026-12-09 — iOS treated 201 Created as a failed registration

**Intended**: fix `The request failed (HTTP 201)` on a correctly filled iOS registration form in Appetize, then check the rest of the client code for the same class of defect.

**Found**: the locale fix let the request reach the API, and `POST /v1/auth/register` correctly answered `201 Created`. `AuthAPIClient.send` compared the status with `200`, so the app threw away the token body and showed `The request failed (HTTP 201)`. The account was already created and the verification email already sent. A retry with the same address will answer `409 email_taken`; the person must sign in or reset the password instead of registering again.

**Done**:
- The iOS session, account and feature clients accept every 2xx response for JSON and empty-body calls, so `200`, `201`, `202` and `204` are all success. `register` records the `201` in a comment.
- `AccountAPIError` now carries the API `detail` and `errors`, so account screens name a refused field instead of showing only the status.
- Android `ApiTransport` and `HttpAuthApi` accept every 2xx response. Android also decodes `errors` and shows `field message` on the auth screens.
- The iOS date-of-birth picker stops at the 18-year boundary, so the form cannot offer an age the API refuses.
- `AuthAPIClientTests` proves that registration succeeds on `201 Created`, that a refused field keeps its name, and that a `500` still fails. The hosted `ios` workflow now runs `swift test` for `SwoloSession` before it builds the app, so this defect cannot return silently.

**Decisions**: success is the 2xx class, not one pinned code. The equality check caused this defect and could fail any create endpoint; declared statuses remain in the call sites and the contract as documentation, not as the pass condition.

**Surprises**: the server finished the transaction and queued the email before the client threw. From the person's side registration is not idempotent: the second attempt is a conflict, not a retry. The new CI gate also showed that the session package tests had never compiled: stale two-argument `login` calls, `NSLock` calls inside async tests and a restore test with its clock before the login all failed once `swift test` ran.

**Left undone**: a new Appetize registration and the verify → onboard path are not observed.

**Verification**: `pnpm check:docs`, `pnpm check:contracts` and `pnpm check:appetize` pass locally. Hosted `android` run [48412415928](https://github.com/FredTheFork/swolofitness/actions/runs/48412415928), `backend` run [48412415955](https://github.com/FredTheFork/swolofitness/actions/runs/48412415955) and `security` run [48412415765](https://github.com/FredTheFork/swolofitness/actions/runs/48412415765) passed on `a3e1e51`, which carried the client change. Hosted `ios` run [48424559935](https://github.com/FredTheFork/swolofitness/actions/runs/48424559935) on `c824a88` passed the new `swift test` gate, the simulator build with every feature package, the publish job and the simulator launch. No Swift, Xcode or Android SDK toolchain exists in this workspace. A completed registration in Appetize is not observed.

### 2026-12-09 — iOS registration refused the locale tag

**Intended**: find and fix the cause of `The request failed: validation failed` when the owner registered in the iOS app in Appetize with a complete form (email, password, date of birth 1998, terms accepted).

**Found**: the client code explains the failure. `Locale.current.identifier` returns Foundation's underscore identifier (`en_US`), not a BCP-47 tag, and the API's `ensureLocale` accepts only `^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$`. Registration validates the account locale, and `upsertDevice` validates `device.locale`; both used that value, so the request always failed with `400 validation_failed`. No request body was captured; the error code and both code paths agree. The client threw away the field list and showed only `validation failed`.

**Done**:
- `Locale.swoloIdentifier` converts `_` to `-`, drops an `@keyword` suffix, checks the length and the API's pattern, and falls back to `Locale.preferredLanguages` then `en`. `zh-Hant_HK@...` becomes `zh-Hant-HK`.
- `APIProblem` decodes the API's `errors` array, and `SessionHTTPError` shows `field message` for each refused field, then the server `detail`, then the code.
- `docs/APPETIZE_TESTING.md` now has the terminal commands that trigger and follow the workflow, and a troubleshooting row for this message.

**Decisions**: fix the value the client sends instead of widening the API. `en_US` is not a BCP-47 tag; the server check is correct, and accepting the underscore would hide the same defect in any future client. Keep the generic code as a last resort.

**Surprises**: the device record validates `locale` too, so login would have failed the same way, not only registration.

**Left undone**: a new Appetize registration is not yet observed.

**Verification**: `pnpm check:docs` and `pnpm check:appetize` pass locally. The same mapping, ported to Node for the check, passes 8 cases, including `en_US` → `en-US` and `zh-Hant_HK@...` → `zh-Hant-HK`; it is not a test of the Swift function. The workspace has no Swift or Xcode toolchain, so the Swift change is covered by hosted `ios` run [48378653230](https://github.com/FredTheFork/swolofitness/actions/runs/48378653230) only; that run built, launched and published the simulator app. The `backend` run on the same commit (48378653488) stopped in `Start the zero-cost stack` before the integration tests; the docs-only commit (48381390879) and the contract commit (48383195274) both passed the same job, and no backend file changed, so that failure was a CI flake and not a defect.

### 2026-12-09 — Appetize origin inputs accept every URL shape

**Intended**: make hosted `appetize.yml` run 48366195789 pass. Both builds stopped at the input check with `realtime_url must start with wss://`, although the owner passed a working realtime origin.

**Done**:
- Added `scripts/appetize-origins.sh`. It trims whitespace and quotes, drops a pasted `realtime_url=` label, accepts `wss://`, `https://`, a bare host, one or two slashes after the scheme and uppercase, converts `https://` to `wss://`, drops any path and a trailing slash, and refuses only an origin the apps cannot use over TLS (`ws://`, `http://`, unknown schemes, an empty host).
- Moved the check into one `origins` job. The iOS, Android and publish jobs consume its outputs, so the raw text is no longer compared in two places.
- The check now prints the origin it received when a value is wrong, and writes the normalized pair to the job summary.
- Added `scripts/check-appetize-origins.mjs` (`pnpm check:appetize`), wired into `pnpm check` and the backend quality job. It covers 15 accepted shapes, 8 refused shapes, the workflow outputs, an empty local-only pair, and the missing-realtime case.
- Documented the accepted shapes and the new failure row in `docs/APPETIZE_TESTING.md`, and the check job in `docs/DEPLOYMENT.md`.

**Decisions**: normalize the input instead of comparing its text, because the same public origin has several correct spellings and a shape mismatch is not a defect in the build. Keep the `wss://` requirement for the realtime origin: Appetize loads the app from an HTTPS page, so a cleartext socket is refused, and the message names the value received.

**Surprises**: the first check version accepted `ftp://host` as a host named `ftp:` and accepted `http://` as an API origin, because the normalizer split on the first slash. Both were caught by the new check before the workflow used them.

**Left undone**: a hosted run of the new workflow, and an Appetize session against a Codespaces origin.

**Verification**: `pnpm check:appetize` passes locally; `bash -n` passes on the new script and on all 17 `run` blocks of the workflow; both workflow files parse as YAML; `pnpm check:docs` passes (622 links, 61 files). Hosted run [48368469227](https://github.com/FredTheFork/swolofitness/actions/runs/48368469227) passed all four jobs (`origins`, `ios`, `android`, `publish`) with empty inputs, which proves the new job wiring and the local-only pair. A run with a real origin pair is not yet observed, so a signed-in Appetize session remains unverified.

### 2026-12-09 — GitHub Codespaces backend path

**Intended**: let the owner run the real backend in a GitHub Codespace and use the forwarded origins for Appetize, without a Mac, `cloudflared` or a paid service.

**Done**:
- Added `.devcontainer/devcontainer.json` (Node 24, pnpm, Docker-in-Docker; ports 3000, 3001 and 8025 forwarded; admin and data ports ignored) and `.devcontainer/post-create.sh` (frozen-lockfile install).
- Added `./scripts/dev-codespace`. It runs `dev-up`, makes only the API and realtime ports public through `gh`, and prints the two Appetize inputs. `./scripts/dev-codespace private` makes them private again.
- `dev-up` now detects `CODESPACE_NAME`/`GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN`, writes `APP_ORIGIN` and `REALTIME_URL` as the forwarded HTTPS/WSS origins, and prints them. New shared helpers: `is_codespace`, `codespace_url`, `codespace_ws_url` and `set_env_value`.
- Added `scripts/check-devcontainer.mjs` (`pnpm check:devcontainer`) and wired it into `pnpm check` and the backend quality job. The backend workflow now also triggers on `.devcontainer/**`.
- Added `.github/workflows/devcontainer.yml`. It builds the container with the Dev Container CLI, runs the post-create install, and checks Node, pnpm, Docker-in-Docker, Compose and `pnpm check:devcontainer` inside it.
- Documented the path in `docs/CODESPACE_BACKEND.md`, linked from the index, local infrastructure, Appetize, deployment and the root README.
- Corrected records that still said the Compose stack was unrun: hosted run 48338632440 (2026-12-09) passed the `backend.yml` local-stack job, including `dev-up`, `dev-health` and the integration suite.

**Decisions**: use Docker-in-Docker so the pinned `docker-compose.yml` stays the only local data plane. A Codespace is environment A/B: only ports 3000 and 3001 are public and only test data is used. Keep `dev-up` as the one script that writes `.env.local`, so the same command works on a computer and in a Codespace.

**Surprises**: Codespaces `portsAttributes` has no visibility key, so `gh codespace ports visibility` or the Ports panel is required. `APP_ORIGIN` must be the forwarded HTTPS origin in a Codespace, not localhost, or links and client config point at the hosted phone.

**Left undone**: the first real Codespace session, port forwarding, Docker-in-Docker and the WSS upgrade through the GitHub proxy; an Appetize session against a Codespace URL; public ports under an organisation policy.

**Verification**: `pnpm check:devcontainer` passes; `bash -n` passes on the new and changed scripts; `./scripts/dev-codespace` refuses outside Codespaces with a clear message; documentation links checked. Hosted runs 48360210708 (`devcontainer`), 48360210680 (`backend`) and 48360210650 (`security`) all passed. The devcontainer run built the image, completed the post-create install and passed the in-container tool checks; the backend local-stack job again ran `dev-up`, health and the integration suite. No Codespace session has been opened, so GitHub port forwarding, the WSS upgrade and an Appetize launch against a Codespaces origin remain unverified.

### 2026-12-09 — Appetize build and upload path

**Intended**: let the owner upload one iOS file and one Android file to Appetize and run both without a Mac, a phone or a paid account.

**Done**:
- Added `.github/workflows/appetize.yml`. It builds the Simulator `.app` on the hosted Intel macOS runner and the debug APK on Ubuntu, checks the binary architectures, the embedded API endpoint and both archive layouts, and publishes `SwoloApp-ios-simulator.zip` and `SwoloApp-debug.apk` to one rolling `appetize-latest` release.
- Added optional `api_base_url` and `realtime_url` inputs. The iOS build overrides `API_BASE_URL`/`REALTIME_URL`; the Android build passes `swolo.debugApiBaseUrl`/`swolo.debugRealtimeUrl`. This is required because Appetize cannot reach a developer machine, and the local Quick Tunnel is the project's free public origin.
- Added optional Appetize API upload when the `APPETIZE_TOKEN` repository secret exists. The workflow keeps the same two Appetize apps (keys in `appetize-apps.json`) and writes their links into the release notes and run summary. Without the secret, the two files are downloaded and uploaded by hand.
- Documented the full path, account verification, limits and troubleshooting in `docs/APPETIZE_TESTING.md`, and linked it from the index and both app READMEs.

**Decisions**: keep both platforms in one workflow and one release so the owner has one place to download from. Use the Appetize REST API behind an optional secret instead of hard-coding a token or a public link. Do not add a mock backend: the build must point at the real local API through the documented tunnel.

**Surprises**: the existing Debug build already produces a universal Simulator binary (`arm64` + `x86_64`), which is the architecture Appetize recommends. The only missing piece was a public API origin and one place that publishes both files.

**Left undone**: a manual Appetize session and the automatic upload; the upload needs the owner's token, and the endpoint overrides need a live tunnel.

**Verification**: workflow YAML parsed and all 14 `run` blocks passed `bash -n`; documentation links checked. Hosted run [48336638586](https://github.com/FredTheFork/swolofitness/actions/runs/48336638586) passed all three jobs, published `SwoloApp-ios-simulator.zip` (13,116,181 bytes) and `SwoloApp-debug.apk` (60,078,156 bytes) to `appetize-latest`, and both files downloaded and opened as valid zip/APK archives. The run used the empty inputs, so it verified the default localhost build, not the tunnel override.

### 2026-12-09 — Hosted iOS simulator build and first green GitHub Actions run

**Intended**: make the full project available on GitHub and produce a free iOS Simulator build without a Mac.

**Done**:
- Pushed the complete source to `main` in `FredTheFork/swolofitness`.
- Replaced the self-hosted iOS workflow with a free hosted `macos-26-intel` job that builds the workspace, packages `SwoloApp.app`, uploads it with a launch screenshot and Xcode log, then installs and launches it on a Simulator.
- Fixed the compile and project defects exposed by real macOS builds: actor-isolated Core Location and notification delegates, missing session-gate state, the duplicated Xcode group path, `URLResponse.statusCode` use, and several feature-package type errors.
- Fixed CI setup: action versions, pnpm before cache setup, Nest decorator metadata in source mode, `Reflector` injection, and production dependency advisories.
- Security, Android, Backend and iOS workflows now pass. iOS run 48305517948 built, packaged, uploaded and launched the app; `SwoloApp-ios-simulator` is 12.9 MB.

**Decisions**: use GitHub's free Intel macOS runner and a generic Simulator destination; do not spend hosted ARM minutes on queue time. Surface Xcode errors as check annotations because public artifact/log downloads need a GitHub session.

**Surprises**: the project had never been compiled on macOS, so the first real builds exposed a chain of Swift 6 isolation errors, a resource path that resolved one directory too deep, and API clients that called the HTTP-only `statusCode` on `URLResponse`.

**Left undone**: iOS XCTest targets, device signing/install, TestFlight, Appetize upload and visual review of every screen after launch.

**Verification**: iOS run [48305517948](https://github.com/FredTheFork/swolofitness/actions/runs/48305517948) — Build, Package, Upload, Launch, screenshot and log all success. The split workflow then passed all three jobs in [run 48323156613](https://github.com/FredTheFork/swolofitness/actions/runs/48323156613): build, public release publish and simulator launch. Artifacts: `SwoloApp-ios-simulator`, `SwoloApp-ios-simulator-launch`, `SwoloApp-ios-xcode-log`. Android, Backend and Security workflows pass on GitHub.

### 2026-12-08 — Phases 14–19: completion, QA evidence and release preparation

**Intended**: finish notifications/search/personalisation, trust and safety, i18n/accessibility/platform, QA/security/performance/load, release preparation and operational controls without inventing provider evidence.

**Done**:
- Completed APNs/FCM client wiring, notification preferences, delivery rows, deep links and a real engagement scheduler for reminders, follow-ups, Moment prompts, matching digests and milestones. A live API start swept real data and created one `moment.prompt` notification with in-app and pending push rows.
- Added PostgreSQL FTS/trigram + PostGIS search filters and explainable discovery; added mixed-type search regression coverage.
- Completed safety/privacy surfaces, staff moderation/appeal/privacy APIs, native safety screens, trusted contacts and event safety sharing.
- Added locale-aware native formatting, bounded iOS locale identifiers, Android notification permission/deep-link handling and iOS APNs configuration.
- Added release signing configuration (Gradle properties, no key committed), an Android release AAB, a populated iOS privacy manifest, a static support/privacy/deletion site and reviewer/release documentation.
- Added runtime feature-flag enforcement for search, discovery and push, with Redis-backed invalidation; admin changes are audited.
- Ran local load tests at 10/50/100 concurrent clients against a production build and recorded the measured ceiling.

**Surprises**: load testing exposed a genuine mixed-search SQL parameter bug (500s when several entity types were requested). It was fixed by isolating each entity's positional parameters, excluding unused viewer parameters on global tables, and adding all-nine-types coverage. At 100 concurrent clients discovery p95 reached 545 ms, so the 300 ms read objective is only demonstrated through 50 concurrent locally.

**Left undone**: iOS compilation/archive/TestFlight, physical-device QA, APNs/FCM/Stripe/Apple/Google credentials, signed Play AAB, production infrastructure/S3-CDN, legal review, live support/privacy/deletion URLs, production-scale load, penetration test and store review. Feature flags for moderation and payments remain stored-only.

**Verification**: 68/68 integration, 29 unit, typecheck, lint, contracts (163/207/103), architecture, docs; Android `:app:assembleDebug` and `:app:bundleRelease` success (AAB unsigned); plist parse for the privacy manifest; load results in [`QA_REPORT.md`](QA_REPORT.md). No commit or push was made.

### 2026-12-08 — Phases 12 and 13: trainer marketplace and monetisation

**Intended**: implement professional registration, staff verification, discovery, services, availability, bookings, classes, community linkage, reviews and moderation together with server-authoritative payments, subscriptions, refunds, payouts and audit.

**Done**:
- Applied migrations `0019`–`0024` for professional metadata, sessions/bookings, product entitlement keys, external rail, review reports, qualification reviewer authority, private business contact fields and public operating areas.
- Added `ProfessionalModule`, `PaymentsModule` and staff marketplace administration. Professional applications, staff decisions, profiles, photos, qualifications, services, availability/exceptions, sessions, bookings, attendance, waitlists and reviews are implemented with verification and ownership gates.
- Added public computed one-to-one availability (`GET /v1/trainers/{handle}/availability`) that excludes exceptions, bookings, sessions and past times; the integration suite verifies unique slots.
- Payments resolve products/rails server-side; orders are idempotent; fake and Stripe providers implement the port; Stripe webhooks verify signatures, dedupe and now reprocess a failed event on provider retry instead of discarding it; store receipts require server verification; subscriptions/entitlements, refunds, connected accounts, payouts, ledger and staff finance are implemented.
- Built native trainer/payments modules for iOS (models, API, model, SwiftUI screens, tab and Xcode package wiring) and Android (models, repository, Hilt binding, ViewModel, Compose screens, tab and Gradle wiring), including application, services, slots, sessions, bookings, attendance, reschedules, reviews, subscription state and payouts.
- Updated the OpenAPI contract to 255 paths / 314 operations / 97 schemas and added the availability operation.

**Surprises**: the first webhook implementation treated every repeated event id as processed; a failed event was recorded but its retry was acknowledged as a duplicate, permanently losing the payment. Fixed by reprocessing unprocessed stored events. Native service-kind values also initially diverged from the contract (`group_class`/`beginner_intro` instead of `class`/`small_group`); corrected before final compilation.

**Left undone**: iOS compilation/run, Android device run, real Stripe/store credentials, tax calculation/reporting and dispute workflow, real KYC/settlement, and full device payment/verification testing.

**Verification**: backend typecheck and lint pass; unit/process tests pass; contract pass at 255/314/97; Phase 12/13 integration 10/10 pass (full integration 63/63); Android `:app:assembleDebug` pass; Swift sources parsed with zero syntax errors. No commit or push was made.

**Reliability fixes**: raw request bytes are retained for Stripe HMAC verification; webhook settlement validates buyer, amount and currency and serialises duplicate deliveries on the order row; class cancellation refunds paid participants; payout ledger entries no longer double-credit commission already recognised at sale; expired verification cannot be bypassed through the product/order path. Migration `0024` adds private business contact fields and public operating areas.

### 2026-12-08 — Phases 9, 10 and 11: audit repair pass

**Intended**: close the findings from the first audit and verify the resulting tree.

**Done**:
- Backend: `ensureAccess` now rejects blocked direct conversations; conversation member lists use a 250-row limit; `createEventChannel` reuses an existing event conversation; check-in deletion marks routine signals stale instead of disabling all routines; message payloads include reactions; message send/edit run text moderation; group message lists hide messages from blocked senders; notifications skip blocked recipients.
- Realtime: iOS and Android no longer acknowledge `ack`/`ready`/`subscribed`/`hello`; iOS refreshes empty threads; Android reopens the selected thread on `ready`; Android reaction handling is a single branch.
- Native: iOS `MomentCamera.retake()` no longer builds a second multi-camera session; iOS and Android message screens now expose reactions and editing; Android attachment links open the signed URL; iOS displays image/video attachments.
- Contract: `Conversation` now uses `title`, trainer/organiser kinds and member metadata; `Message` includes reactions.
- Documentation: push-token registration is recorded as deferred with signed-build capabilities; known issues and phase records updated.

**Verification**: full integration 53/53; focused Phase 9–11 5/5; Android `:app:assembleDebug` success; Swift tree-sitter parse 0 errors across 130 files; contract 235 paths / 291 operations / 93 schemas; architecture 160 backend / 130 Swift / 109 Kotlin files; docs links 563 across 53 files; API/platform/workers/realtime typecheck pass.

**Left undone**: iOS compilation/device run, Android emulator/device run, native push-token registration, hardware camera matrix and baseline-only moderation queues remain external/verification gaps.

### 2026-12-08 — Phases 9, 10 and 11: messaging, social feed, check-ins and Moments

**Intended**: implement the complete communication, social-content and gym-presence system across schema, contract, backend, iOS and Android, with server authority, realtime delivery, media processing and graceful camera fallback.

**Done**:
- **Schema.** `0017_social_communication.sql` added conversation invites, post shares and hidden posts and aligned the existing messaging/content/check-in/Moment tables. `0018_post_media_only.sql` allows media-only posts while the service still requires text or an attachment. Fresh-database migration applied all 18 files; ledgers verified against a second empty database.
- **Messaging.** Direct/group/club/crew/event/trainer/organiser conversations, policy-gated message requests, invites, group roles, add/remove/leave/archive/mute, idempotent sending, replies, reactions, edits, deletion tombstones, delivered/read cursors, unread counts, attachments, blocking and reporting.
- **Realtime.** Authenticated WebSockets with event ids, subscriptions, acks, heartbeat, five-socket cap, Redis fan-out, client reconnect/resync and authoritative cursor recovery. Contract fixtures and 8 realtime tests pass.
- **Content.** Seven chronological feed scopes, text/image/video/multi-media posts, visibility and tag fields, reactions/comments/saves/shares/hides, pre-publication moderation, processed image variants and video poster/playback URLs.
- **Check-ins and Moments.** One-shot proximity or self-reported check-ins, expiry scheduler/sweep, cancellation/history controls, active status, routine opt-in controls, dual-camera detection with sequential/single fallback, preview/retake/publish, club Moments, reactions/comments/reporting.
- **Native.** iOS `FeatureMessages`, `FeatureFeed`, `FeatureCheckIns` and `FeatureMoments` are linked into the app; Android feature modules are wired into `SwoloApp.kt`. Android `:app:assembleDebug` passes.
- **Contract.** `scripts/check-contracts.mjs` reports 235 paths / 291 operations / 93 schemas.

**Decisions**: managed club/crew/event chats keep `community_channel` as the access authority; socket events are hints and HTTP cursors are authoritative; media processing is synchronous on completion; moderation is a deterministic baseline, not ML; no end-to-end encryption is claimed; the iOS and Android camera controllers always expose a fallback path.

**Surprises**: the original `post_body_check` rejected image-only posts before the service could accept them; `0018` was required. The local development database's `0017` checksum had drifted from the file after an earlier edit, so it was verified against a fresh database and the ledger was corrected before `0018` applied.

**Left undone**: iOS compile/run, Android emulator/device exercise, APNs/FCM provider delivery, S3/CDN adapter, physical dual-camera matrix.

**Verification**: `@swolo/api` typecheck passes; focused Phase 9/10/11 integration **5/5**; full integration **53/53** (after the final test run); realtime tests **8/8**; contract check **235/291/93**; Android `:app:assembleDebug` succeeds; all 130 Swift files parse with zero tree-sitter errors. No commit or push was made.

### 2026-12-08 — Phases 7 and 8: clubs, crews, communities, events and attendance

**Intended**: implement the complete Phase 7 club/crew/community system and Phase 8 activities/open-invites/events/attendance system across schema, backend contract, iOS and Android, with server-enforced permissions and private data isolation.

**Done**:
- **Schema alignment.** Migration `0016_communities_events.sql` reconciles the existing community/event tables with the contract instead of creating parallel models: four privacy modes, seven club roles, per-club `club_permission`, trainers, newcomer/welcome fields, crew availability/invitations, expanded channel kinds/visibility, event invitation/feedback/report/attendance-confirmation tables, expanded event metadata and milestone kinds. Applied successfully against PostgreSQL: 16 migrations, 142 application tables, 258 foreign keys, PostGIS 3.7.
- **Communities backend.** `CommunitiesModule` implements club creation/search/detail/edit/leave; public, approval-required, invite-only and private membership modes; join requests and accept/reject; invitations and accept/decline; remove/suspend/ban/reinstate; role changes; per-club permission matrices; channels and channel messages; club posts/comments/reactions; milestones; newcomer buddies; crews with requests, invitations, chat, availability and optional club association.
- **Events backend.** `EventsModule` implements discovery, open invites, one-off and DAILY/WEEKLY series, instance/series edit and cancellation, RSVP (`going`, `interested`, `maybe`, `not_going`, `requested`), join-request approval, capacity, waitlists and promotion, attendance confirmation/recording, participant visibility, recap, albums, feedback, change history, reports, invitations and suggestions.
- **Security corrections found during review.** Membership removal/suspension/ban now revokes `conversation_member` access to every club channel, and crew removal/leave does the same; reinstatement re-grants only the general channel. `requireClubAccess` no longer treats `requested`, `rejected`, `suspended` or stale `invited` memberships as access to private/invite-only data, and `/join` only activates an invite when a current pending invitation exists. Organiser approval of a join request now locks the event row and re-counts participants before accepting, closing an overbooking race. Capacity counts the union of going RSVPs and confirmed/checked-in attendance, excluding the joining user, so attendance can never be double-counted or silently overbooked.
- **Additional hardening after re-check.** Event albums and feedback are now participant/organiser-only; non-organisers receive only the aggregate feedback score, never other members' written feedback. Participant lists hide pending requesters, no-show/cancelled attendance and other members' attendance states from non-organisers. Ownership transfers atomically to another active member (the previous owner becomes administrator) instead of being rejected; role changes enforce the same rank rule as removals, and crew invitations cannot demote an existing active member. Event series detail filters instances through the same visibility rules as event detail, dropping a stale/invalid invitation no longer preserves private-event access, RSVP changes back to non-going promote the waitlist, capacity reductions lock the event and count the attendance union, and a failed recurring-series materialisation removes its partial series and instances.
- **Contract.** Added the Phase 7/8 paths and schemas, aligned invitation/role/recap/RSVP/attendance methods and response shapes, moved event batch lookup to `/v1/events/by-ids` so it no longer collides with analytics `/v1/events/batch`, and updated `check-contracts` to **207 paths / 254 operations / 93 schemas**.
- **Native.** Android communities/events feature modules now contain real Compose screens, Hilt view models, repositories and serialization tests; `:app:compileDebugKotlin` and `:app:assembleDebug` pass and Clubs/Events tabs are wired into the shell. iOS `FeatureCommunities` and `FeatureEvents` packages contain API clients, models, SwiftUI screens and tests, and are linked into the Xcode target with two new tabs; source syntax was parsed, but no Swift compiler is installed here.
- **Event photos.** Shared albums now complete the real media path on both clients: iOS uses PhotosPicker, JPEG normalisation and the upload ticket/complete flow before adding the album item; Android's upload request now sends the required `purpose='event'` and `checksum_sha256` fields (previously it sent `checksum`). The Phase 7/8 integration test uploads a real PNG through the ticket endpoint, completes it and attaches it to an album.
- **Audit follow-up.** Private/invite-only event channels now require event participation, organiser status or club event-management permission in both channel listing and direct history access, so ordinary members cannot read an event title or conversation through the club channel list. The member directory requires active membership even for public clubs. Invitation acceptance runs the RSVP before consuming the invitation, leaving a full-event invitation pending and retryable. Recaps/feedback require the event to have ended, and a repeated recap updates the same event post. Series edits now reconcile changed recurrence dates (create missing future dates, cancel removed dates, notify their participants) and pre-validate capacity across all retained future instances. A leaving crew leader hands leadership to the longest-serving active member or deactivates the crew. Club responses now resolve the current owner, archives soft-delete the club and revoke channel access, and ownership writes are serialised on the club row. Both native clients load visible participants on event detail (separate from the organiser attendance ledger) and offer a Connect action; Android was rebuilt and its feature tests pass.

**Decisions**: Keep the existing community/event tables and reconcile them through a forward migration rather than introducing a second model. Treat channel access and posting as separate permissions; announcements are readable to members but only leaders can post. Capacity is the union of going RSVPs and confirmed attendance, excluding the user being admitted. Waitlist promotion is immediate in this phase; expiring offers remain a schema capability for later.

**Surprises**: The contract checker's path collision with analytics surfaced that `/v1/events/batch` was already owned by product analytics. Renaming the event lookup avoided a silent routing conflict. The first full-suite run also caught a contract/backend mismatch on club channels (bare array vs `{data}`), now reconciled to `{data}` across backend, contract and both clients.

**Left undone**: iOS compilation/device runs, Android device runs, live channel realtime (Phase 9), monthly/yearly recurrence, expiring waitlist offers, club/event media-ticket UI, push delivery and the existing Phase 2 infrastructure gaps.

**Verification**: backend typecheck pass; `pnpm check:contracts` pass at 207/254/93; focused Phase 7/8 integration **8/8**; full integration **48/48** across auth/schema/readiness/phase56/phase78; Android `:app:compileDebugKotlin` and `:app:assembleDebug` pass with 6 feature serialization tests; iOS sources parsed but **not compiled**. No commit or push was made.

### 2026-12-08 — Phase 1–6 fourth audit: avatar evidence, shared context and honest status

**Intended**: close the follow-up audit's concrete media/social-context defects and remove documentation that contradicted the implemented platform.

**Done**:
- **Avatar media is constrained server-side.** Attaching a profile photo now requires the caller's own ready media with `purpose='avatar'` and a JPEG, PNG or WebP content type. A ready post/moment/video can no longer be attached as an avatar; an integration test uploads a post-purpose PNG and requires the profile patch to fail.
- **The full avatar path is exercised.** A new integration test requests a ticket, PUTs real PNG bytes to the signed local URL, completes processing, patches `avatar_media_id` and reads back a non-null `avatar_url`. The Android client now decodes and re-encodes every picked image to JPEG before upload, so unsupported picker formats cannot be mislabelled as JPEG.
- **Native shared context.** Connections on both platforms now open a shared-context view loaded from `/v1/connections/{id}/shared`, showing mutual connections and shared clubs/venues. This replaces the N+1 relationship-count requests and the count-only surface.
- **Shared-context coverage.** The social integration test connects a third member to both sides and requires the mutual list to contain that member, with club/venue arrays present.
- **Documentation reconciliation.** README, SECURITY, the Phase 4 record and PHASE_PROGRESS no longer claim that no product feature exists, use outdated migration/table/contract/test counts or say avatar upload is unimplemented.
- **Preferred facility in onboarding.** Both onboarding flows can search `/v1/venues?q=` and save the chosen venue through `/v1/me/favourite-venues`, closing the last explicit Phase 4 collection field. The submit path reads existing favourites and writes the union, so a replayed onboarding cannot wipe venues saved elsewhere. iOS reads inside submit and aborts on a failed read rather than replacing the set with one venue.
- **iOS media idempotency.** The avatar ticket request now goes through the retrying `sendIdempotent` helper, supplying the required `Idempotency-Key`; without it the real API would reject the request before any bytes were uploaded.
- **Dead code removed.** The unused relationship-count DTO/repository call and `mutualCounts` state were deleted on Android, and the obsolete profile-summary eligibility helpers were removed now that `candidate-eligibility.ts` is authoritative.
- **Connection contract nullability.** The connections page now filters a row whose profile summary cannot be loaded instead of serialising `profile: null` against the required OpenAPI field.
- **Onboarding reads fail closed everywhere.** Android moved the favourite-venues read from the initial load (where a failure blocked onboarding) into submit, and both clients now abort the replacement write if the existing set cannot be read first.
- **Storage selection fails closed.** `STORAGE_DRIVER=s3` now stops startup with an explicit message instead of constructing `LocalStore` and issuing `/_local` URLs that the storage route would reject. The missing S3/CDN adapter is recorded as KI-31 and the provider-adapter table says so.
- **Native status evidence narrowed.** PHASE_PROGRESS Phase 6 rows now distinguish backend verification from unrun native surfaces; AGENTS no longer calls the phases code-complete.

**Decisions**: Avatar media type is restricted to the three content types the serving path can declare; normalising in the client is preferred to trusting arbitrary picker formats.

**Surprises**: The shared-context endpoint already returned everything the native view needed, so the previous count-only implementation was an unnecessary N+1.

**Left undone**: Venue edit UI, iOS compilation/device runs, CI/Compose execution, external provider credentials and production infrastructure.

**Verification**: typecheck pass; lint pass; focused Phase 5/6 integration **14/14**; full integration **40/40**; Android `:app:compileDebugKotlin` pass; contracts 164/199/86; architecture 116/99/75; docs 560 links/50 files. iOS remains uncompiled on this Linux host.

### 2026-12-08 — Phase 1–6 third audit: viewer availability, follow-request contract and native parity

**Intended**: close the third audit's remaining correctness, contract and native product gaps so the Phase 1–6 surface is implementation-complete, while keeping iOS/runtime limitations explicit.

**Done**:
- **Group viewer availability.** Group suggestions previously filtered candidates by the requested instant but never checked the viewer. The viewer's own availability now gates the request before any query, and the explanation counts availability across the viewer plus all members using the same three-day UTC expansion. An integration assertion makes the viewer busy while three candidates are free and requires an empty group list.
- **Follow-request contract.** A missing profile summary is now filtered out rather than serialised as `requester: null`, which violated the required OpenAPI field and would have failed iOS decoding. New integration coverage enables approval, follows, lists the pending request with a non-null requester, accepts it and verifies the follow.
- **Avatar upload.** Both clients now use the real media pipeline: request a 5 MB-limited avatar ticket with a SHA-256 checksum, PUT the bytes to the signed URL, complete processing, patch `avatar_media_id`, then reload the profile. Android shows the uploaded image; iOS uses PhotosPicker and AsyncImage. Neither path has been run on a device.
- **Mutual connections.** Connection rows on both clients now load `mutual_connection_count` from the relationship endpoint and show it, so the Phase 6 “view relevant mutual connections” surface is no longer backend-only.

**Decisions**: None new. The avatar flow deliberately applies the avatar field in a separate PATCH so a normal profile save cannot accidentally clear it.

**Surprises**: The Android discover model already declared `RelationshipDto`; adding a second declaration was caught by the Kotlin compile and removed.

**Left undone**: Preferred-facility selection in native onboarding; venue edit UI; iOS compilation and any simulator/device run; external map/auth credentials and production infrastructure remain owner items.

**Verification**: `pnpm --filter @swolo/api typecheck` pass; `pnpm lint` pass; focused Phase 5/6 integration **12/12**; full integration **38/38**; Android `:app:compileDebugKotlin` pass after fixes. iOS remains uncompiled on this Linux host (KI-23).

### 2026-12-08 — Phases 5/6 second audit: hard exclusions, announcement contract and state hydration

**Intended**: close the second independent audit's privacy, contract and matching defects, then leave the whole Phase 1–6 surface buildable and evidenced.

**Done**:
- **One eligibility predicate.** `candidate-eligibility.ts` is now the single SQL definition used by people search, people recommendations, partner search and group matching. It enforces active/onboarded, discoverable, public profile visibility, minimum profile completeness (30), no active mute, and the latest `terms` consent being granted. Matching additionally requires `matching_opt_out = false`.
- **Manager announcements.** `POST /v1/venues/{id}/announcements` returned no `body`, so both native decoders rejected a successful insert. The response now contains the persisted body/expiry, the contract requires `body`, and the integration test publishes, lists and reads back an announcement.
- **Invitations and blocks.** Blocking now withdraws pending partner invitations in both directions; invitation lists hide blocked counterparts and responding to a blocked sender returns 404. Integration coverage proves the hidden list entry and rejected accept.
- **Exact-time matching.** Partner search expands three UTC days around a requested instant, so a member whose local evening falls on the previous/next UTC date is found; a Honolulu date-boundary assertion was added. Group suggestions filter candidates by the same exact instant and validate real calendar dates/instants before use.
- **Follow state.** Recommendation and partner-search items now include `viewer_following` and `viewer_follow_pending`, populated from `follow` and `follow_request`. Both native clients hydrate their button state from these fields; previously a refresh reset every card to “Follow”.
- **Native parity.** Weekly availability editors now expose one-off override windows with date ranges on both platforms; Android search omits an inapplicable distance/relevance sort instead of sending an invalid request; Android map style reloads from `/v1/config`; mute removes the card locally on both platforms.
- **Test harness.** Test-created members are tracked and all are deleted, announcements are removed before their author, and the group test now creates a fourth compatible member so its safe-group assertion is positive rather than vacuous.

**Decisions**: Minimum recommendation completeness is 30/100, documented here rather than left implicit; it is intentionally stricter than display-name-only onboarding. Public profile visibility is required for stranger discovery and matching; followers-only and private profiles are not surfaced. Both choices are conservative and can be relaxed by an explicit product decision.

**Surprises**:
- The announcement contract had made `body` optional while both clients required it and the server omitted it; the bug existed only because no endpoint test decoded the response.
- The original tests deleted users by a fixed three-id list, leaving newly created members behind; cleanup now uses every id registered by the suite.

**Left undone**:
- iOS remains uncompiled (KI-27); Android is compiled but not device-run (KI-28). Profile-photo upload and venue editing remain open (KI-22, KI-30).
- Social sign-in, licensed maps/places and push keys remain external-credential work.

**Verification**: `pnpm --filter @swolo/api typecheck`, `pnpm lint`, `pnpm check:contracts` (164/199/86) and Android `:app:compileDebugKotlin` pass; the focused Phase 5/6 suite passes 11/11 with the new exclusions, announcement, invitation, follow-state and date-boundary cases. Full gate results are recorded in the final session entry.

---

### 2026-12-07 — Phases 5/6 audit: native parity, matching correctness and durable routine changes

**Intended**: after the first independent audit of the Phase 5/6 implementation, fix every correctness, cross-platform and contract gap that could make the two phases inconsistent.

**Done**:
- **Database.** `0015_routine_signal_values.sql` replaces the `(user_id, kind)` unique constraint with `(user_id, kind, value)` and records `enabled`; removing a signal now disables that value instead of deleting the row, and derivation preserves disabled rows, so a stale refresh cannot resurrect a signal the member removed.
- **Matching.** Group recommendations load both-direction block edges and reject any candidate pair that blocks the other; `viewer_visible` now requires both `matching_opt_out = false` and `discoverable`; routine time-of-day and activity signals are loaded and scored with reasons; partner search filters candidates by their availability at the exact `starts_at` instant and paginates with a cursor.
- **Contracts.** `GET /v1/connections/requests` and its list item are documented; `viewer_visible` is in the recommendation schema; the exact-time partner filter is described. Contract gates now assert 199 operations and 86 schemas.
- **Android.** Weekly availability editor with add/remove/save, follow-request accept/decline, pending-follow (`202`) state that hides the button and never claims a follow took effect, manager announcement composer, `/v1/config` map style applied after startup, current-location dot, and a map style reload when configuration arrives.
- **iOS.** Weekly availability editor, follow-request accept/decline, pending-follow state, manager announcement composer, marker decoding aligned with the transport's snake-case strategy, relevance omitted when no text or distance is supplied, and explicit marker coding keys.
- **Documentation.** Phase progress, schema, API, testing, known issues and this log record migration `0015`, the corrected acceptance evidence and the remaining iOS/device gaps.

**Decisions**: No new ADR. The existing routine-signal contract is strengthened rather than replaced: values are addressable, removal is durable, and only enabled signals influence matching.

**Surprises**:
- The original unique key made removing one weekday remove the whole kind; changing it to `(kind, value)` was the smallest durable fix and needed a real migration, not a delete.
- Follow `POST` returns `202` for approval-required accounts. Both clients previously treated any success as following; they now keep a separate pending set.
- Android's map was created with the build-time style URL before `/v1/config` arrived, so a release build kept a 404 style. The map now reloads when the configured URL arrives and falls back only when the config is absent.

**Left undone**:
- iOS remains uncompiled on this Linux host (KI-27); Android is compiled but not device-run (KI-28).
- Venue editing, native mutual-connection detail and manager tooling beyond announcements remain API-only or later work.
- Licensed maps/places and social sign-in still need owner credentials.

**Verification**: `corepack pnpm --filter @swolo/api typecheck` and `corepack pnpm lint` pass; focused `phase56.integration.test.ts` passes 9/9 with a multi-day routine, durable signal removal and exact-time partner assertions; `corepack pnpm test` passes 59 unit/process tests; `pnpm check:contracts` reports 164/199/86; Android `:app:compileDebugKotlin` passes; iOS **not built/tested**. No commit or push was made.

---

### 2026-12-07 — Phases 5 and 6: venues, native maps, social discovery and matching

**Intended**: implement both phases end to end across PostgreSQL/PostGIS, the NestJS API, OpenAPI, Android and iOS, then close correctness, consistency and documentation gaps before accepting them.

**Done**:
- **Schema and venues.** `0013_venues_discovery.sql` added the 14-value venue taxonomy (legacy values migrated), venue activities/managers/merges/announcements, club–venue links, follower requests, coarse `profile_location`, match weights, routine signals, recommendations and partner invitations. `0014_venue_claim_staff_reviewer.sql` fixed the claim reviewer to reference `staff_user` rather than `app_user`. Venue search uses PostGIS `ST_DWithin`/`ST_Distance`, supports text/city/postcode, venue type, activity, country, radius and distance/name/relevance sort, and returns venue plus public event/club map markers. Venue detail exposes clubs, trainers, upcoming events, consented community check-ins and announcements; private clubs are filtered out of venue discovery. Claim decisions create real `venue_manager` rows; duplicate merges retain the source as inactive with `merged_into_id`, move references, and redirect detail reads to the canonical venue.
- **Places and maps.** `PlacesProvider` has a licence-clean local fixture and a licensed Mapbox adapter behind `PLACES_DRIVER`/`PLACES_API_KEY`; an unconfigured licensed driver returns 503. Android uses MapLibre `11.8.0` with the `/v1/config` style, venue/event/club overlays, foreground single-fix location, manual search and detail. iOS uses MapKit with the same annotations and `ForegroundLocation`; no background location or raw member coordinates are exposed.
- **Social graph and preferences.** Follow/unfollow, connection requests/accept/reject/remove, blocks and mutes are implemented on both clients, with shared relationship state. Preferences cover activity interests, level, intensity, environment, group size, frequency, partner style, community setting and venue favourites. Availability supports recurring and exception windows in the member's IANA zone; DST-correct overlap is unit-tested.
- **Routine learning and matching.** Routine signals derive only from explicitly authorised check-ins and attended/created events, require the minimum sample threshold, and can be disabled, reset or used to remove samples. Reset also disables routine learning. Matching is computed server-side from loaded records using versioned weights; recommendations persist score, factors and explanation, exclude blocked/hidden/underage/non-discoverable members, and never use protected attributes. Partner search, invitations (accept/decline/withdraw) and small-group recommendations (3–8) are wired to both apps.
- **Discoverability.** Both privacy screens now expose `discoverable` as well as `matching_opt_out`; profile search and matching consult the same server-side flags.
- **Documentation.** Phase progress, schema, API, testing, security, privacy, provider, zero-cost, architecture, assumptions, roadmap, glossary, known issues, decisions (ADR-068) and this log were updated in the same change.

**Decisions**: ADR-068 records the implemented map split (MapKit iOS, MapLibre Android) and supersedes ADR-061's MapLibre-both statement. Venue markers are venue rows; event and public-club pins come from a bounded read model on `GET /v1/venues`, not a second endpoint.

**Surprises**:
- Claim approval originally wrote `venue_claim.reviewed_by` against `app_user`, which cannot hold a staff id; migration `0014` was required.
- A merged source venue remained readable and returned its own stale detail; `loadVenue` now resolves the canonical target.
- Venue discovery exposed private-club links; `clubsAt` now filters them.
- The pre-existing architecture decision still claimed MapLibre on both platforms after the iOS implementation had moved to MapKit; this was corrected rather than leaving contradictory documentation.

**Left undone**:
- iOS has not been compiled or run (no Xcode/swiftc on this host); Android is compiled but not launched on a device. Map gestures, permission flows, invitations and matching screens remain device-unobserved.
- Manager announcement/edit UI, avatar upload and device-level Android instrumentation remain open (KI-22, KI-26, KI-28, KI-30).
- Licensed map tiles/places and Apple/Google sign-in need owner credentials; production staff MFA and a staff console remain later-phase work.

**Verification**: `corepack pnpm --filter @swolo/api typecheck` passes; `corepack pnpm test` passes 59 unit/process tests; `RUN_INTEGRATION=1` passes 35/35 (16 auth/account, 7 schema, 3 readiness, 9 Phase 5/6); `pnpm check:contracts` reports 164/198/85; Android `:app:compileDebugKotlin` passes; iOS **not built/tested**. No commit or push was made.

---

### 2026-12-07 — Phase 4 native UI completion and audit repairs

**Intended**: turn the session-gated native shells into real Phase 4 product surfaces, then close the first audit's highest-impact correctness and documentation findings.

**Done**:

- Android `feature:auth`, `feature:onboarding`, `feature:profile` and `feature:settings` now contain real Compose screens for login, registration, email verification, password recovery, onboarding, profile editing, privacy, sessions, export, consent withdrawal, deactivation and deletion, all over the live API through a shared `core:network` transport.
- iOS app target has equivalent SwiftUI screens (`AuthFlowView`, `OnboardingView`, `ProfileView`, `SettingsView`, `SignedInView`) and an authenticated `AccountAPIClient` over `SwoloSession`; the Xcode project references all six new files.
- Onboarding no longer requires an activity interest to complete: the profile update alone marks it complete, matching the UI's "optional" label.
- Both apps' onboarding now also collects optional training/community/social preferences, and both profile screens edit and save them over `GET/PUT /v1/me/preferences`.
- Fixed the new-user dead end: unverified accounts now see a verification screen with resend/check/sign-out actions before onboarding, on both apps.
- Android request serialization now emits required default-valued fields and explicit nulls, so activity interests, notification preferences and cleared profile fields send the shape the API validates. Both profile screens also edit username and activity interests.
- Fixed a partial-profile-update defect where a class-instance property present as `undefined` was treated as an explicit `null`, which cleared the required timezone and returned 500. The regression is covered by the onboarding integration test.
- Android date-of-birth input uses a text keyboard; export links open the signed URL; notification preferences are not overwritten when their initial load fails. iOS has the same notification guard.
- Added `DELETE /v1/me/devices/{deviceId}` with ownership-scoped deletion and an audit record; contract updated to 142 paths / 172 operations / 74 schemas.
- Deletion now cancels future organised events, removes message rows rather than promising anonymisation, deletes export archive objects and retains consent evidence. Profile-section counts filter private/restricted content for non-owners.
- Docs correct the native-UI status, security claims and deletion matrix.

**Decisions**: none new. The documented aggregate read-model and deletion-coordinator exceptions remain the chosen scope for Phase 4.

**Surprises**: the first audit found a genuine onboarding dead-end that only appears when activities are skipped, and the Android date field's numeric keyboard could not type the separator. Neither was visible from a compile.

**Left undone** (in order):

1. Build and run iOS on macOS/Xcode; run the same lifecycle on both platforms (KI-22, KI-23).
2. Native Apple/Google SDK sign-in with owner-supplied client IDs (KI-24).
3. Avatar upload, preferred facilities and availability-window editing in onboarding; most privacy settings wait for their consuming features.
4. Android instrumentation/device launch and GitHub Actions/Compose (KI-20, KI-26).

**Verification**: `pnpm check` passes (typecheck, 44 unit/process tests, lint, 142/172/74 contract, architecture, docs links, build, source+built API smoke, worker smoke); `RUN_INTEGRATION=1` passes 26/26; Android `:app:assembleDebug`, `:app:lintDebug` and `:feature:auth:testDebugUnitTest` pass. iOS: **not built/tested**.

---

### 2026-12-07 — Phases 3–4: backend foundation, identity, accounts, profiles and privacy

**Intended**: implement the owner's Phase 3 and Phase 4 briefs end to end on the shared backend and both native session layers, with a clean migration path, real authentication/account/privacy behaviour and honest native limitations.

**Done**:

- Authored migrations `0002`–`0012` covering all 127 conceptual entities across identity, profiles, social, taxonomy, venues, communities, events, messaging, media, content, check-ins, trainers, payments, matching, notifications, moderation, audit and platform infrastructure. `0001` adds PostGIS, `pg_trgm`, `btree_gist`, `citext` and `pgcrypto`.
- Applied all 12 migrations to a **fresh empty database**: 127 application tables, `schema_migrations`, `spatial_ref_sys`, 218 foreign keys, six GiST indexes, PostGIS 3.7. Re-ran migrations on the existing database; the ledger skips already-applied files.
- Built the NestJS foundation: global auth guard then rate-limit guard, public/optional/unverified decorators, whitelist validation, problem+json error filter, helmet, raw body parsers for media, structured logs, health/readiness, transactions, audit rows, outbox and idempotency.
- Implemented identity: Argon2id registration with 18+ DOB gate, email verification, login, JWT access tokens, rotating hashed refresh tokens with family reuse revocation, logout/logout-all, password reset, session listing/revocation, deactivation/recovery and device upsert. Apple/Google token verification is implemented and returns a typed 503 until client IDs exist.
- Implemented accounts: export, consents, notification preferences, immediate/scheduled deletion, external Google Play deletion page and request/confirm endpoints. Deletion erases dependent content, media objects, sessions/devices, provider links and DOB, while retaining only a pseudonymous tombstone plus financial, safety, audit and consent evidence.
- Implemented profiles: read/update, username history, privacy resolver and settings, activity interests, training preferences (including community preference), availability, favourite venues, profile sections and taxonomy ETag.
- Updated the OpenAPI contract to 140 paths / 170 operations / 74 schemas; added the external deletion paths and Phase 4 fields.
- Native: added the iOS `SwoloSession` package (Keychain, API client, actor session manager, deep links, tests), linked it into the app and added a session gate. Added the Android `feature:auth` (Keystore AES-GCM store, OkHttp API, mutex-guarded manager, deep links, Hilt bindings, session gate, six tests).
- Repaired audit and gate findings: removed unused imports/parameters, replaced inline `import()` types, made genuinely synchronous helpers synchronous, fixed test typing, and moved `nodemailer` behind `backend/workers/src/adapters/` so the architecture check enforces the provider boundary. Aligned deletion retention with the privacy matrix (retain block and consent evidence against the tombstone).

**Decisions**: Argon2id + self-hosted JWT was already accepted (ADR-007); no new ADR was needed for the implementation. The physical `user` table is `app_user` because `user` is reserved. Login and forgot-password are enumeration-resistant; registration deliberately reveals an existing address as a usability trade-off. `date_of_birth` is nullable only to permit the deletion tombstone; registration still requires it.

**Surprises**:

- The first lint run after the Phase 3/4 build found 12 real violations, including provider SDK leakage and unused symbols; all were fixed rather than suppressed.
- The architecture checker's message said "outside an adapter" but it rejected adapters too. Fixed the rule to match its stated boundary, then moved SMTP behind a real adapter.
- The privacy matrix promised retained blocks and consent evidence while the deletion saga deleted both. The code now follows the matrix; the integration deletion test still passes.
- iOS has no Swift toolchain on this Linux host, so the session tests and app build remain unrun. The app gate is honest about being a shell, not a login screen.

**Left undone** (in order):

1. Native login/registration/verification/recovery/onboarding/profile/privacy/export/deletion screens on iOS and Android (KI-22).
2. iOS build and tests on macOS/Xcode (KI-23); Android instrumented tests/device launch (KI-26).
3. Real Apple/Google client IDs and SDK button flows (KI-24).
4. GitHub Actions, Compose orchestration, tunnel and Android device launch (KI-20); initial commit authorisation (KI-21).
5. Legal review of age assurance and retention (KI-25).

**Verification**: `corepack pnpm typecheck` and `pnpm lint` pass. `pnpm test` passes 44 unit/process tests. `RUN_INTEGRATION=1 pnpm --filter @swolo/api test:integration` passes 22/22. `pnpm check:contracts` reports 140/170/74. `pnpm check:architecture` reports 78 backend / 86 Swift / 56 Kotlin files. `pnpm check:docs` passes. Fresh-database migration and PostGIS checks pass. Android `:feature:auth:testDebugUnitTest` (6 tests) and `:app:assembleDebug` pass. iOS: **not built/tested**.

---

### 2026-12-07 — Phase 2: runtime, database and Android verification

**Intended**: stop treating Phase 2's runtime checks as unverifiable. Run everything this Linux workspace can support before Phase 3 begins, and fix what the run exposes.

**Done**:

- Ran the data plane natively because Docker is unavailable: PostgreSQL 18.7 with PostGIS (conda-forge) and Redis 7.4.2 built from source, both loopback-only and outside version control.
- Migrations: `0001_extensions.sql` applied to an empty database; a rerun reported `skip`, proving the ledger and checksum path. PostGIS, pg_trgm, btree_gist, citext and pgcrypto are present.
- `./scripts/dev-seed` copied the MapLibre fixtures and correctly refused to invent domain rows.
- The live database integration suite passed 3/3: readiness with real PostGIS and Redis, the seeded style route, and the admin surface absent from the member port.
- Started the member API, admin listener, realtime and worker. Health and readiness returned 200; `/v1/config` rewrote the realtime host to `10.0.2.2` for an Android request host; both listeners exposed only their own routes.
- Worker: a real BullMQ `system.probe` was consumed, an unknown job was rejected, the heartbeat carried a 30 s TTL, and SIGTERM removed the key and exited 0.
- Realtime: 401 without a token, 403 with a browser `Origin`, `hello`→`ready` with the 25 s heartbeat, and a typed `not_implemented` for a product topic.
- Installed JDK 17 and Android SDK 36 in the workspace and re-ran Gradle: debug, closedTest and unsigned release builds, six unit tests, lint (0 errors) and the module-boundary check all pass on Gradle 8.13.
- `actionlint` 1.7.7 validates all four workflows. This is static validation, not execution.
- Full `corepack pnpm check` passes with 44 unit/process tests (22 platform, 14 API, 7 realtime, 1 worker) plus the 3 live integration tests, 138/168/74 contracts, 33/78/48 boundary files, 555 links, three builds and three process smokes.

**Defect found and fixed**: `Cache` configured `retryStrategy: () => null`, so a Redis restart permanently stopped reconnection and the API stayed 503 until restarted. Replaced with a bounded `redisRetryDelay` backoff, added a regression test, and verified live: 503 while Redis is down, 200 within a second of it returning. Also confirmed that a SIGTERM closes the database pool (zero `swolo-api` connections remain).

**Decisions**: none architectural; the retry strategy is a defect repair, not a new choice.

**Surprises**: the integration suite failed on its first live run — not in the database, but because the map-fixture assertion depended on a seed step. Running `dev-seed` fixed it, which is the documented stack order; the test is unchanged. The Redis reconnect defect was invisible to every unit test and would have surfaced as a production incident on the first cache restart.

**Left undone**: the Compose orchestration wrapper (no Docker), the iOS simulator build (no macOS/Xcode), GitHub Actions execution, Android instrumentation/device launch and the tunnel. Separately, the worktree has **zero tracked files** — the only commits are the two placeholders — so nothing is durable in version-control terms and CI cannot run even with a repository; registered as KI-21 and the initial commit awaits owner authorisation. Phase 2 stays unaccepted until those run.

**Verification**: commands and results are recorded in `docs/phases/PHASE_02_REPOSITORY_AND_LOCAL_ENV.md` §3.1; `PHASE_PROGRESS.md` §5 and `KNOWN_ISSUES.md` KI-20 reflect the narrowed gap.

---

### 2026-12-06 — Phase 2: repository and zero-cost local environment

**Intended**: turn the accepted architecture and Phase 1.5 cost strategy into a real repository — native Xcode and Android projects, NestJS API/realtime/worker, the local Docker data plane, developer scripts and free CI — without spending money or inventing product features.

**Done**:

- pnpm 10.15 / Node 24 workspace with pinned toolchain, strict TypeScript, ESLint, lockfile and no committed secrets.
- `backend/libs/platform`: validated configuration, production startup guards, database/cache health, migration runner and map-fixture reader.
- `backend/api`: member listener plus a separate loopback admin listener, health/live/ready, runtime config, licence-clean MapLibre fixture, problem+json errors, redacted structured logs.
- `backend/realtime`: authenticated header-only WebSocket handshake, `hello`/`ready`, heartbeat, per-user connection cap and an explicit typed "not implemented" for Phase 9 topics.
- `backend/workers`: real BullMQ consumer and environment-scoped Redis heartbeat with graceful shutdown.
- Digest-pinned PostgreSQL/PostGIS, Redis and Mailpit Compose stack; forward-only migration runner and PostGIS/trigram/citext/pgcrypto/btree_gist extensions.
- Nine developer scripts (`dev-up/down/reset/migrate/seed/test/health/logs/tunnel`), licence-clean map fixtures, and a documented seed boundary: no fake people or taxonomy before their tables exist.
- Native Android project (26 modules, three variants, six unit tests) and native iOS workspace (three targets, 23 packages, four configurations). No shared UI code.
- CI definitions for backend quality, local stack and integration, Android, iOS on a self-hosted macOS runner, secret scan and dependency audit.
- Contract, architecture and documentation checks; Phase 2 execution record; status, issues, assumptions and traceability reconciled.

**Decisions**: Phase 2 remains infrastructure only. The admin listener shares the API process but not its routes. The local seed installs map fixtures only. Age assurance is recorded as a server-enforced self-declared date-of-birth 18+ gate, explicitly not identity verification. Support/legal pages are allocated to `apps/support-web/` as static compliance pages. iOS uses the hand-authored project as canonical.

**Surprises**:

- The runner restarted mid-task. The worktree survived; the API, realtime/workers, local stack, CI and docs were completed after the restart. No delivered step was re-run blindly.
- The contract's OpenAPI 3.1 licence needed an SPDX `LicenseRef-` identifier to validate; patched without changing the API surface.
- Linux has a Swift toolchain but no Xcode, so Foundation packages can be tested while the SwiftUI app cannot be built. The distinction is recorded rather than blurred.
- Android tooling was installed into `/tmp` and does not survive a runner restart; the completed build evidence is recorded, but a new machine must install JDK 17/API 36 again.

**Left undone** (in order):

1. Run `./scripts/dev-up`, migrations, seed, health and the integration suite on a Docker host.
2. Build and test the iOS app with Xcode 26 on macOS.
3. Run Android instrumentation and launch on an emulator/device.
4. Run all four GitHub workflows and fix the first-run failures.
5. Execute the tunnel exposure matrix.
6. Then ask the owner to accept Phase 2 before Phase 3 begins.

**Verification**: `corepack pnpm check` passed — typecheck, 37 tests (15 platform, 14 API with 3 integration skipped, 7 realtime, 1 worker), lint, 138 paths / 168 operations / 74 schemas plus WebSocket schemas, 32 backend / 78 Swift / 48 Kotlin boundary files, documentation links and three production builds. Android debug, closed-test and unsigned release builds passed, with six unit tests, lint (0 errors, 13 advisories) and the module-boundary check. iOS: 23 package manifests parsed, nine Foundation XCTest cases passed on Linux, project/target references parsed; **no xcodebuild**. Docker Compose, migrations, live PostgreSQL/Redis, worker heartbeat, CI execution, simulator/device launch and tunnel checks were not run (KI-20).

### 2026-12-06 — Phase 1.5: zero-upfront-cost amendment

**Intended**: change the development and deployment strategy so the complete product can be built, run and verified locally at zero upfront cost, without reducing scope, replacing native apps or discarding the accepted Phase 1 architecture.

**Done**:

- Added `COST_ZERO_DEVELOPMENT_PLAN.md`, `LOCAL_DEV_INFRASTRUCTURE.md`, `PROVIDER_ADAPTERS.md`, `RELEASE_GATES.md` and the Phase 1.5 record.
- Added ADR-057…067: three environment classes, provider ports, local stack, fake payments, MapLibre, 18B/18C spend gates, production configuration guards, free CI, Quick Tunnel and adapter contract tests. ADR-055 is superseded by ADR-061.
- Replaced the paid-account timing throughout the reference set: AWS is a 18C target, Apple/Google distribution and the domain are 18B, Stripe test mode is 18B and live is 18C, and ordinary development uses local adapters. No paid account is needed for Phase 2.
- Reconciled the product requirements, iOS/Android specifications, store compliance, testing, security, privacy, deployment, roadmap, phase records, glossary, conventions and contracts with the three-environment model.
- Preserved 127 tables, 27 modules / 20 contexts, 138 paths / 168 operations / 74 schemas, the WebSocket contract and 253 requirements (185/62/6).

**Decisions**: ADR-057…067, recorded in `DECISIONS.md`. The material ones are local-first provider ports (058), the local stack (059), fake payments (060), MapLibre (061) and the two spend gates (062). Accepted ADR bodies were left intact; ADR-067 records the environment/provider clauses that replace the obsolete timing in ADR-016/047/051/053.

**Surprises**:

- The old documents referred to AWS, Apple, Google and Stripe as if every phase needed them; the architecture did not, but the sequencing language did. Most of the amendment was timing and adapter language, not architecture.
- A free Apple Personal Team profile expires after seven days, and store billing cannot be tested through the fake provider. Both are now explicit 18A limitations rather than implied passes.
- MapLibre removes the Google Maps billing dependency, but production still needs a licensed tile/places provider at 18C; local fixtures are deliberately limited to seeded cities.

**Left undone** (in order):

1. Owner approval of the Phase 1.5 amendment.
2. Phase 2: create the monorepo, native projects, local Compose stack, scripts and free CI.
3. Execute the local/device checks that this environment cannot run; record them honestly.
4. Activate 18B/18C only on explicit spend approval.

**Verification**: OpenAPI valid with 138 paths / 168 operations / 74 schemas; WebSocket schema valid Draft 2020-12; 67/67 ADRs; 127 entity tables owned exactly once across 27 modules and 3 platform tables; 20 contexts; 253 requirements at 185/62/6; 261 distinct requirement citations resolve; 277 relative links resolve; no stale paid-account or map-stack statement found outside historical ADR text. No Docker stack, Xcode, Gradle, migration, API boot or device test was run because no application code exists yet.

### 2026-12-06 — Phase 1: independent audits and repairs

**Intended**: submit Phase 1 to independent audit, repair every material finding, and re-audit before asking the owner to approve.

**Done**: three audit passes found real defects; all material findings were repaired in place.

First audit:

- **Contract/catalogue mismatch.** The catalogue listed paths the contract did not contain, and the payment/staff surfaces were thin. Expanded `contracts/openapi/swolo.v1.yaml` from 104 to **138 paths** (168 operations): every catalogue path, plus refunds, payouts, Stripe Connect onboarding, qualification evidence, comment/moment/message reactions, notification read, staff accounts, report queue, case detail, enforcement and audit. Operation ids are unique and every path parameter is declared.
- **Payments were scoped as post-launch.** Removed the P2 marker from `payout`, moved `PAY-09` to **P0** (counts now **185 / 62 / 6**), and added `connected_account`, `payment_dispute` and `tax_record` to the register and backend ownership map (**127 tables**). Removed the duplicate rail source: `purchase_classification` is the only authority, and `product` no longer stores a rail.
- **Infrastructure omitted two named concerns.** Added §5.5 (self-hosted identity, no managed IdP, key rotation, failure behaviour) and §5.6 (APNs/FCM topology, token lifecycle, retries, observability, minimised payloads).
- **Backend graph, layout and reaction ownership contradicted the prose.** Corrected dependency directions (Content→Media, Check-ins→Media, Bookings/Events/Profiles/Trainers→Payments, Messaging/Social/Events/Content/Moderation→Notifications, Venues→Geolocation), added `venues-contracts`, unified the layout to `backend/api`, `backend/realtime`, `backend/workers`, and split post/comment reactions from Moment/message reactions.
- **Foundational ADRs contradicted the accepted architecture.** ADR-002 now says 20 contexts/27 modules; ADR-003 agrees with ADR-056 that the contract is authored; ADR-007/011/012/016 no longer carry a stale "proposed" label.
- **16 KB rule was incomplete.** Corrected to the 2025-11-01 new-app requirement and the 2027-02-01 wider deadline, with first-submission verification in the client and store docs.

Second audit:

- **Payout identity was contradictory.** Chose one identity: `provider_payout_id` unique once the provider creates it, and `(connected_account_id, period_start, period_end)` unique from internal creation. Removed the false `(provider, provider_reference)` claim for payouts.
- **Rail resolution could be ambiguous.** Replaced the initial partial-unique-index idea with an effective-range exclusion constraint on `(product_kind, region)`; `valid_from`/`valid_to` already existed, so no undefined `active` column is required.
- **`Product.purchase_rail` could be read as client-settable.** Marked it `readOnly` in the contract, with an explicit description, for both `Product` and `ProfessionalService`; the order is the only place a resolved rail is authoritative.
- **Graph still omitted two contract edges.** Added Profiles→Payments and Content→Venues, matching §4.1.
- **The Phase 0 snapshot looked like current inventory.** Labelled the counts as historical and stated today's counts beside them.

Third audit:

- **One stale sentence still said price and rail came from `product`.** Corrected `professional_service` to price from `product`, rail from `purchase_classification`.
- **The `WHERE active` predicate had no column behind it.** Replaced the claim with an effective-range exclusion constraint on `purchase_classification`, using the existing `valid_from`/`valid_to`; the SQL is now in `DATABASE_SCHEMA.md` §16.
- **The audit trail was one pass short.** This entry and `PHASE_01_ARCHITECTURE.md` §3.5 now record all three passes.

**Decisions**: no new ADR. The audit corrected statements to match decisions already accepted; the payment rail decision remains ADR-012/053 and the module map remains ADR-044.

**Surprises**: the first audit caught a genuine contract gap that the Phase 1 self-check could not see, because the checker compared the register to the contract but not the prose catalogue to the contract. The second pass caught a payout identity contradiction created by the first repair — a reminder that a fix is a change and needs its own check.

**Left undone**: third audit pass, then owner approval. No application code, Xcode project, Gradle build, database or deployment exists; Phase 2 owns them.

**Verification**: `.venv/bin/python .check_swolo.py` — 33 markdown files, 0 broken links; 56/56 ADRs; 127/127 table ownership; 27 modules / 20 contexts; 253 requirements at 185/62/6; 143 cited IDs resolve; OpenAPI 3.1 valid (138 paths, 74 schemas); WebSocket schema valid; 0 secret hits; 0 stale host URLs.

---

### 2026-12-06 — Phase 1: architecture, data model, contracts and ADRs

**Intended**: complete the owner's Phase 1 brief — mobile, backend, infrastructure, data, API and decision records — and leave the project genuinely ready for Phase 2, not merely documented.

**Done**:

- Four deep specifications, linked from a rewritten system overview:
  - `architecture/IOS_ARCHITECTURE.md` — Swift 6/SwiftUI, 12-package feature graph, typed NavigationStack routes and deep links, session/Keychain storage, URLSession stack, repositories, GRDB schema, permission and camera/location services, push, chunked uploads, error taxonomy, lifecycle/offline, accessibility, testing, build configurations.
  - `architecture/ANDROID_ARCHITECTURE.md` — Kotlin/Compose, Gradle modules and convention plugins, Hilt, Navigation Compose, Retrofit/OkHttp, Room (cache + state) and DataStore, Keystore, CameraX concurrent probe with sequential fallback, FusedLocation, FCM, WorkManager, lifecycle, errors, testing, variants.
  - `architecture/BACKEND_ARCHITECTURE.md` — **27 NestJS modules in 20 bounded contexts**, each with responsibilities, explicit non-responsibilities, owned tables, dependencies; contract packages to break cycles; layering, request lifecycle, UnitOfWork, transactional outbox, queues, authn/authz/capability model, staff realm, validation, four cross-module flows, caching, schedulers, performance, single-moderator bootstrap, tests and the service-extraction path.
  - `architecture/INFRASTRUCTURE.md` — AWS topology and network, ECS services and scaling, RDS/PostGIS, Redis, S3/CloudFront, SQS/SNS, secrets and OIDC, KMS, Terraform layout, local equivalents, observability, backup/DR, cost guardrails and per-phase ownership.
- `DATABASE_SCHEMA.md` rewritten as a **complete preliminary ERD**: 127 tables after the audit fixes, five Mermaid diagrams, a per-domain entity register with primary key, foreign keys and owning module, integrity constraints, index catalogue, partitioning, retention and migration policy.
- `contracts/`: an **authored** OpenAPI 3.1 document (all 27 modules represented, member and staff security schemes, problem+json errors, cursor pagination, idempotency, 138 paths / 74 schemas), a WebSocket JSON Schema (22 server event types with resume and ack semantics), and a README fixing authority, generation and change rules.
- ADR-031…056 appended, and ADR-007/011/012/016/028/056 moved to their real status. The ADR index now reconciles with the bodies (56/56).
- Phase record created (`phases/PHASE_01_ARCHITECTURE.md`), Phase 0 marked accepted, Phase 1 marked complete pending approval, and every status document brought into line: README, AGENTS §14, docs index, roadmap, assumptions, open questions, external services, known issues, risk register, security, privacy, testing, conventions, glossary, store compliance, deployment.

**Decisions**: ADR-007 accepted (self-hosted identity, owner delegated); ADR-012/053 accepted (Stripe + Connect; full build now, live activation later); ADR-028 accepted (iOS 17+, Android API 26/36); ADR-016 accepted conditionally (pin only if rotation is rehearsed); ADR-051 (single moderator, CLI bootstrap) and ADR-052 (separate server-rendered admin console). ADR-031…056 record the client, infrastructure and contract choices.

**Surprises**: producing the ERD surfaced four Phase 0 defects that would have become Phase 3 migration bugs — a non-existent generated `age_band`, push tokens stored twice, read state stored twice, and price/purchase-rail duplicated across three tables. Two naming mismatches (`event_instance`, `community_role`) and one circular FK (`conversation.club_channel_id` ↔ `community_channel.conversation_id`) were also found. All six were fixed in the schema and glossary rather than carried forward.

**Left undone**: owner approval of Phase 1. Everything Phase 2 needs is specified; the actual Xcode, Gradle, NestJS, Docker and CI artefacts deliberately do not exist yet. Open provider dependencies are listed in `phases/PHASE_01_ARCHITECTURE.md` §6; none blocks Phase 2 scaffolding.

**Verification**: `openapi-spec-validator` — valid, 138 paths, 74 schemas. `Draft202012Validator.check_schema` — valid. Markdown link check — 0 broken. Entity register vs module ownership — 127/127. ADR index vs bodies — 56/56. Stated counts — 27 modules, 20 contexts, 127 tables. Placeholder-host sweep — 0 stale `.swolo.app`. No application code or test exists, so no functional claim is made.

---

### 2026-12-06 — Phase 0: audit pass and consistency repair

**Intended**: audit the documentation baseline before presenting it, and repair anything that would mislead a future session.

**Done**: an independent audit ran mechanical checks rather than trusting the prose (link resolution, ID cross-references, section references, count reconciliation, cross-document claims). It found real defects, all now fixed:

- **Capacity algorithm double-counted.** `DATABASE_SCHEMA.md` §9 counted `event_rsvp` *plus* `event_attendance`, so a member who RSVP'd and then confirmed attendance consumed two places — the exact scenario in EVT-07's acceptance test (50 joins into capacity 10). Replaced with a `COUNT(DISTINCT user_id)` over the union of active participation rows, with the worked example written down.
- **Seven dead cross-references in `AGENTS.md` §2.** It cited spec sections that do not exist (§2.1–§2.6, §8.4, §13). Rewritten to cite the exclusion and requirement IDs (`EXC-01`…`EXC-08`, `MSG-15`, `PAY-02`, `ADR-027`), and added the missing `EXC-08` for the no-styling rule, which previously had no identifier at all.
- **Two requirements had no storage.** `PRF-14` (username history) and `IDN-12` (export delivery) now have `username_history` and `account_export_request` tables.
- **Sequencing contradiction.** The dependency map claimed messaging was built before events while the roadmap said the opposite. Resolved in favour of the roadmap, with the dependency map deferring to it explicitly and its build order renumbered (it had gaps at 3 and 4).
- **Phase assignment contradiction.** `MAT-09`/`MAT-10` were listed in Phase 8 while the roadmap listed them under Phase 6. Now Phase 6, with the invitation channel stated.
- **Idempotency path** named a route that does not exist (`POST /v1/messages`); corrected to `/v1/conversations/{id}/messages`.
- **WebSocket token in a query string** contradicted the logging rules; removed, header-only now, because both clients are native.
- **Four stale counts** (requirement totals, file count, schema group count, open-issue count), now machine-verified.
- **Duplicated documentation maps** in `README.md`, `docs/README.md` and `AGENTS.md` — the exact failure `AGENTS.md` R9 forbids. `docs/README.md` §1 is now the single index; the README carries a curated reading order instead, and `AGENTS.md` §4 says explicitly that it must not become a second index.
- **Two competing Phase 0 acceptance records** collapsed to one canonical table in `PHASE_PROGRESS.md`.

A second audit pass confirmed every repair and found three smaller drifts, now also closed:

- **Release engineering had no requirements.** Signing, bundles, store tracks and staged rollout existed only as roadmap prose, so Phase 18 was untraceable. Added `OPS-11`…`OPS-14`; the requirement total moved from 249 to 253 (184 P0 / 62 P1 / 7 P2).
- **Index and status claims overreached.** "Every document" is now true: `docs/README.md` §1 lists `AGENTS.md`, the root README and itself, and those four files gained explicit last-reviewed lines.
- **RISK-04's summary score disagreed with its own row** (16 vs L3×I5 = 15); corrected.

A third audit pass found two defects that Phase 3 would have inherited, both now fixed:

- **A foreign key to a view.** `activity_node` was described as a "view/union" while eight tables referenced it as a foreign key — impossible in PostgreSQL, and a day-one blocker for Phase 3's DDL. Replaced with a single self-referencing `activity_node` table (`parent_id`, `node_type`, materialised `path`, `merged_into_id`), and removed `activity_category`/`activity_subcategory` from the schema and glossary. Depth is now data, not schema.
- **Nine domain section headers contradicted their own phase columns** — taxonomy claimed "Phases 3 and 5" while ACT-03 is Phase 15, and clubs claimed "Phase 7" while channel permissions are Phase 9. Each header now states the real phase set, so scoping a phase from the header is safe.

**Decisions**: none new. Every repair restored consistency with a decision already recorded.

**Surprises**: the audit was worth running. The capacity bug and the dead references were both invisible on a read-through and would have cost a phase to discover.

**Left undone**: unchanged — owner approval, then Phase 1.

**Verification**: links machine-checked (0 broken); requirement rows counted mechanically and reconciled with every stated total; stale-number sweep for every corrected figure (no hits); ADR index reconciled with ADR bodies (30 / 30); risk scores checked against L×I; every edited claim re-read against its source document.

---

### 2026-12-06 — Phase 0: audit, specification and foundation

**Intended**: read everything that exists, establish the true state of the project, understand the complete product and what it will take to build, and create the reference material every later session will work from. No implementation.

**Done**:

- Audited the repository: **empty**. One `.git` pointer, a base commit, and two placeholder commits (`Create a`, `Delete a`). No `apps/`, no `backend/`, no `contracts/`, no `docs/`, no `package.json`, no Gradle, no Xcode project, no migrations, no CI. Remote `FredTheFork/swolofitness` reachable; `main` fetched.
- Established the documentation set: 26 files, led by `AGENTS.md` (process), `PRODUCT_SPECIFICATION.md` (what), `SYSTEM_ARCHITECTURE.md` (how), `ROADMAP.md` (order) and `PHASE_PROGRESS.md` (state).
- Decomposed the owner's 19-phase master plan into identified requirements across 20 domains, with P0/P1/P2 priorities and phase mapping.
- Produced the dependency graph, named and resolved ten genuine circular dependencies, and defined the build order.
- Registered 32 risks with owners and early-warning signals (34 after the audit pass: location-permission denial and media cost were missing); recorded 28 assumptions and 18 owner questions with defaults.
- Wrote 30 ADRs, marking the owner-decided ones `Accepted` and the ones needing approval `Proposed`.
- Verified current Apple and Google obligations for user-generated content, account deletion and billing rails against the stores' own documentation, and recorded them as a feature-level compliance matrix.

**Decisions**: see `DECISIONS.md`. The ones that need the owner are **ADR-007** (self-hosted identity instead of Cognito) and **ADR-012** (billing rail split), plus **ADR-011** (media processing) and **ADR-016** (certificate pinning).

**Surprises**:

- The repository holds no prior work at all — the plan reads as though an implementation might already exist, and it does not. Phase 0's audit question ("what can be reused?") therefore answers: only the repository and the specification.
- The specification is noticeably larger than its phase count suggests. Twenty domains, ~250 requirements and two native clients is a multi-quarter engineering effort for a team, not a single-agent sprint. Phase gates with real evidence are the only honest way to run it.
- Two policy facts materially shaped the design: Apple requires *pre-publication* filtering (not just reporting), and Google requires both an in-app and a web deletion path declared in the console. Both are now architectural, not "phase 18 paperwork".

**Left undone** (in order):

1. Owner approval of this documentation baseline.
2. Answers to Q-01 (marketplace in v1) and Q-13 (identity provider) if available — they shape Phase 4 and Phase 12–13.
3. Phase 1: formalise the architecture, produce the preliminary ERD and the OpenAPI skeleton, and record the remaining ADRs.

**Verification**: repository listing and Git state inspected directly; internal documentation links machine-checked; requirement and priority counts machine-counted and reconciled with the stated totals. (A full audit pass followed — see the entry above.)
