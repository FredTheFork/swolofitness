# SWOLO

**One place for the entire fitness community.** Find people who train the way you do, discover every kind of sport and activity, join clubs and crews, organise and attend real-world sessions, and keep the community around you after the session ends.

| | |
|---|---|
| Repository | `FredTheFork/swolofitness` |
| Product scope | International, community-based fitness and sports social network |
| Platforms | Native Apple iOS (Swift/SwiftUI) and native Android (Kotlin/Jetpack Compose) |
| Backend | One shared, centrally managed TypeScript/NestJS API + PostgreSQL/PostGIS |
| Current status | **Phase 1 architecture accepted. Phase 1.5 accepted. Phase 2 repository and local environment implemented; Codespaces-session, iOS-test and device verification are incomplete.** |
| Master specification | [`docs/PRODUCT_SPECIFICATION.md`](docs/PRODUCT_SPECIFICATION.md) |
| Last reviewed | 2026-12-09 |

---

## What SWOLO is

A social platform built around physical activity, not a fitness tracker. It connects individual members and training partners, running and cycling and martial-arts and yoga communities, gyms and studios and public facilities, personal trainers and coaches, and universities and local organisations.

The core loop is: **discover a person, place or community → connect → arrange or join something real → attend it → share what happened → discover the next thing.**

## What SWOLO is not

These are architectural exclusions with requirement identifiers, not preferences. Full set in [`docs/PRODUCT_SPECIFICATION.md`](docs/PRODUCT_SPECIFICATION.md) §1.3 (`EXC-01`…`EXC-08`).

- **Not a workout tracker.** No sets, reps, weight logging, calories, heart-rate, programmes or performance analytics.
- **Not a dating application.** Matching is on activity, availability, venue and social expectation — never on attractiveness or inferred protected characteristics.
- **Not a web application.** No consumer website or PWA. Only minimal compliance pages (privacy, support, account deletion) and a restricted internal moderation console.
- **Not a cross-platform-wrapped app.** No React Native, Flutter, Expo, Ionic, Capacitor, Cordova or WebView substitute for native functionality.
- **Not a demo.** No placeholder responses, decorative buttons, seeded fake people or locally-authoritative data in production paths.

## The three components

| Component | Path | Technology |
|---|---|---|
| iOS application | `apps/ios` | Swift, SwiftUI, Swift Concurrency, URLSession, Core Location, MapLibre Native, AVFoundation, UserNotifications, Keychain |
| Android application | `apps/android` | Kotlin, Jetpack Compose, Coroutines/Flow, Retrofit, Room, DataStore, CameraX, Play Services Location, MapLibre Native, FCM, Keystore |
| Shared backend | `backend/` | TypeScript (strict), NestJS modular monolith, PostgreSQL + PostGIS, Redis, provider ports (local filesystem/BullMQ/Mailpit; future S3/CDN/SQS), WebSockets |
| Infrastructure | `infrastructure/terraform` | **Future AWS production target**, provisioned only at Phase 18C; the local stack runs free today |
| Contracts | `contracts/openapi`, `contracts/websocket` | OpenAPI 3.1 REST contract + documented realtime event schema |

Both mobile applications are independently built for their own operating system and stay consistent **through the shared backend contract**, never through shared UI code.

## Zero-upfront-cost development

SWOLO is built and verified without paying for hosting, developer accounts, domains or third-party services. Development runs the real product locally: PostgreSQL/PostGIS, Redis, Mailpit, filesystem media, BullMQ jobs, self-hosted identity, the fake payment provider, log/test push and MapLibre. Authorised testers can reach the same backend over the LAN or a temporary Cloudflare Quick Tunnel. It also runs in a GitHub Codespace with the same Compose stack; see [`docs/CODESPACE_BACKEND.md`](docs/CODESPACE_BACKEND.md). AWS, Apple/Google distribution, Stripe, domains and licensed providers are activated only at **Phase 18B/18C**, after explicit owner approval.

