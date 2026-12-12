# SWOLO — Android test run on a Windows PC

| | |
|---|---|
| Status | Written 2026-12-11. `scripts/android-emulator-windows.ps1` parses and every URL and SDK package it uses was checked, but no **Windows** computer ran it yet. The same APK was installed and opened on an Android 16 `x86_64` emulator in the build environment on 2026-12-11 (§9), so the app side is verified. |
| Last reviewed | 2026-12-11 |
| Authority | How to run the Android debug build on the free Google emulator on a Windows computer, with the backend in a GitHub Codespace |
| Companions | [`APPETIZE_TESTING.md`](APPETIZE_TESTING.md), [`CODESPACE_BACKEND.md`](CODESPACE_BACKEND.md), [`LOCAL_DEV_INFRASTRUCTURE.md`](LOCAL_DEV_INFRASTRUCTURE.md), [`TESTING.md`](TESTING.md) |

---

## 1. Why not Appetize

Appetize's **Free** plan allows 30 minutes of streaming a month, ends every
session after **3 minutes**, and starts sessions in a throttled queue. A full
test pass needs hours, so the free plan cannot do it. A long session also fails
while it loads a 58 MB APK.

The Google emulator on your own computer is free, has no queue and has no time
limit. It is the path in this document.

## 2. What you need

- Windows 10 or 11, 64-bit, with **hardware acceleration** for the emulator
  (Windows Hypervisor Platform, or the Android Emulator hypervisor driver).
- 10 GB of free disk space.
- 8 GB of memory or more.
- The debug APK, built with the public origins of a running backend (see §3).
- A running backend: the Codespace from [`CODESPACE_BACKEND.md`](CODESPACE_BACKEND.md).

## 3. Point the APK at the backend

The emulator runs on your computer, but the backend runs in the Codespace. The
APK must carry the Codespace origins. Build it once, with the values
`./scripts/dev-codespace` prints:

```bash
cd apps/android
./gradlew :app:assembleDebug \
  -Pswolo.debugApiBaseUrl=https://<codespace-name>-3000.app.github.dev \
  -Pswolo.debugRealtimeUrl=wss://<codespace-name>-3001.app.github.dev
```

The file is `apps/android/app/build/outputs/apk/debug/app-debug.apk`.
Copy it to your Windows computer.

An APK built with the default values points at `http://10.0.2.2:3000`. That
address is your own computer, not the Codespace, so it cannot sign in.

## 4. Run the script

Open PowerShell in the folder that holds the APK and run:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\android-emulator-windows.ps1 `
  -ApkPath "$env:USERPROFILE\Downloads\SwoloApp-debug.apk"
```

The script:

1. downloads the Android command-line tools and, when Java 17 is missing, a
   private copy of the JDK (only this script uses it);
2. accepts the SDK licences and installs `platform-tools`, `emulator` and the
   Android 16 system image;
3. creates the virtual device `swolo-test` (reused on later runs);
4. starts the emulator and waits for the system to finish booting;
5. installs the APK and opens the app.

The first run downloads about 2 GB. Later runs start in under a minute.

For an older Android version, add
`-SystemImage "system-images;android-30;google_apis;x86_64"` (Android 11).
The app supports Android 8.0 and later.

## 5. Verify the email and the password reset

The verification link is a `swolo://` link. No browser can open it, but the
emulator can pass it to the app directly. Copy the whole link from Mailpit and
run:

```powershell
adb shell am start -a android.intent.action.VIEW -d "swolo://auth/verify-email?token=PASTE_TOKEN"
```

`adb` is in `%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe`. Add that folder
to `PATH`, or call the full path.

The same command works for a reset link:

```powershell
adb shell am start -a android.intent.action.VIEW -d "swolo://auth/reset-password?token=PASTE_TOKEN"
```

The app also has the **Verification link or token** field on the
**Verify your email** screen and the **Reset link or token** field in
**Forgot password** → **I already have a reset link**. Pasting the link there
does the same thing without a terminal.

Mailpit runs in the Codespace on port 8025. Open it from the **Ports** panel.
It is private to your GitHub account, which is why the mail is read on the
Codespace side and the link is copied into the emulator.

## 6. Useful commands

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb devices                       # the emulator must be listed as "device"
& $adb logcat -s SwoloApp            # app log lines, including crashes
& $adb shell am start -n com.swolo.app.debug/com.swolo.app.MainActivity
& $adb install -r path\to\app-debug.apk
& $adb uninstall com.swolo.app.debug
```

The app package is `com.swolo.app.debug`, because the debug build has the
`.debug` suffix.

## 7. When the emulator does not start

| Symptom | Cause | Fix |
|---|---|---|
| "emulator did not finish starting" | Hardware acceleration is off | Turn on **Windows Hypervisor Platform** in *Turn Windows features on or off*, restart, then run the script again. Or install the **Android Emulator hypervisor driver** from the SDK Manager |
| The emulator window is black for minutes | First boot of a new image | Wait. The first boot can take 5 minutes |
| "insufficient disk space" | The image needs 10 GB | Free space, or move `ANDROID_SDK_ROOT` to a larger drive |
| `adb devices` shows `offline` | The device is still booting | Wait, then run `adb devices` again |
| The app opens but every request fails | The APK was built with `10.0.2.2` | Rebuild with the Codespace origins (§3) |
| The app opens, then closes | Read the log | `adb logcat -s SwoloApp AndroidRuntime` |
| Verification says the token is invalid | The link was copied in part, or it expired | Copy the whole link from the newest email; request a new one if needed |

## 8. What this proves and what it does not

It proves the app installs, launches, signs in, calls the real API and realtime
server, and moves through the real screens on a real Android system image.

It does not prove: FCM push (no Firebase project), Google Play Billing (no Play account on the image), camera and microphone fidelity, GPS accuracy, battery, thermal behaviour, or the performance of a real phone. Record those as unverified in [`TESTING.md`](TESTING.md).

## 9. What was checked on 2026-12-11

Run on an Android 16 `system-images;android-36;google_apis;x86_64` emulator in
the build environment, with the APK built against the Codespace origins:

- `adb install -r -g` answered **Success** on the 58 MB APK.
- The launcher activity opened in 1.1 s, with no `AndroidRuntime` failure.
- The welcome screen drew the wordmark, the headline, both actions and the 18+
sign.
- **Create your account** and **Welcome back** render with their fields.
- Signing in with a made-up address and password showed
  *That email and password do not match.* — a real `401` from the API. This
  proves the network path from the emulator to the backend.
- One defect was found and fixed: on a 320 dp wide screen **Resend
  verification** in the sign-in row broke mid-word. The two links now stack
  (`apps/android/feature/auth/src/main/kotlin/com/swolo/feature/auth/AuthScreen.kt`),
  and the fixed build was reinstalled and checked.

Not checked: registration, the verification mail, the verify link and the
password reset. They need Mailpit, which is private to the Codespace owner.
The Codespace stopped answering at 10:38 (`302` to the GitHub sign-in page on
both ports), so finish those steps on your own machine.
