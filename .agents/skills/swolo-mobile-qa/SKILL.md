---
name: swolo-mobile-qa
description: Test the real SWOLO iOS and Android apps on GitHub Actions, capture screenshots with Maestro, inspect them visually, and report evidence. Use when asked to test the latest SWOLO app, verify a mobile UI change, refresh the screenshot gallery, or check whether the native apps still build and render correctly.
---

# SWOLO mobile QA

Use the real native apps in `apps/ios` (Swift/SwiftUI) and `apps/android`
(Kotlin/Jetpack Compose). Build, launch, drive and screenshot them only on
temporary GitHub-hosted runners. Nothing in this skill installs Xcode, Android
Studio, an SDK, a JDK, Gradle or an emulator on the owner's Windows PC or in a
persistent agent workspace.

A skill is instructions, not a toolchain. The toolchain comes from the
GitHub Actions runners.

Latest known green baseline (2026-12-17): iOS #47 (run 50152117249, commit
`6a4f3f1`, 11/11 flows, 14/14 screenshots), Android #16 (run 50093067487,
commit `575e7e4`, 4/4 flows, 14/14 screenshots), combined `mobile-preview` #20
(run 50158261132). Check newer runs before repeating these numbers.

## The five levels of verification

Never blur these. State which level you actually reached for each platform.

| Level | Question it answers | Evidence |
| --- | --- | --- |
| 1. Source inspection | Does the code look right? | File/line references. This is not a test. |
| 2. Compilation | Does the real app build? | A green build job (Xcode/`xcodebuild` or Gradle). |
| 3. Launch | Does the app install and open? | Maestro flow reaches the first screen after launch. |
| 4. UI interaction | Do taps, typing and navigation work? | Maestro assertions pass for real content after each action. |
| 5. Visual inspection | Does the rendered screen look right? | You opened the screenshot PNGs and compared them with the design. |

A successful build proves only level 2. A screenshot proves only what one
frame looked like. Never claim visual verification from a build log, a flow
log, or a gallery URL you did not open.

## Infrastructure map

| Piece | Where |
| --- | --- |
| iOS build + simulator UI run | `.github/workflows/ios.yml` (jobs `build`, `publish`, `launch`) |
| Android build + emulator UI run | `.github/workflows/android.yml` (jobs `build`, `emulator`) |
| Combined gallery build + publish | `.github/workflows/mobile-preview.yml` |
| Maestro flows | `.maestro/flows/ios/*.yaml`, `.maestro/flows/android/*.yaml` |
| Test-only fixtures and helpers | `scripts/mobile-fixture/` |
| Gallery template and generator | `docs/preview/combined/`, `scripts/build-mobile-preview.mjs` |
| Gallery deployment | GitHub Pages `https://fredthefork.github.io/swolofitness/` when enabled; otherwise the rolling release `mobile-preview-latest` (`mobile-preview.zip`) and workflow artifacts |
| Skills | `.agents/skills/swolo-mobile-qa/SKILL.md` and `.claude/skills/swolo-mobile-qa/SKILL.md` (same instructions) |

Test data rules:

- **iOS** runs the normal Debug simulator build (`com.swolo.app.debug`). Its
  Debug API base URL is `http://localhost:3000`; the workflow starts the
  test-only Python fixture `scripts/mobile-fixture/fake_api_server.py` on the
  runner. All fixture records are synthetic. It is never used in production.
- **Android** runs the normal Debug APK (`com.swolo.app.debug`) with the
  existing debug-only `DemoMode` / TEST MODE sample data
  (`-Pswolo.demoMode=true`). The release build cannot enter TEST MODE.
- Never add fixture or demo data to a production API path, production auth,
  release configuration or the backend. Never require real accounts, real email
  verification, paid services, Maestro Cloud, Appetize, BrowserStack or Sauce
  Labs for these checks.

## Procedure

### 1. Inspect the latest changes

```bash
git status --short
git log --oneline -5
git diff --stat origin/main...HEAD
```

Decide which platforms are affected:

- `apps/ios/**` or shared SwiftUI design-system code → iOS.
- `apps/android/**` or shared Compose design-system code → Android.
- Shared design tokens/components, `.maestro/**`, `scripts/mobile-fixture/**`
  → both.
