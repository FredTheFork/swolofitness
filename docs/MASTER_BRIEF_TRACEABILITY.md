# SWOLO — Master Brief Traceability

| | |
|---|---|
| Status | Phase 2 reference; living document |
| Last reviewed | 2026-12-06 |
| Authority | Maps the owner's master brief Parts 2–4 to the documents that own each requirement. It does not restate or override those documents |
| Companions | [`PRODUCT_SPECIFICATION.md`](PRODUCT_SPECIFICATION.md), [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md), [`ROADMAP.md`](ROADMAP.md), [`CONVENTIONS.md`](CONVENTIONS.md) |
| Source | Owner's master implementation plan, Parts 2 (mandatory technical architecture), 3 (global implementation rules) and 4 (complete product functionality) |

---

## 1. How to use this document

This is an **audit index**, not a second specification. When a clause and a linked document disagree, the linked document wins and the discrepancy is logged in [`KNOWN_ISSUES.md`](KNOWN_ISSUES.md).

**Coverage vocabulary** — used only in this document:

| Term | Meaning |
|---|---|
| **Owned** | A named requirement ID or architecture section states the behaviour and its acceptance criteria |
| **Specified** | The architecture or phase plan defines the design, but the implementation belongs to a later phase |
| **Adapted** | The intent is preserved through a documented, deliberate alternative (usually zero-cost or native-platform related) |
| **Deferred** | A production service, paid account or credential is deliberately not active yet; the adapter/port and activation gate are documented |
| **Open** | A genuine gap in the current documentation set; see §6 |

**What this document deliberately does not do**

- It does not copy acceptance criteria, schemas or endpoint lists. Those exist once, in the owning document.
- It does not claim that a phase is complete. Implementation evidence lives in [`PHASE_PROGRESS.md`](PHASE_PROGRESS.md); the phase owning each requirement is in [`PRODUCT_SPECIFICATION.md`](PRODUCT_SPECIFICATION.md).
- It does not authorise any paid service. The zero-cost rules in [`COST_ZERO_DEVELOPMENT_PLAN.md`](COST_ZERO_DEVELOPMENT_PLAN.md) §3 remain binding.

---

## 2. Mandatory technical architecture

### 2.1 Native iOS application

| Brief clause | Where it is owned | Coverage | Notes |
|---|---|---|---|
| Swift, SwiftUI, Swift Concurrency | [`architecture/IOS_ARCHITECTURE.md`](architecture/IOS_ARCHITECTURE.md) §2, §4 | Owned | Swift 6 language mode, strict concurrency, `@Observable` `@MainActor` view models |
| `URLSession` networking | [`architecture/IOS_ARCHITECTURE.md`](architecture/IOS_ARCHITECTURE.md) §7 | Owned | Hand-written policy over generated DTOs; transport protocol testable |
| Core Location, foreground and in-context | [`architecture/IOS_ARCHITECTURE.md`](architecture/IOS_ARCHITECTURE.md) §13; [`PRIVACY.md`](PRIVACY.md) §4 | Owned | `whenInUse`, single-shot fixes; no continuous tracking |
| MapKit or a selected native mapping SDK | [`architecture/IOS_ARCHITECTURE.md`](architecture/IOS_ARCHITECTURE.md) §2; ADR-061 in [`DECISIONS.md`](DECISIONS.md) | Adapted | MapLibre Native is the selected native SDK; no Google Maps billing dependency |
| AVFoundation camera and dual-camera capability | [`architecture/IOS_ARCHITECTURE.md`](architecture/IOS_ARCHITECTURE.md) §12; CHK-07 in [`PRODUCT_SPECIFICATION.md`](PRODUCT_SPECIFICATION.md) §14 | Owned | Multi-camera probe plus first-class sequential fallback |
| UserNotifications and APNs | [`architecture/IOS_ARCHITECTURE.md`](architecture/IOS_ARCHITECTURE.md) §14 | Owned | APNs activation is an 18B dependency; local notification path is testable |
| Keychain for sensitive credentials | [`architecture/IOS_ARCHITECTURE.md`](architecture/IOS_ARCHITECTURE.md) §10 | Owned | Access token memory-only; refresh token device-bound in Keychain |
| SwiftData or SQLite-backed persistence | [`architecture/IOS_ARCHITECTURE.md`](architecture/IOS_ARCHITECTURE.md) §9; ADR-032 in [`DECISIONS.md`](DECISIONS.md) | Adapted | GRDB over SQLite; chosen for explicit SQL, migrations and testability |
| Background capability only where justified | [`architecture/IOS_ARCHITECTURE.md`](architecture/IOS_ARCHITECTURE.md) §17; [`PRIVACY.md`](PRIVACY.md) §4 | Owned | Uploads and explicit user actions; no background location schedule inference |
| Actual Xcode project capable of compiling | [`ROADMAP.md`](ROADMAP.md) §4 Phase 2; `apps/ios/` (created in Phase 2) | Specified | Build evidence is required by [`TESTING.md`](TESTING.md) §7; a Mac is required and absence is recorded, never claimed |
| Lifecycle, permissions, navigation, errors, storage, caching and offline recovery | [`architecture/IOS_ARCHITECTURE.md`](architecture/IOS_ARCHITECTURE.md) §5, §10–§17 | Owned | Four-state load model, typed routes, retry and outbox semantics |
| Modular separation: presentation, application, domain, data, networking, platform, persistence, auth, features | [`architecture/IOS_ARCHITECTURE.md`](architecture/IOS_ARCHITECTURE.md) §3–§4; [`CONVENTIONS.md`](CONVENTIONS.md) §3 | Owned | Feature packages cannot import one another; compiler-enforced module graph |
| SwiftUI is presentation, not architecture | [`architecture/IOS_ARCHITECTURE.md`](architecture/IOS_ARCHITECTURE.md) §4; [`CONVENTIONS.md`](CONVENTIONS.md) §3 | Owned | Views are stateless; repositories and use cases own behaviour |

