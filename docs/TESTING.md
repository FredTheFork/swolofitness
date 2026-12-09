# SWOLO — Testing

| | |
|---|---|
| Status | Phases 3–15 backend, schema and Android checks executed; the iOS simulator app builds and launches in hosted CI, but iOS tests and device flows remain unrun. Full evidence: [`QA_REPORT.md`](QA_REPORT.md) |
| Last reviewed | 2026-12-09 |
| Authority | What "verified" means, test layers, gates, evidence, performance methodology |
| Companions | [`API_SPECIFICATION.md`](API_SPECIFICATION.md), [`SECURITY.md`](SECURITY.md), [`DEPLOYMENT.md`](DEPLOYMENT.md) |

---

## 1. Principle

A feature is verified when a check exists that **fails if the behaviour regresses**, and that check has been run against the real system. Compiling is not verification. A screenshot is not verification. A test that cannot fail is not a test.

Corollaries:

- Never weaken an assertion, skip a test, or add a suppression to make a gate green.
- Never report a passing gate that was not run in this change.
- If a behaviour has no automated check and cannot reasonably have one (physical device camera concurrency, for example), it is verified manually **and recorded** with device, OS version and observation.

---

## 2. Test layers

| Layer | Scope | Tooling | Runs |
|---|---|---|---|
| **Unit** | Pure domain logic, validators, scoring, permission evaluators, time/Availability maths | Jest (backend), XCTest/Swift Testing (iOS), JUnit 5 (Android) | Every commit |
| **Database integration** | Repositories, constraints, migrations, transactions, exclusion constraints | Real PostgreSQL + PostGIS + Redis via Docker Compose/Testcontainers | Every commit |
| **Adapter contract** | Storage, queue, email, payment, push, places, moderation, cache and DB semantics | Shared suite per port (ADR-066) | Every commit (local adapters); 18B/18C (production adapters) |
| **Contract** | Spec validity, lint, breaking-change diff, generated client build, response schema validation, WebSocket envelope validation | `openapi-spec-validator`, Spectral/Redocly, openapi-diff, generated SDK builds, `jsonschema` | Every commit |
| **API integration** | Endpoint behaviour against a real database and real guards | Supertest against a booted Nest app | Every commit |
| **Permission matrix** | Generated actor × resource × action × relationship cases | Table-driven suites per module | Every commit |
| **Cross-platform consistency** | Same account, two clients, one truth | API-level scenario suite + targeted UI tests on both platforms | Phase gate + nightly |
| **Mobile unit** | View models, repositories, mappers, offline queue | XCTest, JUnit + Turbine | Every commit |
| **Mobile UI** | Critical flows only | XCUITest, Compose UI test | Phase gate + nightly |
| **Failure & recovery** | Network loss, timeouts, 5xx, duplicate delivery, interrupted uploads, expired tokens | Fault-injecting middleware + device network conditioning | Phase gate |
| **Security** | Authz bypass, IDOR, upload abuse, webhook forgery, rate limits | Dedicated suites + checklists | Phase gate + Phase 17 audit |
| **Performance** | Latency, query plans, list scroll, cold start | k6, EXPLAIN captures, Instruments/Perfetto | Phase gate |
| **Load** | Concurrency and capacity evidence | k6 distributed | Phase 17 |
| **Accessibility** | Screen reader labels, dynamic type, contrast, touch targets | Platform tooling + manual audit | Phase 16 |
| **Localisation** | Locale dates/times, time zones, DST, currency | Time-frozen tests + device locale runs | Phase 16 |

---

### 2.1 Executable checks at Phase 2

The repository now carries the checks that existed only as a one-off Python script at Phase 1.5. From the repository root:

```bash
corepack pnpm check:contracts    # OpenAPI 3.1 + WebSocket schemas
corepack pnpm check:architecture # provider/filesystem/env boundaries, feature edges, required files
corepack pnpm check:docs         # every relative Markdown link resolves
corepack pnpm check             # typecheck, tests, lint, all three checks, three builds
```

