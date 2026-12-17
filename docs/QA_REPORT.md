# SWOLO — Quality Assurance Report (Phase 17)

| | |
|---|---|
| Status | **Partial evidence — not release-ready** (mobile preview addendum added 2026-12-17, §12) |
| Date | 2026-12-08 (addendum 2026-12-17) |
| Authority | This report records what was actually executed in this workspace |
| Companions | [`TESTING.md`](TESTING.md), [`KNOWN_ISSUES.md`](KNOWN_ISSUES.md), [`PHASE_PROGRESS.md`](PHASE_PROGRESS.md) |

This report is deliberately narrower than the Phase 17 brief. It records executed backend,
contract, build and local load evidence, and does **not** claim iOS runtime validation, physical
device testing, production capacity, payment-provider validation or an independent security audit.

---

## 1. Scope and environment

| Item | Detail |
|---|---|
| Backend | NestJS API, TypeScript, local production build (`node backend/api/dist/main.js`) |
| Database | PostgreSQL with PostGIS on `127.0.0.1:5432`, local `swolo` database |
| Cache / lock | Redis on the local development stack |
| Load generator | `scripts/load-test.mjs` |
| Hosting | Local workspace only; no staging or production environment |
| Rate limiting | **Disabled for latency measurements**, enabled for a separate protection check |
| iOS | No Xcode or Swift toolchain on this Linux host. No compilation or run |
| Android | No emulator or physical device. Build verification only |
| External providers / security | No APNs, FCM, Stripe, Apple or Google credentials; **no penetration test** |

---

## 2. Automated test results

| Check | Command | Result |
|---|---|---|
| Backend integration suite | `RUN_INTEGRATION=1 NODE_ENV=test corepack pnpm --filter @swolo/api exec jest --config jest.config.cjs --runInBand --testPathPattern=integration --silent` | **8 suites, 68/68 tests pass**, 36.5 s |
| Default/unit suite | `corepack pnpm test` | **3 suites / 29 tests pass**; 8 integration suites skipped without `RUN_INTEGRATION=1` |
| Lint | `corepack pnpm lint` | **Pass** after repairing 11 errors |
| API typecheck | `corepack pnpm --filter @swolo/api typecheck` | **Pass** |
| OpenAPI contract check | `corepack pnpm check:contracts` | **Pass** — 163 paths, 207 operations, 103 schemas, WebSocket protocol v1 |
| Architecture check | `corepack pnpm check:architecture` | **Pass** — 184 backend files, 135 Swift files, 122 Kotlin files |
| Documentation link check | `corepack pnpm check:docs` | **Pass** — 597 relative links across 59 files |

Integration coverage includes authentication, accounts, profiles and privacy; phases 5/6
(venues, location, discovery, matching); phases 7/8 (communities, crews, events, attendance);
phases 9/10/11 (messaging, social feed, check-ins, Moments); phases 12/13 (trainers, bookings,
payments); phases 14/15 (notifications, search, discovery, moderation, appeals); schema; and
readiness.

The 29 default-suite tests are not a substitute for the integration suite and do not exercise
native clients.

---

## 3. Local load results

Each scenario ran for 15 seconds against the local production build. Rate limiting was disabled
so that the latency figures measure application and database work rather than the 429 path.
The load generator reused a verified local test account; it did not create thousands of distinct
user identities.

### 10 concurrent clients

| Scenario | Requests | Errors | p50 | p95 | p99 |
|---|---:|---:|---:|---:|---:|
| `GET /v1/health` | 30,084 | 0 | 4 ms | 13 ms | 25 ms |
| `GET /v1/me` | 11,637 | 0 | 10 ms | 29 ms | 45 ms |
| `GET /v1/search` | 6,024 | 0 | 20 ms | 53 ms | 94 ms |
| `GET /v1/notifications` | 13,794 | 0 | 8 ms | 25 ms | 43 ms |
| `GET /v1/discover` | 3,007 | 0 | 47 ms | 74 ms | 112 ms |

### 50 concurrent clients

| Scenario | Requests | Errors | p95 |
|---|---:|---:|---:|
| `GET /v1/health` | 33,753 | 0 | 45 ms |
| `GET /v1/me` | 12,081 | 0 | 109 ms |
| `GET /v1/search` | 8,358 | 0 | 130 ms |
| `GET /v1/notifications` | 23,527 | 0 | 49 ms |
| `GET /v1/discover` | 3,749 | 0 | 240 ms |

### 100 concurrent clients

| Scenario | Requests | Errors | p95 |
|---|---:|---:|---:|
| `GET /v1/health` | 48,801 | 0 | 50 ms |
| `GET /v1/me` | 15,819 | 0 | 133 ms |
| `GET /v1/search` | 8,862 | 0 | 221 ms |
| `GET /v1/notifications` | 16,173 | 0 | 150 ms |
| `GET /v1/discover` | 3,400 | 0 | 699 ms |

