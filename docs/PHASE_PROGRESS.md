# SWOLO — Phase Progress

| | |
|---|---|
| Status | **Authoritative** phase state |
| Last updated | 2026-12-12 (redesign pass, §22) |
| Companions | [`ROADMAP.md`](ROADMAP.md), [`DEV_LOG.md`](DEV_LOG.md), [`KNOWN_ISSUES.md`](KNOWN_ISSUES.md) |

If this file disagrees with any other file, **this file is right about status** and the other file is a defect to fix.

> **2026-12-10 production-readiness pass**: the scoreboard below was last re-baselined on 2026-12-09. A later pass added S3/SQS/SES/secrets adapters, Apple and Google store verification, booking expiry, staff TOTP MFA, a moderation console, licensed media screening, an outbox relay, saved/invites/typing/paid events/password-free deletion/legal/receipts, contract parity at 361/361 routes, Docker/Terraform/CI/backup scripts, and the Android and iOS changes listed in [`PRELAUNCH_AUDIT.md`](PRELAUNCH_AUDIT.md) §17. None of the new paths has run on a device, against a real database or against a live provider, so no phase status below is upgraded to Accepted by this pass.

---

## 1. Scoreboard

| Phase | Name | Status | Gate met | Evidence |
|---|---|---|---|---|
| 0 | Project audit, requirements and foundation | **Accepted** (2026-12-06) | Documentation set produced; no code exists by design | §2 below |
| 1 | System architecture and technical design | **Accepted** (2026-12-06) | All eight acceptance criteria met; contracts validate; consistency checks pass | §3 below |
| 1.5 | Zero-upfront-cost development amendment | **Accepted** (2026-12-06) | Architecture preserved; local stack/provider ports/release gates documented; checks pass | §4 below |
| 2 | Repository and zero-cost local environment | **Implemented — verification incomplete** | Backend, Android, migrations, integration suite, live processes, the CI workflows, the Compose stack in hosted CI and the iOS simulator build/launch verified; a real Codespace session, iOS tests, Android device run and the tunnel not verified | §5 below |
| 3 | Backend foundation, database, core services | **Implemented — backend locally verified; not accepted** | Migrations from empty DB, 145 tables, PostGIS, guards/validation/rate limits, 53 integration tests | §6 below |
| 4 | Authentication, accounts, profiles, privacy | **Implemented — backend verified; iOS simulator build/launch verified in CI; device unrun and no device-run pass** | Real auth/account/profile/deletion flows pass integration; Android app builds and its session tests pass; both native UIs implemented; iOS simulator build/launch verified in CI; device unrun | §7 below |
| 5 | Venues, location, discovery map | **Implemented — backend verified; Android compiled; iOS simulator build/launch verified in CI; device unrun** | 14 venue types, PostGIS search/radius, claims/merge/admin verification, places port, MapKit/MapLibre maps, native search/detail/favourite/claim/report/announcement; 48 integration tests | §8 below |
| 6 | Social graph, people discovery, matching | **Implemented — backend verified; Android compiled; iOS simulator build/launch verified in CI; device unrun** | Follow/connection/block/mute, preferences, DST-aware availability, routine learning, explainable matching, partner/group invitations, discoverability controls; 59 unit/process and 53 integration tests | §9 below |
| 7 | Clubs, crews, community management | **Implemented — backend verified; Android compiled; iOS simulator build/launch verified in CI; device unrun** | Club lifecycle/privacy/roles/channels/posts/crews/milestones/newcomers pass integration; no native device run | §10 below |
| 8 | Activities, open invites, events, attendance | **Implemented — backend verified; Android compiled; iOS simulator build/launch verified in CI; device unrun** | Discovery, recurrence, capacity/waitlist, separate RSVP/attendance, recap/albums/feedback/safety pass integration; no native device run | §11 below |
| 9 | Messaging and realtime | **Implemented — backend verified; Android compiled; iOS simulator build/launch verified in CI; device unrun** | DM/group/club/crew/event/trainer/organiser conversations, requests, roles, attachments, replies/reactions/edit/delete, read and unread state, mute/archive/block/report, authenticated WebSocket fan-out with acks/reconnect/cursor recovery, push queue | §12 below |
| 10 | Media processing and social feed | **Implemented — backend verified; Android compiled; iOS simulator build/launch verified in CI; device unrun** | Chronological home/following/topic feeds, image/video/multi-media posts, tags/mentions, interactions/shares/hides, moderation, processed variants, video posters | §12 below |
| 11 | Check-ins, routine discovery, Moments | **Implemented — backend verified; Android compiled; iOS simulator build/launch verified in CI; device unrun** | Proximity/self-reported check-ins, expiry/cancel/history, active status, routine controls, Moments with dual/sequential/single camera fallback and club audiences | §12 below |
| 12 | Trainers and professional community | **Implemented — backend verified; Android compiled; iOS simulator build/launch verified in CI; device unrun** | Applications, staff verification, profiles, services, availability/slots, bookings, classes/waitlists, reviews and moderation pass integration | §13 below |
| 13 | Payments, subscriptions, monetisation | **Implemented — backend verified; Android compiled; iOS simulator build/launch verified in CI; device unrun** | Server-authoritative orders, rails, webhooks/signatures, retries/idempotency, refunds, subscriptions/entitlements, payouts and ledger pass integration; external providers not configured | §13 below |
| 14 | Notifications, search, personalisation | **Implemented — backend verified; clients compiled; iOS simulator launch verified; device unrun** | APNs/FCM adapters, preferences/quiet hours, delivery logs, deep links, PostgreSQL FTS/PostGIS search, personal discovery; no provider credentials or device delivery yet | §14 below |
| 15 | Trust, safety, moderation, administration | **Implemented — backend verified; admin API tested; clients unrun** | Reporting, blocking, screening, cases/decisions/enforcement/appeals, audited staff API, privacy requests, trusted contacts and safety share; a server-rendered staff console now exists on the staff listener (added 2026-12-10, unit-tested but never rendered here) | §15 below |
| 16 | Internationalisation, accessibility, platform completeness | **Implemented in source — iOS simulator build/launch verified in CI; device unrun; no device accessibility pass** | Locale formatting, IANA timezones/DST, RTL-ready native components, dynamic type, labels, lifecycle and permission handling; device verification outstanding | §16 below |
| 17 | QA, security, performance, load | **Evidence produced — scope-limited** | 68/68 integration, 29 unit, lint/typecheck/contracts/architecture/docs pass; local load to 100 concurrent; iOS simulator build/launch pass, but no iOS XCTest, devices, penetration test or production-scale load | §17 below |
| 18A | Free pre-release validation | **Prepared — blocked externally** | Release checklists, privacy manifest, store-policy audit, reviewer plan and support site exist; iOS archive, signed AAB and live support/privacy URLs require external accounts/values | §18 below |
| 18B | Paid distribution activation (deferred) | Not started — requires explicit spend approval | — | — |
| 18C | Production infrastructure activation (deferred) | Not started — requires explicit spend approval | — | — |
| 19 | Operations, scaling, continuous improvement | **Runbook and runtime flags implemented — production monitoring not active** | Feature flags now enforced for search, discovery and push with Redis invalidation; monitoring/backup/rollback checklists written; no production environment | §19 below |

**Nothing in this project is production-ready or approved by a store.** Phases 3–15 implement the backend, native feature surface and operational controls, and the local automated evidence is green (68/68 integration, 29 unit, lint, typecheck, contracts, architecture, docs). Android now builds both a debug APK and a 21 MB **unsigned** release AAB. The iOS app is written, linked, and now builds and launches as a simulator app in hosted CI; its XCTest targets and device flows remain unrun. No physical device, push provider, payment provider, production infrastructure or store account has been exercised. Phase 2 is not formally accepted because the remaining Codespaces, iOS-test and device checks in §5.3 are unrun; the owner explicitly asked later phases to proceed, and that exception is recorded rather than hidden. Phase 18A is prepared but blocked externally; 18B/18C remain deferred and require explicit spend approval.

Every phase report must use the seven statuses in [`RELEASE_GATES.md`](RELEASE_GATES.md) §1: locally verified, implemented but not fully tested, requires physical device, requires external credentials, requires paid infrastructure, deferred until approval, or blocked. "Complete" without the matching evidence status is not allowed.

---

## 2. Phase 0 — acceptance record

### 2.1 Objective

Establish what exists, what is required, and how the project is structured before substantial development — as defined in the owner's Phase 0 brief (`phases/PHASE_00_AUDIT_AND_FOUNDATION.md`).

### 2.2 Repository audit result

| Question from the brief | Finding |
|---|---|
| Existing iOS project? | **No.** No `.xcodeproj`, no Swift files |
| Existing Android project? | **No.** No Gradle configuration, no Kotlin sources |
| Existing backend? | **No.** No `package.json`, no service code |
| Existing database or migrations? | **No.** No schema, no migration tooling |
| Existing authentication? | **No** |
| Existing third-party integrations? | **No** |
| Existing code conflicting with the required architecture? | **No** — the repository is empty apart from two placeholder commits |
| What can be reused? | **The repository itself**, its remote, and the owner's master specification |
| What must be created from scratch? | Everything: iOS app, Android app, backend, database, infrastructure, CI/CD, documentation set |

### 2.3 Documents produced

**The counts in this table are the Phase 0 snapshot, not a live inventory.** They record what existed when Phase 0 was accepted (30 ADRs, 34 risks, 28 assumptions, 18 questions, 9 open issues). Current counts are maintained in each document and summarised in §3–§4: 67 ADRs, 44 risks, 47 assumptions, 22 questions and 14 open issues.

| Deliverable | File | Requirement |
|---|---|---|
| Process authority | `AGENTS.md` | How every future session works |
| Repository front door | `README.md` | Orientation |
| Documentation index | `docs/README.md` | Map and reading paths |
| Product requirements | `docs/PRODUCT_SPECIFICATION.md` | 253 identified requirements across 20 domains, 8 exclusions |
| Architecture | `docs/SYSTEM_ARCHITECTURE.md` | Processes, modules, clients, realtime, media, search |
| Data model | `docs/DATABASE_SCHEMA.md` | Entities, constraints, indexes, retention |
| API contract conventions | `docs/API_SPECIFICATION.md` | Envelopes, auth, errors, WS protocol, limits |
| Security | `docs/SECURITY.md` | Threat model, controls, gates |
| Privacy | `docs/PRIVACY.md` | Data inventory, location policy, deletion matrix |
| Store compliance | `docs/STORE_COMPLIANCE.md` | Apple/Google obligations, billing rail matrix |
| Testing | `docs/TESTING.md` | Layers, gates, evidence, performance method |
| Deployment | `docs/DEPLOYMENT.md` | Environments, CI/CD, migrations, DR |
| Decisions | `docs/DECISIONS.md` | 30 ADRs |
| Dependency map | `docs/FEATURE_DEPENDENCY_MAP.md` | Graph, prerequisites, 10 resolved cycles |
| Risk register | `docs/RISK_REGISTER.md` | 34 risks with owners and triggers |
| Roadmap | `docs/ROADMAP.md` | Phases, milestones, sequencing strategy |
| Assumptions | `docs/ASSUMPTIONS.md` | 28 assumptions |
| Open questions | `docs/OPEN_QUESTIONS.md` | 18 owner decisions with defaults |
| Known issues | `docs/KNOWN_ISSUES.md` | 9 open, 8 accepted limitations |
| Conventions | `docs/CONVENTIONS.md` | Code, commits, reviews |
| Glossary | `docs/GLOSSARY.md` | One name per concept |
| External services | `docs/EXTERNAL_SERVICES.md` | 18 dependencies, env var names |
| Phase records | `docs/phases/` | Brief + execution record per phase |
| Journal | `docs/DEV_LOG.md` | Development narrative |