The strategy, local stack, provider ports and release gates are authoritative in [`docs/COST_ZERO_DEVELOPMENT_PLAN.md`](docs/COST_ZERO_DEVELOPMENT_PLAN.md), [`docs/LOCAL_DEV_INFRASTRUCTURE.md`](docs/LOCAL_DEV_INFRASTRUCTURE.md), [`docs/PROVIDER_ADAPTERS.md`](docs/PROVIDER_ADAPTERS.md) and [`docs/RELEASE_GATES.md`](docs/RELEASE_GATES.md).

## See the apps without installing a toolchain

Two free GitHub-hosted workflows build the real native apps, open them on virtual phones and drive them with Maestro:

- **iOS** ([`ios.yml`](.github/workflows/ios.yml), macOS runner): compiles `SwoloApp` for the iPhone Simulator, starts a test-only local fixture API (`scripts/mobile-fixture/fake_api_server.py`), then Maestro signs in with synthetic data and captures the main screens.
- **Android** ([`android.yml`](.github/workflows/android.yml), Ubuntu runner): builds the debug APK, boots a Pixel emulator, installs the APK in the existing debug TEST MODE, then Maestro captures the same main screens.
- **Combined preview** ([`mobile-preview.yml`](.github/workflows/mobile-preview.yml)): collects the latest screenshots, uploads a 7-day `mobile-preview-gallery` artifact, publishes the rolling `mobile-preview-latest` release (`mobile-preview.zip`) and deploys to GitHub Pages when Pages is enabled with **Source: GitHub Actions**.

Gallery once Pages is enabled: <https://fredthefork.github.io/swolofitness/>. Offline fallback: download `mobile-preview.zip` from the [rolling release](https://github.com/FredTheFork/swolofitness/releases/tag/mobile-preview-latest), unzip it and open `index.html`.

Start either platform workflow from **Actions → workflow → Run workflow**, or push a change under `apps/ios/**` or `apps/android/**`. No Xcode, Android Studio, JDK, SDK or emulator is installed on the owner's PC. All preview data is synthetic: the iOS Debug build talks only to the runner-local fixture, and Android uses the debug-only TEST MODE. Details: [`docs/TESTING.md`](docs/TESTING.md) §2.3, [`scripts/mobile-fixture/README.md`](scripts/mobile-fixture/README.md), and the agent skill at [`.agents/skills/swolo-mobile-qa/SKILL.md`](.agents/skills/swolo-mobile-qa/SKILL.md) (mirrored at [`.claude/skills/swolo-mobile-qa/SKILL.md`](.claude/skills/swolo-mobile-qa/SKILL.md)).

## The rules

The complete, binding set — with the forbidden list and the auto-fail anti-patterns — is [`AGENTS.md`](AGENTS.md) §2, §3 and §11. The short version, which is enough to catch a bad decision early:

1. **Real functionality only.** Every button performs a real, server-authorised, persisted, tested operation.
2. **The backend is the source of truth.** Permissions, prices, capacity, membership and payment success are server-decided.
3. **Native, both platforms, one contract.** No shared UI code, no divergent request shapes.
4. **Safety before scale.** Reporting, blocking and moderation exist before public content does.
5. **No unverified claims.** "It compiles" is not "it works"; "it works" needs evidence.

## Start here

The canonical index — every document, what it is authoritative for, when it must be updated and which phases own it — is [`docs/README.md`](docs/README.md) §1. It is not repeated here, because a duplicate index is how documentation drifts.

Read in this order:

1. [`AGENTS.md`](AGENTS.md) — how to work here, and what is forbidden.
2. [`docs/PRODUCT_SPECIFICATION.md`](docs/PRODUCT_SPECIFICATION.md) — what we are building, with 253 requirement IDs.
3. [`docs/SYSTEM_ARCHITECTURE.md`](docs/SYSTEM_ARCHITECTURE.md) — the system view, linking the four deep architecture specifications.
4. [`docs/ROADMAP.md`](docs/ROADMAP.md) — the phase order, gates and sequencing strategy.
5. [`docs/PHASE_PROGRESS.md`](docs/PHASE_PROGRESS.md) — where the project actually is.
6. [`docs/phases/PHASE_02_REPOSITORY_AND_LOCAL_ENV.md`](docs/phases/PHASE_02_REPOSITORY_AND_LOCAL_ENV.md) — what Phase 2 delivered and what it could not verify.
7. [`docs/DEV_LOG.md`](docs/DEV_LOG.md) — what the last session did and left undone.