These final figures include runtime feature-flag evaluation (a Redis read) on search and
discovery. At 100 concurrent clients, discovery p95 is **699 ms**, above the 300 ms read objective, although
all requests still succeeded. This is the measured local saturation point. It is not evidence
that production supports 100, 10,000 or 100,000 concurrent users. Scaling requires a staging
environment with production-like resources, separate load identities, realistic data volume and
monitoring.

Read endpoints met the 300 ms p95 objective at 10 and 50 concurrent clients. Write latency and
large-media uploads were not measured in this pass.

---

## 4. Defect found and fixed during load testing

| Field | Detail |
|---|---|
| Severity | High — mixed searches returned HTTP 500 |
| Endpoint | `GET /v1/search?types=people,clubs,...` |
| Symptom | PostgreSQL `could not determine data type of parameter $N` |
| Detection | Local load run requested `people,clubs,events`; every mixed search failed |
| Root cause | Each entity search appended to one shared positional-parameter array, so later statements received parameters they did not reference, and global-table queries received an unused viewer parameter |
| Fix | `backend/api/src/search/search.service.ts` now gives each entity query its own parameter list and omits the viewer parameter for venues, activities and hashtags |
| Regression coverage | `backend/api/test/phase1415.integration.test.ts` requests all nine search types in one call and asserts HTTP 200 and nine applied types |
| Re-verification | Phase 14/15 test file **3/3 pass**; subsequent mixed-search load runs returned **0 errors** |

Reproduction: start the API against a seeded database, request
`GET /v1/search?q=run&types=people,clubs,events`, and observe HTTP 500 plus a PostgreSQL
parameter-type error. The mixed request now returns HTTP 200, and the regression assertion fails
if the shared-parameter defect returns.

---

## 5. Scheduler and notification observations

Real scheduler sweeps ran when the API started:

| Category | First sweep | Result |
|---|---:|---|
| Event reminders | 1 | A real event starting within 24 hours with a `going` RSVP produced one reminder |
| Attendance follow-ups | 0 | No event had ended in the 2–48 hour window |
| Moment prompts | 1 | One engaged recipient |
| Matching digests | 0 | No eligible high-score recommendation existed |
| Community milestones | 0 | No milestone had been recorded in the last 24 hours |

The event reminder and Moment prompt each produced exactly one notification with `in_app` delivery
`sent` and `push` delivery `pending` (no push credentials, so no provider delivery is claimed).
A second API restart ran another sweep with no new dispatches; database counts remained one event
reminder and one Moment prompt, confirming the uniqueness/dedupe boundary. Notification integration
coverage separately exercises per-category preferences, duplicate suppression, deep links and
delivery records.

---

## 6. Failure and rate-limit observations

| Observation | Result |
|---|---|
| Search under mixed-type load | Failed before fix; passed after fix with 0 errors |
| Rate limiting enabled, 25 concurrent clients | Most requests correctly returned HTTP 429 |
| Rate limiting disabled, latency runs | 0 errors at 10, 50 and 100 concurrent clients |
| Scheduler / provider failures | Single local API instance and no push/payment credentials; not exercised |
| Database/Redis interruption, offline recovery | Not exercised in this pass |
| Partial uploads / interrupted bookings | Not exercised in this pass |

The 429 result demonstrates that production-style rate limiting responds under load. It is not a
capacity result and must not be presented as one.

---

## 7. Security review status

Implemented and covered by existing integration tests and code review: authentication and session
checks; authorisation guards and object-ownership checks; request validation; per-route rate
limiting; signed media access; webhook signature verification and idempotency; audit logging;
separate member/staff listeners; no raw card storage.

No independent penetration test, OWASP MASVS assessment, dependency vulnerability audit or
production configuration review was performed. The absence of a known critical finding in
automated tests is **not** a security clearance; qualified review remains a release gate.

---

## 8. Platform and device coverage gaps