### 2.4 Acceptance criteria from the brief

| Criterion | Status |
|---|---|
| Complete repository audit | Met — §2.2 |
| Complete requirements specification | Met — `PRODUCT_SPECIFICATION.md` |
| Dependency map | Met — `FEATURE_DEPENDENCY_MAP.md` |
| Risk register | Met — `RISK_REGISTER.md` |
| Implementation roadmap | Met — `ROADMAP.md` |
| Documented assumptions | Met — `ASSUMPTIONS.md` |
| No unresolved architectural contradictions | Met — `ROADMAP.md` §8 names each tension and its resolution |
| No advanced features implemented | Met — no code written |
| 18+ launch documented | Met — A-01, `PRIVACY.md` §6 |

### 2.5 Self-audit before submission

The baseline was audited against the brief before being presented, and the audit found real defects — a capacity algorithm that would have failed its own concurrency test, seven dead cross-references in `AGENTS.md`, missing storage for two requirements, a contradictory sequencing statement between the dependency map and the roadmap, and four stale counts. All were repaired and re-verified in the same pass. The findings and repairs are recorded in the `DEV_LOG.md` entry for this date; nothing found was left open.

### 2.6 Owner actions requested to close Phase 0 (all completed 2026-12-06)

1. Read `README.md`, `docs/PRODUCT_SPECIFICATION.md` and `docs/ROADMAP.md` §3–§6.
2. Answer Q-01 (marketplace in v1), Q-13 (identity provider) and Q-03/Q-09 (name and domains) if possible.
3. Approve this documentation baseline, then supply the Phase 1 brief.

**Closed 2026-12-06**: the owner approved the baseline by issuing the Phase 1 brief and answering Q-01, Q-13, Q-03/Q-09 and Q-04. Those answers are recorded in §3.1 and in `OPEN_QUESTIONS.md` §3.

---

## 3. Phase 1 — acceptance record

### 3.1 Objective and owner answers

Define the complete technical architecture — mobile, backend, infrastructure, data, API and decisions — documented well enough that Phase 2 can begin without further design (`phases/PHASE_01_ARCHITECTURE.md`).

| Question | Owner answer | Recorded as |
|---|---|---|
| Q-01 marketplace in v1? | Build **full payment functionality now**; Stripe account/integration activation later | A-10, A-32; ADR-012, ADR-053 |
| Q-13 identity provider? | Owner delegated: "whatever you think is best" | ADR-007 Accepted: self-hosted Argon2id + native Apple/Google token exchange |
| Q-03 name | Keep **SWOLO** for now; likely to change | A-29; `com.swolo.app` provisional (A-33) |
| Q-09 domains | **No domains purchased** | A-30; all hosts use `.example` until registration |
| Q-04 moderation | **One moderator account** to start; credentials may be created for testing | ADR-051; A-31; seed procedure in `BACKEND_ARCHITECTURE.md` §14 |

### 3.2 Deliverables

| Deliverable | File | Acceptance criterion |
|---|---|---|
| Architecture overview and index | `SYSTEM_ARCHITECTURE.md`, `architecture/README.md` | Full architecture documentation |
| iOS architecture | `architecture/IOS_ARCHITECTURE.md` | iOS architecture |
| Android architecture | `architecture/ANDROID_ARCHITECTURE.md` | Android architecture |
| Backend module architecture | `architecture/BACKEND_ARCHITECTURE.md` | Backend module architecture |
| Database design | `DATABASE_SCHEMA.md` | Database design |
| API specification | `API_SPECIFICATION.md`, `contracts/openapi/swolo.v1.yaml`, `contracts/websocket/events.schema.json` | API specification |
| Infrastructure specification | `architecture/INFRASTRUCTURE.md` | Infrastructure specification |
| Decision records | `DECISIONS.md` ADR-001…056 at Phase 1 acceptance (67 current after Phase 1.5) | Architecture decision records |
| Phase record | `phases/PHASE_01_ARCHITECTURE.md` | Process requirement |

### 3.3 Mechanical verification

| Check | Method | Result |
|---|---|---|
| OpenAPI 3.1 document valid | `openapi-spec-validator` | **Valid** — 138 paths, 74 schemas |
| WebSocket schema valid | `jsonschema` Draft 2020-12 `check_schema` | **Valid** |
| Internal markdown links resolve | link checker over `README.md`, `AGENTS.md`, `docs/`, `contracts/` | **0 broken** |
| Entity register vs module ownership | table names extracted from both documents and compared | **127 / 127**, no orphan |
| ADR index vs bodies | numbers extracted and compared | **56 / 56 at Phase 1 acceptance** (67 / 67 after Phase 1.5) |
| Stated counts | module, context and table counts counted mechanically | **27 / 20 / 127** |
| Stale API, realtime and admin host URLs | sweep for host URLs containing `swolo.app` | **0** (`com.swolo.app` is a provisional bundle id, not a host) |
| Requirement IDs referenced by the architecture | checked against `PRODUCT_SPECIFICATION.md` | **All resolve** |
| Secrets in documentation | pattern sweep for private keys, tokens, passwords | **None** |

### 3.4 Acceptance criteria

| Criterion | Status | Evidence |
|---|---|---|
| Full architecture documentation | Met | §3.2; `SYSTEM_ARCHITECTURE.md` |
| iOS architecture | Met | `architecture/IOS_ARCHITECTURE.md` |
| Android architecture | Met | `architecture/ANDROID_ARCHITECTURE.md` |
| Backend module architecture | Met | `architecture/BACKEND_ARCHITECTURE.md` §2–§4, §10 |
| Database design | Met | `DATABASE_SCHEMA.md` §2–§3, §19–§20 |
| API specification | Met | `API_SPECIFICATION.md`; valid contracts |
| Infrastructure specification | Met | `architecture/INFRASTRUCTURE.md` |
| Architecture decision records | Met | `DECISIONS.md` ADR-001…056 at acceptance; 67 current after Phase 1.5 |
| Documented and internally consistent | Met | §3.3 |
| No extensive feature development | Met | At Phase 1 acceptance, no application code, DDL or migration existed; Phase 2 adds scaffolding only |

### 3.5 Owner decision

| Decision | Date | Scope accepted |
|---|---|---|
| **Accepted** | 2026-12-06 | Phase 1 architecture and contracts; amended by Phase 1.5 |

---

## 4. Phase 1.5 — zero-upfront-cost amendment

### 4.1 Objective

Amend the completed Phase 1 architecture so the entire product can be built, run and functionally verified at zero monetary cost, while preserving scope, native clients and the future AWS production architecture. The full record is [`phases/PHASE_01_5_COST_AMENDMENT.md`](phases/PHASE_01_5_COST_AMENDMENT.md).

### 4.2 Delivered

| Deliverable | File |
|---|---|
| Zero-cost strategy and environment classes | [`COST_ZERO_DEVELOPMENT_PLAN.md`](COST_ZERO_DEVELOPMENT_PLAN.md) |
| Local infrastructure design and tunnel runbook | [`LOCAL_DEV_INFRASTRUCTURE.md`](LOCAL_DEV_INFRASTRUCTURE.md) |
| Provider ports and adapters | [`PROVIDER_ADAPTERS.md`](PROVIDER_ADAPTERS.md) |
| Free validation / paid distribution / production gates | [`RELEASE_GATES.md`](RELEASE_GATES.md) |
| Phase record | [`phases/PHASE_01_5_COST_AMENDMENT.md`](phases/PHASE_01_5_COST_AMENDMENT.md) |
| New ADRs | `DECISIONS.md` ADR-057…067 |

### 4.3 Preserved invariants

| Invariant | Value | Result |
|---|---|---|
| Database tables | 127 | unchanged, same schema locally and in production |
| Backend modules / contexts | 27 / 20 | unchanged |
| API paths / operations / schemas | 138 / 168 / 74 | unchanged; OpenAPI valid |
| WebSocket contract | Draft 2020-12 | unchanged; valid |
| Requirements | 253 (185/62/6) | unchanged; OPS-01 and VEN-04 wording amended only |
| ADRs | 56 + 11 | **67** |

### 4.4 Mechanical verification

| Check | Result |
|---|---|
| Markdown links across `README.md`, `AGENTS.md`, `docs/`, `contracts/` | **0 broken** |
| OpenAPI 3.1 validity | **Valid — 138 paths, 74 schemas** |
| WebSocket schema validity | **Valid** |
| ADR index vs bodies | **67 / 67** |
| Entity ownership | **127 / 127** |
| Module / context counts | **27 / 20** |
| Requirements | **253 (185 / 62 / 6)** |
| Requirement citations resolve | **All resolve** |
| Obsolete paid-account assumptions | **None required for Phase 2** |
| Obsolete MapKit/Google Maps decision | **None current; ADR-055 superseded** |
| Secret values | **None** |
| Temporary files | **None in the working tree** |

### 4.5 Not verified

At Phase 1.5 close, no application code existed and no Docker stack, Xcode project, Gradle build, migration, API boot, device build, tunnel or fake-payment scenario had been run. Those were Phase 2 obligations; Phase 2 now implements the scaffolding and records the subset actually exercised in §5 and in [`phases/PHASE_02_REPOSITORY_AND_LOCAL_ENV.md`](phases/PHASE_02_REPOSITORY_AND_LOCAL_ENV.md). Runtime, iOS and CI checks still unrun there must not be claimed.

### 4.6 Owner decision

| Decision | Date | Scope accepted |
|---|---|---|
| **Accepted** | 2026-12-06 | Phase 1.5 amendment; the owner instructed work to continue into Phase 2 on the zero-cost basis |

---

## 5. Phase 2 — repository and zero-cost local environment

### 5.1 Status

**Implemented — verification incomplete; not accepted.** Full record:
[`phases/PHASE_02_REPOSITORY_AND_LOCAL_ENV.md`](phases/PHASE_02_REPOSITORY_AND_LOCAL_ENV.md).

