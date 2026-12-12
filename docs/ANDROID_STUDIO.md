# Android Studio — open and use the app with no server

**Status**: living document · **Last reviewed**: 2026-12-11 · **Authority**: the Android Studio run path and its temporary test mode

This is the shortest path from a clean Windows PC to the SWOLO Android app running in Android Studio. It needs no Codespace, no database, no mail server and no network.

## 1. What test mode is

Debug builds answer every API call inside the app. The screens you see are the real Compose screens. The data is sample data, kept in the app's memory. A red-ish **TEST MODE** badge sits in the top-right corner of every screen, so nobody can mistake it for the real product.

The switch is the Gradle property `swolo.demoMode`. It defaults to `true` for debug builds. It is `false` in `closedTest` and `release`, and the code is not reachable there.

This facility is temporary. Section 8 says how to remove it.

## 2. What you need

| Item | Value |
|---|---|
| Android Studio | Meerkat Feature Drop (2024.3.2) or newer |
| Gradle JDK | Java 17 |
| Android SDK | Platform 36 and Build-Tools 36.0.0 |
| Device | Any emulator with Android 8.0 (API 26) or newer, and a 1080x2400 or similar screen |

The project uses Android Gradle Plugin 8.10.1 and Gradle 8.13.

## 3. Open the project

1. Open Android Studio.
2. Choose **File → Open**.
3. Select the folder `apps/android` inside the repository. This folder holds `settings.gradle.kts`. Do **not** open the repository root.
4. Wait for the Gradle sync.

## 4. Set the Gradle JDK to 17

The build compiles with a Java 17 toolchain.

1. Choose **File → Settings** (Windows) or **Android Studio → Settings** (macOS).
2. Go to **Build, Execution, Deployment → Build Tools → Gradle**.
3. Set **Gradle JDK** to a Java 17 JDK.
4. If the list has no Java 17 entry, choose **Download JDK**, select **Eclipse Temurin 17**, and wait for the download.
5. Choose **OK**, then **File → Sync Project with Gradle Files**.

## 5. Install SDK Platform 36

Android Studio shows a link when the SDK is missing.

1. Choose **Tools → SDK Manager**.
2. On **SDK Platforms**, tick **Android API 36**.
3. On **SDK Tools**, tick **Android SDK Build-Tools 36**.
4. Choose **Apply**.

The Gradle sync finishes when these are installed.

## 6. Run the app

1. At the top of the window, select the **app** run configuration.
2. Select an emulator from the device list. If none exists, choose **Device Manager → Create virtual device**, pick a phone, and download a system image.
3. Choose **Run** (the green triangle).

The app installs, opens, signs in by itself and shows the **Profile** tab with the **TEST MODE** badge.

Use the bottom bar to open each tab. Every tab reads from the sample data:

- **Venues** — 3 London venues, detail pages, favourites.
- **Discover** — people recommendations, search, invitations, privacy.
- **Clubs** — 3 clubs, 2 crews, channels, posts, members.
- **Events** — 3 upcoming events, 1 full event for the waitlist, attendance.
- **Trainers** — trainer profiles, availability, bookings.
- **Feed** — 3 posts, likes, saves, comments.
- **Messages** — 3 conversations with messages you can send.
- **Check-ins** — one active visit and one past visit.
- **Moments** — 3 moments with reactions and comments.
- **Safety** — reports, blocks, trusted contacts, appeals.
- **Alerts** — notification list and preferences.
- **Account** — settings, sessions, consents, export, deletion, legal.

If you sign out, the auth screens open. In test mode any email and any password sign you in.

## 7. Use the real backend from Android Studio instead

Test mode is a property, not a code change. Add these lines to `apps/android/gradle.properties`:

```
swolo.demoMode=false
swolo.debugApiBaseUrl=http://10.0.2.2:3000
swolo.debugRealtimeUrl=ws://10.0.2.2:3001
```