### 2.2 Native Android application

| Brief clause | Where it is owned | Coverage | Notes |
|---|---|---|---|
| Kotlin, Jetpack Compose, Coroutines, Flow | [`architecture/ANDROID_ARCHITECTURE.md`](architecture/ANDROID_ARCHITECTURE.md) §2, §4 | Owned | Compose + Material 3 defaults; explicit API mode in libraries |
| Jetpack architecture components | [`architecture/ANDROID_ARCHITECTURE.md`](architecture/ANDROID_ARCHITECTURE.md) §4, §9 | Owned | ViewModel, lifecycle-aware state, Room, DataStore |
| Retrofit or an appropriate native HTTP client | [`architecture/ANDROID_ARCHITECTURE.md`](architecture/ANDROID_ARCHITECTURE.md) §7 | Owned | Retrofit + OkHttp + kotlinx.serialization, generated DTOs |
| CameraX | [`architecture/ANDROID_ARCHITECTURE.md`](architecture/ANDROID_ARCHITECTURE.md) §12 | Owned | Concurrent-camera capability probe and sequential fallback |
| Android Location Services | [`architecture/ANDROID_ARCHITECTURE.md`](architecture/ANDROID_ARCHITECTURE.md) §13 | Owned | Foreground, in-context permission; manual search remains available |
| Native Android mapping SDK | [`architecture/ANDROID_ARCHITECTURE.md`](architecture/ANDROID_ARCHITECTURE.md) §2; ADR-061 in [`DECISIONS.md`](DECISIONS.md) | Adapted | MapLibre Native; configurable style/tile source |
| Firebase Cloud Messaging | [`architecture/ANDROID_ARCHITECTURE.md`](architecture/ANDROID_ARCHITECTURE.md) §14; [`PROVIDER_ADAPTERS.md`](PROVIDER_ADAPTERS.md) §4.5 | Adapted | FCM where a free Firebase project is available; log adapter otherwise. In-app notification records remain authoritative |
| Android Keystore | [`architecture/ANDROID_ARCHITECTURE.md`](architecture/ANDROID_ARCHITECTURE.md) §10 | Owned | Refresh token encrypted at rest with Keystore-backed key |
| Room for local persistence | [`architecture/ANDROID_ARCHITECTURE.md`](architecture/ANDROID_ARCHITECTURE.md) §9; ADR-033 in [`DECISIONS.md`](DECISIONS.md) | Owned | Separate cache and durable state databases |
| DataStore for preferences | [`architecture/ANDROID_ARCHITECTURE.md`](architecture/ANDROID_ARCHITECTURE.md) §9, §18 | Owned | Preferences and small config only |
| Actual Android Studio project capable of signed distribution | [`ROADMAP.md`](ROADMAP.md) §4 Phase 2; `apps/android/` (created in Phase 2) | Specified | Release signing and AAB evidence belong to 18A/18B; CI compiles the debug variant |
| Lifecycle, permissions, navigation, networking, storage, caching, errors and recovery | [`architecture/ANDROID_ARCHITECTURE.md`](architecture/ANDROID_ARCHITECTURE.md) §5, §9–§17 | Owned | Typed routes, Paging, outbox, WorkManager, error mapping |
| Modular separation: presentation, domain, data, repository, platform | [`architecture/ANDROID_ARCHITECTURE.md`](architecture/ANDROID_ARCHITECTURE.md) §3–§4; [`CONVENTIONS.md`](CONVENTIONS.md) §4 | Owned | Feature modules are independent; convention plugins enforce settings |

### 2.3 Shared backend

| Brief clause | Where it is owned | Coverage | Notes |
|---|---|---|---|
| One shared backend for both applications | [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md) §2–§4; [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md) §1 | Owned | One codebase, three deployable processes; no client-specific API |
| TypeScript and NestJS | [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md) §1.1; ADR-002 in [`DECISIONS.md`](DECISIONS.md) | Owned | Strict TypeScript, NestJS modular monolith |
| Node.js active LTS | [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md) §1.1 | Owned | Node.js 24 is the runtime baseline; the version is pinned by the repository toolchain and the container image |
| PostgreSQL and PostGIS | [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) §1, §9; ADR-003 in [`DECISIONS.md`](DECISIONS.md) | Owned | Authoritative relational store; PostGIS geography and GiST indexes |
| Redis for cache, rate limits and realtime state | [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md) §9, §13; ADR-005 in [`DECISIONS.md`](DECISIONS.md) | Owned | Never a system of record |
| Amazon S3 and CloudFront media delivery | [`architecture/INFRASTRUCTURE.md`](architecture/INFRASTRUCTURE.md) §5.3, §3.2; [`PROVIDER_ADAPTERS.md`](PROVIDER_ADAPTERS.md) §2, §8 | Deferred | Local filesystem adapter now; S3/CloudFront activate at 18C behind `ObjectStoragePort` |
| SQS or equivalent managed queue | [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md) §6.3; [`PROVIDER_ADAPTERS.md`](PROVIDER_ADAPTERS.md) §4.2 | Adapted | BullMQ on Redis locally; SQS adapter at 18C behind `JobQueue` |
| ECS Fargate or equivalent container infrastructure | [`architecture/INFRASTRUCTURE.md`](architecture/INFRASTRUCTURE.md) §4; [`DEPLOYMENT.md`](DEPLOYMENT.md) §2.2 | Deferred | Production target only; not provisioned before 18C |
| CloudWatch and OpenTelemetry | [`architecture/INFRASTRUCTURE.md`](architecture/INFRASTRUCTURE.md) §8; [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md) §14 | Deferred | Structured local logs/OTLP now; CloudWatch at 18C |
| Managed authentication, preferably Cognito or equivalent | [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md) §7; ADR-007 in [`DECISIONS.md`](DECISIONS.md) | Adapted | Self-hosted identity with Argon2id, rotating refresh sessions, verification and recovery. Cognito is not required |
| Modular monolith, not dozens of microservices | [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md) §1, §16; ADR-002 | Owned | 20 bounded contexts, 27 modules, independently scalable processes |
| Modules separable into services later without rewrite | [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md) §4.1, §16 | Owned | Contract packages, owned tables, event seams and extraction triggers |