A 2026-12-07 session ran the runtime path end to end on native services (PostgreSQL 18.7 with PostGIS, and Redis 7.4.2) because no Docker runtime exists in this workspace. That closed the migration, integration-suite, worker, realtime, readiness-recovery and Android-toolchain gaps. The hosted `backend.yml` local-stack job then ran `./scripts/dev-up`, `./scripts/dev-health` and the database integration suite on Ubuntu 24.04 with Docker (run 48338632440, 2026-12-09), so the Compose orchestration is verified in CI. The iOS simulator build, simulator launch and the GitHub Actions workflows now pass, including the `appetize.yml` build and publish job. That workflow builds the iOS Simulator zip and the Android debug APK together, publishes both to the `appetize-latest` release and can upload them to Appetize when a repository token and a public API origin are supplied. Its first hosted run (48336638586) passed and published both files; no Appetize session or automatic upload has been run, and the tunnel endpoint override is unverified. Run 48366195789 later stopped at the origin check on a shape mismatch, so the inputs are now normalized by `scripts/appetize-origins.sh` and covered by `pnpm check:appetize`; hosted run 48368469227 passed all four jobs after that change with the default local-only pair, and a run with a real origin pair is not yet observed. GitHub Codespaces support is implemented in `.devcontainer/` and `./scripts/dev-codespace`; the dev container builds and checks in hosted CI (run 48360210708), but the first real Codespace session is unrun. iOS XCTest, Android device runs and the tunnel remain unrun.

### 5.2 Delivered and verified

| Deliverable | Status | Evidence |
|---|---|---|
| pnpm monorepo, root tooling, lockfile | Completed and locally verified | `pnpm install --frozen-lockfile`; workspace resolves 4 backend packages |
| NestJS API + separate admin listener | Completed and locally verified | 14 API tests plus a real-process smoke check; live health and readiness 200 against PostgreSQL/PostGIS and Redis; admin routes 404 on the member listener; admin app has no member routes |
| Realtime WebSocket foundation | Completed and locally verified | 7 tests plus a live handshake: 401 without a token, 403 for a browser `Origin`, `hello`→`ready` with the 25 s heartbeat, typed `not_implemented` for product topics |
| Worker and BullMQ foundation | Completed and locally verified | 1 unit test; live `system.probe` consumed, unknown job rejected, heartbeat TTL 30 s, SIGTERM deletes the key and exits 0 |
| Strict configuration and production guards | Completed and locally verified | 22 platform tests including production driver/bind/TLS/MFA guards, no local env file in production, and Redis reconnect behaviour |
| PostgreSQL/PostGIS + Redis + Mailpit Compose stack | Completed and verified in hosted CI | Run 48338632440 started the pinned stack with `dev-up`, passed health checks and ran the integration suite; this workspace still has no container runtime |
| Migration runner + extensions | Completed and locally verified | `0001_extensions.sql` applied to an empty database; rerun reported `skip`; PostGIS, pg_trgm, btree_gist, citext and pgcrypto present |
| Licence-clean MapLibre fixture | Completed and locally verified | API unit and process smoke tests serve style; CC0 licence; production returns 404 |
| Developer scripts | Verified in hosted CI | `dev-up`, `dev-health`, `dev-seed`, migrations and `dev-down` ran in 48338632440; `pnpm check:devcontainer` covers the Codespaces helpers |
| Free CI workflows | Completed and executed | Security, Android, Backend and iOS workflows all pass on GitHub; the latest iOS run built, packaged, uploaded and launched the simulator app |
| Native Android project | Completed and locally verified | JDK 17 / SDK 36: debug, closedTest and unsigned release builds, 6 unit tests, lint 0 errors, boundary check |
| Native iOS project | Build and launch verified in hosted CI | `xcodebuild` compiles the app for the simulator, packages and launches it; XCTest targets are still unrun |
| Live process behaviour | Completed and locally verified | `/v1/config` rewrote the realtime host to `10.0.2.2`; readiness returned 503 with Redis stopped and 200 again after restart; zero pooled database connections remained after SIGTERM |
| Redis reconnect defect | Fixed and locally verified | `Cache` stopped reconnecting after the first disconnect, so a restarted Redis left the API permanently unready. Bounded retry added with tests for the configured strategy and the `wait`/`end` reconnect path; recovery verified live |
| Contract/docs/architecture checks | Completed and locally verified | 138/168/74; valid WS schema; boundary check; relative links; real-process smoke on source and built API |
| No secrets in the working tree | Completed and locally verified | `.env.local` generated at mode 600 and gitignored; no keys or certificates; Gitleaks configuration; secret scan passes in CI |

### 5.3 Not verified — Phase 2 gate blockers

1. A real **GitHub Codespaces** session: the container build, Docker-in-Docker, port forwarding and the WebSocket upgrade through the GitHub proxy. The configuration and origin helpers are checked; the stack scripts run in hosted CI.
2. iOS **unit/UI tests**. The simulator build and launch now pass in hosted CI on `macos-26-intel`; `xcodebuild test` does not run in the workflow.
3. Android `connectedDebugAndroidTest` and app launch on an emulator or device (no device attached).
4. Quick Tunnel exposure and shutdown.
5. The 16 KB native page-size check once native SDKs are added.

### 5.4 Phase 2 acceptance criteria

| Criterion | Status |
|---|---|
| Both native projects compile | **Met** — Android builds on JDK 17/SDK 36; iOS simulator build passes in hosted CI |
| Backend compiles | Met |
| CI executes successfully | **Met** — Security, Android, Backend and iOS workflows pass on GitHub |
| Development environment starts | **Met** — hosted run 48338632440 ran the Compose wrapper, migrations, seed, health and the integration suite; the same steps were verified natively on 2026-12-07 |
| Environment separation works | **Met** — guards and live member/admin listener separation verified natively and by `dev-health` in the hosted stack |
| No committed production credentials | Met | `.env.local` and generated builds are gitignored; no secret is committed |
| Initial automated tests pass | Met — 44 backend unit/process plus 3 live integration, 6 Android, 9 iOS Foundation |

### 5.5 Owner action

Phase 2 cannot be marked accepted until §5.3 is executed: the iOS XCTest targets
on macOS/Xcode, a real GitHub Codespaces session, Android
instrumentation/device launch and the tunnel matrix — or the owner explicitly
accepts the documented verification gap. No paid account is required for either
path.

---

## 6. Phase 3 — backend foundation, database and core services

### 6.1 Status

**Implemented — backend locally verified; not accepted.** Migrations are applied from an empty database, the API boots, the global guard chain and validation are active, and the database/auth/account integration suite passes against real PostgreSQL/PostGIS and Redis.

### 6.2 Acceptance criteria

| Criterion | Status | Evidence |
|---|---|---|
| Migrations work from an empty database | **Met** | Empty database created 2026-12-07; `0001`–`0018` applied in order; 145 application tables plus `schema_migrations` and `spatial_ref_sys` |
| Core entities and relationships exist | **Met** | 145 application tables, 271 foreign keys and the documented module ownership; identity, profiles, social, community, activity, venue, engagement, event, communication, professional and operational domains are created |
| PostGIS functioning | **Met** | PostGIS 3.7 installed; `geography(Point,4326)` and seven GiST indexes present; `postgis_version()` returns 3.7 |
| API starts reliably | **Met locally** | Nest bootstrap initialises; 48 integration tests boot the app; readiness checks PostgreSQL and Redis |
| Authentication middleware functional | **Met locally** | Global `AuthGuard`, public/optional/unverified decorators and ownership checks exercised by the auth suite |
| Backend tests pass | **Met locally** | 29 unit/process tests and 68 integration tests currently pass (44/26 at the Phase 3 checkpoint) |
| Invalid requests rejected | **Met locally** | Global whitelist validation, DTO checks, problem+json errors and rate limits; schema tests assert constraints |
| Constraints prevent inconsistent records | **Met locally** | Schema integration tests cover uniqueness, foreign keys, check/partial indexes and tombstones |

### 6.3 Not verified

Docker Compose is now verified by the hosted local-stack job (Phase 2 §5); iOS XCTest, Android instrumentation and a production-shaped restore/backup drill were not run. The iOS simulator build, launch and GitHub Actions now pass. No load, penetration or production deployment test exists. The API was not exercised through the native clients.

---

## 7. Phase 4 — authentication, accounts, profiles and privacy

### 7.1 Status

**Implemented on the backend and in both native apps; no device-run acceptance pass exists.** Backend flows are covered by the integration suite. Android compiles with real login, registration, a verification gate with resend/check actions, recovery, onboarding, profile/privacy and account-settings screens; its six session tests pass. The equivalent iOS SwiftUI screens compile and launch in hosted CI. Acceptance is limited to compiled native code and tested API behaviour, not observed two-platform use.

### 7.2 Acceptance criteria

| Criterion | Status | Evidence |
|---|---|---|
| Real user registration | **Met** | `POST /v1/auth/register` creates `app_user`, credential, consent and device rows; duplicate and under-18 rejection tested |
| Working verification | **Met** | Hashed, single-use email token; `POST /v1/auth/verify-email` tested with the queued email token |
| Working login and logout | **Met** | Argon2id login, JWT access token, rotating opaque refresh token; logout and logout-all tested |
| Working password recovery | **Met** | Forgot always `202`; reset consumes a single-use token, changes the password and revokes sessions |
| Working profile editing | **Met** | Profile, username, activities, training preferences, availability, favourites and privacy endpoints tested |
| Correct profile privacy | **Partially met** | Profile visibility and blocking are enforced and tested; discovery and matching consume discoverability, visibility, mute and matching opt-out. Messaging and presence privacy settings are stored for their later-phase consumers |
| Working account deletion | **Met** | Immediate and scheduled in-app deletion, external Google Play request/confirm, tombstone checks and dependent-row removal tested |
| Consistent iOS and Android behaviour | **Implemented, not device-verified** | Both apps use the same API and cover the same Phase 4 flows. Android compiles and its session tests pass; iOS compiles and launches in hosted CI. Neither app has been exercised on a physical device. |
| No reliance on local mock accounts | **Met** | Auth endpoints use PostgreSQL and Redis; test fakes exist only in test code; no local account provider is selectable |
| 18+ age gate / DOB never exposed | **Met** | Registration requires DOB and rejects under-18; account/profile responses omit DOB; deletion clears it |
| Social login | **Implemented but blocked** | Apple/Google token verification is implemented; without owner-provided client IDs the endpoints return `503 provider_not_configured` |
| External deletion page/endpoint | **Met** | Plain HTML `GET /account-deletion`, public request and confirm endpoints, tested end to end |

### 7.3 Not verified / gaps