`10.0.2.2` is the emulator's name for the host PC. Start the backend on the PC first, as `docs/LOCAL_DEV_INFRASTRUCTURE.md` §5 describes. Then choose **File → Sync Project with Gradle Files** and run again. With test mode off, the app talks to the backend and nowhere else.

To point the app at the hosted Codespace backend instead, set the two URLs to its public origins, exactly as `docs/ANDROID_EMULATOR_WINDOWS.md` §3 says.

Remove the three lines to return to test mode.

## 8. Remove test mode later

When the owner no longer wants it:

1. Delete `apps/android/app/src/main/kotlin/com/swolo/app/demo/`.
2. Delete `apps/android/app/src/main/kotlin/com/swolo/app/NetworkModule.kt`.
3. In `apps/android/app/build.gradle.kts`, remove the `swolo.demoMode` property, the three `DEMO_MODE` fields and the `libs.okhttp` line.
4. In `feature/auth/.../AuthBindings.kt`, remove the `client` parameters and the `OkHttpClient` import.
5. In `feature/auth/.../AuthScreen.kt`, remove `demoHint` and the two notices.
6. In `feature/auth/.../SessionViewModel.kt`, remove `signInForDemo` and its two constants.
7. In `app/.../SwoloApp.kt`, remove the auto sign-in block, the badge and the `DemoMode` import.

No data, contract or backend change is needed. Nothing in the sandbox writes to the server.

## 9. What test mode is not

| Not real | Why |
|---|---|
| The data | It is sample data in memory. It is not from the database, and it is gone when the app process ends, apart from the profile name you type. |
| The session | The access token is unsigned and exists only on the device. |
| Photos and video | Uploads are accepted locally and no media is fetched, because there is no network. |
| Map tiles | The map style URL is not fetched. The rest of the Venues screen works. |
| Push notifications | No Firebase project values are present. |
| Live chat | The realtime socket is not connected. Sending a message still works over the local route. |
| Payments | The store is not called. A purchase starts and stops in the sandbox. |
| Email | No mail is sent or received. |
| Server rules | Permissions, capacity, ownership and prices are not checked. |

A pass in test mode proves the screens, navigation and client-side state. It does **not** prove the backend, the contract, security or store compliance. Use `docs/ANDROID_EMULATOR_WINDOWS.md` with test mode off for those.

## 10. Troubleshooting

| Symptom | Fix |
|---|---|
| `No matching toolchains found for requested specification: {languageVersion=17}` | Set **Gradle JDK** to Java 17 (§4). |
| `SDK location not found` | Open `apps/android` as the project, then let Studio create `local.properties`, or set `sdk.dir` in it. |
| `Failed to find target with hash string 'android-36'` | Install SDK Platform 36 (§5). |
| The app shows real screens but no data, with a **TEST MODE** badge | The badge is expected. If a list is empty, that screen's sample route is not covered yet; report it. |
| The app asks for email and password | You signed out. Any values work. |
| A change to `swolo.demoMode` does nothing | Run **File → Sync Project with Gradle Files**, then run again. The value is compiled into `BuildConfig`. |

## 11. What was checked

On 2026-12-11, in the build environment:

- `:app:assembleDebug -Pswolo.demoMode=true` answered **BUILD SUCCESSFUL**.
- `DemoBackendTest` ran 8 tests with 0 failures. The test installs the same interceptor and calls the real repositories: login, `/v1/me`, the feed, venues and a venue detail, people discovery, clubs and crews, conversations, and the load-time route of every other tab.
- The debug APK was installed on an Android 16 `x86_64` emulator. The app opened into the **Profile** tab with the **TEST MODE** badge, and `logcat` had no `AndroidRuntime` failure. The emulator's own System UI was slow under software rendering and raised ANR dialogs during the run.

Not checked: a Windows PC run of this guide, and every tab and every button on a device. Report a screen that shows an error in test mode, and it will be added to the sandbox.