### 2.4 API architecture

| Brief clause | Where it is owned | Coverage | Notes |
|---|---|---|---|
| Centralised, versioned API | [`API_SPECIFICATION.md`](API_SPECIFICATION.md) §1, §12; [`contracts/openapi/swolo.v1.yaml`](../contracts/openapi/swolo.v1.yaml) | Owned | `/v1`, additive evolution, deprecation rules |
| REST for normal operations | [`API_SPECIFICATION.md`](API_SPECIFICATION.md) §8; ADR-009 in [`DECISIONS.md`](DECISIONS.md) | Owned | 235 paths, 291 operations |
| WebSocket for genuine realtime | [`API_SPECIFICATION.md`](API_SPECIFICATION.md) §10; [`contracts/websocket/events.schema.json`](../contracts/websocket/events.schema.json) | Owned | Authenticated protocol, ordering, resume and close codes |
| Single OpenAPI specification with endpoints, requests, responses, auth, permissions, validation, errors, pagination, rate limits and versioning | [`API_SPECIFICATION.md`](API_SPECIFICATION.md) §1–§7, §13; [`contracts/README.md`](../contracts/README.md) | Owned | Auth, capability, validation, problem+json, cursor pagination and limits are normative |
| Both clients follow the contract; no divergent request shapes | [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md) §7; [`CONVENTIONS.md`](CONVENTIONS.md) §5 | Owned | Generated Swift/Kotlin models; hand-written transport only |
| Generate or maintain consistent API clients | [`contracts/README.md`](../contracts/README.md) §generation; [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md) §7 | Owned | OpenAPI Generator for models; drift checked in CI |
| Backend validates every request and never trusts the client for permissions, ownership, prices, identity or access | [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md) §7–§8; [`SECURITY.md`](SECURITY.md) §5 | Owned | Guards, capability scopes, server-side pricing and object-level authorisation |

### 2.5 Primary database

| Brief clause | Where it is owned | Coverage | Notes |
|---|---|---|---|
| PostgreSQL is authoritative | [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) §1; ADR-003 in [`DECISIONS.md`](DECISIONS.md) | Owned | Every business fact is recoverable from PostgreSQL |
| PostGIS for venue discovery, nearby activities, distance, geographical filtering, event discovery and regional search | [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) §9; VEN-01–VEN-14 in [`PRODUCT_SPECIFICATION.md`](PRODUCT_SPECIFICATION.md) §6 | Owned | `geography(Point,4326)`, GiST, bbox-before-radius rule |
| Relational constraints, foreign keys, indexes, migrations, transactions and database integrity | [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) §4–§18; [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md) §6.1 | Owned | Forward-only numbered migrations; constraints cover capacity, bookings, uniqueness and ownership |
| Redis never the only location for important data | [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md) §13; ADR-005 | Owned | Cache miss must be recoverable from PostgreSQL |
| All significant operations recoverable and consistent | [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md) §6.1–§6.2 | Owned | Unit of work, transactional outbox, idempotent consumers |

### 2.6 Real-time infrastructure

| Brief clause | Where it is owned | Coverage | Notes |
|---|---|---|---|
| Direct messaging, group chats and club channels | MSG-01–MSG-17 in [`PRODUCT_SPECIFICATION.md`](PRODUCT_SPECIFICATION.md) §11 | Owned | Conversation types, membership and channel permissions |
| Live delivery, typing and optional presence | [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md) §9; [`API_SPECIFICATION.md`](API_SPECIFICATION.md) §10.3 | Owned | Redis pub/sub fan-out; presence is optional and privacy-controlled |
| Event updates, attendance changes, booking availability and live community activity | [`API_SPECIFICATION.md`](API_SPECIFICATION.md) §10.3; EVT-05/EVT-07/EVT-08 and TRN-07/TRN-08 | Owned | Event catalogue and server-side capacity/booking rules |
| Persist messages and important events in PostgreSQL | [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md) §6.2, §9.2; [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) §11 | Owned | Conversation sequence, message rows and outbox in one transaction |
| WebSockets live, APNs/FCM device notifications | [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md) §9, §12; MSG-12 | Owned | Push is a notification adapter; APNs activation at 18B, FCM optional/free |
| Reconnection, offline recovery, ordering, duplicate prevention, acknowledgement and authentication | [`API_SPECIFICATION.md`](API_SPECIFICATION.md) §10.1–§10.4; MSG-06–MSG-08, MSG-17 | Owned | Cursor resume, client idempotency keys, per-conversation sequence, heartbeat |
| No polling loop as the permanent realtime solution | [`PRODUCT_SPECIFICATION.md`](PRODUCT_SPECIFICATION.md) §11 MSG-06; [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md) §1 | Owned | Explicit prohibition; HTTP remains for history and cold start |

### 2.7 Media infrastructure