- Native screens exist for login, registration, verification, recovery, onboarding, profile/privacy editing, sessions, export, consent withdrawal, deactivation and deletion. Android compiles; iOS compiles and launches in hosted CI. No device-run acceptance pass has happened. Profile-photo upload now uses the real media ticket/complete API on both clients, availability-window editing is present, and onboarding can search venues and save a preferred facility.
- Two registration defects were fixed on 2026-12-09. The iOS locale conversion removed the `400 validation_failed` refusal, and every iOS client now treats any 2xx response as success, so the API's `201 Created` from registration is no longer reported as `The request failed (HTTP 201)`. The Android `ApiTransport` and `HttpAuthApi` use the same rule. Both auth clients name refused fields from the API's `errors` list. The `HTTP 201` attempt created the account, so that address is signed in or recovered, not registered again. Hosted `ios` run 48424559935 passed the new session tests, the build with every feature package and the simulator launch; a completed Appetize registration is still unobserved.
- Apple/Google live sign-in cannot be tested without native client IDs and provider configuration; no provider token is accepted without verification.
- iOS XCTest and Keychain behaviour are unrun; the app itself compiles and launches in hosted CI.
- On 2026-12-10 the iOS session store gained a second layer. The Appetize build was unsigned, so every Keychain write failed with `errSecMissingEntitlement (-34018)` and sign-in showed `The session could not be saved securely on this device.` `KeychainSessionStore` now updates before it adds and keeps the device-only class; `ResilientSessionStore` falls back to a protected, backup-excluded file and moves the session back to the Keychain on a later read. `SessionError.storage` names the failing layer. The Appetize workflow signs the Simulator app ad hoc, falls back to an unsigned build, and checks the binary for `application-identifier`. Store tests cover the fallback and the migration. Hosted `ios` run 48519700983 on `55a539c` passed the session tests, the signed simulator build and the launch job, and its published app carries `application-identifier = FAKETEAMID.com.swolo.app.debug`. A Keychain write and a session restore in Appetize are still unobserved (KI-49 resolved, KI-50 open).
- Android instrumented tests and device launch are unrun (no emulator/device).
- Push notification delivery, email deliverability, MFA and staff account management belong to later phases.
- Legal review of the 18+ self-declaration, retention periods and the privacy policy is still required before launch.

---

## 8. Phase 5 — venues, location services and the discovery map

### 8.1 Status

**Implemented — backend locally verified; Android compiled; iOS simulator build/launch verified; device unrun.** The database now stores the 14-category venue taxonomy, claims and managers, duplicate merges, venue/club associations, announcements and coarse profile areas. PostGIS search, radius and filtering are exercised end to end. Both native apps implement map, search (including manual text without location permission), filters, detail, favourites with visibility, claims and reports. iOS compiles and launches in hosted CI.

### 8.2 Acceptance criteria

| Criterion | Status | Evidence |
|---|---|---|
| Venue database with 14 types and required fields | **Met** | `0013_venues_discovery.sql`; `venue` fields include address, country, coordinates, description, contacts, verification and claim state; 14 values enforced by check constraint |
| Venue search and discovery | **Met** | `GET /v1/venues` supports text, city/country, type, activity, radius and sort; integration tests cover radius and filters |
| PostGIS geographical queries | **Met** | `ST_DWithin`/`ST_Distance` on `geography(Point,4326)` with GiST; nearby results ordered by real distance |
| Real native map | **Implemented, not device-verified** | iOS MapKit view in `FeatureVenues`; Android MapLibre `11.8.0` with style URL from `/v1/config`; both render venue, public-event and public-club markers, current-location blue dot/single fix, selection and detail |
| Place-data provider without scraping | **Met** | `PlacesProvider` port with fixture default and licensed Mapbox adapter gated by `PLACES_DRIVER`/`PLACES_API_KEY`; unconfigured licensed driver returns 503; no tile scraping |
| Claims, verification and duplicate merge | **Met on backend** | Claim submission/withdrawal and staff approve/reject; approval creates `venue_manager`; merge moves references, retains source as inactive and records `venue_merge`; integration-tested |
| Foreground-only location and manual fallback | **Met** | One foreground fix; no background service/tracking; map search works with no permission through text/city; device coordinate never returned by venue/search APIs |
| Coarse user location | **Met** | `profile_location` stores a deliberately rounded point or a town with no point; API exposes distance bands, never coordinates |
| Venue community | **Met** | Clubs, trainers, events, announcements, consented public check-ins and posts load in detail; both apps show announcements/events/clubs and an approved manager can publish an announcement from venue detail |
| Consistent both platforms | **Implemented, not device-verified** | Both use the same OpenAPI endpoints and models; Android compiles; iOS compiles and launches in hosted CI |

### 8.3 Not verified / gaps

- iOS MapKit compilation and map interaction are unrun (KI-23).
- Android map is compiled but not launched on a device/emulator (KI-26).
- Licensed map/places data requires owner credentials; local fixtures are development-only and not production data.
- Event and public-club pins are returned by venue search and drawn as separate overlays; activity pins are represented by their public event. Selecting one opens the venue detail, where the event/club context lives. Overlay rendering is compiled but not device-observed (KI-28).
- Venue editing and manager tooling are API-only; announcement composition is native on both platforms. No device run has exercised the manager path (KI-28, KI-30).

---

## 9. Phase 6 — social connections, people discovery and intelligent matching

### 9.1 Status

**Implemented — backend locally verified; Android compiled; iOS simulator build/launch verified; device unrun.** The server stores real preferences, availability, routine signals and versioned recommendation records, and computes every score server-side from owner-loaded data. Native apps expose privacy, routine, discoverability, people search, explained recommendations, partner search/invitations and group suggestions.

### 9.2 Acceptance criteria

| Criterion | Status | Evidence |
|---|---|---|
| Social graph | **Met on backend; native written, unrun** | Follow/unfollow with approval, native follow-request accept/decline, connection request/accept/decline/remove, native shared-context view (mutual connections, shared clubs and shared venues), block/mute; blocking withdraws pending invitations and matching, search, invitations reject blocks. Integration tests cover the block and follow-state paths |
| Training preferences | **Met on backend; native written, unrun** | Activity interests, experience, intensity, environment, group size, social intent, partner preference and venue preferences are stored and editable in both apps |
| Availability matching with DST | **Met on backend; native editor unrun** | Recurring weekday + local time + IANA zone, temporary overrides with one-off date ranges, native editor and Save on both platforms; `expandAvailability` uses `Intl` zone conversion and is unit-tested across a DST transition |
| Routine learning opt-in | **Met on backend; native controls unrun** | Derived only from consented check-ins when enabled; only aggregate signals with sample thresholds; disable/reset, remove signals, hide from matching and visibility controls exist; no background GPS |
| Explainable server-side matching | **Met on backend; native cards unrun** | Weighted factors, reasons and weight-set version persisted in `recommendation`; no protected attributes; one shared eligibility predicate excludes blocked, muted, non-discoverable, non-public, unmatched-consent and below-minimum-completeness candidates, and integration-tests each exclusion |
| One-to-one activity matching | **Met on backend; native search/invites unrun** | `GET /v1/partner-search` filters by activity, level, exact start time, venue and distance; integration tests assert an out-of-window start is excluded; invitations are persisted with accept/decline/withdraw/expiry |
| Group matching | **Met on backend; native groups unrun** | `POST /v1/recommendations/groups` returns compatible 3–8 member suggestions from real records; all-pairs blocks and the exact requested time are enforced, and the integration test proves a safe group remains after excluding a blocked pair |
| Discoverability controls | **Met on backend; native toggles unrun** | `matching_opt_out`, `discoverable`, routine-learning and routine-matching toggles, availability/routine visibility; no forced matching |
| Schedule and venue compatibility | **Met on backend** | Unit and integration tests assert availability overlap, shared venue, activity overlap and distance factors |
| Blocked users excluded | **Met on backend** | Candidate queries exclude either-direction blocks; integration test creates a block and asserts absence |

### 9.3 Not verified / gaps

- Native matching screens compile on Android and iOS; iOS simulator launch is verified, but no device run has exercised search, recommendations or invitations.
- No device-run cross-platform scenario has exercised search, recommendations or invitations.
- Recommendation quality and weights are not calibrated against production data; the model is deliberately explainable, not learned.
- Group invitation/chat delivery belongs to the messaging phase; group matching returns compatible members and a recommended activity, not a conversation.

---

## 10. Phase 7 — clubs, crews and community management

### 10.1 Status

**Implemented — backend locally verified; Android compiled; iOS simulator build/launch verified; device unrun.** Migration `0016_communities_events.sql` aligns the existing Phase 7/8 tables with the contract, and the new `CommunitiesModule` implements club lifecycle, all four privacy modes, the seven club roles, per-club configurable permissions, channel visibility, community posts/comments/reactions, crews, milestones and newcomer support over real PostgreSQL. Both native clients have club, crew, channel, feed and membership surfaces; Android compiles, iOS compiles and launches in hosted CI.

### 10.2 Acceptance criteria

| Criterion | Status | Evidence |
|---|---|---|
| Clubs can be created and managed | **Met on backend; native written, unrun** | Creation persists unique name/slug, description, avatar, activities, operating area, rules, organiser, venues and trainers; detail, edit, ownership transfer, archive, join, leave, invite, remove, suspend, ban, reinstate, role change, milestone and buddy routes are implemented. Archiving retains rows but immediately removes search, detail, member and channel access and notifies active members. Integration test creates a club, asserts defaults, activities, rules, permissions, channels and milestones, then archives a separate club and verifies detail and channel access are gone |
| All membership modes work | **Met on backend; native written, unrun** | `public`, `private`, `invite_only` and `approval_required` are enforced server-side. Integration test covers public join, approval request/accept, invitation accept and rejection of a non-member from an invitation-only club; private/invite-only clubs are absent from search and detail is hidden from non-members |
| Role permissions are enforced | **Met on backend** | Per-club `club_permission` overrides defaults for owner/administrator/organiser/head_coach/moderator/ambassador/member; managers cannot manage equal/higher roles. Ownership transfers in one transaction from the current owner to another active member, demoting the previous owner to administrator; the owner cannot be removed or demoted through the ordinary role path. Integration test blocks a configured member permission and asserts 403, then exercises ownership transfer and transfer back |
| Crew functionality works | **Met on backend; native written, unrun** | Crew create/detail/edit/leave/join/request/accept/reject/remove, invitations, private membership, description, activity, optional club association, default chat channel, recurring availability and shared-event count. A leader who leaves hands leadership to the longest-standing active member, or deactivates the crew when nobody remains. Integration test covers invitation acceptance, request approval, availability replacement, chat and leader handoff |
| Club channels correctly restricted | **Met on backend** | General, announcements, activity, organisers, event, introductions and member-created channels; role-restricted channels filter by the effective role. Event channels additionally require event participation, organiser status or club event-management permission, so a club member cannot discover a private/invite-only event through its channel name or history. Integration test hides the private event channel from an ordinary member, then reveals it after invitation acceptance |
| Membership changes propagate | **Met on backend; regression-tested** | Leaving, removal, suspension and bans revoke `conversation_member` access to every club channel; reinstatement re-grants only the general channel. A removed member is denied club detail and channel history, and the conversation membership row is asserted absent |
| No unauthorised private access | **Met on backend** | Private/invite-only clubs are hidden from search and detail; the member directory requires active membership even for public clubs; banned, suspended, rejected, requested and expired-invite states do not unlock private data; a stale `invited` membership cannot be activated without a current pending invitation. Event participant lists hide `no_show`/`cancelled` attendance states from non-organisers. Integration tests cover these boundaries |

### 10.3 Not verified / gaps