| Area | Status |
|---|---|
| Android debug build | `:app:assembleDebug` passes locally and in hosted CI; the debug APK is installed and driven on a Pixel 6 / API 36 emulator by Maestro in TEST MODE (Android #14 and #16, 4/4 flows, 14 screenshots each) |
| Android release bundle | `:app:bundleRelease` **passes**; 21 MB AAB at `apps/android/app/build/outputs/bundle/release/app-release.aab`; `jarsigner` confirms it is **unsigned** without the owner's upload key |
| Android emulator/device, camera matrix | Emulator UI preview passes for 14 main screens; physical devices and the camera matrix are not run |
| iOS compile, package and simulator launch | **Pass in hosted CI** — run 50152117249 (#47) |
| iOS XCTest and feature runtime flows | Maestro UI flows pass on an iPhone Simulator (11/11 flows, 14 screens, #47); XCTest targets are **not run** |
| Cross-platform account consistency | Not exercised on two clients against a real backend; both previews use synthetic data |
| Push delivery | Not exercised — no APNs/FCM credentials |
| Store purchases and entitlement sync | Not exercised — no store credentials/products |
| Accessibility and physical-device performance | Not executed |

---

## 9. Unverified areas

- Runtime acceptance beyond the 14 Maestro screens, physical-device behaviour and cross-platform consistency against a real backend.
- APNs/FCM registration, delivery, rotation, invalidation and provider failure handling.
- Apple/Google purchase and subscription lifecycle; Stripe payments, refunds and disputes.
- Account deletion observed end-to-end on a device.
- Lifecycle, permission revocation, camera interruption, low-memory and low-storage behaviour.
- Feed pagination, geospatial performance at volume, database/Redis recovery and restore drills.
- Production-scale load, multi-replica scheduler behaviour and security penetration testing.

---

## 10. Release blockers

1. **iOS is compiled only for the simulator.** The app cannot be submitted until it is archived with signing and passes XCTest and device flows on macOS/Xcode.
2. **Android runtime verification is incomplete.** The debug APK and unsigned release AAB build successfully, and the debug TEST MODE build passes 4 Maestro flows on an emulator, but it is not signed for Play and has not run on a physical device.
3. **Push is unverified.** APNs/FCM credentials and real-device delivery are absent.
4. **Real payments are unverified.** Store and Stripe sandbox flows are not configured.
5. **No physical-device pass exists** for either native application; the hosted simulator/emulator previews cover 14 main screens only.
6. **No production-scale load, restore or penetration evidence exists.**
7. **Legal, policy, support contact and account-deletion resources are not finalised** for store submission.

These are evidence blockers, not claims that the code is broken, and they prevent Phase 17 acceptance.

---

## 11. Recommended next validation steps

1. Sign the release AAB with the owner's upload key; install the debug/test build on representative API levels and physical devices and record lifecycle, permission, camera and notification behaviour. The hosted Pixel 6 / API 36 TEST MODE preview already covers 14 main screens.
2. Run the iOS XCTest targets on macOS/Xcode and archive with a signing team; then run the same acceptance scenarios on physical devices. The hosted iPhone Simulator preview already covers 14 main screens and 11 Maestro flows.
3. Configure APNs and FCM in a staging environment; verify registration, delivery, deep links, previews, token rotation and provider failure handling.
4. Exercise Apple/Google sandbox purchases, subscription renewal/cancellation and Stripe test webhooks, refunds and disputes.
5. Run the load generator with distinct users against staging at 10, 50, 100 and higher concurrency; measure writes, media, geospatial queries and websocket connections; record the actual limit.
6. Execute database failover, Redis outage, worker failure, duplicate webhook, partial upload and offline recovery drills.
7. Commission an independent security review against OWASP API guidance and MASVS, and re-run these
automated checks for every release candidate while retaining the raw logs.

Until those steps have evidence, SWOLO is **locally verified in parts**, not production-ready or releasable.

---

## 12. Remote mobile UI preview addendum — 2026-12-17

This addendum records the zero-cost GitHub Actions preview added after Phase 17. It does not change the release verdict above.

| Check | Evidence |
|---|---|
| iOS build, launch and Maestro flows | iOS #47 (run 50152117249, commit `6a4f3f1`): COMPLETED SUCCESS (31m 54s); 11/11 Maestro flows (9m 19s), 14/14 screenshots; all 14 visually inspected. |
| Android build and emulator Maestro flows | Android #14 (run 50071031151, commit `9d3097a`): 4/4 flows, 14/14 screenshots. Android #16 (run 50093067487, commit `575e7e4`): 4/4 flows, 14/14 screenshots; all 14 visually inspected. |
| Combined gallery | `mobile-preview` #20 (run 50158261132): COMPLETED SUCCESS; both platforms passed with 14/14 screenshots each (generated 2026-12-17T21:09:47Z). Release zip: <https://github.com/FredTheFork/swolofitness/releases/download/mobile-preview-latest/mobile-preview.zip>. Pages URL <https://fredthefork.github.io/swolofitness/> returns 404 until **Settings → Pages → Build and deployment → Source: GitHub Actions** is set. |
| Agent skills | `.agents/skills/swolo-mobile-qa/SKILL.md` and `.claude/skills/swolo-mobile-qa/SKILL.md` (identical) |

Note (2026-12-17): the gallery builder now carries `run_number` from the GitHub metadata into `preview-data.json`, and `docs/preview/combined/app.js` and `scripts/mobile-fixture/preview_summary.py` show it (falling back to `run_id`). The zip published by `mobile-preview` #20 was built before this display fix, so it still shows the long numeric run id; the next `mobile-preview` run will show `#47` and `#16`. A local build from the #20 screenshots and metadata confirmed `run_number` 47/16 in the manifest and HTML.

**What this proves**: the real native apps compile, install, launch and pass scripted Maestro flows on a hosted iPhone Simulator (Debug build with a test-only fixture API) and a hosted Pixel 6 / API 36 emulator (debug-only TEST MODE), and 14 main screens per platform are captured in one gallery with build commit, date/time and status.

**What this does not prove**: physical-device behaviour, iOS XCTest targets, a signed archive/TestFlight build, real-backend native flows, camera/photo pickers, push, purchases, realtime messaging, real third-party sign-in, tablet/landscape layouts, other device sizes or OS versions, or screens outside the 14 flows. A screenshot is one frame and does not prove every button or error path.