| Brief clause | Where it is owned | Coverage | Notes |
|---|---|---|---|
| Secure uploads, signed URLs and server-side ownership validation | [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md) §10; [`API_SPECIFICATION.md`](API_SPECIFICATION.md) §11; MED-01–MED-11 in [`PRODUCT_SPECIFICATION.md`](PRODUCT_SPECIFICATION.md) §12 | Owned | Upload tickets are HMAC-signed, single-use, owner-bound and expiring |
| File-type validation and size limits | [`SECURITY.md`](SECURITY.md) §7; MED requirements | Owned | Server-side content sniffing, not extension trust; per-kind quotas |
| Image resizing, thumbnail generation and metadata extraction | [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md) §10; [`PROVIDER_ADAPTERS.md`](PROVIDER_ADAPTERS.md) §4.1 | Owned | `sharp` variants; EXIF/GPS stripped from served originals |
| Video transcoding and playback compatibility | [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md) §10; [`PROVIDER_ADAPTERS.md`](PROVIDER_ADAPTERS.md) §4.1 | Owned | `ffmpeg` worker with duration/size caps; transcoding is CPU work outside API |
| CDN delivery | [`architecture/INFRASTRUCTURE.md`](architecture/INFRASTRUCTURE.md) §3.2; [`PROVIDER_ADAPTERS.md`](PROVIDER_ADAPTERS.md) §8 | Deferred | Local filesystem delivery now; CloudFront/signed media at 18C |
| Upload progress, failure recovery, deletion and lifecycle policies | [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md) §10; MED requirements | Owned | Resumable client upload, sweep jobs, deletion of originals and variants |
| Content moderation and access-controlled media | [`SECURITY.md`](SECURITY.md) §7; SAF-03; [`PRIVACY.md`](PRIVACY.md) §5 | Owned | Screening before public distribution; viewer-authorised delivery |
| No database blobs for media | [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) §12; [`CONVENTIONS.md`](CONVENTIONS.md) §2 | Owned | Metadata only in PostgreSQL; bytes in object storage |

### 2.8 Environment separation

| Brief clause | Where it is owned | Coverage | Notes |
|---|---|---|---|
| Independent local, testing, staging and production environments | [`COST_ZERO_DEVELOPMENT_PLAN.md`](COST_ZERO_DEVELOPMENT_PLAN.md) §2; [`DEPLOYMENT.md`](DEPLOYMENT.md) §1; ADR-057 in [`DECISIONS.md`](DECISIONS.md) | Adapted | Three classes: local (A), closed-test (B), production (C). CI is a disposable run of A. `staging` is retired |
| Never allow development data, accounts, credentials or debug configuration into production | [`SECURITY.md`](SECURITY.md) §7.1; [`DEPLOYMENT.md`](DEPLOYMENT.md) §1, §7 | Owned | Startup guards refuse production with local/fake drivers, seed flags or MFA bypass |
| Environment variables and a proper secrets manager | [`EXTERNAL_SERVICES.md`](EXTERNAL_SERVICES.md) §2; [`SECURITY.md`](SECURITY.md) §6; ADR-063 | Owned | `.env.local` locally; Secrets Manager and injected task secrets in production |
| No committed keys, certificates, private keys, database credentials or signing credentials | [`AGENTS.md`](../AGENTS.md) R11; [`SECURITY.md`](SECURITY.md) §6; [`CONVENTIONS.md`](CONVENTIONS.md) §1 | Owned | Secret scanning is a CI gate; signing material stays outside the repository |
| Development, test, staging and production isolation | [`DEPLOYMENT.md`](DEPLOYMENT.md) §1 | Adapted | Closed-test replaces standing staging; it is the local stack over a scoped tunnel, test accounts only |

---

## 3. Global implementation rules

### 3.1 Repository inspection

| Brief clause | Where it is owned | Coverage | Notes |
|---|---|---|---|
| Inspect the complete repository before changes | [`AGENTS.md`](../AGENTS.md) §5, §6; [`ROADMAP.md`](ROADMAP.md) §1 | Owned | Session-start protocol and phase execution protocol |
| Identify applications, services, configurations and dependencies | [`AGENTS.md`](../AGENTS.md) §5; [`PHASE_PROGRESS.md`](PHASE_PROGRESS.md) | Owned | Phase audit record and current-state authority |
| Identify unfinished functionality and reuse opportunities | [`AGENTS.md`](../AGENTS.md) §6; [`KNOWN_ISSUES.md`](KNOWN_ISSUES.md) | Owned | Current defects, accepted limitations and owners |
| Identify architectural conflicts and duplicated functionality | [`CONVENTIONS.md`](CONVENTIONS.md) §1.1; [`AGENTS.md`](../AGENTS.md) R9 | Owned | One owner per fact/table; CI import boundaries |
| Check the current build status | [`TESTING.md`](TESTING.md) §7; [`PHASE_PROGRESS.md`](PHASE_PROGRESS.md) | Owned | Per-commit and per-phase gates; unverified builds are recorded, not assumed |
| Do not delete or overwrite working functionality without a documented reason | [`AGENTS.md`](../AGENTS.md) R12; [`DECISIONS.md`](DECISIONS.md) | Owned | Recorded technical reason or ADR required |

### 3.2 Implementation discipline

| Brief clause | Where it is owned | Coverage | Notes |
|---|---|---|---|
| Implement phases in order; do not skip | [`AGENTS.md`](../AGENTS.md) R5; [`ROADMAP.md`](ROADMAP.md) §1, §4 | Owned | Critically-ordered gates; phase approval by owner |
| Do not start a later phase with unresolved critical errors | [`AGENTS.md`](../AGENTS.md) R5; [`TESTING.md`](TESTING.md) §7 | Owned | Phase gate includes build, tests and security criteria |
| No mock data, hardcoded responses, temporary arrays or decorative buttons | [`AGENTS.md`](../AGENTS.md) R1; [`CONVENTIONS.md`](CONVENTIONS.md) §10 | Owned | Real persistence and authorisation in every shipping path |
| No fake authentication or simulated payments in shipping builds | [`AGENTS.md`](../AGENTS.md) R1; ADR-060; [`PROVIDER_ADAPTERS.md`](PROVIDER_ADAPTERS.md) §4.4 | Adapted | Fake payment provider is a real local/test adapter, refused in production; test doubles are named and test-only |
| No locally stored chat messages as the authority | [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md) §9; MSG-06–MSG-08 | Owned | PostgreSQL is authoritative; local cache/outbox is non-authoritative |
| No placeholder API responses, static map pins or fake recommendations | [`AGENTS.md`](../AGENTS.md) R1; [`COST_ZERO_DEVELOPMENT_PLAN.md`](COST_ZERO_DEVELOPMENT_PLAN.md) §1 | Owned | Fixtures are test/demo data with a real local adapter, never a production substitute |
| Mocks only inside automated tests and unmistakably named | [`AGENTS.md`](../AGENTS.md) R1; [`TESTING.md`](TESTING.md) §11 | Owned | `Fake…`, `Stub…`, `…Fixture`; test data privacy rules |