- Native community screens have not been run on a device/emulator. Android `:app:compileDebugKotlin` passes; iOS is uncompiled (KI-32).
- Club/crew photo upload uses media IDs; the native clubs surface does not yet include its own media-ticket flow.
- Phase 9 owns the WebSocket transport; Phase 7 delivers channel metadata, persistence and HTTP history/posting, not live realtime delivery.
- Club event channels are deliberately **club-members plus event-access**: an active club membership is always required, and the member must also be the organiser, an event manager, or an event participant. A public-event attendee who is not a club member can view the event but does not gain access to the club's event channel. This keeps archived, banned or removed members out of event chat.
- Configurable permissions can remove a manager's own ability to restore them; this is intentional server authority, but the native settings screen surfaces the resulting 403.
- Archiving is a reversible-in-data soft delete (`is_active=false`, `deleted_at` retained) but v1 exposes no restore endpoint or archived-club list. Restoring today requires an operator database action; a restore/list surface is future work.

---

## 11. Phase 8 — activities, open invites, events and attendance

### 11.1 Status

**Implemented — backend locally verified; Android compiled; iOS simulator build/launch verified; device unrun.** `EventsModule` implements discovery, activity fields, one-off and recurring creation, series editing/cancellation, RSVP/join-request/waitlist, capacity enforcement, attendance confirmation and recording, recap, albums, feedback, change history, reports, invitations, participant visibility and suggestions.

### 11.2 Acceptance criteria

| Criterion | Status | Evidence |
|---|---|---|
| Users can create and join real events | **Met on backend; native written, unrun** | Create validates activity, venue, timezone, duration, capacity, price, visibility, joining requirements and club/crew organiser authority; events persist in PostgreSQL and are returned with real participants, venue and organiser. Integration tests create and join events |
| Events appear in discovery | **Met on backend** | Search filters by visibility, text, activity, club, crew, open-invite, period and PostGIS radius with cursor pagination. Private/crew/club/invite-only visibility is enforced in SQL; test asserts private event visibility rules |
| Recurring events work | **Met on backend** | `FREQ=DAILY` or `FREQ=WEEKLY`, `INTERVAL`, `COUNT`, `UNTIL` and `BYDAY` materialise up to 366 instances with unique `(series_id, instance_local_date)`. Editing `rrule`/`ends_on` recomputes local dates, creates new future instances from the existing template, cancels future dates removed by the rule and notifies their participants; capacity is pre-validated so a reduction cannot leave a half-applied series. Integration test materialises three instances, edits metadata, shortens the rule (two sessions cancelled), then cancels one instance and the series |
| Capacity restrictions work | **Met on backend** | Joins lock the event row, count the union of going RSVPs and confirmed/checked-in attendance inside the transaction, and refuse overbooking; lowering capacity below that union is rejected while holding the event lock. Integration test proves one place admits one participant and rejects the next |
| Waitlists work | **Met on backend** | Full events with waitlist enabled create monotonic positions, duplicate requests keep their position, withdrawal/promotion is transactional and notified, and organiser approval at capacity places the requester on the waitlist. Integration test covers all three paths |
| RSVP and attendance are separate | **Met on backend** | `event_rsvp` and `event_attendance` are separate tables and state machines; only going participants may confirm; only organisers may record `checked_in`/`no_show` for others. Integration test asserts RSVP remains `going` while attendance is `confirmed`, and upserts are idempotent |
| Event changes propagate | **Met on backend** | Material changes append `event_change_log` rows and notify going/requested participants; cancellation writes a change row and notification per instance; discovery reads the updated event. Native clients expose `/changes` and recommendations |
| Duplicate bookings/attendance prevented | **Met on backend** | Unique `(event_id, user_id)` on RSVP, waitlist and attendance; idempotent upserts; duplicate waitlist requests return the original position. Integration test asserts one waiting row and a stable position |

### 11.3 Not verified / gaps

- Native event screens have not been run on a device/emulator. Android `:app:compileDebugKotlin` and the feature serialization tests pass; iOS is uncompiled (KI-32).
- Recurrence is deliberately limited to DAILY/WEEKLY with up to 366 generated instances; monthly/yearly rules remain future work. Rule edits reconcile future local dates; past instances are never rewritten. Newly added dates copy the first existing instance's settings, including venue, capacity, price and accessibility fields.
- Waitlist promotion is immediate rather than an expiring offer; the schema supports offers, but the API promotes straight to `going` and notifies.
- Event albums now complete the real media path in both clients: Android picks a visual-media item, normalises it to JPEG and uploads through `/v1/media/uploads` + `/v1/media/{id}/complete`; iOS uses PhotosPicker and the same ticket flow. Both clients now load the visible participant list when event detail opens (independently of the organiser-only attendance ledger) and offer a Connect action. Android compiles; the iOS upload/connect code is syntax-parsed but uncompiled (KI-32).
- Recaps and feedback are time-gated to events that have ended; recap updates reuse the organiser's existing event post instead of creating duplicates. Albums and photo uploads remain available before, during and after the event.
- A recurrence edit that adds dates materialises each new session through the normal event-create path before the series metadata is written. Capacity is prevalidated and rows created by a failed materialisation are removed, but the whole edit is not one database transaction; a failure after instance creation can leave a partially applied schedule (KI-35).
- Licensed map tiles, push delivery and realtime event updates remain external/phase dependencies.

---

## 12. Phases 9, 10 and 11 — communication, social content, check-ins and Moments

### 12.1 Status

**Implemented — backend locally verified; Android compiled; iOS simulator build/launch verified; device unrun.** Migration `0017_social_communication.sql` extends the existing messaging/content/check-in/Moment schema and `0018_post_media_only.sql` permits media-only posts. The API implements conversation creation, message requests and acceptance, direct/group/club/crew/event/trainer/organiser conversations, group roles/invites/removal/leave/archive/mute, idempotent sending, replies, reactions, edits, tombstones, read/delivered state, unread counts, attachments, reporting/blocking, moderation, home/following/club/crew/venue/profile/event feeds, post and comment interactions, shares/saves/hides, media processing, check-ins, active status, routine controls and Moments.

### 12.2 Acceptance criteria

| Criterion | Status | Evidence |
|---|---|---|
| Direct messages work | **Met on backend; clients written, unrun** | Policy-gated direct conversations become requests when the recipient's messaging policy forbids direct delivery; acceptance grants history. Integration test creates, requests, accepts, sends, replies, reacts, edits, deletes and paginates |
| Group messaging works | **Met on backend; clients written, unrun** | Group create, invite acceptance, promote/demote, remove, leave, archive, mute and subject changes are server-authorised. Integration test promotes and demotes an administrator, archives, leaves, then asserts a removed member cannot read history |
| Club channels work | **Met on backend** | Club channel conversations resolve through `community_channel` and `CommunityAccessService`; active membership, role visibility, organiser-only channels and archived/banned members are enforced. Channels now use the Phase 9 realtime path |
| Real-time delivery works | **Met at unit/process level** | Authenticated WebSocket handshake, subscription authorisation, event ids/ordering, ack handling, heartbeat and Redis fan-out are implemented; realtime suite passes 8/8. No two-device device-run test exists |
| Offline recovery works | **Met on backend** | HTTP cursor history (`before_seq`/`after_seq`) is authoritative; socket events are hints and clients resync on `ready`. Clients merge by message id/seq and deduplicate |
| Unread counts synchronise | **Met on backend** | Delivered/read cursors are monotonic and clamped; unread counts derive from the reader cursor. Integration test asserts unread > 0 then 0 after read |
| Message permissions are enforced | **Met on backend** | Membership, block, moderation, messaging policy, organiser-only and club role checks run before reads, writes, edits, deletes and attachments |
| Attachments upload and display | **Met on backend; clients display images/video** | Media tickets and completion produce signed variants; messages persist attachment media references. Clients upload through the same ticket flow and render images or native video players. Real device upload is unrun |
| Push notifications are delivered where permitted | **Cannot verify here** | Messaging events enqueue `notification_delivery` rows with configurable previews; the worker writes APNs/FCM payloads and suppresses delivery when credentials are absent. Native token registration is deferred with signed-build capabilities, so no APNs/FCM credentials or device token exists on this host |
| Cross-device synchronisation works | **Met on backend** | Multiple authenticated sockets per user receive conversation/user topics; per-device delivered/read state and installation ids are separate. No physical multi-device run |
| Real posts can be published | **Met on backend; clients written, unrun** | Text, image-only, video and up-to-four-media posts persist; integration test covers a media-backed post, an image-only post and rejection of an empty post |
| Media uploads work | **Met on backend** | Ticket, checksum, upload, synchronous processing and signed read are implemented; images produce thumb/small/medium/large variants and videos produce poster/playback where ffmpeg supports the input |
| Feeds retrieve actual backend data | **Met on backend** | Home, following, club, crew, venue, profile and event feeds are cursor-paginated SQL over persisted posts with server visibility predicates |
| Reactions and comments persist | **Met on backend; clients written, unrun** | Reactions, comments, replies, saves, shares and hides persist with unique constraints and integration assertions |
| Permissions are enforced | **Met on backend** | Post/feed/media visibility, block/mute, club/crew/event membership and moderation are checked before serialization or media delivery |
| Content removal works | **Met on backend** | Authors can delete their posts/comments; deleted rows are excluded from feeds and media usage is cleaned. Moderation takedown is represented by `moderation_state` |
| Media delivery is efficient | **Met on backend** | One batched media query and one variant query per feed page; cursor pagination avoids full-history loads; signed URLs are short-lived |
| Moderation checks run before public distribution | **Met on backend** | Text screening and media structural checks run before insert; rejected content is not published. This is a deterministic baseline, **not ML classification** |
| Check-ins work | **Met on backend; clients written, unrun** | Venue, visibility, duration, note, proximity or self-reported verification, cancellation and history persist; integration test verifies proximity and self-reported paths |
| Expiry works | **Met on backend** | A scheduler and read-time sweep expire check-ins; history records `expired` as the end reason. Integration test forces expiry and asserts no active check-in |
| Visibility permissions work | **Met on backend** | Check-in, active-status and Moment visibility predicates are applied in SQL; private/connections/followers/club audiences are enforced |
| Routine learning is optional | **Met on backend** | Existing routine controls allow enable/disable, matching opt-in and reset; deleting a check-in removes it from routine learning. No background location is collected |
| Camera capture works | **Native code implemented; not device-run** | iOS uses `AVCaptureMultiCamSession` plus single-session fallback; Android uses CameraX concurrent bindings with sequential/single fallback. Neither was run on a device in this environment |
| Dual-camera support is detected | **Native code implemented; not device-run** | iOS checks `isMultiCamSupported`; Android checks `availableConcurrentCameraInfos` and the front/rear combination before binding |
| Fallback capture works | **Native code implemented; not device-run** | Both clients expose sequential front-then-rear capture and a single-camera path; publish is available in every mode |
| Moment uploads persist | **Met on backend; clients written, unrun** | Moment rows, per-lens media, prompt association, reactions/comments and club collections persist; integration test creates a dual Moment and asserts feed/detail counts |
| Content permissions are enforced | **Met on backend** | Moment feed/detail/comment/reaction checks apply visibility, club membership, block and moderation before returning content or media |

### 12.3 Not verified / gaps