The contract check validates **163 paths / 207 operations / 103 schemas** and the WebSocket fixtures. The architecture check also asserts the presence of the native projects, backend processes, local stack, scripts and CI workflows, so a deleted scaffold fails a gate instead of disappearing silently. The docs checker verifies every relative Markdown link.

These commands (including **29 backend unit/process tests** and real-process API/worker smoke checks) run locally and are wired into `.github/workflows/backend.yml`, which now passes on GitHub (KI-20 tracks the remaining environment gaps). The database integration suite has been executed against a live PostgreSQL/PostGIS and Redis instance (**68/68 pass**): 16 auth/account/profile/privacy lifecycle tests, 7 schema/constraint tests, 3 readiness/process tests, 14 Phase 5/6 venue/discovery/matching tests, 8 Phase 7/8 community/event tests, 5 Phase 9/10/11 messaging/feed/check-in/Moment tests, 10 Phase 12/13 trainer/payment tests and 4 Phase 14/15 notifications/search/safety tests, including mixed-type search, block filtering, duplicate suppression, enforcement and appeals. Android `:app:assembleDebug` and `:app:bundleRelease` pass on JDK 17 / SDK 36; the release AAB is unsigned. The free GitHub-hosted `macos-26-intel` job now builds, packages and launches the iOS simulator app, and uploads the `.app`, screenshot and Xcode log (run 48305517948). iOS XCTest targets and device flows are still unrun. Local load and failure evidence is in [`QA_REPORT.md`](QA_REPORT.md).

### 2.2 Phase 3/4 additions

| Check | Command | Result |
|---|---|---|
| Fresh-database migrations | create empty DB; `pnpm --filter @swolo/platform db:migrate` | **Pass** — 23 files; 146 application tables; PostGIS 3.7; 277 foreign keys; 8 GiST indexes |
| Backend typecheck | `pnpm typecheck` | **Pass** — platform, API, realtime, workers |
| Backend lint | `pnpm lint` | **Pass** |
| Unit/process tests | `pnpm test` | **Pass** — 29 tests (integration suites skipped) |
| Auth/account/community/event integration | `RUN_INTEGRATION=1 pnpm --filter @swolo/api test:integration` | **Pass** — 68/68 across auth/schema/readiness/phase56/phase78/phase91011/phase1213/phase1415 |
| Contract | `pnpm check:contracts` | **Pass** — 163 paths / 207 operations / 103 schemas |
| Architecture | `pnpm check:architecture` | **Pass** — 116 backend, 99 Swift, 75 Kotlin files; provider SDK confined to adapters |
| Documentation links | `pnpm check:docs` | **Pass** — 597 links / 59 files after the QA/release documents were added |
| Android session layer | `:feature:auth:testDebugUnitTest` | **Pass** — 6 tests; encrypted store not instrumented |
| Android app | `:app:assembleDebug` + `:app:lintDebug` | **Pass** — screens compile; not launched |
| iOS simulator build/launch | hosted `xcodebuild` / `simctl` | **Pass in CI** — run 48305517948; XCTest not run |

The auth integration suite covers registration, duplicate rejection, 18+ rejection, email verification, login, refresh rotation/reuse revocation, logout, password recovery/reset, session listing/revocation, deactivation/recovery, profile/username/activity/preferences/privacy edits, export ownership, notification preferences, external deletion and permanent deletion with tombstone checks.

No Compose UI test, iOS build, Android instrumentation/device launch, tunnel or fake-payment check has been executed. The Phase 4 screens exist and Android compiles; their runtime behaviour is not yet observed. The API and worker process smokes above boot real processes; the separate 2026-12-07 native run exercised migrations, the live integration suite, health, the worker heartbeat and realtime (see [`phases/PHASE_02_REPOSITORY_AND_LOCAL_ENV.md`](phases/PHASE_02_REPOSITORY_AND_LOCAL_ENV.md) §3.1). Phase 2's record lists each unrun command, and none may be reported as passed.

## 3. Test database policy

- **Real PostgreSQL with PostGIS**, never SQLite, never an in-memory fake. The product depends on geography types, exclusion constraints, partial indexes and `citext`; a fake database tests nothing that matters.
- Each suite gets a migrated schema; tests run in transactions that roll back, or against a template database cloned per worker.
- Migrations are tested in both directions of the deployment story: empty → latest, and previous release → latest.
- Seeds are deterministic, named factories (`buildEvent({capacity: 3})`), and never shared mutable state between tests.
- **No production data, ever** — including anonymised samples. Synthetic only.