### 3.3 Code quality

| Brief clause | Where it is owned | Coverage | Notes |
|---|---|---|---|
| Modular, maintainable, consistent, reusable and documented | [`CONVENTIONS.md`](CONVENTIONS.md) §1–§5, §9; [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md) §5 | Owned | Module boundaries, layering and documentation style |
| Properly typed | [`CONVENTIONS.md`](CONVENTIONS.md) §2–§4; [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md) §1.1 | Owned | Strict TypeScript, Swift 6 and Kotlin explicit API mode |
| Secure and testable | [`SECURITY.md`](SECURITY.md) §4–§9; [`TESTING.md`](TESTING.md) §2–§7 | Owned | Security controls and test layers are gates |
| Efficient | [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md) §13; [`TESTING.md`](TESTING.md) §9 | Owned | Bounded queries, indexes, p95 targets and query-plan evidence |
| Avoid enormous unrelated files; separate business logic from presentation | [`CONVENTIONS.md`](CONVENTIONS.md) §1; both client architecture §4 | Owned | File-size reason requirement; view/view-model/repository split |
| Avoid duplicated business rules across the two applications; enforce centrally | [`AGENTS.md`](../AGENTS.md) R2–R3; [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md) §7 | Owned | Backend owns rules; contract owns shapes; clients hold UX-only checks |

### 3.4 Testing requirements

| Brief clause | Where it is owned | Coverage | Notes |
|---|---|---|---|
| Every feature has appropriate testing | [`TESTING.md`](TESTING.md) §2, §7, §13; [`AGENTS.md`](../AGENTS.md) R7 | Owned | Test layers and phase evidence pack |
| Unit, integration, API, database, permission, native, UI, end-to-end, failure/recovery and security tests | [`TESTING.md`](TESTING.md) §2, §4, §10; [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md) §15 | Owned | Layer matrix names the tool and scope for each |
| Do not report a feature works merely because it compiles; it must be exercised | [`AGENTS.md`](../AGENTS.md) R7; [`TESTING.md`](TESTING.md) §1, §13 | Owned | Evidence is a recorded test/run/device log; compile alone is insufficient |
| Concurrency, duplicates, expired tokens, permissions and deletion tested | [`TESTING.md`](TESTING.md) §4, §10; [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) §10 | Owned | Capacity races, idempotency, permission matrix and deletion flows |
| Cross-platform consistency tested | [`TESTING.md`](TESTING.md) §5 | Owned | Same account, both platforms, same outcome |
| Failure injection and recovery | [`TESTING.md`](TESTING.md) §10 | Owned | DB/Redis/provider/network interruption scenarios |

### 3.5 Documentation

| Brief clause | Where it is owned | Coverage | Notes |
|---|---|---|---|
| Maintain `PRODUCT_SPECIFICATION.md` | [`PRODUCT_SPECIFICATION.md`](PRODUCT_SPECIFICATION.md) | Owned | 253 requirements with permanent IDs |
| Maintain `SYSTEM_ARCHITECTURE.md` | [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md) | Owned | System components, processes, data flows |
| Maintain `DATABASE_SCHEMA.md` | [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) | Owned | 146 application tables, 277 foreign keys, constraints, indexes and ownership; migrations are physical authority |
| Maintain `API_SPECIFICATION.md` | [`API_SPECIFICATION.md`](API_SPECIFICATION.md) | Owned | Contract conventions, endpoint catalogue and WS protocol |
| Maintain `SECURITY.md` | [`SECURITY.md`](SECURITY.md) | Owned | Threat model, controls and verification gates |
| Maintain `PRIVACY.md` | [`PRIVACY.md`](PRIVACY.md) | Owned | Data inventory, location, visibility, deletion and rights |
| Maintain `TESTING.md` | [`TESTING.md`](TESTING.md) | Owned | Test layers, gates, evidence and performance method |
| Maintain `DEPLOYMENT.md` | [`DEPLOYMENT.md`](DEPLOYMENT.md) | Owned | Environments, CI/CD, migrations, releases and DR |
| Maintain `DECISIONS.md` | [`DECISIONS.md`](DECISIONS.md) | Owned | Permanent, append-only ADR record |
| Maintain `KNOWN_ISSUES.md` | [`KNOWN_ISSUES.md`](KNOWN_ISSUES.md) | Owned | Defects, blockers and accepted limitations |
| Maintain `PHASE_PROGRESS.md` | [`PHASE_PROGRESS.md`](PHASE_PROGRESS.md) | Owned | Authoritative phase status and evidence |
| Update documents when implementation changes them | [`AGENTS.md`](../AGENTS.md) §7; [`docs/README.md`](README.md) §1 | Owned | Trigger → document matrix; stale docs are defects |
| Additional documents required by this repository | [`docs/README.md`](README.md) §1 | Owned | The brief's ten-document minimum is a subset; the index adds architecture, compliance, cost, providers and traceability |

### 3.6 Handling missing information