- The iOS app compiles and launches in hosted CI, but no feature flow, camera session, socket or upload was exercised after launch.
- No Android emulator/device: `:app:assembleDebug` passes, but no screen, camera, socket, upload or push flow was exercised interactively.
- No APNs/FCM credentials or device tokens: push is queued and the worker's provider path is covered only by unit/process behaviour, not delivery. Clients do not register provider tokens because the iOS entitlements and Android Firebase configuration are deferred to signed builds.
- No S3/CDN adapter: media uses the local signed store. The API exposes short-lived signed URLs, and the adapter boundary is documented, but no object storage or CDN was exercised.
- The moderation baseline is deterministic text screening plus media structural checks; it is not an ML classifier and will not catch every harmful image or paraphrase.
- Message editing/deletion is author-only and tombstones remain in the database for retention; clients remove deleted messages locally after refresh.
- The iOS and Android camera implementations compile/parse but their hardware capability detection and fallback ordering need a physical-device matrix before release.

---

## 13. Phases 12 and 13 — trainer marketplace and monetisation

### 13.1 Status

**Implemented — backend locally verified; Android compiled; iOS simulator build/launch verified; device unrun.** Migrations `0019`–`0024` extend the Phase 5 professional/payment schema. The member and staff APIs implement professional applications and evidence, staff verification/renewal/suspension/revocation, public profiles, services/prices, computed one-to-one availability slots, bookings, acceptance/decline/cancel/reschedule/attendance, group sessions with recurrence and waitlists, eligible reviews with report moderation, communities already owned by the club module, connected-account onboarding, payouts and finance administration.

Payments are server-authoritative: products resolve a server-side purchase-rail matrix; orders are idempotent; fake and Stripe adapters sit behind a provider port; Stripe webhooks verify the HMAC over the exact raw request body, validate the order buyer/amount/currency, deduplicate by event id and reprocess a failed event when the provider retries; store receipts require server verification; entitlements derive from settled orders/subscriptions; refunds and payout runs write ledger records without double-counting commission. Class cancellation refunds every paid participant before their booking is closed. No client can mark a payment successful.

### 13.2 Acceptance criteria

| Criterion | Status | Evidence |
|---|---|---|
| Professional applications work | **Met on backend; clients written, unrun** | Apply requires terms, known activities, qualifications/evidence and business fields; duplicate applications are conflict-protected; integration test applies and asserts `pending`/unverified |
| Verification workflows work | **Met on backend** | Staff decisions approve/reject/suspend/revoke, set/clear expiry and review qualifications; discovery and booking require current public verification; integration test verifies with staff authority then exposes the profile |
| Trainer profiles work | **Met on backend; clients written, unrun** | Public/owner payloads include bio, specialities, qualifications, services, upcoming sessions, review summary, photos and communities; contact/business data is not leaked publicly |
| Services can be advertised | **Met on backend; clients written, unrun** | Priced one-to-one/group/class/workshop/online services link a product and server-resolved rail; integration test creates individual and class services |
| Availability is accurate | **Met on backend; clients written, unrun** | Recurring windows, timezone/date validity, exception overlap and booking/session overlap are enforced. The new `GET /v1/trainers/{handle}/availability` derives unique future slots and excludes existing bookings/sessions/exceptions; integration test asserts slots |
| Bookings work | **Met on backend; clients written, unrun** | Request, accept, decline, cancel, reschedule, attendance, paid-order linkage, cancellation/refund path and notifications are implemented and permission-gated; integration test requests, accepts, completes and reviews |
| Overbooking is prevented | **Met on backend** | Transactional trainer booking exclusion rejects overlapping one-to-one time; group capacity locks the session and waitlists overflow; integration test asserts the overlap 409 and capacity promotion |
| Trainer-led groups work | **Met on backend; clients written, unrun** | Existing club/crew roles, channels, announcements, activities and bookings are surfaced on professional profiles; no new community model duplicates them |
| Reviews are restricted to eligible interactions | **Met on backend** | One review per completed booking, client-only, unique by booking; reports target `booking_review`; integration test proves one review and a duplicate 409 |
| Payments are server-verified | **Met with fake adapter; Stripe adapter implemented, unconfigured** | Order settlement occurs only from the fake adapter's server result or a verified webhook/store receipt; no client confirmation route exists |
| Webhook processing is reliable | **Met by design and unit path; live Stripe not exercised** | HMAC over the raw request bytes, timestamp/signature check, buyer/amount/currency validation, event dedupe, order-row serialisation, processed marker, attempt/error recording and retry reprocessing. No Stripe credentials exist on this host |
| Duplicate charges are prevented | **Met** | `(buyer_id, idempotency_key)` and provider-reference uniqueness; repeated settlement returns the captured payment; integration test creates one order per booking |
| Refunds are processed correctly | **Met on fake path** | Refund validates captured payment/remaining amount, calls the provider port, writes provider reference, updates payment/order and ledger in a transaction. A trainer class cancellation refunds each paid participant and is retryable if a provider refund fails; integration test asserts the refunded order and cancelled booking. No real provider refund was run |
| Subscription entitlements update | **Met on fake/store-verification path** | Store verification activates subscription/entitlement; cancellation can revoke immediately or at period end; integration test verifies and revokes `premium` |
| Trainer bookings are linked to correct transactions | **Met** | Booking carries `order_id`; paid settlement moves `pending_payment` to `pending`; payout sums only completed bookings with paid orders |
| Platform-specific billing rules are enforced | **Met in the server matrix; store clients do not purchase** | `purchase_classification` seeds external service rails and store rails for subscriptions/boosts/store items; platform is required for store IAP. Production store verification currently returns 503 until credentials are supplied |
| Financial records are auditable | **Met on fake path** | Order/payment/attempt/refund/subscription/entitlement/payout/dispute/tax/webhook tables, immutable ledger entries, audit records and staff-only finance summary; integration test asserts payouts and staff-only access |

### 13.3 Verification

| Check | Result |
|---|---|
| Migrations `0019`–`0024` | Applied successfully on the local PostgreSQL/PostGIS database |
| Backend typecheck | **Pass** |
| OpenAPI contract | **Pass — 163 paths / 207 operations / 103 schemas** |
| Phase 12/13 integration | **Pass — 10/10**, including unverified discovery, staff approval, services, slots, overlap, review eligibility, waitlist promotion, class-cancellation refunds, store-entitlement revocation, payouts and moderation |
| Android | `:feature:trainers:compileDebugKotlin` **pass**; full `:app:assembleDebug` **pass** after trainer tab, business-detail form and payment-state wiring |
| iOS | Compiles, packages and launches in hosted CI; trainer and payment flows are not device-run |

### 13.4 Not verified / gaps

- iOS compiles and launches, but trainer and payment flows are not device-run; runtime behaviour is unverified (KI-39).
- No Android emulator/device; screens and booking interactions are unrun (KI-39).
- No Stripe, Apple or Google credentials/accounts. The Stripe adapter is implemented but no live/test API call or webhook delivery occurred. Production store receipt verification is deliberately unavailable (503) until approved verification credentials exist (KI-40).
- No tax engine or jurisdiction configuration. The schema stores `tax_record`, but no rate is invented and finance totals exclude tax; tax must be configured before live commerce (KI-41).
- Disputes are persisted by schema but no Stripe dispute webhook mapping or admin dispute workflow is implemented (KI-41).
- Native clients present subscription state and cancellation but do not launch StoreKit/Play Billing purchases while store verification is unconfigured; no purchase is faked.
- Payouts require a connected account with payouts enabled and are exercised only through the fake provider. No real settlement, KYC review, 1099/tax report or currency conversion ran.
- Communities reuse the Phase 7 module; trainers do not have a separate community admin UI beyond existing club tools.

---

## 14. Phase 14 — notifications, search and personalisation

**Status: implemented and locally verified on the backend; Android compiled; iOS simulator build/launch verified; device unrun; provider delivery unverified.**

| Acceptance requirement | Evidence |
|---|---|
| Push notifications work on both platforms | APNs entitlement/configuration and iOS registration surface exist; Android FCM service, channel, deep-link intent and token registrar exist; backend FCM/APNs adapters are configured behind provider credentials. **No provider credential or physical device was available, so no delivery is claimed** (KI-37). |
| Notification preferences are enforced | Eight per-category preferences, quiet hours, frequency and push-preview settings are persisted and applied in `NotificationsService`; integration test toggles matching off and asserts eight categories. |
| Deep links work | Server-generated `swolo://` links cover messages, clubs, events, members, moments, matching and bookings; both native clients route links; integration test asserts event links. |
| Search returns relevant real data | PostgreSQL FTS/trigram plus PostGIS over people, clubs, crews, events, activities, venues, trainers, posts and hashtags; integration test finds a real member and block-filtered results. |
| Filtering works | Category, city, country, distance/radius, availability, activity and sorting are implemented; mixed-type search is regression-tested. |
| Recommendations respect permissions | Discovery applies profile privacy, discoverability, matching opt-out, blocks and coarse-distance rules; `GET /v1/discover` returns seven real sections. |
| Delivery does not duplicate | Category/dedupe-bucket uniqueness plus delivery-row uniqueness; integration test dispatches the same event twice and receives one notification. |

**Verification**: phase1415 integration 4/4; engagement scheduler swept real data, created one event reminder for a `going` RSVP within 24 hours and one Moment prompt, each with in-app/push rows; a second sweep created no duplicates; load scenarios exercised `/v1/search`, `/v1/notifications` and `/v1/discover` with zero errors (see `QA_REPORT.md`).

**Gaps**: no APNs/FCM credentials, token registration on a real device, provider retry observation or email provider. `notifications.push` can be disabled by feature flag.

---

## 15. Phase 15 — trust, safety, moderation and administration

**Status: implemented and locally verified on the backend; staff API tested; native safety screens written; device pass outstanding.**

| Acceptance requirement | Evidence |
|---|---|
| Reporting works | Report targets include profiles, posts, comments, messages, clubs, crews, events, trainers and venues, with reasons/details; integration test creates and triages a report. |
| Blocking works across the application | Blocks are enforced in search, discovery, matching, social reads, messaging and media rules; integration test searches before/after a block and verifies exclusion. |
| Moderation decisions are enforced | Staff triage, case decisions, enforcement (restriction/suspension/ban), content removal and account state are applied by the API; integration test blocks mutations after enforcement and reinstates after appeal. |
| Moderation actions are audited | Every decision, note, privacy update and feature-flag change writes `audit_log`; integration test reads the case evidence. |
| Appeals are supported | User appeal create/list and staff resolve routes exist; integration test creates and resolves an appeal with reinstatement. |
| Account deletion is functional | Permanent deletion endpoint and external deletion request page exist; account integration tests cover deletion and data removal. No live external page is deployed. |
| Restricted content is not publicly served | Post/feed/search/media queries require approved/not-required moderation state and visibility; enforcment is server-side. |
| Administrative access is secured | Staff authentication, role checks and a separate staff listener/API; no staff route is exposed through the consumer controller surface. Native consumer apps intentionally do not ship a staff console. |