- `.github/workflows/mobile-preview.yml`, `docs/preview/combined/**`,
  `scripts/build-mobile-preview.mjs` → rebuild the gallery (manual dispatch).

### 2. Get the change onto GitHub

The workflows trigger on pushes to `main` that touch the paths listed in each
workflow file. Push the completed change to `main` first, or start a manual run
for the current `main` commit:

```bash
gh workflow run ios.yml --repo FredTheFork/swolofitness --ref main
gh workflow run android.yml --repo FredTheFork/swolofitness --ref main
gh workflow run mobile-preview.yml --repo FredTheFork/swolofitness --ref main
```

Without an authenticated `gh` session, read the public API instead:

```bash
curl -s "https://api.github.com/repos/FredTheFork/swolofitness/actions/runs?per_page=10" \
  | python3 -c 'import json,sys; [print(r["id"], r["name"], r["run_number"], r["status"], r["conclusion"], r["head_sha"][:7], r["html_url"]) for r in json.load(sys.stdin)["workflow_runs"]]'
```

Running the workflows needs permission to push or to dispatch Actions. If the
available token cannot do either, say exactly what permission is missing and
provide the manual **Run workflow** button path: repository → Actions → choose
the workflow → Run workflow → branch `main`.

### 3. Wait for actual completion

Do not assume success from a queued or in-progress run.

```bash
gh run list --repo FredTheFork/swolofitness --workflow ios.yml --limit 5
gh run view <run-id> --repo FredTheFork/swolofitness
```

Wait until both `status` is `completed` and the conclusion is known. For the
iOS workflow, the relevant verdict is the `launch` job (Simulator UI test and
screenshots). For Android, check both `build` and `emulator`.

### 4. Diagnose failures from evidence

- **iOS compile errors**: open the `SwoloApp-ios-xcode-log` artifact (14 days)
  or the check-run annotations. Errors are also printed as annotations.
  A known Swift 6 pitfall: closures passed to `PhotosPicker` labels are
  nonisolated, so they must not call MainActor-isolated custom helpers such as
  `.swoloFont(...)` or custom `View` initializers. Use standard SwiftUI
  modifiers and nonisolated token statics (`SwoloType`, `SwoloPalette`)
  inside those closures. Never weaken concurrency checking to silence it.