| Brief clause | Where it is owned | Coverage | Notes |
|---|---|---|---|
| Make a sensible, production-appropriate assumption, document it and continue | [`AGENTS.md`](../AGENTS.md) R10; [`ASSUMPTIONS.md`](ASSUMPTIONS.md) | Owned | Numbered assumptions with impact and confirmation state |
| Never invent external credentials, production keys, legal approval, trainer qualifications, payment confirmations or store approval | [`AGENTS.md`](../AGENTS.md) R10–R11; [`EXTERNAL_SERVICES.md`](EXTERNAL_SERVICES.md) | Owned | Providers are named, never faked; qualifications require verification |
| Never claim a successful external integration without evidence | [`AGENTS.md`](../AGENTS.md) R7; [`TESTING.md`](TESTING.md) §1; [`RELEASE_GATES.md`](RELEASE_GATES.md) §7 | Owned | Claim matrix and evidence statuses |
| Implement the integration properly and document exact remaining configuration | [`PROVIDER_ADAPTERS.md`](PROVIDER_ADAPTERS.md) §2–§8; [`EXTERNAL_SERVICES.md`](EXTERNAL_SERVICES.md) §2–§3 | Owned | Ports, drivers, env names, activation gates and deferred accounts |

---

## 4. Complete product functionality

The authoritative requirement tables, priorities and phase ownership are in [`PRODUCT_SPECIFICATION.md`](PRODUCT_SPECIFICATION.md). This section only maps the brief's capability headings to those requirements and the supporting architecture/data documents.

### 4.1 User accounts and profiles

| Brief capability | Requirement / design owner | Coverage | Implementation phase |
|---|---|---|---|
| Unique username, display name, picture, biography, general location | PRF-01–PRF-03; [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) §6 | Owned | 4 |
| Preferred activities, favourite sports, experience levels | PRF-04; ACT-05; [`PRODUCT_SPECIFICATION.md`](PRODUCT_SPECIFICATION.md) §5 | Owned | 4 |
| Training preferences, typical availability, social environment | PRF-05–PRF-06; [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) §6 | Owned | 4 |
| Favourite venues, privacy-controlled | PRF-07, VEN-13 | Owned | 5 |
| Connected users, clubs, crews, content, public events | PRF-08; SOC, CLB, FED, EVT requirements | Owned | 4–10 |
| Trainer status and verification information | TRN-01–TRN-04; IDN-14 | Owned | 4, 12 |
| Profile privacy: discoverability, messaging, visibility, availability, location | PRF-09–PRF-11; [`PRIVACY.md`](PRIVACY.md) §5 | Owned | 4 |
| Never publicly display full date of birth | IDN-09; [`SECURITY.md`](SECURITY.md) §3; [`PRIVACY.md`](PRIVACY.md) §6 | Owned | 4 |
| Complete profile and account management | IDN-01–IDN-17; PRF-01–PRF-14; [`API_SPECIFICATION.md`](API_SPECIFICATION.md) §8.1–§8.2 | Owned | 4 |

### 4.2 Activity and sport taxonomy

| Brief capability | Requirement / design owner | Coverage | Implementation phase |
|---|---|---|---|
| Broad coverage of gym, running, mind/flexibility, combat, cycling, water, team/racquet and other activities | ACT-01–ACT-02; Appendix A of [`PRODUCT_SPECIFICATION.md`](PRODUCT_SPECIFICATION.md) §25 | Owned | 3 |
| Hierarchical, centrally managed and expandable without client releases | ACT-01–ACT-03, ACT-06; [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) §8 | Owned | 3, 15 |
| New activity types, subcategories, tags and organiser specialisations | ACT-03, ACT-05, ACT-07; [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) §8 | Owned | 3, 8, 15 |
| No hardcoding in native modules | ACT-06; [`architecture/IOS_ARCHITECTURE.md`](architecture/IOS_ARCHITECTURE.md) §3; [`architecture/ANDROID_ARCHITECTURE.md`](architecture/ANDROID_ARCHITECTURE.md) §3 | Owned | 5 |
| Localisation and versioned delivery | ACT-04; [`API_SPECIFICATION.md`](API_SPECIFICATION.md) §8.3 | Owned | 16 |

### 4.3 Social connections

| Brief capability | Requirement / design owner | Coverage | Implementation phase |
|---|---|---|---|
| Follow, unfollow, connection request, accept/reject, remove | SOC-01–SOC-03; [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) §7 | Owned | 6 |
| Mutual connections, shared clubs and interests, recommendations | SOC-04, SOC-08; MAT-01–MAT-14 | Owned | 6 |
| Invite friends, share profiles, discoverability controls | SOC-09; PRF-09; [`architecture/IOS_ARCHITECTURE.md`](architecture/IOS_ARCHITECTURE.md) §5.2; [`architecture/ANDROID_ARCHITECTURE.md`](architecture/ANDROID_ARCHITECTURE.md) §5.2 | Owned | 4, 6 |
| Block users and keep following/connections distinct | SOC-05, SOC-06; [`SECURITY.md`](SECURITY.md) §5; [`PRIVACY.md`](PRIVACY.md) §5 | Owned | 6, 15 |
| Messaging privileges follow explicit access rules | SOC-03; MSG-02, MSG-05; [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md) §9.2 | Owned | 6, 9 |

### 4.4 Clubs and crews

| Brief capability | Requirement / design owner | Coverage | Implementation phase |
|---|---|---|---|
| Club creation, information, activity categories, operating area, privacy and rules | CLB-01–CLB-02; [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) §3.6 | Owned | 7 |
| Membership lifecycle, roles and server-enforced permissions | CLB-03–CLB-05; [`SECURITY.md`](SECURITY.md) §5 | Owned | 7 |
| Group messaging, channels, announcements and posts | CLB-06–CLB-10; MSG-01, MSG-10 | Owned | 9–10 |
| Club events, recurring schedules and attendance | CLB-08; EVT-01–EVT-17 | Owned | 8 |
| Crews with membership, chat, availability, sessions and history; optional club association | CLB-11–CLB-12 | Owned | 7, 9 |
| Community milestones and newcomer features | CLB-13–CLB-14 | Owned | 7 |
| Moderation, ownership transfer and deletion | CLB-15–CLB-16; SAF-07 | Owned | 7, 15 |
| Discovery with privacy-respecting search | CLB-17; [`PRIVACY.md`](PRIVACY.md) §5 | Owned | 7 |