**Gaps**: automated screening is a deterministic baseline, not a trained classifier; human review staffing is one account (KI-10); no staff web UI (API-only by design); no device-run safety flow.

---

## 16. Phase 16 — internationalisation, accessibility and platform completeness

**Status: implemented in source; Android compiles; iOS simulator build/launch verified in CI; device unrun; no device accessibility or lifecycle pass.**

- **i18n/time**: wire timestamps are UTC RFC 3339; event payloads carry IANA timezone and local wall clock; availability and recurrence are DST-aware. Android `SwoloFormatting` and iOS `SwoloFormatting` use locale-aware date/time/number formatting; iOS session locale is bounded and country/timezone fields exist. English is the only shipped translation. Only the screens touched by the 2026-12-10 pass use native string resources; the existing screens still hold literal strings (F-14).
- **Accessibility**: native semantic controls, content descriptions/accessibility labels on key actions, dynamic-type-friendly layouts, functional contrast tokens, non-colour-only state labels and standard platform navigation are present. **No VoiceOver/TalkBack, keyboard, Switch Access or large-text device pass was possible**; this is a release gate, not a passed check.
- **Lifecycle/platform**: Android lifecycle/Compose state restoration, permission launchers, notification permission, camera concurrency/fallback, network error states and session restoration exist. iOS uses SwiftUI scene lifecycle, Keychain session storage, async URLSession, camera availability checks and background/foreground state handling. Device rotation, memory pressure, low storage and process-death observations remain unrun.
- **Performance**: pagination is cursor-based; feed/message/search lists are bounded; media uses derivatives and signed URLs; no full-history download path is used. Measured backend latency is in `QA_REPORT.md`; native startup/memory/battery were not measured.

**Gaps**: no iOS compile, no device accessibility audit, no Android instrumentation, no native performance traces (KI-15/KI-32/KI-36).

---

## 17. Phase 17 — QA, security, performance and load

**Status: local evidence produced; scope explicitly limited.** Full report: [`QA_REPORT.md`](QA_REPORT.md).

| Check | Result |
|---|---|
| Backend integration | **68/68 pass** across auth/account, phases 5/6, 7/8, 9/10/11, 12/13, 14/15, schema and readiness |
| Unit/default suite | **29/29 pass** at the time of this run; a later 2026-12-10 run has **77/77 pass** (integration suites skipped without `RUN_INTEGRATION=1`) |
| Static gates | typecheck, lint (0 warnings), contracts (163/207/103 at the time), architecture, documentation links all **pass**; the contract was later extended to **293 paths / 361 operations / 103 schemas** with route parity enforced |
| Android | `:app:assembleDebug` passed; fresh `:app:bundleRelease` **passed**, AAB is **unsigned** without the owner's upload key |
| iOS | Compiles, packages and launches in hosted CI; no XCTest or feature-flow result is claimed |
| Load | 10/50/100 concurrent clients, zero errors; final p95 reads 13–221 ms except discovery 74/240/699 ms (feature-flag evaluation included). Discovery passes the 300 ms objective through 50 concurrent and exceeds it at 100, recorded as the local saturation point |
| Rate limiting | Production limits returned 429 under sustained overload; not presented as a latency result |
| Failure/recovery | Auth/session expiry, readiness and duplicate/idempotent paths are covered by existing suites; database/Redis/worker failure injection and offline native recovery were not run |
| Security | Controls reviewed in `SECURITY.md`; no penetration test, MASVS assessment or dependency CVE audit was run. **No claim that no critical issue exists** |

**Resolved during QA**: mixed entity search reused an accumulating SQL parameter array, causing 500s under combined searches. Fixed by per-entity parameter lists and regression-tested with all nine result types.

**Blockers**: iOS/device passes, a real penetration test, production-scale load, provider sandbox tests and restore/failure injection remain outstanding.

---

## 18. Phase 18 — final production preparation and store submission

**Status: 18A package prepared; submission blocked externally.** Detailed checklist: [`RELEASE_READINESS.md`](RELEASE_READINESS.md).

- **Prepared**: Android application ID `com.swolo.app`, version 0.1.0/1, R8 release build, unsigned AAB, release signing via four Gradle properties (no key committed), closed-test variant; iOS APNs entitlement/configurations, privacy manifest now populated with 15 collected-data declarations and the UserDefaults required-reason API, permission strings, production API/Realtime build settings; support/privacy/deletion site and README.
- **Android artifact**: `apps/android/app/build/outputs/bundle/release/app-release.aab` (21 MB, **unsigned**). The debug APK exists. Play upload requires the owner's upload key and Play Console account.
- **iOS artifact**: none. Archive/TestFlight requires macOS/Xcode and Apple signing.
- **Policy audit**: UGC reporting/blocking, 18+ gate, location/camera disclosures, in-app deletion and external deletion resource are implemented/documented. Draft Apple/Google privacy declarations are in [`DATA_SAFETY.md`](DATA_SAFETY.md). Legal review, live support contact, published privacy policy URL and final Data Safety answers remain owner actions.
- **Reviewer access**: plan exists in `RELEASE_READINESS.md`; **no reviewer account has been created** because it must be made in the real environment with an approved email and no shared credentials.
- **Release strategy**: internal → closed/TestFlight → limited production → regional/international, with crash/API/auth/payment/push/upload/deletion/DB gates and feature flags.

**Blockers**: Apple/Google accounts and signing, APNs/FCM and Stripe credentials, production domain/TLS, S3/CDN adapter, legal review, live support/privacy/deletion URLs, real device testing, and store review. No approval is claimed.

---

## 19. Phase 19 — post-launch operations, scaling and improvement

**Status: runbook and runtime controls implemented locally; production monitoring not active.** Runbook: [`OPERATIONS.md`](OPERATIONS.md).

- Feature flags are now **enforced**, not merely stored: search and discovery assert `search.central`/`discovery.personalised`, push scheduling checks `notifications.push`, and admin updates invalidate a shared Redis cache so all replicas see the change. Integration test disables search (503), restores it (200) and the admin action is audited. `moderation.auto_screen` and `payments.marketplace` have admin-managed stored state; payments remain disabled by default and are not a live product.
- Monitoring/alert thresholds, incident response, backup/restore verification, rollback, capacity review, feedback channels and extension rules are documented.
- **No production environment exists**, so no dashboard, alert, backup or restore has been observed. Local load evidence is a ceiling measurement, not a capacity guarantee.

---

## 20. Visual design pass — owner-approved, cross-phase

### 20.1 Status

**Implemented on both platforms. Android compiles and its unit tests pass. No device or simulator render has been observed, and the iOS half is syntax-checked only (KI-51).**

The owner approved the deferred design phase on 2026-12-10 and supplied seven reference images, then asked for a second full pass against four of them. ADR-069 records the resulting visual system; `EXC-08` is amended, not removed.

### 20.1a Second reference pass

The owner reviewed the result and asked for the references to be re-examined for "empty app" and "fully loaded" states. A browser-rendered preview harness (`apps/android/build/design-preview/`, build output, not committed) was used to see the intended composition on both platforms, since neither can be rendered here.

| Fix | iOS | Android |
|---|---|---|
| Welcome re-composed: wordmark, headline and body in the upper half, photograph visible through the middle, actions anchored to the bottom, stronger top scrim | `AuthFlowView` (`GeometryReader`, weighted spacers, two-tone headline, new five-stop scrim) | `AuthScreen` split into `WelcomeLayout` (non-scrolling, weighted) and `FormLayout` (scrolling), same scrim in `SwoloHeroBackdrop` |
| Profile reads like reference 2: photographic glass header, card overlapping it, large name, tags, six counts in equal columns, dedicated empty-account prompt, no repeated "Your profile" | `ProfileView` (blurred avatar backdrop, 32 pt display name, 3-line bio, equal stat frames) | `ProfileScreen` (140 dp gradient backdrop — no image loader exists in that module — overlapping card, 32 sp name, weighted stats, 3-line bio, `BottomBarInset`) |
| Discover: reasons as chips, gradient primary Follow, explicit "Unfollow" once followed, designed empty state | `DiscoverView` | `DiscoverScreen` |
| Every list has a designed empty state instead of blank space | `CommunitiesView`, `CrewDetailView` (13 states) | `CommunitiesScreen` (13 states) |
| `SafetyCentreView` moved off the stock `Form` onto the tokens, guidance text kept word-for-word | `SettingsView` | already tokenised |

### 20.2 Delivered

| Area | iOS | Android |
|---|---|---|
| Tokens | `SwoloUI/SwoloDesignSystem.swift` — palette, compressed display type, radii, metrics, canvas, modifiers | `core/ui/theme/SwoloTheme.kt` — identical palette, type scale, shapes, forced dark scheme |
| Components | `SwoloUI/SwoloComponents.swift` — header, card, paper card, section header, buttons, chips, pill picker, field style, stat, avatar, notice, empty, loading, tab bar | `core/ui/components/SwoloComponents.kt` + `SwoloSurfaces.kt` — the same set plus hero backdrop |
| Welcome | Reference hero with scrimmed photograph, compressed headline and pill actions | Same hero via `SwoloHeroBackdrop` |
| Navigation | Floating glass capsule replacing the system tab bar; all twelve destinations and deep links unchanged | Floating glass capsule replacing `ScrollableTabRow`; all thirteen destinations and deep links unchanged |
| Screens | 17 views restyled (auth, verification, profile, onboarding, settings, alerts, discover, feed, venues, communities, crew, events, create event, trainers, messages, moments, check-ins) | 18 surfaces restyled (shell, auth, verification, splash, profile, discover, communities, trainers, messages, moments, check-ins, onboarding, settings, safety, notifications, feed, venues, events) |

No endpoint, schema, permission, validation or user journey changed. Every accessibility identifier was retained.

### 20.3 Evidence

- `apps/android`: `./gradlew assembleDebug testDebugUnitTest --no-daemon` — `BUILD SUCCESSFUL` (884 tasks), debug APK assembles, and all 12 Android unit tests pass: 6 `SessionManagerTest`, 3 `CommunitySerializationTest`, 3 `EventSerializationTest`, 0 failures, 0 errors. Re-run after the second pass: `BUILD SUCCESSFUL`, APK 61,252,815 bytes, and 18 unit tests across the tree (the auth module adds 6).
- Each Android feature module was compiled individually by its owning change (`:feature:auth`, `:core:ui`, `:app`, `:feature:feed`, `:feature:venues`, `:feature:events`, `:feature:profile`, `:feature:discover`, `:feature:communities`, `:feature:trainers`, `:feature:messages`, `:feature:moments`, `:feature:checkins`, `:feature:onboarding`, `:feature:settings`, `:feature:safety`) — `BUILD SUCCESSFUL`.
- `apps/ios`: `swiftc -parse` over every Swift source (app, UI tests, all 23 packages) — exit 0, Swift 6.0.3.

### 20.4 Not verified / gaps