---

## 4. The permission matrix suite

The highest-value suite in the product. For each resource type, generate cases across:

- **Actor**: anonymous, unauthenticated-but-has-token-of-deleted-user, member, connection, follower, stranger, blocked, blocker, muted, community member, each community role, organiser, professional owner, staff, suspended account, banned account.
- **Action**: read, list, create, update, delete, join, leave, invite, moderate.
- **Resource state**: public, followers-only, private, archived, cancelled, deleted, draft, capacity-full, waitlisted.

Assertions are three-valued: **allowed**, **denied (403)**, **concealed (404)**. Concealment is asserted explicitly, because it is a security property, not an accident.

Any endpoint added without matrix coverage fails review.

---

## 5. Cross-platform consistency

A scripted scenario suite, executed against both clients where practical and against the API always:

| Scenario | Assertion |
|---|---|
| Create account on iOS, log in on Android | Same identity, same profile, same settings |
| Create event on Android | Visible on iOS within one refresh, identical fields |
| RSVP on iOS, capacity 1 | Android shows full and offers waitlist |
| Send message on Android | Delivered to iOS in < 1 s; unread counts match on both after read |
| Upload media on iOS | Android renders the same variants |
| Block on Android | iOS immediately reflects concealment and messaging block |
| Delete account on iOS | Android session invalidated on next request; content removed per the deletion matrix |
| Change privacy setting on one | Other platform's next read obeys it |

Where UI automation is impractical, the API assertion is automated and the UI observation is recorded manually with device and date.

---

## 6. Time, time zone and DST

Time bugs are the most common silent defect in scheduling products. Therefore:

- All time-dependent tests freeze the clock and run the same case in at least three zones: `Europe/London`, `America/New_York`, `Australia/Sydney` (southern-hemisphere DST).
- Recurring events are asserted across a DST boundary in both directions: a 18:00 local series stays at 18:00 local.
- Availability overlap is asserted in absolute time, so a user in Tokyo and a user in London see the same overlap.
- Quiet hours, check-in expiry and waitlist offer expiry are all tested at boundaries, not just mid-window.

---

## 7. Gates

### Per commit (CI, blocking)

- Backend: typecheck, lint, unit, database integration, API integration, permission matrix and adapter contract suites for touched modules.
- Contract: spec and JSON Schema validity today; lint, breaking-change diff, client generation and response-schema validation arrive with the generated-client work in Phase 3.
- iOS: simulator build and launch on the free GitHub-hosted `macos-26-intel` runner; unit/UI tests and SwiftLint still require a local Mac or a later CI step. If a check cannot run, record it as not run.
- Android: `assembleDebug`, `assembleClosedTest`, `assembleRelease`, unit tests and lint. Detekt/ktlint are added with the feature modules.
- Secret scan, dependency audit.
- Documentation check: relative links, architecture-required files and contract counts. Entity ownership and ADR-index checks are added when Phase 3 creates the entities.

### Per phase (blocking acceptance)

- The phase's own acceptance criteria from `PRODUCT_SPECIFICATION.md`, each with named evidence.
- Cross-platform consistency scenarios for the affected domains.
- Failure and recovery scenarios for the new surfaces.
- Performance check on new queries (EXPLAIN + p95 against the seeded dataset).
- Accessibility check for new screens (labels, dynamic type).
- Security checklist for new endpoints (authorization, validation, rate limit, upload).
- Documentation updated in the same change, and the consistency checks (links, counts, entity ownership, ADR index) still pass.

### Before release (Phase 17–18)

- **18A:** full local E2E on simulator/emulator and physical devices where available; adapter parity; signed APK; production-config refusal tests.
- **18B:** store distribution, Stripe/store sandbox, APNs/FCM; policy checklist complete.
- **18C:** load test against stated targets with published results, penetration test with no open critical/high findings, restore drill from backup, production parity.

---

## 8. Device and environment matrix