- **iOS UI failures**: read `junit.xml`, `maestro-console.log`, `maestro.log`,
  `logs/<flow>.log` and `fake-api.log` in the `ios-preview` artifact. Lines
  beginning `UNMATCHED` in `fake-api.log` mean the fixture is missing an
  endpoint the app called. Add the endpoint to
  `scripts/mobile-fixture/fake_api_server.py` rather than hiding a real app
  defect. Maestro runs flows in non-deterministic order, so every flow must be
  self-contained: flows 02–11 call `subflows/sign-in.yaml` after `launchApp`,
  and flow 01 signs out through the UI if an earlier flow already signed in.
  Do not reintroduce `launchApp: clearState: true` on iOS: its `setPermissions`
  call hit an unreachable XCUITest driver and failed every later flow.
  Fixture access tokens must have three non-empty parts: `SessionManager` uses
  `String.split(separator: ".")`, which drops empty slices, so a trailing-dot
  `header.payload.` token is rejected as `invalidToken` and login shows an
  error on the form. Simulator builds skip the notification prompt in
  `AppDelegate.requestAuthorizationAndRegister()` (`#if targetEnvironment(simulator)`):
  the hosted runs could not reliably dismiss that system alert (runs #41 and
  #43), and simulators cannot receive push tokens anyway. Physical devices keep
  the normal prompt. Do not add `tapOn: "Allow"` or `setPermissions` to the
  flows.
  Keep the simulator jobs on `macos-26-intel`. The arm64 `macos-26` runner
  failed to start after 15 min in the queue ("The job was not acquired by
  Runner of type hosted even after multiple attempts"; capacity constraints,
  run #45). The Intel image uses software GL: flows take 1–4 min each on a
  loaded host and the first Feed render can occupy the main thread past
  XCUITest's 30 s snapshot limit ("Maestro driver timed out during snapshot
  call ... process main thread busy"; run #44). After the first in-app login,
  iOS 18+ shows a system "Save Password?" sheet (button `Not Now`) over the
  Feed; Maestro flow 01 failed with `Assertion is false: "Feed" is visible`
  even though `/v1/feed/home` had loaded (run #46). Flow 01 and
  `subflows/sign-in.yaml` wait for animation to settle, tap `Not Now`
  (`optional: true`) and wrap the post-sign-in Feed wait in `retry`
  (`maxRetries: 1`) for the transient timeout. The hosted simulator can also
  drop Maestro's XCUITest driver (`Device became unreachable` / `Unknown
  error`; runs #39 and #42). The workflow retries the Maestro step once with a
  fresh driver on driver/snapshot-timeout errors and keeps attempt 1 under
  `attempt-1/` in the `ios-preview` artifact (step 45 min, job 70 min).
  Assertion and selector failures are not retried.
- **Android build failures**: read the `Gradle::` annotations and the build
  job log. The emulator job only runs after its own Gradle build succeeds.
- **Android UI failures**: read the `android-preview` artifact's `junit.xml`,
  `maestro-console.log` and `maestro.log`. Use the `emulator` job log for
  emulator boot and `adb` problems.
- **Gallery failures**: check the `mobile-preview` run log. A missing platform
  artifact in the latest run is reported as a failed/untested card in the
  gallery; it does not reuse an older run's screenshots.

Useful API fallbacks for public data:

```bash
curl -s "https://api.github.com/repos/FredTheFork/swolofitness/actions/runs/<run-id>/jobs"
curl -s "https://api.github.com/repos/FredTheFork/swolofitness/actions/runs/<run-id>/artifacts"
```

Artifact and log downloads require an authenticated token with `actions: read`;
if you cannot authenticate, report that limitation and give the owner the
artifact name and run URL.

### 5. Retrieve screenshots and reports

With `gh` authenticated:

```bash
gh run download <ios-run-id> --repo FredTheFork/swolofitness --name ios-preview --dir /tmp/swolo-ios
gh run download <android-run-id> --repo FredTheFork/swolofitness --name android-preview --dir /tmp/swolo-android
```

Screenshots are flattened to `screens/<screen-id>.png` with the names in the
gallery manifest (`feed`, `explore`, `explore-people`, `explore-places`,
`explore-clubs`, `explore-events`, `explore-coaching`, `moments`, `messages`,
`profile`, `checkins`, `account`, `welcome`, `signin`).

Combined gallery without a token:

- Live (when Pages is enabled): `https://fredthefork.github.io/swolofitness/`
- Rolling release zip:
  `https://github.com/FredTheFork/swolofitness/releases/download/mobile-preview-latest/mobile-preview.zip`
  (unzip and open `index.html`; it works offline from `file://`).

If the Pages URL returns 404, Pages is not enabled yet. Explain the one-time
setting: repository **Settings → Pages → Build and deployment → Source:
GitHub Actions**, then re-run `mobile-preview`. Do not claim the Pages gallery
is live until it returns HTTP 200.

### 6. Visually inspect the screens

This step is mandatory before saying a UI change looks right.

1. Open each relevant PNG with an image viewer tool. On iOS expect portrait
   simulator frames; on Android expect portrait emulator frames.
2. Read the actual pixels, top to bottom. Check for:
   - clipped or truncated text, orphaned lines, ellipsis where full text matters;
   - overlapping elements, the status/notch area, the bottom bar covering
     content, missing safe-area padding;
   - wrong spacing rhythm, misaligned cards, inconsistent radii or hairlines;
   - type hierarchy drift from `docs/DESIGN_SYSTEM.md` and the approved study in
     `docs/preview/profile/`;
   - colour drift from the warm ink / tan / paper tokens;
   - missing or wrong data where the fixture should supply content, empty
     states that should not appear, broken image areas;
   - wrong selected tab, wrong header, placeholder text left behind;
   - loading spinners caught mid-load (a timing issue in the flow) or an error
     banner that reveals a real app failure.
3. Separate real app defects from fixture gaps and flow timing issues. Fix
   fixture/flow problems in test infrastructure; fix visual defects in the
   native app source.

### 7. Fix and repeat

- Fix the native source (Swift/Kotlin), not a mockup.
- If the defect is a test-only issue, fix the flow or fixture.
- Push to `main` (or ask the owner to let the push run) and wait for both the
  platform workflow and `mobile-preview` to finish.
- Download and re-open the new screenshots. Confirm the correction visually
  before closing the task.
- If a screen is unreachable or the run failed before reaching it, say so. Do
  not mark it passed or "looks right".

### 8. Report

Include in the final message:

- Build commit SHA and what changed at a high level.
- Latest iOS run: run number/URL, conclusion, job used (`launch`).
- Latest Android run: run number/URL, conclusion, jobs used (`build`, `emulator`).
- Captured-screen counts per platform (from the latest runs, not older ones).
- Gallery URL and/or release/artifact link; say plainly if Pages is not enabled.
- Which verification levels (1–5) you reached for each platform.
- Screenshots you actually opened and the defects you fixed or still see.
- What remains unverified (see limits below).

## Repeatability rules

- Flows live in `.maestro/flows/ios` and `.maestro/flows/android`; they run in
  one Maestro session in **non-deterministic order**. Every flow must pass on
  its own: use `- stopApp` + `- launchApp` to reset navigation, and never rely
  on a previous flow's session or screen. iOS flows 02–11 call the shared
  `subflows/sign-in.yaml` (kept in `subflows/`, so it is not run as a test);
  flow 01 signs out through Profile → Account when already signed in. Do not
  use `clearState: true` on iOS (its `setPermissions` call crashed the driver
  in run #39). `.maestro/flows/ios/config.yaml` asks Maestro to run flow 01
  first, but the flows must still work if that order is ignored.
- iOS keyboard: Maestro's `hideKeyboard` failed on the SwiftUI login form and
  tapped Resend verification instead. Dismiss the keyboard with a downward
  `swipe` on the login ScrollView (`.scrollDismissesKeyboard(.interactively)`).
- iOS Profile index labels are rendered uppercase (`CHECK-INS`, `ACCOUNT`);
  match them with `Check-ins|CHECK-INS` and `Account|ACCOUNT`.
- Android TEST MODE shows a test-only `TEST MODE` pill at the top-right that
  can overlap a top-right icon in screenshots; it is absent from non-TEST-MODE
  builds. Do not mistake it for a product defect.
- Use text/accessibility selectors and `extendedWaitUntil` /
  `scrollUntilVisible` against real fixture or sample content. Do not hardcode
  screen coordinates. Do not take a screenshot before asserting that the screen
  actually loaded.
- iOS Explore destinations open as sheets without visible nav bars; relaunch
  the app for each destination instead of swiping sheets closed. Android uses
  `back`.
- Screenshot names must match the `id` values in `SCREENS` in
  `scripts/build-mobile-preview.mjs`. If you add a screen or rename one, update
  the flow, the gallery manifest and the relevant fixture/demo data in the same
  change.
- The gallery status chips mean: **Passed** = screenshot exists and the latest
  run passed; **Captured · run failed** = screenshot exists but the latest run
  failed; **Failed** = missing in a failed run; **Untested** = no completed run
  or artifact yet.
- Keep artifacts compact (screenshots, JUnit, logs only; 7-day retention). Do
  not commit build output, SDKs, emulator images, Gradle caches or screenshots
  to the repository.
- Use least-privilege workflow permissions. Never add tokens, Apple
  credentials, passwords or personal data to files, workflow logs, fixture data
  or chat.
- Do not introduce paid services or make Maestro Cloud, Appetize, BrowserStack
  or Sauce Labs a dependency. Keep existing release/download behavior working.

## Known limits to state honestly

- The runners are temporary; there is no live interactive simulator in the
  browser. Screenshots and recordings are the evidence.
- Single screenshots show one frame. They do not prove every button, scroll
  position or error path works.
- Real-device behavior, physical camera/photo pickers, push notifications,
  payments, live realtime chat, Apple/Google sign-in with real accounts, and
  every screen size are not verified by this setup.
- iOS simulator signing is ad hoc or unsigned; it needs no Apple Developer
  account because this is not a device or TestFlight build.
- GitHub Pages deployment needs the one-time repository setting above. The
  Actions artifact and the rolling release zip always work without it.