- No Android emulator, iOS simulator, Xcode type check, build, launch or screenshot. SwiftUI type errors, layout defects, contrast failures and floating-bar overlap are possible.
- The Android profile header reuses the bitmap `ProfileScreen.kt` already decodes for the avatar, blurred on API 31+ and scrimmed, so no dependency was added.
- The preview harness is an approximation written in HTML from the native layout values; it is not a render of either app.
- Visual acceptance against the references needs the owner or a device run (KI-51).

---

## 22. Redesign pass — 2026-12-12

Reference-driven redesign of the native presentation and navigation (ADR-070); no functional change.

**Implemented**

- Shared token layer re-based on the second reference set: flat ink `#09090B`, elevated `#121316`, radius 26, display tracking −1.8, tabular numerals. The canvas accent bloom and the pastel gradient button were removed; the profile no longer blurs the avatar.
- Five primary destinations on both platforms: Feed, Explore, Moments, Messages, Profile. The bar is one floating capsule with five icon-only targets, a raised active tile, and a label plus selected state on every target for screen readers. Venues, people, clubs and crews, activities and coaching sit under Explore; check-ins, safety and account sit under the profile account card; alerts sit in the Feed header on Android and in the profile card on iOS. Purchases highlight Profile, which is where their only entry lives.
- Android: `tabRoutes`, `tabForRoute` and `selectTab` in `SwoloApp.kt`; an Explore directory; a profile account card; a full-bleed post photograph and a compact profile hero when the member has no photo.
- iOS: five-tab shell with a custom floating bar, an Explore directory presented as sheets, a profile account card, and the same flat canvas and components.
- `docs/DESIGN_SYSTEM.md` records tokens, components, states, accessibility and usage rules.

**Evidence**

- `apps/android`: `./gradlew :app:assembleDebug :app:testDebugUnitTest -Pswolo.demoMode=true` — `BUILD SUCCESSFUL`; the route/tab mapping test passes with the new five-destination list.
- Android demo build installed and rendered in the emulator at 720×1600: feed, explore hub, people, places, clubs and crews, activities, coaching, moments, messages, profile, check-ins, account. The screenshots are the source of the preview page.
- `https://swolo-ui-preview-zq7m3b-preview.freebuff.site` redeployed with the new screens; root, `app.js` and screen images answer 200. The same page and its 12 screenshots live in the repo at `docs/preview/`, so the evidence does not depend on the deployed copy.

**Not verified**

- iOS was not compiled, launched or rendered: this host has no Xcode or Swift toolchain. The Swift changes are source-reviewed only (`SignedInView.swift`, `ProfileView.swift`, `SwoloComponents.swift`, `SwoloDesignSystem.swift`, `DiscoverView.swift`).
- The iOS Explore sections open as sheets and the account card presents sheets; neither was exercised.
- The map stays empty in test mode; there is no style server.
- Rendering was checked on one emulator size (720×1600 at density 300), not on tablets, large font scales or other devices.

## 23. Editorial style pass — 2026-12-12

Transfer of the owner-approved profile study to every screen (ADR-071); no functional change.

**Implemented**

- Shared tokens on both platforms: ink `#0A0A0B`, panel `#111112`, raised `#17171A`, paper `#ECE8DF`, tan `#C2B39A`, wine `#4B1B1E`, serif display, mono metadata, tabular numerals; radii 14/9/6; control height 44; bottom inset 96.
- Shared components: serif masthead with hairline, flat panels, paper and hairline controls, mono chips, tan-ringed `SwoloCrestAvatar`, four-tone `SwoloPosterTile`, fixed five-target bottom bar with an outlined centre control.
- Profile rebuilt to the approved composition on iOS (`ProfileView.swift`) and Android (`ProfileScreen.kt`): handle bar, ringed portrait, a count row, a tan print tile with the member's real season counts, serif name, location, bio, two actions and a horizontal index of live destinations.
- Outliers moved onto the tokens: iOS auth panel, feed header and post actions, feed notice, message cards/bubbles/composer, community badges, trainer and event badges, settings actions and Moments media; Android filter chips, post actions, danger action, auth badge and Moments media.
- Email verification is no longer drawn as an identity check mark. The photo-picker target is 44 pt on both platforms. The Android bottom inset is 116 dp to clear 3-button navigation.
- `docs/DESIGN_SYSTEM.md` rewritten; ADR-071 records the decision.

**Evidence**

- `apps/android`: `./gradlew :app:assembleDebug` — `BUILD SUCCESSFUL`, 483 tasks; `:core:ui` and every feature module compile.

**Not verified**

- iOS was not compiled, launched or rendered: this host has no Xcode or Swift toolchain.
- The new Android style was not rendered: the emulator binary needs X11 libraries that are absent, and user-level package installation cannot add them. No screenshots exist for the native transfer.
- The profile study itself was rendered and inspected at four widths before approval; the native screens are a translation of its tokens, not a pixel copy.
- Visual acceptance against the study needs the owner or a device run (KI-51).

---

## 24. Remote mobile preview and UI testing — 2026-12-17

Zero-cost, GitHub-hosted build, launch, Maestro UI walkthrough and combined screenshot gallery for the real native apps. No SDK, JDK, Xcode, Android Studio or emulator is installed on the owner's PC or in a persistent workspace, and no paid service is used.

**Implemented**

- `ios.yml` — `build` job (Swift package tests, Debug Simulator build, ad hoc signing when possible, artifacts `SwoloApp-ios-simulator` and `SwoloApp-ios-xcode-log`), `publish` job (`ios-simulator-latest`), and `launch` job **Simulator UI test and screenshots**: boots an iPhone Simulator, starts the test-only Python fixture API (`scripts/mobile-fixture/fake_api_server.py`) on `localhost:3000`, installs the Debug build, runs 11 Maestro flows (`.maestro/flows/ios/`) and uploads the 7-day `ios-preview` artifact. Flows are order-independent: flows 02–11 call `subflows/sign-in.yaml`, flow 01 signs out through the UI when an earlier flow already signed in, and no flow uses `clearState`.
- `android.yml` — `build` job (SDK 36, `assembleDebug`, `assembleClosedTest`, `assembleRelease`, unit tests, lint, architecture) and `emulator` job **Emulator UI test and screenshots**: builds the debug APK with `-Pswolo.demoMode=true`, boots a Pixel 6 / API 36 emulator, installs the APK, runs 4 Maestro flows (`.maestro/flows/android/`) and uploads the 7-day `android-preview` artifact.
- `mobile-preview.yml` — collects the newest completed preview artifact per platform, builds the combined gallery from `docs/preview/combined/` with `scripts/build-mobile-preview.mjs`, uploads `mobile-preview-gallery`, publishes the rolling `mobile-preview-latest` release (`mobile-preview.zip`), and deploys GitHub Pages only when the Pages API reports `build_type=workflow`.
- 14 shared screen IDs: `welcome`, `signin`, `feed`, `explore`, `explore-people`, `explore-places`, `explore-clubs`, `explore-events`, `explore-coaching`, `moments`, `messages`, `profile`, `checkins`, `account`.
- Test-only data: the iOS fixture server returns synthetic records and generated PNGs and logs `UNMATCHED` requests as warnings; Android uses the debug-only `DemoMode` TEST MODE. No production auth, endpoint, schema or release behaviour changed.
- Agent skills: `.agents/skills/swolo-mobile-qa/SKILL.md` and `.claude/skills/swolo-mobile-qa/SKILL.md` (identical), covering source inspection, compile, launch, UI interaction and visual inspection.
- App fixes found by the previews: Swift 6 `PhotosPicker` label closures in `ProfileView`, `MessagesView` and `FeedView`; Android TEST MODE sign-out (`demoEntered` in `SwoloApp.kt`); Android auth status-bar padding (`AuthScreen.kt`); iOS prominent-button contrast on Communities/Crews; Simulator builds skip the notification permission prompt (`SwoloApp.swift`; physical devices keep it).
- Flow hardening from hosted runs #38–#46: order-independent iOS flows with a shared sign-in subflow and no `clearState`; interactive keyboard swipe; uppercase Profile labels; three-part fixture token; optional `Not Now` tap for the iOS 18+ "Save Password?" sheet; one-time Maestro retry on XCUITest disconnect or 30 s snapshot timeout; 45 min Maestro step / 70 min launch job on `macos-26-intel` (the arm64 `macos-26` runner failed to start after 15 min of capacity queueing in run #45).

**Evidence**

- iOS #47 (run [50152117249](https://github.com/FredTheFork/swolofitness/actions/runs/50152117249), commit `6a4f3f1`): COMPLETED SUCCESS (31m 54s); 11/11 Maestro flows (9m 19s), 14/14 screenshots; all 14 visually inspected. Fixture log: one login POST, no `UNMATCHED` requests.
- Android #14 (run [50071031151](https://github.com/FredTheFork/swolofitness/actions/runs/50071031151), commit `9d3097a`): COMPLETED SUCCESS; `build` and `emulator` jobs passed; 4/4 Maestro flows, 14/14 screenshots. Android #16 (run [50093067487](https://github.com/FredTheFork/swolofitness/actions/runs/50093067487), commit `575e7e4`): COMPLETED SUCCESS; 4/4 flows, 14/14 screenshots; all 14 visually inspected.
- Combined gallery: `mobile-preview` #20 (run [50158261132](https://github.com/FredTheFork/swolofitness/actions/runs/50158261132)) — COMPLETED SUCCESS; both platforms passed with 14/14 screenshots each (iOS run 50152117249, commit `6a4f3f1`; Android run 50093067487, commit `575e7e4`; generated 2026-12-17T21:09:47Z).
- Release zip: <https://github.com/FredTheFork/swolofitness/releases/download/mobile-preview-latest/mobile-preview.zip> (works offline; unzip and open `index.html`).
- GitHub Pages: <https://fredthefork.github.io/swolofitness/> returns 404 until the one-time repository setting **Settings → Pages → Build and deployment → Source: GitHub Actions** is applied; `GITHUB_TOKEN` cannot apply it.

**Not verified**

- Physical devices, real camera/photo pickers, push delivery, store purchases, live realtime messaging, real Apple/Google sign-in, Dynamic Type extremes, tablet/landscape layouts, other simulator/emulator sizes and OS versions.
- iOS XCTest targets (`xcodebuild test`), a signed archive/TestFlight build and App Store validation.
- Real-backend flows on the native apps; the previews use synthetic fixture/TEST MODE data.
- Screens outside the 14 Maestro flows (onboarding, verification, safety, settings sub-sheets, empty/error states).
- A screenshot is one frame; it does not prove every button or error path.

---

## 21. Rules for updating this file

- Phase-level status values: `Not started`, `In progress`, `Blocked`, `Complete — awaiting approval`, `Accepted`, `Deferred`.
- Deliverable-level status must use the seven statuses in [`RELEASE_GATES.md`](RELEASE_GATES.md) §1. "Complete" without the matching evidence status is not allowed.
- A phase moves to `Complete` only with evidence listed in the Evidence column (commands and results, test counts, device observations, links to artefacts).
- **Never** mark a phase `Complete` because the code was written. `TESTING.md` defines what evidence means.
- When a phase is accepted by the owner, record the date and the acceptance scope.