| Platform | Minimum coverage |
|---|---|
| iOS | Two current major versions; one recent iPhone, one older/smaller device; a device **without** multi-camera support; permission-denied and low-storage states |
| Android | `minSdk` and current API levels; one low-RAM device; a device **without** concurrent-camera support; OEM variations for camera and location behaviour; battery-saver and background-restriction states |
| Network | Wi-Fi, 4G, throttled 3G profile, high latency, packet loss, captive portal, airplane-mode transitions |
| Locale | `en-GB`, `en-US`, plus one non-Latin locale for layout resilience |
| Account states | New, complete, restricted, suspended, deleting, deleted |

Emulators are acceptable for development. A physical device is required for camera/push/permission checks where available; if unavailable, the gap is recorded as **requires physical-device verification** (RELEASE_GATES §1) rather than hidden. 18A records the exact matrix coverage.

---

## 9. Performance methodology

- **Targets** (from `PRODUCT_SPECIFICATION.md` §23): p95 read < 300 ms, p95 write < 500 ms excluding providers, feed pages bounded, cold start targets.
- Measure against a **seeded dataset** sized realistically (see below), not an empty database.
- Record the query plan for every list endpoint; an endpoint without an `EXPLAIN` capture is not signed off.
- Report the hardware, dataset size, concurrency and percentile — a number without context is not evidence.

Seeded baseline for performance work:

| Entity | Rows |
|---|---|
| Users | 50,000 |
| Profiles with availability | 20,000 |
| Venues | 20,000 across 5 countries |
| Events (past + future) | 200,000 |
| Posts | 500,000 |
| Messages | 5,000,000 across 100,000 conversations |
| Club memberships | 500,000 |
| Search documents | 750,000 |

---

## 10. Load and failure testing

Load scenarios (Phase 17): feed read burst; event join race (the overbooking test); message send burst with realtime fan-out; geo search under load; media upload storm; notification fan-out to a large club; webhook replay burst.

Capacity claims are only made from measured results, with the configuration and limits stated. **Never claim a concurrency figure without evidence.** Local load results describe the development machine, not production capacity; production-scale claims require 18C.

Failure injection: database primary unavailable; replica lag; Redis down; queue backlog; provider 5xx and timeouts; duplicate and out-of-order webhooks; partial upload; token expiry mid-flow; app killed during a write; clock skew; disk full on worker.

Expected behaviour is defined per feature: graceful degradation, user-visible state, retry, and **no data loss**.

---

## 11. Test data and privacy

- Synthetic only. Generated names, generated images, generated coordinates (fictional venues in real cities).
- No real member data leaves production for any environment.
- Fixtures for media are small, licence-clean files kept in `testing/fixtures`.
- Test accounts are clearly marked and excluded from any real-user discovery in shared environments.
- **Environment B (closed-test) carries synthetic/test data only.** No real member data, real payment details or production secrets cross the tunnel; Cloudflare is a transient processor for that traffic (ADR-065).

---

## 12. Flakiness policy

A flaky test is a defect. Quarantine it with a `KI-` issue reference within one working day, fix or replace it within the current phase, and never delete it to make a build green. Repeated quarantines of the same test are escalated to the phase owner.

---

## 13. Evidence pack per phase

Each phase closes with a folder linked from [`PHASE_PROGRESS.md`](PHASE_PROGRESS.md) containing:

1. Commands run and their results (build, lint, test, with counts).
2. Acceptance-criterion-by-criterion evidence, using the seven statuses in `RELEASE_GATES.md` §1.
3. Cross-platform scenario results.
4. Failure/recovery results.
5. Query plans and latency measurements for new queries, with hardware context.
6. Manual device observations (device, OS, date, observation).
7. Adapter contract results (local and, when available, sandbox).
8. Known gaps, with issue IDs and an honest statement of what was not tested.

---

## 14. Coverage

Coverage is a smell detector, not a target. Expectations:

- Domain services and permission evaluators: high branch coverage, because a miss is a security or correctness incident.
- Generated code, DTO mappers and platform glue: excluded from coverage measurement rather than covered for its own sake.
- Any bug fixed in production ships with a regression test that fails without the fix.
