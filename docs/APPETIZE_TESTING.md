# SWOLO — Testing in Appetize

| | |
|---|---|
| Status | Implemented in `.github/workflows/appetize.yml`. Hosted run [48336638586](https://github.com/FredTheFork/swolofitness/actions/runs/48336638586) built and published both files; no Appetize session or API upload has been run yet. Hosted run 48366195789 stopped at the origin check although the owner passed a working realtime origin, so the inputs are now normalized by `scripts/appetize-origins.sh` and checked by `pnpm check:appetize`; hosted run [48368469227](https://github.com/FredTheFork/swolofitness/actions/runs/48368469227) passed all four jobs after that change with the empty local-only pair, and a run with a real pair is not yet observed. A GitHub Codespace can provide the public origins instead of the tunnel; see [`CODESPACE_BACKEND.md`](CODESPACE_BACKEND.md). Hosted run [48517929992](https://github.com/FredTheFork/swolofitness/actions/runs/48517929992) on 2026-12-10 built and published a Simulator app that is ad hoc signed and carries `application-identifier = FAKETEAMID.com.swolo.app.debug`, but it used the empty local-only origins, so that file cannot sign in. Re-run the workflow with the Codespace or tunnel origins to get a testable pair |
| Last reviewed | 2026-12-10 |
| Authority | How to build, upload and run SWOLO in Appetize, and what Appetize can and cannot prove |
| Companions | [`TESTING.md`](TESTING.md), [`LOCAL_DEV_INFRASTRUCTURE.md`](LOCAL_DEV_INFRASTRUCTURE.md), [`DEPLOYMENT.md`](DEPLOYMENT.md) |

---

## 1. What Appetize does

Appetize runs a mobile app in a web browser. You upload a build, choose a phone,
and the app runs on a hosted simulator (iOS) or emulator (Android). You do not
need a Mac, a phone or an Apple account.

Appetize is a test tool. It is not a store, not TestFlight, and not a device.

### 1.1 What the free plan allows

Checked on 2026-12-11 on the Appetize pricing page:

- **3 minutes** for each session.
- **30 minutes** a month, refilled monthly.
- **Throttled capacity**, so a session can start in a queue.
- Two active devices.

A full test pass does not fit in 3-minute sessions, and a queued start can
fail while it loads a large APK. Use the free Google emulator on your own
computer for the long runs; see
[`ANDROID_EMULATOR_WINDOWS.md`](ANDROID_EMULATOR_WINDOWS.md). Keep Appetize for
short looks at a build, or ask the owner for a paid plan.

## 2. The two files

| Platform | File | What it is |
|---|---|---|
| iOS | `SwoloApp-ios-simulator.zip` | The `SwoloApp.app` Simulator bundle, zipped |
| Android | `SwoloApp-debug.apk` | The debug APK |

Appetize does **not** accept an `.ipa` or an `.aab`. Do not unzip the iOS file
before upload. Upload the zip as it is.

Both files come from one workflow:

- **Workflow**: `.github/workflows/appetize.yml`
- **Release**: [appetize-latest](https://github.com/FredTheFork/swolofitness/releases/tag/appetize-latest)
- **Actions tab**: **appetize** → **Run workflow**

## 3. The one rule that matters

Appetize runs the app in its own cloud. The app cannot reach `localhost:3000`
on your computer. In an Appetize session, `localhost` is the hosted phone.

So:

- A build made with no inputs opens the sign-in screen, but cannot reach the
  API, cannot sign in and cannot load data. Use it only to look at the shell.
- For a working test, give the workflow a public API and realtime origin. The
  project already has a free way to make those: a Cloudflare Quick Tunnel.

## 4. Build a working pair of files

Do this on the computer that runs the backend.

1. Start the local stack:

   ```bash
   ./scripts/dev-up
   ./scripts/dev-health
   ```

2. Start the two tunnels:

   ```bash
   ./scripts/dev-tunnel
   ```

   It prints two temporary public origins, for example:

   ```text
   API       https://quiet-sky-1234.trycloudflare.com
   Realtime  wss://slow-river-5678.trycloudflare.com
   ```

   `cloudflared` must be installed (see the prerequisites in
   [`LOCAL_DEV_INFRASTRUCTURE.md`](LOCAL_DEV_INFRASTRUCTURE.md) §2). The tunnel
   runs in the background and stays up after you close the terminal. Stop it
   with `./scripts/dev-tunnel stop`.

3. Open the repository on GitHub, then **Actions** → **appetize** →
   **Run workflow**.
   - Branch: `main`
   - `api_base_url`: the API origin, for example
     `https://abc-3000.app.github.dev`
   - `realtime_url`: the realtime origin, for example
     `wss://abc-3001.app.github.dev`

   The **Check the public origins** job accepts the same origins pasted in other
   shapes: with a trailing slash, in quotes, with the `realtime_url=` label in
   front, in uppercase, without the scheme, or as the `https://` URL shown in
   the Codespaces Ports panel (`https://` becomes `wss://`). It refuses only an
   origin the apps cannot use over TLS, such as `ws://` or `http://`, and the
   message shows the value it received.

4. Wait for the run. It builds both apps, publishes the two files and writes
   the endpoints into the release notes.

If you leave the inputs empty, the workflow still builds and publishes, but the
app points at `http://localhost:3000` and cannot sign in from Appetize.

### 4.1 Alternative: run the backend in GitHub Codespaces

If you do not want to keep your computer and `cloudflared` running, start the
same backend in a GitHub Codespace instead of steps 1–2:

1. Open the repository → **Code** → **Codespaces** → **Create codespace on main**.
2. Run `./scripts/dev-codespace` in the Codespace terminal.
3. Copy the two origins it prints into the workflow inputs in step 3.

The guidelines, port rules and limits are in
[`CODESPACE_BACKEND.md`](CODESPACE_BACKEND.md). The codespace must stay running
and both ports must be public, because the workflow calls
`<api_base_url>/health/ready` from its runner before it builds.

### 4.2 Trigger the build from a terminal

`gh` is installed in every Codespace. Start in the repository, take the two
origins it printed, then check the API, start the workflow and follow that
exact run:

```bash
cd /workspaces/swolofitness
git pull --ff-only

API_URL="https://<codespace-name>-3000.app.github.dev"
WSS_URL="wss://<codespace-name>-3001.app.github.dev"

curl -fsS "$API_URL/health/ready"

gh workflow run appetize.yml \
  -f api_base_url="$API_URL" \
  -f realtime_url="$WSS_URL"

sleep 8
SHA="$(git rev-parse HEAD)"
gh run list --workflow appetize.yml --commit "$SHA" --limit 1
RUN_ID="$(gh run list --workflow appetize.yml --commit "$SHA" \
  --limit 1 --json databaseId --jq '.[0].databaseId')"
test -n "$RUN_ID"
gh run watch "$RUN_ID" --exit-status
```

When the run is green, open the release or download both files:

```bash
gh release view appetize-latest --web
gh release download appetize-latest --pattern 'SwoloApp-*' --dir "$HOME/swolo-builds"
```

If `gh workflow run` says it cannot find the workflow, open **Actions** →
**appetize** → **Run workflow** in the browser and paste the same two values.

## 5. Upload and run

1. Open [the release](https://github.com/FredTheFork/swolofitness/releases/tag/appetize-latest).
2. Download `SwoloApp-ios-simulator.zip` and `SwoloApp-debug.apk`.
3. Open <https://appetize.io/upload>.
4. Upload the iOS zip. Choose an iPhone and iOS 17.2 or newer. Press
   **Tap to play**.
5. Upload the Android APK. Choose a Pixel and Android 10 or newer. Press
   **Tap to play**.

If your project secret `APPETIZE_TOKEN` is set (see §7), the release notes and
the run summary already hold two links:

```text
https://appetize.io/app/<publicKey>
```

Open them directly. No upload is needed.

## 6. Verify the account inside Appetize

Registration sends a `swolo://auth/verify-email?token=...` link. A browser on
your desk cannot open that link, and neither can the Appetize page.

Do this instead:

1. Register in the Appetize app. The app shows **Verify your email**.
2. Open Mailpit. On a computer it is <http://127.0.0.1:8025>. In a Codespace,
   open port 8025 from the **Ports** panel; it is private to your account.
   Open **Verify your SWOLO email** and copy the whole
   `swolo://auth/verify-email?token=...` link.
3. Verify the account. The Android **Verify your email** screen has a
   **Verification link or token** field and a **Verify this link** button.
   Paste the whole link (or only its token) there and press the button. The
   app calls `POST /v1/auth/verify-email` itself, so no terminal is needed.
   The iOS Simulator build has no such field; use the `curl` call below.

   ```bash
   API_URL="https://<codespace-name>-3000.app.github.dev"   # or the tunnel origin
   TOKEN=PASTE_TOKEN_HERE
   curl -X POST "$API_URL/v1/auth/verify-email" \
     -H 'content-type: application/json' \
     -d "{\"token\":\"$TOKEN\"}"
   ```

   A `200` response with `{"verified":true}` confirms it. Windows 10 and
   later have `curl.exe`; use PowerShell or Git Bash for the command above.
4. Return to the app and press **I've verified — check again** if the screen is
   still shown.

Password reset uses the same idea. Send the reset email, open it in Mailpit, and
copy the `swolo://auth/reset-password?token=...` link. In the app choose
**Forgot password?** → **I already have a reset link**, paste the link or the
token into *Reset link or token*, and set a new password.

The app unlocks. Sign out and sign in again to test the real login path.

Two registration defects were found and fixed on 2026-12-09. Builds from
before that date can still show either message.

- `The request failed: validation failed` was the locale field: iOS sent
  Foundation's `en_US`, and the API accepts only BCP-47, such as `en-US`.
- `The request failed (HTTP 201)` was the status check: the API created the
  account and answered `201 Created`, and the client accepted only `200`.
  The client now accepts every 2xx response.

If a registration attempt showed `HTTP 201`, the account exists even though
the app showed an error. Sign in with the same email and password, or reset the
password. Do not register that address again; the API answers `409`.

Rebuild before you test. The current client names any refused field and accepts
any 2xx response as success, including `200`, `201`, `202` and `204`.

Appetize also accepts a `launchUrl` deep link when a session starts. If your
plan supports it, open the session URL with the encoded link:

```text
https://appetize.io/app/<publicKey>?launchUrl=swolo%3A%2F%2Fauth%2Fverify-email%3Ftoken%3DPASTE_TOKEN
```

The curl method in step 3 works on every plan and is the documented path.

## 7. Optional: let the workflow upload for you

This needs an Appetize account and one repository secret.

1. Sign in to Appetize. Open **Organization** → **API Token** and create a
   token. Only an organisation admin can do this.
2. In GitHub, open the repository → **Settings** → **Secrets and variables** →
   **Actions** → **New repository secret**.
3. Name: `APPETIZE_TOKEN`. Value: the token. Save it.
4. Run the **appetize** workflow.

The publish job then (only when `api_base_url` is also set):

- creates two Appetize apps on the first run;
- updates the same two apps on later runs, so the links do not change;
- writes the two links into the `appetize-latest` release notes and the run
  summary;
- keeps the app keys in a small `appetize-apps.json` release asset.

A localhost build never overwrites a working Appetize app. When `api_base_url`
is empty, the workflow publishes the files and skips the upload, even if the
token is set.

If the token is wrong or Appetize rejects the upload, the job fails with the
Appetize response. The two files are still published, so the manual path in §5
still works. To force fresh app records, delete `appetize-apps.json` from the
release and run again.

## 8. What Appetize does not prove

Appetize is useful and limited. It does not replace:

- a physical iPhone or Android phone;
- signing, TestFlight, the App Store or Google Play;
- APNs and FCM push delivery (the app uses the log push driver locally);
- camera, microphone and location behaviour, which depend on the browser and
  the Appetize plan;
- performance, battery, memory and cold-start measurements;
- the iOS XCTest and Android instrumentation suites;
- the real visual design on a real screen.

Use Appetize to check that the app launches, navigates, calls the API, and shows
real data from the local backend. Record any device-only gap as unverified in
[`TESTING.md`](TESTING.md) and [`KNOWN_ISSUES.md`](KNOWN_ISSUES.md).

## 9. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| App opens but every request fails | The build points at `localhost` | Re-run the workflow with the tunnel origins |
| App opens, then closes | Wrong OS version | Choose iOS 17.2+ or Android 8.0+ |
| Upload rejected | Wrong file type | Upload the zip for iOS, the APK for Android; do not upload the `.app` folder or the `.aab` |
| "No connection" after a working start | The tunnel stopped or the URL changed | Start `./scripts/dev-tunnel` again and re-run the workflow |
| "No connection" when the backend runs in a Codespace | The codespace stopped, or ports 3000/3001 are private | Run `./scripts/dev-codespace` again and rerun the workflow with the printed origins |
| Session ends after a short time | Appetize ends inactive sessions | Press **Tap to play** again |
| Camera or location does nothing | Browser permission or plan limit | Use a real device for those checks |
| Android shows a cleartext error | A non-HTTPS API origin was used | Use the `https://` tunnel origin; the debug build allows cleartext only for `10.0.2.2`, `localhost` and `127.0.0.1` |
| Workflow stops at "API did not answer" | The tunnel is down or the URL is wrong | Run `./scripts/dev-health`, then `./scripts/dev-tunnel` again and re-run the workflow |
| Workflow stops at **Check the public origins** | The value is not an origin the apps can use | Read the message; it shows the value received. Copy the `wss://` origin printed by `./scripts/dev-tunnel` or `./scripts/dev-codespace`. `https://` and a bare host are accepted too |
| App says "The request failed: validation failed" | A field was refused. Builds before 2026-12-09 sent the locale as `en_US`, which the API refuses | Rebuild with the current client. The message now names the field, for example `locale must be a BCP-47 language tag` |
| App says "The request failed (HTTP 201)" after **Create account** | An old build accepted only `200`, but registration answers `201 Created`. The account was created | Rebuild. Then sign in with that email and password; do not register the same address again. The API will answer `409 email_taken` |
| Registration says "An account already uses this email address" after an `HTTP 201` error | The `201` attempt created the account before the old client showed the error | Sign in with that password, or use **Forgot password**; verify the email to unlock the app |
| App says "The session could not be saved securely on this device" | The password was correct, but the Keychain refused the write. Builds before 2026-12-10 had no fallback, and the Appetize job built an unsigned binary. An unsigned Simulator app has no `application-identifier` entitlement, so every Keychain call answers `errSecMissingEntitlement (-34018)` | Rebuild with the current client. It keeps the session in a protected file when the Keychain refuses, and the message names the failing layer if both fail |
| Sign-in works, but a new Appetize session shows the sign-in screen | The build is unsigned, so the session is in the protected file and the Keychain is empty. Appetize also starts a fresh simulator | Expected when the build log says the binary carries no `application-identifier`. A signed build uses the Keychain; the log line "The Simulator binary carries application-identifier" proves it |

## 10. Security rules

- The tunnel exposes the API and realtime ports to the public internet. The
  script prints the exposure matrix and leaves the admin listener, Mailpit,
  PostgreSQL and Redis private.
- Use test accounts only. Never put real member data through the tunnel.
- Stop the tunnel when the test ends: `./scripts/dev-tunnel stop`.
- Do not commit a tunnel URL. The workflow build is temporary; rebuild it when
  the tunnel changes.
- The iOS build is a Debug Simulator app, ad hoc signed when the runner permits
  it. The Android build is a debug APK. Neither is a release artifact.
- The iOS app stores the session in the Keychain. When the Keychain refuses the
  write, as in an unsigned Simulator build, it uses a protected file in
  Application Support instead and moves the session back to the Keychain on a
  later successful read. See `apps/ios/Packages/SwoloSession/Sources/SwoloSession/SessionStore.swift`.