## Current status

**Phases 0–1.5 are accepted. Phases 2–19 are implemented through local verification; Phase 18A release preparation is complete but blocked on external accounts, signing and production services. Nothing is published or store-approved.**

The architecture specifications, the physical ERD, 67 ADRs and the machine-readable contracts exist. The pnpm monorepo contains native Xcode and Android projects, the NestJS API/realtime/worker processes, the local Compose stack, developer scripts and CI definitions. The database now has **150 application tables, 286 foreign keys, 26 migrations and PostGIS spatial indexes**. The backend covers identity and privacy; venues and PostGIS discovery; social graph, availability and explainable matching; clubs, crews, roles and channels; events, recurrence, capacity, waitlists and attendance; realtime messaging; feed and media; check-ins and Moments; trainer marketplace and payments; notifications, search and personalised discovery; safety, moderation, appeals and privacy operations. Search and discovery, notification push and feature flags have real enforcement, not decorative UI.

The OpenAPI contract validates at **163 paths / 207 operations / 103 schemas**. Local evidence is green: **68/68 integration tests, 29/29 unit tests, typecheck, lint, contract, architecture and documentation checks**. Android `:app:assembleDebug` and `:app:bundleRelease` pass; the release AAB is **unsigned** without the owner's upload key. The iOS app has equivalent SwiftUI surfaces and now **compiles, packages and launches** as a simulator app in free hosted GitHub Actions; its XCTest targets are still unrun. APNs/FCM, real payments, physical-device behaviour, store review and production-scale load remain unverified. Full status and blockers: [`docs/PHASE_PROGRESS.md`](docs/PHASE_PROGRESS.md), [`docs/QA_REPORT.md`](docs/QA_REPORT.md) and [`docs/RELEASE_READINESS.md`](docs/RELEASE_READINESS.md).

The product scope is unchanged. Paid infrastructure and developer accounts are deferred to the launch gates; no account, domain, Stripe key or AWS resource is needed to build or verify the product locally.

The backend product surface is implemented and exercised by the integration suite. The iOS simulator build and launch pass in free hosted GitHub Actions, and the CI workflows pass. The Docker Compose stack and its integration suite pass in the hosted `backend.yml` local-stack job; iOS XCTest, the tunnel and physical-device launches have **not** been executed. Migrations, the integration suite and all four processes have been exercised against native PostgreSQL/PostGIS and Redis. Local load reached 100 concurrent clients with zero errors, but discovery p95 exceeded 300 ms at that point; this is a measured ceiling, not a production capacity claim. Nothing here is production-ready.

The authoritative scoreboard, with gates and evidence, is [`docs/PHASE_PROGRESS.md`](docs/PHASE_PROGRESS.md). The Phase 2 record states exactly what was and was not verified.

## Repository layout

The folders below exist. The native projects contain the feature screens described above; the backend exposes the Phase 3–11 domain endpoints, health checks, runtime configuration and the authenticated realtime transport.

```
swolofitness/
  apps/ios/            native Swift/SwiftUI application
  apps/android/        native Kotlin/Compose application
  apps/support-web/    static legal/support pages (Phase 15/18B; not a consumer web app)
  backend/api/         NestJS HTTP API
  backend/realtime/    WebSocket gateway process
  backend/workers/     background job consumers
  contracts/openapi/   versioned OpenAPI specification
  contracts/websocket/ realtime event schemas
  backend/db/          forward-only SQL migrations
  infrastructure/      Terraform location (future production; not provisioned before 18C)
  .local/              gitignored local media, exports and backups
  docs/
    architecture/      iOS, Android, backend and infrastructure specifications
    phases/            brief and execution record per phase
  scripts/             developer and CI scripts
  testing/             cross-cutting test harnesses and fixtures
```

## Working agreement

Development proceeds **phase by phase**, with the product owner approving each phase before the next begins. Within a phase, work is sliced into **vertically complete increments** — schema, API, both native clients and tests for one capability — rather than a horizontal layer at a time. See [`docs/ROADMAP.md`](docs/ROADMAP.md) §3.

> Every future feature, developer and agent follows the same master specification, so the iOS application, the Android application and the backend never drift into three disconnected projects.