### 4.5 Events and activities

| Brief capability | Requirement / design owner | Coverage | Implementation phase |
|---|---|---|---|
| Create and manage activities with full event fields | EVT-01; [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) §10 | Owned | 8 |
| Open Invites and fast creation | EVT-02 | Owned | 8 |
| Visibility and discovery | EVT-03, EVT-11; [`API_SPECIFICATION.md`](API_SPECIFICATION.md) §8.6 | Owned | 8 |
| Recurring events with DST-safe local scheduling | EVT-04; [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) §10.3 | Owned | 8 |
| Editing one instance or a series with change notifications | EVT-05 | Owned | 8 |
| RSVP states, join requests and separate attendance | EVT-06, EVT-10, EVT-17; [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) §10.4 | Owned | 8 |
| Capacity, waitlists and overbooking prevention | EVT-07–EVT-08; [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) §10.1–§10.2 | Owned | 8 |
| Cancellation cascades, paid events and post-event community | EVT-09, EVT-12, EVT-15 | Owned | 8, 13 |
| Event safety and participant visibility | EVT-13–EVT-14; SAF-08 | Owned | 8, 15 |
| Event-linked posts and shared albums | EVT-12; FED requirements | Owned | 8, 10 |

### 4.6 Social content

| Brief capability | Requirement / design owner | Coverage | Implementation phase |
|---|---|---|---|
| Image, video and text posts with captions | FED-01; [`PRODUCT_SPECIFICATION.md`](PRODUCT_SPECIFICATION.md) §13 | Owned | 10 |
| Comments, replies, reactions, saves and sharing | FED-04, FED-13 | Owned | 10 |
| Mentions, hashtags, user/club/venue/event/activity tagging | FED-01, FED-09, FED-11; [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) §13 | Owned | 10 |
| Feeds: home, following, club, crew, venue, profile and event | FED-02–FED-03, FED-08 | Owned | 10 |
| Visibility controls enforced by the backend | FED-05; PRF-10; [`PRIVACY.md`](PRIVACY.md) §5 | Owned | 10 |
| Reporting, takedown and moderation before public distribution | FED-06–FED-07; SAF-01, SAF-03; [`STORE_COMPLIANCE.md`](STORE_COMPLIANCE.md) §3 | Owned | 10, 15 |
| Complete media pipeline for posts | MED-01–MED-11; [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md) §10 | Owned | 10 |
| Content privacy and access-controlled media | [`PRIVACY.md`](PRIVACY.md) §5; [`SECURITY.md`](SECURITY.md) §7 | Owned | 10 |

### 4.7 Personal trainers

| Brief capability | Requirement / design owner | Coverage | Implementation phase |
|---|---|---|---|
| Professional registration and profile | TRN-01, TRN-04; [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) §3.12 | Owned | 12 |
| Verification workflow and verified/unverified display | TRN-02; ADM-02; [`SECURITY.md`](SECURITY.md) §5 | Owned | 12, 15 |
| Trainer discovery and search filters | TRN-03; NTF-07–NTF-10 | Owned | 12, 14 |
| Services, prices, availability and bookings | TRN-05, TRN-07–TRN-09; [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) §15 | Owned | 12 |
| Trainer-led communities and classes | TRN-06, TRN-09; CLB-01–CLB-17 | Owned | 12 |
| Reviews from completed interactions only | TRN-10; [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) §15 | Owned | 12 |
| Suspension/revocation cascade | TRN-11 | Owned | 12, 15 |
| Payment linkage without client confirmation | PAY-01–PAY-14; [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md) §9.4 | Owned | 13 |

### 4.8 Safety

| Brief capability | Requirement / design owner | Coverage | Implementation phase |
|---|---|---|---|
| Reporting every object with reason and evidence | SAF-01; [`API_SPECIFICATION.md`](API_SPECIFICATION.md) §8.12 | Owned | 15 |
| Blocking consistently across every module | SAF-02; SOC-05; [`SECURITY.md`](SECURITY.md) §5 | Owned | 6, 15 |
| Consent, privacy and discoverability controls | PRF-09; IDN-13; [`PRIVACY.md`](PRIVACY.md) §4–§5 | Owned | 4 |
| Content screening and moderation | SAF-03–SAF-06; [`PROVIDER_ADAPTERS.md`](PROVIDER_ADAPTERS.md) §4.7 | Owned | 10, 15 |
| Event transparency and real-world meeting safety | EVT-13; SAF-08 | Owned | 8, 15 |
| Account controls, suspension, bans and appeals | SAF-10–SAF-11; SAF-05; ADM-04 | Owned | 15 |
| Age policy and safeguarding | SAF-09; IDN-09; [`PRIVACY.md`](PRIVACY.md) §6 | Owned | 4, 15 |
| Data-subject rights, deletion and export | SAF-12; IDN-11–IDN-12; LEG-01–LEG-04; [`PRIVACY.md`](PRIVACY.md) §7–§8 | Owned | 4, 15 |
| Store-required UGC controls, contact and deletion resource | LEG-01–LEG-03; [`STORE_COMPLIANCE.md`](STORE_COMPLIANCE.md) §3 | Owned | 4, 15, 18B |

---

## 5. Deliberate adaptations

These are not defects. Each preserves the brief's intent through a documented zero-cost or engineering decision. Activation timing is governed by [`RELEASE_GATES.md`](RELEASE_GATES.md).

| ID | Brief expectation | Repository position | Why / authority |
|---|---|---|---|
| A-01 | Four environment classes: local, automated testing, staging, production | Three classes: local (A), closed-test (B), production (C); CI is a disposable run of A | Zero-cost amendment; a standing staging environment would add cost and credential surface for no unique test. ADR-057; [`COST_ZERO_DEVELOPMENT_PLAN.md`](COST_ZERO_DEVELOPMENT_PLAN.md) §2 |
| A-02 | AWS S3, CloudFront, SQS, ECS, RDS, ElastiCache active | Same production topology is the 18C target; local ports/adapters are used until activation | No paid resources before launch; domain code depends on ports. ADR-058, ADR-059, ADR-062; [`PROVIDER_ADAPTERS.md`](PROVIDER_ADAPTERS.md) §2 |
| A-03 | Managed authentication, preferably Cognito | Self-hosted identity: Argon2id credentials, rotating refresh sessions, email verification and recovery | Removes a hosted dependency and its cost; security requirements unchanged. ADR-007; [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md) §7 |
| A-04 | Cloud object storage, image/video processing and CDN | Local filesystem storage plus `sharp`/`ffmpeg` processing now; S3/CloudFront at 18C | Same `ObjectStoragePort` contract; local adapter passes contract tests. ADR-058; [`PROVIDER_ADAPTERS.md`](PROVIDER_ADAPTERS.md) §4.1 |
| A-05 | SQS or equivalent managed queue | BullMQ on Redis locally; SQS adapter at 18C | Queue semantics are preserved through `JobQueue`; no provider SDK in domain code. [`PROVIDER_ADAPTERS.md`](PROVIDER_ADAPTERS.md) §4.2 |
| A-06 | Native mapping SDK; brief suggests MapKit | MapKit on iOS, MapLibre on Android behind a view abstraction, configurable Android style/tile source | Avoids mandatory Google Maps billing and keeps shared backend semantics. ADR-068; [`architecture/IOS_ARCHITECTURE.md`](architecture/IOS_ARCHITECTURE.md) §2 |
| A-07 | SwiftData or SQLite-backed local persistence | GRDB (SQLite) on iOS | Explicit SQL, deterministic migrations and testability. ADR-032; [`architecture/IOS_ARCHITECTURE.md`](architecture/IOS_ARCHITECTURE.md) §9 |
| A-08 | Firebase Cloud Messaging for Android push | FCM when a free Firebase project exists; otherwise log adapter and in-app notification records | Push delivery is a port; no paid dependency and no fake success. [`PROVIDER_ADAPTERS.md`](PROVIDER_ADAPTERS.md) §4.5 |
| A-09 | Support web pages and a moderation console are permitted exceptions to native-only | Static legal/support/deletion pages plus a server-rendered staff console on a separate host; no consumer web app | Preserves native-only product surface and satisfies store obligations. EXC-03, ADR-052; [`STORE_COMPLIANCE.md`](STORE_COMPLIANCE.md) §3 |
| A-10 | Production credentials and accounts configured | Deferred; every provider is named with a port, local adapter and activation gate | Owner's zero-cost instruction; no credential is invented or committed. [`EXTERNAL_SERVICES.md`](EXTERNAL_SERVICES.md) §1 |
| A-11 | Age assurance appropriate to launch markets | Server-enforced 18+ gate from date of birth; full DOB never returned; no identity-document verification for members | Documented strategy in [`PRIVACY.md`](PRIVACY.md) §6 and A-25; market/legal review at 18B can require stronger assurance (G-02) |

---

## 6. Gap register

G-01 and G-02 are retained with their resolution so the audit trail is not lost. G-03 and G-04 are deferred activation items, not open defects; the adaptations in §5 are tracked, not treated as gaps.

| ID | Severity | Clause | Gap | Effect | Resolution owner / next step |
|---|---|---|---|---|---|
| G-01 | **Resolved** (2026-12-06) | Part 2.8 / Part 4.8; LEG-01–LEG-03 | The supporting web pages had no owned monorepo location | Privacy, support and deletion pages could have been built ad hoc | Allocated to `apps/support-web/` as static compliance pages (not a consumer app), recorded in `CONVENTIONS.md` §1 and `docs/README.md`; built in Phase 15/18B |
| G-02 | **Resolved as documented adaptation** (2026-12-06) | Part 4.1 / Part 4.8; IDN-09, SAF-09 | The age-assurance strategy beyond self-declared date of birth was undefined | A launch market could expect stronger assurance | Strategy recorded in [`PRIVACY.md`](PRIVACY.md) §6 and A-25: server-enforced 18+ date-of-birth gate, no identity documents, no claim of verification. Legal/market review at 18B; stronger assurance is a scoped Phase 4 change. |
| G-03 | **Deferred** | Part 2.3 / Part 2.7 | Production adapters for S3, CloudFront, SQS, SES/email, licensed places/moderation and push are specified but intentionally unexercised until 18C | Local behaviour is real, but production parity is not yet evidenced | Engineering at 18C: run the shared adapter contract suite against each provider; recorded in `RELEASE_GATES.md` §5.2. Not a Phase 2 blocker |
| G-04 | **Deferred** | Part 2.8 / Part 3.4 | The external account-deletion page cannot be verified before a domain exists (Q-09, A-30, KI-11) | Play Console declaration and page flow remain unchecked until 18B | Owner at 18B: register the domain, publish the page, verify the full request flow; tracked in `KNOWN_ISSUES.md` |

---

## 7. Audit checklist

Use this when reviewing a phase or a contract change:

- [ ] Every clause in Parts 2–4 has a row in §2–§4, or is named in §5–§6.
- [ ] The linked document actually contains the requirement/behaviour, not just a similar heading.
- [ ] No row claims implementation; evidence is checked in [`PHASE_PROGRESS.md`](PHASE_PROGRESS.md).
- [ ] Every deferred provider has a port, local adapter, startup guard and activation gate.
- [ ] No paid service, credential or account is required by the phase being reviewed.
- [ ] Native-only is intact: no React Native, Flutter, Expo, PWA, WebView or consumer web surface.
- [ ] Both clients are covered; a one-platform feature is not marked complete.
- [ ] Deferred gaps G-03–G-04 remain accurate and resolved gaps G-01–G-02 are still recorded as resolved.
- [ ] All relative links in this document resolve.
