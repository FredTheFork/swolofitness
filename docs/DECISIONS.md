# SWOLO — Architecture Decision Records

| | |
|---|---|
| Status | Live. ADRs are appended, never rewritten |
| Last reviewed | 2026-12-07 |
| Authority | Why every significant technical choice was made, what was rejected, and when to revisit |
| Companions | [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md), [`ROADMAP.md`](ROADMAP.md) |

**Rules**

- Numbers are permanent. A reversed decision is a **new** ADR that supersedes the old one; the old one is marked `Superseded by ADR-nnn`, never edited.
- Status values: `Accepted` (owner has decided), `Proposed` (awaiting owner approval), `Provisional` (adopted to unblock work, revisit trigger recorded), `Superseded`.
- Every ADR states the **revisit trigger**. A decision without one is dogma.

## Index

> **Environment/provider timing note:** ADR-016, ADR-047, ADR-051 and ADR-053 retain their accepted bodies. The clauses that assumed a standing `staging` environment, an early Terraform apply or Stripe test mode in Phase 13 are replaced by **ADR-067**. Apply ADR-067 when reading those four.

| ADR | Title | Status |
|---|---|---|
| 001 | Two native applications, one shared backend | Accepted |
| 002 | Modular monolith deployed as three processes | Accepted |
| 003 | NestJS with strict TypeScript for the backend | Accepted |
| 004 | PostgreSQL + PostGIS as the system of record | Accepted |
| 005 | Redis limited to ephemeral and derived state | Accepted |
| 006 | One write path: HTTP mutations, WebSocket delivery | Accepted |
| 007 | Identity: own credential service + native social token exchange | Accepted (owner delegated, 2026-12-06) |
| 008 | Session model: short JWT + rotating refresh with reuse detection | Accepted |
| 009 | REST + OpenAPI 3.1, contract-first with generated clients | Accepted |
| 010 | Object storage + CDN + presigned uploads; no blobs in the database | Accepted |
| 011 | Media processing in our own worker | Accepted |
| 012 | Payment rails: processor for real-world services, store billing for digital | Accepted |
| 013 | Push via APNs and FCM, with a server-side notification record | Accepted |
| 014 | Search: PostgreSQL first, dedicated engine only on measurement | Accepted |
| 015 | Activity taxonomy as data, never as code | Accepted |
| 016 | Certificate pinning: conditional on rotation maturity | Accepted (conditional) |
| 017 | UUIDv7 primary keys | Accepted |
| 018 | Monorepo with documentation as a first-class artefact | Accepted |
| 019 | No end-to-end encryption in v1, and no E2EE claim | Accepted |
| 020 | AWS as hosting baseline, portable domain layer | Accepted; production activation deferred (ADR-062) |
| 021 | Containerised local development with no cloud dependency | Accepted |
| 022 | Server-side feature flags with kill switches | Accepted |
| 023 | Time: UTC storage, IANA zones for anything recurring | Accepted |
| 024 | Availability stored as local wall-clock recurrence | Accepted |
| 025 | Matching: explainable weighted scoring with allow-listed features | Accepted |
| 026 | Moderation: screen before publish, fail closed for public visibility | Accepted |
| 027 | Location minimisation: no tracks, coarsen, expire | Accepted |
| 028 | Platforms: iOS 17+, Android `minSdk` 26, `targetSdk` 36 | Accepted |
| 029 | Message ordering via per-conversation sequence | Accepted |
| 030 | Documentation is the interface between phases and agents | Accepted |
| 031 | iOS: one workspace, local Swift packages per feature and core | Accepted |
| 032 | iOS persistence: GRDB/SQLite, not SwiftData | Accepted |
| 033 | iOS navigation and dependency composition | Accepted |
| 034 | Android: Gradle multi-module with convention plugins | Accepted |
| 035 | Android persistence: Room (cache + state) and DataStore | Accepted |
| 036 | Android navigation and dependency injection | Accepted |
| 037 | Client offline model: cache plus idempotent outbox | Accepted |
| 038 | Token storage: Keychain / Keystore, access token memory-only | Accepted |
| 039 | Camera: AVFoundation / CameraX with capability probe and fallback | Accepted |
| 040 | Location: single foreground fix, never a track | Accepted |
| 041 | Push: APNs and FCM with server-side record and routing payloads | Accepted |
| 042 | Time: the server computes recurrence, clients display it | Accepted |
| 043 | Backend internal contracts keep the module graph acyclic | Accepted |
| 044 | Backend boundaries: 20 contexts, 27 NestJS modules | Accepted |
| 045 | Transactional outbox with idempotent at-least-once consumers | Accepted |
| 046 | Realtime hosted on ECS behind the ALB, fan-out through Redis | Accepted; production target; local process per ADR-059 |
| 047 | Terraform per environment, no console changes | Accepted; environment count amended by ADR-057 |
| 048 | Secrets Manager, OIDC workload identity, per-environment KMS | Accepted |
| 049 | OpenTelemetry and CloudWatch with strict redaction | Accepted |
| 050 | Backup and disaster recovery: PITR, cross-region copies, drills | Accepted |
| 051 | Staff access: separate realm, MFA, single-moderator bootstrap | Accepted (owner) |
| 052 | Admin console: server-rendered, separate host, no SPA | Accepted |
| 053 | Payments: Stripe with Connect for real-world rails | Accepted; live activation deferred (ADR-060, ADR-062) |
| 054 | Analytics: first-party only, no advertising or attribution SDKs | Accepted |
| 055 | Maps and places: MapKit + Google Maps/Places behind adapters | **Superseded by ADR-061, then ADR-068** |
| 056 | OpenAPI is authored, not generated from decorators | Accepted |
| 057 | Zero-upfront-cost development with three environment classes | Accepted (owner direction) |
| 058 | External providers behind ports, with local-first adapters | Accepted |
| 059 | Local stack: containers, filesystem media, BullMQ, Mailpit, self-hosted identity | Accepted |
| 060 | Fake payment provider now; Stripe/StoreKit/Play activation later | Accepted (owner direction) |
| 061 | Maps: MapLibre Native with configurable style/tiles | **Superseded by ADR-068** |
| 062 | Paid distribution and production infrastructure deferred to 18B/18C | Accepted (owner direction) |
| 063 | Production refuses development adapters and debug configuration | Accepted |
| 064 | Free CI: Linux backend/Android; local Mac for iOS | Accepted |
| 065 | Closed testing through a scoped Cloudflare Quick Tunnel | Accepted |
| 066 | Adapter contract tests and local/production parity | Accepted |
| 067 | Environment and provider timing amendment (clarifies ADR-016/047/051/053) | Accepted |
| 068 | Maps: MapKit on iOS, MapLibre on Android behind a per-platform view abstraction | Accepted (supersedes ADR-061) |

---

## ADR-001 — Two native applications, one shared backend

**Status**: Accepted (owner-stated).

**Context**: The product must work "insanely well" on both platforms, with native camera, location, maps, push, background upload and realtime behaviour. Cross-platform toolkits reduce effort but compromise platform fidelity, and several required capabilities (multi-camera capture, background upload, notification channels, deep linking) behave differently on each OS.

**Decision**: Two independently native applications — Swift/SwiftUI and Kotlin/Jetpack Compose — over one shared backend and one API contract. No shared UI code, no cross-platform framework, no WebView-hosted functionality.

**Alternatives rejected**: React Native; Flutter; Expo; Ionic/Capacitor; Kotlin Multiplatform for UI.

**Consequences**: Roughly double the client effort; two release trains; two device test matrices. In exchange: real platform integration, better performance, and no framework ceiling on camera, location or realtime work. Consistency is enforced by the contract, not by shared code, so the contract and its generated clients are load-bearing and must be treated as such.

**Revisit trigger**: only if the business chooses to accept a materially reduced native experience. Not expected.

---

## ADR-002 — Modular monolith deployed as three processes

**Status**: Accepted.

**Context**: The specification forbids splitting into dozens of microservices but requires independently scalable API, realtime and background processing.

**Decision**: One NestJS codebase with explicit module boundaries (**20 bounded contexts containing 27 modules**), built into three deployable processes: `api`, `realtime`, `workers`. Modules communicate through service interfaces; the dependency graph is acyclic and lint-enforced.

**Alternatives rejected**: microservices per domain (operational cost, distributed transactions for a social graph that is inherently relational); a single process (a realtime connection storm would starve HTTP traffic; a video transcode would block auth).

**Consequences**: One deployment pipeline, one database, one migration stream, and transactions across domains remain possible. Realtime and workers scale independently. Extraction later is a packaging change, not a rewrite — provided the module boundaries are respected from day one.

**Revisit trigger**: a module whose resource profile diverges hard (media, search) or whose team ownership splits.

---

## ADR-003 — NestJS with strict TypeScript

**Status**: Accepted.

**Context**: The owner's plan recommends TypeScript/NestJS/Node LTS. The team needs guards, validation, DI, OpenAPI generation and WebSocket support without assembling a framework.

**Decision**: NestJS on a current Node LTS, strict compiler settings, class-validator DTOs, and an **authored** OpenAPI 3.1 contract that is committed first (`ADR-056`). Decorators may describe internal handlers, but they never generate the public contract; CI validates responses against the committed document.

**Alternatives rejected**: Express/Fastify assembled by hand (more freedom, more bespoke security surface); Go or Java (strong, but slower iteration and further from the owner's stated stack); Python (weaker fit for the realtime and worker split).

**Consequences**: Mature ecosystem, straightforward OpenAPI story, familiar DI. Node's single-threaded model means CPU-heavy work (video, image, PDF) must live in workers or be offloaded.

**Revisit trigger**: sustained CPU-bound load that cannot be isolated in workers.

---

## ADR-004 — PostgreSQL + PostGIS as the system of record

**Status**: Accepted (owner-stated).

**Context**: The product needs relational integrity for a dense social graph, plus accurate worldwide geographic queries.

**Decision**: PostgreSQL with PostGIS as the only authoritative store. Geography columns in `geography(Point,4326)`, GiST indexes, transactional capacity and booking constraints, real foreign keys.

**Alternatives rejected**: document databases (weak relational integrity for memberships, RSVPs and permissions); separate geo index service (unnecessary at this scale); MySQL (weaker geospatial and exclusion-constraint story).

**Consequences**: One backup, restore and migration story; constraints can enforce correctness that application code would otherwise forget (overbooking, double bookings, duplicate RSVPs). Vertical scaling has a ceiling — mitigated by read replicas, partitioning and query discipline.

**Revisit trigger**: primary write throughput or dataset size exceeding a single primary after tuning and partitioning.

---

## ADR-005 — Redis limited to ephemeral and derived state

**Status**: Accepted.

**Context**: Caching, rate limiting, presence and pub/sub all want Redis; the plan explicitly warns against Redis becoming the only home of important data.

**Decision**: Redis holds caches, rate-limit counters, idempotency keys, presence with TTLs and pub/sub channels. It never holds a record whose loss would be a data loss.

**Alternatives rejected**: Memcached (no pub/sub or data structures, another protocol to learn); keeping cache and presence rows in PostgreSQL (write amplification on the system of record); an in-process cache only (no shared state across the three processes).

**Consequences**: Losing Redis costs latency and forces reconnects, not data. Presence is explicitly best-effort and may briefly lie — acceptable for a social presence indicator.

**Revisit trigger**: none expected.

---

## ADR-006 — One write path: HTTP mutations, WebSocket delivery

**Status**: Accepted.

**Context**: Realtime systems often allow writes over the socket as well as HTTP. Two write paths duplicate authorisation, validation, idempotency and audit logic — exactly where security bugs live.

**Decision**: Every mutation is an HTTP request. WebSockets carry delivery, presence and typing only. The API commits to the database and publishes via an outbox; the realtime process fans out.

**Alternatives rejected**: socket-based writes (latency win, correctness and authorisation cost); pure polling (explicitly rejected by the specification).

**Consequences**: Slightly higher message-send latency than a socket write, which is irrelevant at human speeds. One authorisation implementation, one idempotency implementation, one audit trail. Sockets remain necessary for delivery and presence.

**Revisit trigger**: a latency requirement that HTTP cannot meet, with an authorisation design that avoids duplication.

---

## ADR-007 — Identity: own credential service + native social token exchange

**Status**: **Accepted** — the owner delegated the identity decision on 2026-12-06 ("whatever you think is best"). Q-13 is answered.

**Context**: The owner's plan suggests "managed authentication, preferably Amazon Cognito or an equivalent". Two native clients need email/password, Apple and Google sign-in, session management, revocation, and a web-based deletion request that works without the app.

**Decision**: Own the user record and session model in our database; verify passwords with Argon2id; exchange native Apple/Google identity tokens server-side for a SWOLO session. No hosted-login redirects, no WebViews, no third-party session store.

**Alternatives considered**:

- **Amazon Cognito**: managed MFA, breach detection, hosted UI. Costs: heavy lock-in for a product that must run internationally and may move clouds; hosted UI is awkward under a no-WebView mandate; account deletion and export require admin-plane calls and careful orchestration; user attributes partially live outside our database, complicating the data inventory and deletion matrix.
- **Auth0 / Clerk / Supabase Auth**: fast to start, but per-MAU pricing at social-network scale and another processor in the privacy register.
- **Passkeys**: desirable as an addition (not a replacement) once the core flow is stable.

**Consequences**: We own credential security and must get it right (hashing parameters, reset flows, token rotation, breach-list checks, MFA for staff). In exchange: one identity table, one session model, deletion and export are entirely ours, no redirect screens in a native app, and no per-user auth fee at scale.

**Revisit trigger**: a security incident we cannot realistically fix ourselves, or a compliance requirement (e.g. enterprise SSO) that a managed IdP satisfies far more cheaply.

---

## ADR-008 — Session model: short JWT + rotating refresh with reuse detection

**Status**: Accepted.

**Context**: Native apps are long-lived and often offline; tokens on a lost device must be revocable.

**Decision**: 15-minute access JWT carrying only identity claims; 30-day opaque refresh token, hashed at rest, rotated on every use, bound to a device session; reuse of a rotated token revokes the family. Authorisation data is never in the token and is resolved per request.

**Alternatives rejected**: long-lived JWTs (revocation impossible); server-side sessions for every request (fine for a web app, costly for mobile at scale); cookies (wrong tool for native clients).

**Consequences**: A ban, role change or block takes effect immediately without waiting for token expiry. Requires a fast per-request lookup (covered by Redis caching of session status, with the database as truth).

**Revisit trigger**: none expected.

---

## ADR-009 — REST + OpenAPI 3.1, contract-first with generated clients

**Status**: Accepted.

**Context**: Two native clients must never drift. Hand-written clients drift. GraphQL could reduce payload variance but adds query-cost, authorisation-depth and caching complexity that this product does not need.

**Decision**: Versioned REST with a single OpenAPI 3.1 document in `contracts/openapi`. CI lints it, diffs it for breaking changes, and generates Swift and Kotlin models. Transport, retry and error mapping remain hand-written in each client.

**Alternatives rejected**: GraphQL (over-fetch flexibility not needed; authorisation complexity not wanted); gRPC (excellent internally, awkward for public mobile in this context); hand-written clients (guaranteed drift).

**Consequences**: Contract changes are visible and reviewable; breaking changes require `/v2` or an additive path. Generated models must be regenerated in the same change as the spec, enforced in CI.

**Revisit trigger**: measured payload or round-trip problems that REST cannot solve without chatty endpoints.

---

## ADR-010 — Object storage + CDN + presigned uploads

**Status**: Accepted (owner-stated).

**Context**: Images and video dominate storage and bandwidth; the plan forbids storing images as database blobs.

**Decision**: Direct-to-storage uploads authorised by a server-issued, owner-bound, single-use presigned ticket. Processing in the worker. Delivery through the CDN, with signed URLs for restricted media minted after an authorisation check.

**Alternatives rejected**: storing media as database blobs (backup size, memory pressure, one blast radius); proxying every upload through the API (bandwidth and memory cost, no resumability); a public bucket without signed delivery (private media would leak by URL).

**Consequences**: The API never proxies large files. Storage credentials never reach clients. Upload progress and resumability become a client concern, implemented natively (background upload on iOS, WorkManager on Android).

**Revisit trigger**: a provider feature that materially improves delivery cost or moderation latency.

---

## ADR-011 — Media processing in our own worker

**Status**: **Accepted** — adopted in Phase 1. DEP-17 remains an operational dependency for the ffmpeg binary and worker sizing, not a decision.

**Context**: Images need resize ladders, thumbnails and EXIF stripping; video needs transcoding and poster frames. Options: a managed transcoding service, or libraries in our worker (`sharp` for images, `ffmpeg` for video).

**Decision**: Images processed in the worker with `sharp` (fast, predictable, no per-minute cost). Video transcoding in the worker with `ffmpeg` at a short-duration limit appropriate to Moments and posts, with a managed service as the escape hatch if volume or CPU cost justifies it.

**Alternatives**: managed transcoding from day one (less operational risk, higher cost, another processor); client-side transcoding (unreliable, unverifiable, and cannot be trusted).

**Consequences**: Worker CPU and memory must be right-sized; transcode jobs are queue-bounded and must be idempotent with dead-letter handling. Video limits are a product constraint as much as a technical one.

**Revisit trigger**: transcode backlog exceeding a defined threshold, or cost per minute crossing the managed-service price.

---

## ADR-012 — Payment rails: processor for real-world services, store billing for digital

**Status**: **Accepted** — the owner confirmed the marketplace and payments are in v1 scope and Stripe is the processor (Q-01, Q-11). The specific provider integration is ADR-053.

**Context**: Trainer sessions, classes and event tickets are real-world services; premium features and boosts are digital. Apple and Google treat these differently, and misclassification is a rejection or a removal.

**Decision**: A server-side purchase classification matrix (`STORE_COMPLIANCE.md` §5) maps every product to a rail. Real-world services and tickets use **Stripe** with Connect accounts for trainer payouts. Digital entitlements and subscriptions use StoreKit and Play Billing, verified server-side. Clients never choose the rail and never send a price.

**Alternatives rejected**: one processor for everything (digital goods bought outside store billing are a rejection under both stores' rules); store billing for real-world services (wrong rail, commission and refund mismatch); letting the client choose the rail (a compliance decision cannot be a client preference).

**Consequences**: Two payment integrations, one entitlement model, one ledger. Entitlements are the only thing the product reads for access, so a provider change does not break access control.

**Revisit trigger**: any store policy change, or a new product category that does not fit an existing row of the matrix.

---

## ADR-013 — Push via APNs and FCM, with a server-side notification record

**Status**: Accepted.

**Context**: Push is unreliable and unobservable from the server's perspective; users expect an in-app inbox regardless.

**Decision**: `notification` row per recipient per event (deduplicated), delivered asynchronously to APNs/FCM, with delivery attempts logged. Preferences and quiet hours are evaluated server-side at send time.

**Alternatives rejected**: provider-only push with no server record (no inbox, no dedupe, no delivery evidence); polling from the app (battery and server cost); email for every notification (noise, not a push substitute).

**Consequences**: An in-app inbox always works even when push fails. Duplicate alerts are prevented by a database constraint rather than by hoping the provider deduplicates. Android needs notification channels per category.

**Revisit trigger**: none expected.

---

## ADR-014 — Search: PostgreSQL first

**Status**: Accepted.

**Context**: Search spans nine entity types with geo and availability filters. A dedicated engine is powerful and is one more cluster to operate and secure.

**Decision**: PostgreSQL full-text search with `tsvector` generated columns, GIN indexes, `pg_trgm` for fuzzy handles and names, and PostGIS for distance filters. A dedicated engine is introduced only with measured justification.

**Alternatives rejected**: Elasticsearch/OpenSearch from day one (another cluster to secure and pay for, plus dual-write consistency); client-side filtering of cached lists (cannot span nine entity types or respect privacy); `LIKE` scans (no ranking, poor performance).

**Consequences**: One datastore, transactional consistency with the entities, no dual-write risk. Relevance is weaker than a dedicated engine, which is acceptable for the initial product where ranking is chronological or explainable.

**Revisit trigger**: p95 search latency above 500 ms at the seeded corpus size, or relevance complaints that cannot be resolved with ranking weights.

---

## ADR-015 — Activity taxonomy as data

**Status**: Accepted.

**Context**: The product must support every sport, and must add new ones without app releases.

**Decision**: Hierarchical taxonomy in the database with stable slugs, translations and merge history; clients render what the API returns and cache with an ETag. No activity enum exists in client business logic.

**Alternatives rejected**: a hard-coded activity enum (an app release per sport, and untranslatable); free-text activities (no reliable matching, dedupe or reporting); a third-party taxonomy service (a new dependency and licence obligation for core product data).

**Consequences**: Adding a sport is a content operation. Clients must tolerate unknown nodes gracefully. Reporting and matching join through IDs, so renames do not break data.

**Revisit trigger**: none — this is the reason the platform can claim "every activity".

---

## ADR-016 — Certificate pinning: conditional

**Status**: **Accepted with a condition** — pinning is enabled at Phase 18 only if certificate rotation has been rehearsed in staging. Until then, platform TLS with certificate transparency is the accepted control.

**Context**: MASVS L2 recommends pinning for apps handling sensitive data. Pinning also causes outages when a certificate rotates unexpectedly.

**Decision**: Pin the API and realtime hosts with a primary and backup SPKI, publish the rotation procedure, and rehearse it in staging before release. If the team cannot rehearse rotation, **do not pin** — a broken pin is worse than no pin for availability, and platform TLS with certificate transparency provides meaningful protection.

**Alternatives rejected**: unconditional pinning from the first release (an outage risk the team has not rehearsed); no pinning even where rotation is rehearsed (unnecessary exposure of a high-value session); pinning the leaf certificate rather than the SPKI (breaks on every renewal).

**Consequences**: Where rotation is rehearsed, pinning narrows the interception window at the cost of a release dependency on every certificate change; the backup pin bounds the outage risk. Where it is not, the app relies on platform TLS and certificate transparency, and the gap is recorded rather than implied covered.

**Revisit trigger**: any rotation incident, or a change in how the certificates are issued.

---

## ADR-017 — UUIDv7 primary keys

**Status**: Accepted.

**Context**: Sequential integers leak volume and enable enumeration; random UUIDv4 fragments B-tree indexes and hurts write throughput.

**Decision**: UUIDv7 generated in the application, giving time-ordered, non-enumerable identifiers.

**Alternatives rejected**: bigint identity columns (enumeration, and they disclose volume); UUIDv4 (index fragmentation and write amplification); ULID (same intent, but UUIDv7 is the standard format PostgreSQL 18 generates and every client library already handles).

**Consequences**: Index locality is good; identifiers are not guessable; clients can safely reference them. URLs are longer, which is irrelevant.

**Revisit trigger**: none expected — the identifier format is not a likely source of product pressure.

---

## ADR-018 — Monorepo with documentation as a first-class artefact

**Status**: Accepted.

**Context**: Three codebases plus infrastructure must never drift; the specification must outlive any single session.

**Decision**: One repository containing both native apps, the backend, contracts, infrastructure and this documentation set. Documentation changes are part of the change that affects them, reviewed in the same pull request.

**Alternatives rejected**: separate repositories with versioned contract packages (drift and a release dance for every contract change); a monorepo without documentation (loses the phase contract between sessions); submodules (operational complexity without the atomic-change benefit).

**Consequences**: Atomic cross-cutting changes (contract + both clients). CI must be path-aware so an iOS change does not run the full backend suite unnecessarily.

**Revisit trigger**: repository size or CI time making the monorepo actively harmful.

---

## ADR-019 — No end-to-end encryption in v1

**Status**: Accepted.

**Context**: E2EE is a genuine safety feature for private messaging and a genuine operational burden (multi-device keys, moderation limits, backup, account recovery, report evidence). Half-implemented E2EE is worse than none.

**Decision**: Encrypt in transit and at rest; do not implement E2EE in v1. **Never claim E2EE** in product copy, store listings or documentation.

**Alternatives rejected**: E2EE in v1 (multi-device keys, no server-side screening, no recovery — a half-built version is worse than none); calling messages "private" without E2EE (misleading copy); no encryption at rest (a baseline failure).

**Consequences**: Messages are technically readable by the platform under policy; this must be disclosed in the privacy policy and support pages, and access must be audited and purpose-bound (T-11). A future ADR can revisit E2EE with a real design.

**Revisit trigger**: a product decision to invest in a proper E2EE design, including community moderation implications.

---

## ADR-020 — AWS as hosting baseline

**Status**: Accepted. **Production target; not provisioned before Phase 18C** (ADR-057, ADR-062).

**Context**: The owner's plan names AWS services. The domain layer must not become cloud-specific.

**Decision**: AWS (ECS Fargate, RDS, ElastiCache, S3, CloudFront, SQS, Secrets Manager, CloudWatch) with provider adapters isolating S3/CDN/queue/push behind internal interfaces.

**Alternatives rejected**: a PaaS-first stack (less control over networking and residency, and a migration cost later); self-hosted Kubernetes (an operational burden this team would carry for no product benefit); a serverless-only design (cold starts and connection limits for realtime and workers).

**Consequences**: Mature managed services and predictable scaling. Cost discipline is required (budgets and alarms from day one). Vendor-specific code is confined to adapters so a future move is a hosting project, not a rewrite.

**Revisit trigger**: a data-residency or pricing change that makes another provider materially better, or an AWS service limit the architecture cannot work around.

---

## ADR-021 — Containerised local development

**Status**: Accepted. **Local adapter details amended by ADR-059** (filesystem storage, BullMQ, Mailpit; no MinIO/ElasticMQ requirement).

**Context**: Developers must be able to run the entire system without cloud accounts, and tests must run against real PostgreSQL/PostGIS.

**Decision**: Local services via containers (PostGIS, Redis, object-storage emulation, queue emulation), one-command bootstrap and seed, no cloud credentials required.

**Alternatives rejected**: a shared cloud development environment (cost, credentials and contention); native installs only (onboarding drift and "works on my machine"); SQLite for tests (no PostGIS or concurrency parity).

**Consequences**: Onboarding is reproducible and CI matches local. Emulated services can diverge from production behaviour, so phase acceptance requires the closed-test run plus 18C adapter parity (ADR-066).

**Revisit trigger**: a host where containers cannot run, or a parity finding that emulation cannot reproduce faithfully.

---

## ADR-022 — Server-side feature flags

**Status**: Accepted.

**Context**: A large platform needs to disable a failing subsystem without an outage, and to ship incrementally.

**Decision**: Flags evaluated server-side, with percentage rollout and segment targeting, exposed to clients as capability state rather than a flag table. Every flag has an owner and a removal date.

**Alternatives rejected**: client-side flags (they cannot enforce anything and ship the decision to an untrusted device); config files changed by deploy (defeats a kill switch); no flags at all (no way to disable a failing subsystem without an outage).

**Consequences**: A flag read sits on the request path (cached, with a safe default when evaluation fails), every flag needs an owner and an expiry to avoid debt, and behaviour can change without an app release — which is the point.

**Revisit trigger**: flag debt exceeding a maintainable number.

---

## ADR-023 — Time: UTC storage, IANA zones for anything recurring

**Status**: Accepted.

**Context**: The plan explicitly requires correct time-zone and DST behaviour. Storing a bare local time loses zone; storing only UTC loses the intended wall clock for recurrence.

**Decision**: Absolute instants in `timestamptz` (UTC). Anything recurring stores the local wall clock **and** the IANA zone, and is materialised into instants by the backend.

**Alternatives rejected**: UTC only (a recurring 18:00 session drifts across DST); local time only (ambiguous and unsortable); storing a fixed offset instead of an IANA zone (misses future DST rule changes).

**Consequences**: A 18:00 Wednesday session stays at 18:00 across DST. Tests must run in multiple zones (`TESTING.md` §6). Clients never compute recurrence.

**Revisit trigger**: a scheduling requirement that cannot be expressed as an instant plus an IANA zone (for example, a floating holiday calendar).

---

## ADR-024 — Availability as local wall-clock recurrence

**Status**: Accepted.

**Context**: Members express availability in their own week ("Tuesdays after 18:00"), while matching must compare windows across zones and across DST boundaries correctly.

**Decision**: Availability windows are stored as weekday + local start/end + IANA zone, with date-bounded overrides. Overlap calculations convert to absolute time on the server.

**Alternatives rejected**: storing availability as UTC instants (the window moves when the clocks change); free-text availability (unmatchable); client-computed overlap (two platforms, two answers).

**Consequences**: Matching is correct across zones, including users who travel. The client only displays what the server computed.

**Revisit trigger**: availability needs finer granularity than windows (per-slot booking), or cross-zone overlap becomes a measured query bottleneck.

---

## ADR-025 — Explainable weighted matching with allow-listed features

**Status**: Accepted.

**Context**: Matching is the product's differentiator and its highest privacy risk. The plan forbids protected attributes and attractiveness signals and requires explanations.

**Decision**: A weighted scoring function over an explicit, enumerated feature set (activities, availability overlap, venue overlap, distance band, experience, intensity, social intent, mutual communities, stated preferences). Weights are versioned server-side; each recommendation records the weight-set version and the factors that contributed, so explanations are generated from the real computation. Feedback materially adjusts future results.

**Alternatives rejected**: a learned model from day one (no training data, unexplainable, and it would need the protected attributes the plan forbids); filters with no ranking (poor match quality); a third-party matching service (cannot explain or audit why two people were shown).

**Consequences**: No black-box model, no model-serving infrastructure, and the explanation cannot drift from the score because they are the same computation. Quality is bounded by profile completeness, which is why completeness gates recommendation eligibility (MAT-14).

**Revisit trigger**: measured poor match acceptance despite good profile data, at which point a learned re-ranker could be added **on top of** the explainable feature set — not instead of it.

---

## ADR-026 — Screen before publish; fail closed for public visibility

**Status**: Accepted.

**Context**: Store rules require filtering objectionable material *before* it is posted (Apple 1.2). Automated screening has false negatives and can be unavailable.

**Decision**: Public-visibility content is screened before it becomes retrievable. If the screening provider is unavailable, public publishing is blocked with a retryable error rather than silently allowed. Non-public content is still screened asynchronously and is subject to the report queue.

**Alternatives rejected**: report-only moderation (violates Apple 1.2's pre-publication requirement); screening after publish (same violation, briefly live); failing open during a provider outage (publishes unscreened public content).

**Consequences**: A provider outage blocks public posting — an unpleasant but correct failure mode, with a flag to change behaviour deliberately if needed.

**Revisit trigger**: a screening approach that reliably filters before publication within the latency budget, or a store-rule change that permits post-publication review.

---

## ADR-027 — Location minimisation

**Status**: Accepted.

**Context**: Check-ins and proximity features inevitably touch location. The plan forbids background tracking and precise exposure.

**Decision**: Single foreground fix at the moment of an action; no tracks; check-in coordinates coarsened before storage; distances returned as bands with a configurable floor; check-ins expire; routine signals are derived, consent-gated and deletable.

**Alternatives rejected**: background location (forbidden by the owner and disproportionate to the feature); exact coordinates with a privacy toggle (a toggle does not prevent triangulation); removing location entirely (removes venues, check-ins and distance matching).

**Consequences**: Some features are less precise than they could be, which is the point. "Distance 400 m" becomes "under 1 km". Support and moderation cannot reconstruct a user's movement history because it does not exist.

**Revisit trigger**: a feature that genuinely cannot work without background location — which would require new consent, a store declaration and a fresh privacy review, not a configuration change.

---

## ADR-028 — Platform versions

**Status**: **Accepted** — confirmed in Phase 1 against current store requirements (2026-12-06).

**Context**: Both stores enforce minimum SDK and target levels, and the design depends on APIs available from iOS 17 and Android 26 (SwiftUI navigation, Room, Keystore, CameraX).

**Decision**: iOS 17.0 minimum, built with Xcode 26+ against the iOS 26 SDK; Android `minSdk` 26, `compileSdk`/`targetSdk` 36. Store requirements are re-verified at every submission.

**Alternatives rejected**: iOS 16 / `minSdk` 24 (broader reach, but loses APIs the design relies on and grows the test matrix); current-release-only floors (excludes a meaningful share of devices); following the store minimum with no stated floor (unstable builds and surprise drop-offs).

**Consequences**: Older devices are excluded, in exchange for one SwiftUI/Compose baseline, current security patches and the APIs the design depends on; the floors must be re-checked against adoption data and store rules at every submission.

**Revisit trigger**: adoption data showing a meaningful reach loss, or a required capability below the floor.

---

## ADR-029 — Message ordering via per-conversation sequence

**Status**: Accepted.

**Context**: Clients need a total order per conversation, resume after offline, and dedupe on retry.

**Decision**: `seq` assigned inside the insert transaction (a locked counter on the conversation row), unique per conversation, used as the client's resume cursor and display order. `client_message_id` provides idempotency.

**Alternatives rejected**: timestamp ordering (clock skew and ties); one global sequence (cross-conversation contention and leakage of activity volume); client-assigned order (untrusted, and it conflicts on retry).

**Consequences**: Ordering is guaranteed regardless of clock skew. The lock serialises writes within a conversation, which is acceptable at human message rates and is measurable.

**Revisit trigger**: a conversation volume that makes the counter a bottleneck (e.g. very large announcement channels), which would justify a different fan-out model.

---

## ADR-030 — Documentation is the interface between phases and agents

**Status**: Accepted.

**Context**: Development proceeds in approved phases across many sessions. Undocumented decisions are lost; undocumented state is guessed.

**Decision**: The documentation set is the project's memory and the contract between sessions. Every phase reads the set before acting and updates it before closing. Requirement and ADR identifiers are permanent and cited in code, tests and commits.

**Alternatives rejected**: code-only documentation (context is lost between sessions); a wiki outside the repository (drifts and cannot be reviewed with the change); verbal or chat handover (unverifiable and non-durable).

**Consequences**: Documentation is reviewed like code and treated as a defect when stale. The cost is real and is accepted deliberately — the alternative is three disconnected projects, which the owner explicitly forbade.

**Revisit trigger**: the set grows too large to review in one pass; split it by phase without changing identifiers or losing history.

---

## ADR-031 — iOS: one workspace, local Swift packages per feature and core

**Status**: Accepted.

**Context**: A single Swift target for a product of this size becomes a compile-time and ownership bottleneck, and feature code starts reaching into unrelated feature code. A separate repository per module would make cross-cutting changes painful.

**Decision**: One Xcode workspace containing the app target and local Swift packages: `SwoloCore`, `SwoloAPI` (generated), `SwoloContracts` (generated), `SwoloNetworking`, `SwoloPersistence`, `SwoloPlatform`, `SwoloSession`, `SwoloUI`, `SwoloTestSupport`, and one `Feature*` package per product area. Features may import core packages only; the app target is the only composer.

**Alternatives rejected**: one app target (no enforced boundaries); a framework per layer only (features still import each other); remote packages per feature (versioning overhead before there is a second consumer).

**Consequences**: Compiler-enforced boundaries and parallel builds. Local packages add project-file churn, mitigated by generated package manifests and a documented package template. A cross-feature need becomes a core package, not an import.

**Future implications**: A feature can become a separate repository later by changing its package source, without moving code. Extraction of the design system is possible without touching feature logic.

**Revisit trigger**: build times where package graph overhead dominates, or a feature team needing independent release cadence.

---

## ADR-032 — iOS persistence: GRDB/SQLite, not SwiftData

**Status**: Accepted.

**Context**: The client must cache paginated feeds and message history, run reactive queries, survive schema changes across releases, and be testable against a real database. The owner's plan allowed "SwiftData or SQLite-backed local persistence where appropriate".

**Decision**: GRDB over SQLite for cached read models, drafts, upload jobs and the outbox. SwiftData is not used.

**Alternatives rejected**: SwiftData (young migration story, opaque query planning, difficult to test at the SQL level, weak fit for cursor-heavy feeds); Core Data (mature but heavy, Objective-C heritage, model-file churn); hand-rolled file cache (no query, no transactions).

**Consequences**: Explicit SQL and indexes, deterministic numbered migrations, `ValueObservation` for reactive UI, and tests against the same engine as production. The team must own schema migrations and query tuning.

**Future implications**: If Apple's persistence layer matures, a replacement is a repository-internal change because views never see the database.

**Revisit trigger**: a SwiftData capability that materially reduces code without losing migration control, or GRDB becoming unmaintained.

---

## ADR-033 — iOS navigation and dependency composition

**Status**: Accepted.

**Context**: Five tabs, deep links from universal links and push, modal flows, state restoration and an auth gate. Ad-hoc `NavigationLink` graphs and singletons produce unreachable screens and untestable view models.

**Decision**: One `Router` owning the selected tab and a `NavigationPath` per tab, typed `AppRoute` values, a separate `SheetRoute` enum, a root `AppPhase` state machine for launch/auth/onboarding, and a single composition root in `SwoloApp` that constructs features from protocol dependencies. No third-party DI container.

**Alternatives rejected**: `NavigationLink` destination closures scattered through views (untestable, no deep-link mapping); a global service locator (hidden dependencies); a third-party DI framework (another dependency for a graph the compiler can check).

**Consequences**: Deep links and push share one route mapper; every destination is constructible from an identifier; tests can drive the router without UI. The composition root grows with the app and is split into per-feature assemblies.

**Future implications**: State restoration and multi-window support become router changes, not screen rewrites.

**Revisit trigger**: a navigation requirement the typed router cannot express (e.g. cross-tab split view).

---

## ADR-034 — Android: Gradle multi-module with convention plugins

**Status**: Accepted.

**Context**: Thirty modules with duplicated Android/Compose/Hilt configuration drift quickly, and a single `:app` module makes build times and ownership worse as features grow.

**Decision**: A Gradle multi-module project with `:core:*` and `:feature:*` modules, a `build-logic` included build providing convention plugins, a version catalog for every dependency, and a `checkArchitecture` task that rejects feature-to-feature dependencies.

**Alternatives rejected**: single module (no boundaries, slow builds); dynamic feature modules (delivery complexity with no current benefit); one module per layer only (features still coupled).

**Consequences**: Parallel and incremental builds, one place to change compile settings, enforced boundaries. Convention plugins are code and need their own review.

**Future implications**: A feature can become a dynamic feature or a separate library without moving its code.

**Revisit trigger**: build configuration complexity exceeding the value, or a need for on-demand feature delivery.

---

## ADR-035 — Android persistence: Room for cache and state, DataStore for preferences

**Status**: Accepted.

**Context**: Cache and user intent have different durability requirements: a cache can be rebuilt, an outbox cannot.

**Decision**: Two Room databases — `swolo-cache.db` (derived read models; destructive recreation allowed on schema change) and `swolo-state.db` (outbox, upload jobs, drafts, sync state; explicit tested migrations, never destructive). Preferences and small config live in DataStore. Paging 3 reads through Room.

**Alternatives rejected**: one database (a cache migration failure would destroy unsent user intent); DataStore for cached lists (no query or paging); SQLDelight (fine, but Room is the native default and already supports the required features).

**Consequences**: Cache mistakes are recoverable; user intent is protected. Two databases to open and migrate, and a clear rule about which one a new table belongs in.

**Future implications**: The cache database can be replaced or encrypted independently of the outbox.

**Revisit trigger**: Room migration tooling failing a required schema change, or a need for shared persistence across platforms (which would contradict native-only).

---

## ADR-036 — Android navigation and dependency injection

**Status**: Accepted.

**Context**: Compose navigation with string routes is error-prone; Hilt is the standard lifecycle-aware DI solution and the project needs test substitution at the graph level.

**Decision**: Navigation Compose with kotlinx.serialization type-safe routes, one `NavHost`, nested graphs per tab, a `Navigator` interface in `:core:navigation` implemented by `:app`, deep links mapped to the same route types, and Hilt (KSP) for dependency injection with `@HiltViewModel` and constructor injection.

**Alternatives rejected**: string routes (no compile-time safety); a third-party navigation library (unnecessary dependency); manual service locator (lifecycle leaks); Koin (viable, but Hilt's compile-time graph checking and Android integration are stronger here).

**Consequences**: Route arguments are typed, deep links and push share one mapper, and tests can replace bindings with Hilt test rules. Hilt adds KSP to the build.

**Future implications**: Predictive back and multi-pane layouts are navigation-graph changes, not screen rewrites.

**Revisit trigger**: a navigation requirement Hilt/Navigation Compose cannot express cleanly.

---

## ADR-037 — Client offline model: cache plus idempotent outbox

**Status**: Accepted.

**Context**: Mobile users lose connectivity mid-action. Silent loss is a product failure; optimistic UI that never reconciles is worse.

**Decision**: Every retryable mutation is persisted to a local outbox with a client-generated idempotency key **before** the network call. Repositories serve cached reads with a staleness marker. The outbox drains on foreground, reconnect and after refresh; permanent failures surface the server's reason. The server enforces idempotency independently.

**Alternatives rejected**: no offline writes (simple, but loses user intent on a train); fire-and-forget optimistic writes (silent loss); a generic sync engine (heavy, and the product's writes are explicit intents, not document sync).

**Consequences**: A user can compose a post or message offline and see it pending. Ordering rules per aggregate prevent a later edit overtaking a create. The outbox is not a queue for background polling.

**Future implications**: The same mechanism supports drafts across app restarts and multi-device conflict reporting.

**Revisit trigger**: conflict rates that require a merge model rather than last-write-wins with server rejection.

---

## ADR-038 — Token storage: Keychain / Keystore, access token memory-only

**Status**: Accepted.

**Context**: Refresh tokens are long-lived credentials; access tokens are short-lived. Storing either in plain preferences or files is a MASVS failure.

**Decision**: Refresh token and device id in the platform secure store (iOS Keychain, `AfterFirstUnlockThisDeviceOnly`, no iCloud sync; Android Keystore AES-GCM ciphertext in DataStore). Access token held in memory only. No token in `UserDefaults`, SharedPreferences, logs, URLs or crash reports.

**Alternatives rejected**: both tokens in secure storage (more writes, no security gain for a 15-minute token); `EncryptedSharedPreferences` (deprecated Jetpack Security library); biometric-bound keys (breaks background refresh).

**Consequences**: A cold start always refreshes once, which is a deliberate cost. Key loss on Android reinstall is handled by re-authentication.

**Future implications**: Passkeys can be added without changing token storage. A future hardware-bound session would be a new ADR.

**Revisit trigger**: a platform API that makes background refresh impossible with the chosen accessibility class.

---

## ADR-039 — Camera: AVFoundation / CameraX with capability probe and sequential fallback

**Status**: Accepted (owner-stated requirement).

**Context**: Moments require front, rear and simultaneous capture. Multi-camera support is a hardware capability, not an OS guarantee; assuming it crashes or excludes devices.

**Decision**: Native camera stacks only. iOS uses `AVCaptureMultiCamSession` when `isMultiCamSupported` and a valid front/back combination exists; Android uses CameraX `availableConcurrentCameraInfos`. The app probes before presenting capture, and when dual is unavailable it offers **sequential** front-then-rear capture within one Moment session as a first-class path. The `capture_mode` is sent to the server so the content is labelled truthfully.

**Alternatives rejected**: forcing dual capture (crashes and excludes devices); a single lens only (loses the product feature); client-side compositing to fake simultaneity (misrepresents the capture).

**Consequences**: Two capture paths to test on real devices, and a device matrix requirement at Phase 17. The fallback is not an error state.

**Future implications**: New multi-camera APIs are adopted behind the same capability probe; the product contract does not change.

**Revisit trigger**: platform APIs that report capability unreliably, or a device category where sequential capture is materially worse.

---

## ADR-040 — Location: single foreground fix, never a track

**Status**: Accepted.

**Context**: Venue discovery and check-ins need location; the product explicitly forbids background tracking and precise exposure.

**Decision**: One foreground fix per user action with a timeout, `whenInUse` permission only, coarse storage, and manual search as a complete fallback. No background mode, no significant-change monitoring, no location history table.

**Alternatives rejected**: continuous updates (battery, privacy, store scrutiny); IP geolocation only (inaccurate for venue radius); storing a track to derive routines (explicitly forbidden).

**Consequences**: Some features are less precise. Check-in proximity uses one fix and the server coarsens it. Users who deny permission can still use every discovery flow.

**Future implications**: A future region-based feature would require a new privacy review, a store declaration and an ADR.

**Revisit trigger**: an approved product requirement that cannot work with a single fix.

---

## ADR-041 — Push: APNs and FCM with a server-side record and routing payloads

**Status**: Accepted.

**Context**: Push is unreliable and unobservable; users still expect an in-app inbox. Payloads carrying content can leak it to a lock screen.

**Decision**: A `notification` row per recipient per event, deduplicated; asynchronous delivery to APNs/FCM with logged attempts; payloads carry routing identifiers only. Preferences and quiet hours are evaluated server-side. Android uses per-category channels; iOS uses conservative interruption levels.

**Alternatives rejected**: push-only (no inbox when delivery fails); content in payloads (privacy leak, stale after edit/delete); client-side preference evaluation (cannot be trusted).

**Consequences**: At least two delivery records per notification (in-app + push attempt), and a worker dependency on both providers.

**Future implications**: Web push or a new platform is a delivery adapter, not a notification-model change.

**Revisit trigger**: provider API changes, or a need for rich media notifications.

---

## ADR-042 — Time: the server computes recurrence, clients display it

**Status**: Accepted.

**Context**: Recurring events, availability overlap, reminders and quiet hours cross time zones and DST. Two clients computing recurrence independently will disagree.

**Decision**: Store absolute instants in UTC and, for anything recurring, the local wall clock plus the IANA zone. Materialise event instances and availability overlaps on the server. Clients format with the user's locale and zone and never compute an RRULE or an overlap.

**Alternatives rejected**: client-side recurrence (two implementations, guaranteed drift); UTC-only recurrence (18:00 shifts across DST); fixed offsets (wrong across DST).

**Consequences**: All time tests run in at least three zones (`TESTING.md` §6). The API carries both the instant and the local representation where recurrence matters.

**Future implications**: A new recurrence feature reuses the server materialiser. A calendar export is a server render.

**Revisit trigger**: a requirement for real-time collaborative schedule editing, which would add conflict resolution.

---

## ADR-043 — Backend internal contracts keep the module graph acyclic

**Status**: Accepted.

**Context**: Several domains genuinely need each other (content screens before publishing; moderation needs content to act on; payments needs bookings; bookings needs payments). Direct module imports create cycles that make extraction impossible.

**Decision**: `libs/contracts/*` packages contain types and interfaces only. The two sides of a bidirectional relationship depend on the interface, not each other. Asynchronous facts use domain events. A direct import that creates a cycle fails CI.

**Alternatives rejected**: a shared "common" module containing logic (becomes a dumping ground); event-only integration for synchronous needs (adds latency and eventual-consistency bugs where a user expects an immediate answer); allowing cycles (extraction and testing become impossible).

**Consequences**: More interfaces and explicit wiring. A contract package is versioned with the modules that implement it, and must not import Nest or a database driver.

**Future implications**: Any module can be extracted by moving its implementation behind the same contract.

**Revisit trigger**: a contract that becomes a god interface spanning several domains, which is a signal to split the module.

---

## ADR-044 — Backend boundaries: 20 contexts, 27 NestJS modules

**Status**: Accepted.

**Context**: The owner's brief names 27 backend concerns. Treating each as an independent bounded context would create artificial distributed boundaries; collapsing them into one module would lose ownership.

**Decision**: 20 bounded contexts, each owning a schema, and 27 NestJS modules mapped one-to-one to the brief's concerns. Closely related modules (auth/users, clubs/crews, events/attendance, posts/comments/reactions, check-ins/Moments, trainers/bookings) share a context but keep separate services, controllers and public interfaces. Every table has exactly one owning module.

**Alternatives rejected**: 27 microservices (operational cost before product-market fit); 27 peer modules with no grouping (duplicated concepts across contexts); 20 modules with merged names (does not match the brief and hides responsibilities).

**Consequences**: A clear ownership map, an acyclic graph, and an extraction path. The module table in `BACKEND_ARCHITECTURE.md` §2 is the canonical list.

**Future implications**: A context can split into modules, or modules can become services, without changing the product contract.

**Revisit trigger**: a context whose modules change together so often that the split is pure overhead.

---

## ADR-045 — Transactional outbox with idempotent at-least-once consumers

**Status**: Accepted.

**Context**: State changes must not be committed without their downstream events, and queues deliver at least once.

**Decision**: Every event is written to `outbox_event` in the same transaction as the state change. A relay publishes to SNS; SQS delivers to consumers; each consumer records `(consumer, event_id)` in `processed_event` inside its own transaction. Handlers are idempotent and tolerate unknown fields.

**Alternatives rejected**: publishing directly after commit (a crash between commit and publish loses the event); two-phase commit (operationally heavy); exactly-once delivery (not available with SQS; idempotency is the practical answer).

**Consequences**: An extra table and relay process, and every consumer needs a dedupe write. Failures go to a DLQ with an alarm rather than disappearing.

**Future implications**: Replay is possible from the outbox; analytics and search can be rebuilt by replaying events.

**Revisit trigger**: event volume where the outbox table needs partitioning, or a requirement for ordered streams across aggregates (Kafka).

---

## ADR-046 — Realtime hosted on ECS behind the ALB, fan-out through Redis

**Status**: Accepted as the production target. Locally the same gateway runs as a Node process with Redis pub/sub (ADR-059). Activation of the ECS service is deferred to Phase 18C.

**Context**: The product needs authenticated WebSockets, presence, typing, ordered message delivery and horizontal scaling. The API must not be starved by connection storms.

**Decision**: A dedicated realtime ECS service behind the same ALB, authenticated at upgrade with the access token in a header, subscriptions authorised at subscribe time, and fan-out through Redis pub/sub. No sticky sessions; reconnects rebuild subscriptions and resume from per-conversation `seq`. API Gateway WebSocket is rejected.

**Alternatives rejected**: API Gateway WebSocket (opaque connection management, per-message cost, weak local emulation, split domain code); sticky sessions on the ALB (worse balancing, deploy disruption, no benefit when subscription rebuild is designed); a third-party realtime service (another processor for private messages).

**Consequences**: We own heartbeat, backpressure, close codes and reconnect semantics. Scaling is connection-count driven. Redis pub/sub is best-effort, so a missed publish is recovered by the client's fetch-on-resume.

**Future implications**: Regional realtime clusters can be added by routing users to the nearest endpoint; the protocol does not change.

**Revisit trigger**: connection counts or fan-out latency exceeding the Redis/ALB design, or a need for cross-region presence.

---

## ADR-047 — Terraform per environment, no console changes

**Status**: Accepted. The environment count is amended by ADR-057: local and closed-test are not Terraform environments; production (and an optional production-shaped validation inside 18C) is. The Terraform pattern itself is unchanged.

**Context**: Four environments with different data and credentials must be reproducible and auditable; console edits are invisible in review and impossible to reproduce.

**Decision**: Terraform modules plus one state per environment (S3 backend with locking), `bootstrap` applied once per account, plan on every PR, apply only from CI with approval for staging and production, daily drift detection.

**Alternatives rejected**: AWS CDK (good, but ties the IaC language to TypeScript and encourages imperative escape hatches); CloudFormation (verbose, slower iteration); manual setup (unreproducible, unauditable).

**Consequences**: Every resource is reviewable. Terraform state becomes a protected asset. Secrets are created as containers by IaC and filled by an operator or rotation job, never written into state.

**Future implications**: An additional environment or region is a new state, not a new set of scripts.

**Revisit trigger**: a provider feature unavailable in Terraform, or a multi-account structure that needs a different orchestration layer.

---

## ADR-048 — Secrets Manager, OIDC workload identity, per-environment KMS

**Status**: Accepted.

**Context**: Long-lived AWS keys in CI and secrets in task definitions are the most common cloud compromise path.

**Decision**: GitHub Actions assumes an AWS role via OIDC with a short-lived token. ECS tasks have separate execution and task roles scoped to their resources. Application secrets live in Secrets Manager, injected at task start or fetched at boot. KMS CMKs are per environment, and key policies deny cross-environment use.

**Alternatives rejected**: static AWS access keys in CI (leak risk, rotation burden); SSM Parameter Store for all secrets (fine for non-secret config, weaker rotation story); secrets baked into images (unacceptable).

**Consequences**: IAM policy becomes part of the IaC review. Rotation procedures must be documented and rehearsed. A compromised task can read only its own secrets.

**Future implications**: A move to another cloud keeps the pattern (workload identity plus a managed secret store); only the providers change.

**Revisit trigger**: a provider requirement that cannot use OIDC, or a secret that must be shared across many services (a signal to split it).

---

## ADR-049 — OpenTelemetry and CloudWatch with strict redaction

**Status**: Accepted.

**Context**: Three processes, queues, WebSockets and external providers. Debugging from unstructured logs is not viable, and logs are a privacy risk.

**Decision**: OpenTelemetry SDK in all processes, exported through an OTel collector to CloudWatch (metrics/logs) and a tracing backend (provider TBD). Structured JSON logs with `trace_id`, `request_id`, service, environment and route template. A redaction list forbids tokens, passwords, emails, coordinates, message bodies and signed URLs. Alarms are defined as code.

**Alternatives rejected**: vendor-specific agents in each process (lock-in, inconsistent context); logs only (no latency attribution); tracing only (no business-level alerts).

**Consequences**: Telemetry is part of the definition of done. Log volume needs sampling. The tracing backend is a replaceable exporter.

**Future implications**: A different observability vendor is a collector configuration change, not an instrumentation rewrite.

**Revisit trigger**: cost or cardinality exceeding the value, or a provider that cannot ingest OTLP.

---

## ADR-050 — Backup and disaster recovery: PITR, cross-region copies, drills

**Status**: Accepted.

**Context**: The product holds irreplaceable social and financial records. A backup that has never been restored is a hope, not a control.

**Decision**: RDS automated backups with 35-day retention and PITR, daily cross-region snapshot copies, S3 versioning and cross-region replication for originals, versioned Terraform state, and a recorded restore drill before public launch. Targets: RPO ≤ 15 minutes, RTO ≤ 4 hours.

**Alternatives rejected**: nightly logical dumps only (RPO too high, restore slow); same-region backups only (region failure loses everything); no documented targets (no way to judge a drill).

**Consequences**: Storage cost and an operational calendar. A restore drill is a phase gate, not a nice-to-have.

**Future implications**: Multi-region active-passive can reuse the cross-region copies; the runbook is the foundation.

**Revisit trigger**: a measured RTO above target, or a compliance requirement for a shorter RPO.

---

## ADR-051 — Staff access: separate realm, MFA, single-moderator bootstrap

**Status**: Accepted (owner decision on staffing).

**Context**: Staff can read private reports, remove content and ban accounts. The owner wants to start with one moderator account. Reusing member identity for staff would make privilege escalation a profile bug.

**Decision**: A separate `staff_user` table and session model, a separate JWT audience and signing key, mandatory TOTP MFA in staging and production, 30-minute sessions, and a CLI bootstrap for the first owner-admin account. Local/test seed creates `moderator@swolo.local` with a password read from `SEED_MODERATOR_PASSWORD` or generated and printed once; nothing is committed. One moderator is a supported beta configuration, with every action audited and reversible where the domain allows. A second reviewer is a role capability, not a schema change.

**Alternatives rejected**: member accounts with an `is_admin` flag (one compromised profile becomes platform compromise); shared moderator credentials (no accountability); requiring two staff from day one (blocks beta operation before there is revenue to staff it).

**Consequences**: Staff cannot use the member app for moderation; the console is separate. A single moderator has a conflict-of-interest risk on appeals of their own decisions, recorded as `RISK-35` and revisited before public launch.

**Future implications**: Additional roles, review queues and a two-person rule for bans are additive. Staff SSO can replace password+TOTP without touching member identity.

**Revisit trigger**: public launch, a second moderator, or any appeal against the sole moderator's decision.

---

## ADR-052 — Admin console: server-rendered, separate host, no SPA

**Status**: Accepted.

**Context**: The product forbids a consumer web application but permits a restricted internal moderation console. A React SPA would add a second frontend toolchain, a build pipeline and a large attack surface for a tool used by a handful of staff.

**Decision**: Server-rendered HTML from the API process, on a separate `admin` host, behind the staff realm and WAF IP allow-listing where practical. Strict CSP, no third-party scripts, forms with CSRF protection, no client-side state beyond progressive enhancement. The console never exposes member-facing features.

**Alternatives rejected**: a React/Vue SPA (duplicate toolchain and auth surface); a separate admin service (premature split); using the mobile app for moderation (violates the native member experience and store rules).

**Consequences**: Fast to build, small attack surface, no build step. UI richness is limited, which is appropriate for an internal tool. Templates and routes live with the administration module.

**Future implications**: If the console grows into a full operations product, it can become its own service behind the same staff realm.

**Revisit trigger**: staff workflows that genuinely need rich interactivity or real-time collaboration.

---

## ADR-053 — Payments: Stripe with Connect for real-world rails

**Status**: Accepted as the production processor. **Stripe is not activated now**; the fake provider is used until Phase 18B/18C (ADR-060, ADR-062).

**Context**: The owner confirmed Stripe, to be activated later, but asked for full payment functionality to be built now. Trainer sessions, classes and event tickets are real-world services; digital entitlements are store-billed.

**Decision**: Stripe (Payment Intents, Connect Express accounts for professionals, webhooks with signature verification) for real-world services and marketplace payouts. StoreKit 2 and Play Billing for digital entitlements, verified server-side. A server-side `purchase_classification` matrix chooses the rail; the client never does. The integration is built and tested against Stripe test mode in Phase 13; live activation waits for the owner's account and company details.

**Alternatives rejected**: a single rail for everything (violates store policy for digital goods); store billing for real-world services (unnecessary commission and policy mismatch); PayPal/Adyen (viable, but Stripe Connect fits the marketplace payout model with less custom work).

**Consequences**: Two payment integrations, one entitlement model and one ledger. Stripe test mode lets Phase 13 complete without live credentials; live mode is a configuration and onboarding step, not a code change.

**Future implications**: Another processor is an adapter behind `PaymentsFacade`. Adding a region-specific rail does not change entitlements.

**Revisit trigger**: a store policy change, Stripe onboarding unavailable in a launch market, or payout economics that no longer work.

---

## ADR-054 — Analytics: first-party only, no advertising or attribution SDKs

**Status**: Accepted.

**Context**: Product decisions need usage data; the privacy posture and store declarations forbid tracking users across other companies' apps and websites.

**Decision**: A first-party `product_event` ingest endpoint with a documented event name registry, no free text, no PII and no advertising identifier. Crash reporting is the only third-party SDK in this category and is declared in the privacy manifest and Data safety form. No ad, attribution or social-login analytics SDKs.

**Alternatives rejected**: Firebase Analytics (convenient, but its default collection and ad-id linkage would contradict the tracking declaration); a CDP (another processor and a large data surface before there is a data team); no analytics (product decisions become guesses).

**Consequences**: Less out-of-the-box tooling; the event registry must be maintained. The privacy declaration stays truthful.

**Future implications**: A warehouse can consume the same events. Adding a tracking SDK would require a policy rewrite and user consent, not a config flag.

**Revisit trigger**: a funded growth function that requires attribution, which would be a product and legal decision first.

---

## ADR-055 — Maps and places: MapKit + Google Maps/Places behind adapters

**Status**: **Superseded by ADR-061.** Retained for history; do not implement.

**Context**: iOS and Android have different native mapping expectations; place search and geocoding need a licensed provider; scraping is forbidden.

**Decision**: MapKit on iOS, Google Maps SDK for Android, Google Places for autocomplete/geocoding behind a `PlacesProvider` adapter in `GeolocationModule`. Both clients use the same backend for place search and reverse geocoding so results and attribution are consistent. Keys are restricted by bundle/package and signing certificate.

**Alternatives rejected**: Mapbox for both (consistent cross-platform rendering, but another SDK and key; native map expectations differ); OpenStreetMap tiles without a licensed place API (attribution and data-quality burden); scraping (licence violation).

**Consequences**: Two map SDKs and one place provider. The adapter isolates a future provider change.

**Future implications**: A switch to Mapbox or Apple Maps for place data changes one adapter and the client key, not the venue model.

**Revisit trigger**: owner decision on `Q-10`, a pricing change, or a launch market where Google Places is unavailable.

---

## ADR-056 — OpenAPI is authored, not generated from decorators

**Status**: Accepted.

**Context**: NestJS can generate OpenAPI from decorators, which guarantees the spec matches the implementation. It also makes the implementation the definition of the contract, which is backwards when two independently built clients are the consumers.

**Decision**: `contracts/openapi/swolo.v1.yaml` is authored and reviewed as the contract. DTOs and controllers are written to match it. CI validates real responses against the schema and treats a mismatch as a failure. Client models are generated from the authored spec; transport stays hand-written.

**Alternatives rejected**: decorator-generated spec (implementation drift becomes contract drift, and a decorator mistake silently changes the public API); hand-written clients (guaranteed divergence between platforms).

**Consequences**: The contract can be designed before code, reviewed by both client teams, and diffed for breaking changes. It must be maintained deliberately; CI catches response drift.

**Future implications**: The same authored contract can generate server interfaces, mocks and documentation without changing the workflow.

**Revisit trigger**: contract maintenance cost exceeding the value, with a generator that produces reviewable, stable output.

---

## ADR-057 — Zero-upfront-cost development with three environment classes

**Status**: Accepted (owner direction, 2026-12-06).

**Context**: Phase 1 delivered a production architecture that assumes AWS, Stripe, Apple/Google developer accounts and a domain. The owner has no budget for those before public release, but will not reduce scope or replace the native apps. Development must therefore run the real product locally at zero recurring cost, with paid services activated only at launch.

**Decision**: Three environment classes:

- **A — `local`**: the full product on the developer's computer, using free containers and native toolchains.
- **B — `closed-test`**: Environment A exposed to authorised testers over LAN or a temporary Cloudflare Quick Tunnel; not a separate deployment and not production.
- **C — `production`**: the documented AWS + managed-provider topology, provisioned only in Phase 18C after explicit owner spend approval.

CI is a disposable run of Environment A, not a fourth environment. `staging` is retired as a standing environment; an optional production-shaped validation can run inside 18C.

**Alternatives rejected**: waiting for funding (delays the product); reducing scope (violates the owner's requirement); a web prototype (violates native-only and would be thrown away); relying on a cloud free trial (not permanent, can incur charges, contradicts the zero-cost rule).

**Consequences**: The development computer is also the closed-test host; local adapters need contract tests to stay honest; production cannot be claimed until 18C. The architecture, schema, contracts and feature set are unchanged.

**Revisit trigger**: funding is approved and 18C begins, or a free tool's licence/terms change such that it is no longer free for this project.

---

## ADR-058 — External providers behind ports, with local-first adapters

**Status**: Accepted.

**Context**: Every external dependency is a potential cost, account requirement, outage and privacy processor. If feature code imports provider SDKs, switching providers or running locally becomes a rewrite.

**Decision**: Define ports for database access, cache, object storage, job queue, email, social identity verification, payments, store billing, push, places, moderation, map style, secrets and telemetry. Domain and application code depend only on the port. Local/free adapters implement the same ports as production adapters, and every adapter passes a shared contract suite. SDK imports outside `libs/platform/providers` fail CI.

**Alternatives rejected**: direct SDK calls (couples the domain to a vendor and blocks local operation); a generic "cloud abstraction" layer (too vague to test); environment conditionals in business logic (untestable and leaks infrastructure into the domain).

**Consequences**: More interfaces and one extra indirection; in exchange, local development is real, provider changes are adapters, and production parity is testable.

**Revisit trigger**: a port that becomes a god interface spanning unrelated capabilities, or a provider whose semantics cannot be expressed by the port without leaking vendor types.

---

## ADR-059 — Local stack: containers, filesystem media, BullMQ, Mailpit and self-hosted identity

**Status**: Accepted.

**Context**: The local environment must run the whole product for free without becoming a simplified imitation of production.

**Decision**: Run PostgreSQL with PostGIS, Redis and Mailpit in Docker Compose (or a compatible free runtime). Run api/realtime/worker as native Node processes. Use the real self-hosted identity stack. Use local filesystem storage behind `ObjectStoragePort`, BullMQ behind `JobQueuePort`, Mailpit behind `EmailPort`, the fake provider behind `PaymentProvider`, the log adapter behind `PushProvider`, MapLibre with local style/tile fixtures, and a seeded places fixture. Do not require MinIO, ElasticMQ, LocalStack, Cognito, Stripe CLI or a paid map key.

**Alternatives rejected**: SQLite/in-memory database (cannot test PostGIS or exclusion constraints); MinIO + ElasticMQ (more moving parts and still not exact production semantics); a cloud dev account (violates zero cost); mocked repositories (violates the real-functionality rule).

**Consequences**: One command starts the stack; the schema and business logic are identical to production; local behaviour is close but not identical, so the 18C parity suite is mandatory.

**Revisit trigger**: a local service cannot reproduce a production constraint that a feature depends on, or the container runtime becomes non-free for this project.

---

## ADR-060 — Fake payment provider now; Stripe/StoreKit/Play activation later

**Status**: Accepted (owner direction).

**Context**: The payment domain is in v1, but Stripe activation, KYC and store accounts require a legal entity and money. The owner wants the full payment functionality built now and activated only at launch.

**Decision**: Implement the complete payment domain and a `PaymentProvider` port. Use a fake provider that exercises success, decline, cancel, refund, partial refund, dispute, duplicate webhook and out-of-order webhook scenarios. Build Stripe and store-billing adapters behind the same ports but do not request credentials or activate them. The fake provider is refused when `APP_ENV=production`. Entitlements are granted only from server-verified payment state.

**Alternatives rejected**: deferring the payment domain (loses v1 scope and forces a late redesign); using Stripe test mode now (needs an account and keys, and is not zero-cost); a client-side fake (violates server authority and would hide integration defects).

**Consequences**: Phase 13 can be completed and tested locally; real payment processing remains unverified until 18B; the ledger, classification, refunds, payouts and entitlements are built once.

**Revisit trigger**: 18B authorisation, or a store policy change that alters the rail matrix.

---

## ADR-061 — Maps: MapLibre Native with configurable style/tiles

**Status**: **Superseded by ADR-068** (implementation uses MapKit on iOS). **Supersedes ADR-055.**

**Context**: The previous provisional decision used MapKit on iOS and Google Maps on Android, with Google Places. That requires a Google Maps key and creates platform-specific rendering and a billing dependency. The owner requires zero-cost development and native maps on both platforms.

**Decision**: Use MapLibre Native on iOS and Android with a configurable style URL and tile source. Development uses a small, licence-clean local style/tile fixture for seeded cities; production uses a licensed style/tile provider selected after terms review. PostGIS remains the source of truth for venue search, distance and geospatial filters. Place search/geocoding goes through `PlacesProvider`; development uses a seeded fixture, production a licensed provider. No Google Maps SDK key is required.

**Alternatives rejected**: MapKit + Google Maps (platform split and billing/key dependency); Mapbox (viable, but adds a paid provider and SDK for both); public OpenStreetMap tiles without a licence review (not acceptable for an unlicensed production surface); a static map image (violates the native-map requirement).

**Consequences**: One renderer and style pipeline across platforms; MapLibre's gesture/accessibility behaviour must be tested on both; development map coverage is fixture-limited until a licensed tile provider is activated.

**Revisit trigger**: MapLibre cannot meet a required platform/accessibility behaviour, or a licensed tile provider's terms/pricing make another renderer preferable.

---

## ADR-062 — Paid distribution and production infrastructure deferred to 18B/18C

**Status**: Accepted (owner direction).

**Context**: Apple, Google, Stripe, AWS, domains and professional services cost money. Activating them before the product is complete wastes spend and creates operational surface the project cannot yet support.

**Decision**: Split release into three gates:

- **18A — free pre-release validation**: simulator/device builds, local E2E, signed APK, adapter parity, no store or AWS account.
- **18B — paid distribution activation**: Apple Developer Program, App Store Connect, TestFlight, APNs, Google Play, domain, Stripe test/onboarding, store products.
- **18C — production infrastructure activation**: AWS resources, live Stripe, licensed providers, parity, restore and load evidence.

Each gate requires a separate explicit owner authorisation; approving a phase or merging code does not authorise spend. Phase 19 remains deferred until 18C.

**Alternatives rejected**: activating everything at Phase 2 (monthly burn before value); activating only at public launch with no staging (unverified production); letting an agent decide to spend (no authority).

**Consequences**: No infrastructure bill before launch; release work is staged; 18B/18C require current price/terms verification rather than historical assumptions.

**Revisit trigger**: the owner provides a funded launch budget and authorises a gate, or a store/provider requirement forces earlier activation.

---

## ADR-063 — Production refuses development adapters and debug configuration

**Status**: Accepted.

**Context**: A fake payment provider, local storage, Mailpit, seed users or a debug admin bypass reaching production would be a security and integrity failure. Environment variables are easy to misconfigure.

**Decision**: `loadConfig()` runs before the app listens. In `APP_ENV=production` it currently rejects fake/local/log/mailpit/fixture drivers, local API/realtime binds, cleartext or local realtime/map URLs, MFA bypass and local/tunnel origins. It fails fast with a list of violations. Provider-key completeness and non-TLS data-connection checks are 18C additions; they are not falsely claimed as current. `closed-test` rejects production secrets and real member data. A production boot failure is the correct outcome for incomplete configuration.

**Alternatives rejected**: a warning log (ignored under pressure); relying on review (configuration drift); a separate production build (the same image must be promoted).

**Consequences**: Production cannot start half-configured; local/closed-test remain flexible; the guard itself needs tests and must be part of the 18C smoke suite.

**Revisit trigger**: a new adapter or environment class is added, requiring the guard matrix to be extended.

---

## ADR-064 — Free CI: Linux backend/Android; local Mac for iOS

**Status**: Accepted.

**Context**: Paid macOS CI runners would violate the zero-upfront-cost rule, but iOS must still be built and tested.

**Decision**: Run backend, contract, database, documentation and Android jobs on free Linux CI. Build and test iOS on a local Mac or an optional self-hosted Mac runner. Do not make a paid macOS runner a dependency of development or phase acceptance. If no Mac is available, record iOS verification as not run and state the exact command a human must execute.

**Alternatives rejected**: paid macOS runners (cost); skipping iOS (violates native both-platform requirement); cloud Mac free trials (temporary and charge-prone).

**Consequences**: iOS feedback is local/slower; CI cannot certify iOS by itself; 18A requires an actual simulator build before spending on distribution.

**Revisit trigger**: a free macOS runner becomes genuinely available, or the owner funds CI.

---

## ADR-065 — Closed testing through a scoped Cloudflare Quick Tunnel

**Status**: Accepted.

**Context**: Remote testers need to reach the local backend without a paid host. A tunnel also creates exposure risk.

**Decision**: Use Cloudflare Quick Tunnel for Environment B. Expose only the API and realtime gateway; never PostgreSQL, Redis, Mailpit, admin, metrics or the filesystem. Require application authentication, test-only accounts, rate limits, an explicit origin allow-list and a per-session tunnel. Check current Cloudflare terms; treat Cloudflare as a processor for tunneled traffic; never send real member data. Document that the development computer must stay online. The tunnel is temporary and has no SLA; it is not production hosting.

**Alternatives rejected**: a paid host (cost); ngrok free tier (account/terms and limits); exposing the whole machine (unacceptable); no remote testing (misses real-device coverage).

**Consequences**: Testers depend on the developer's machine and a random URL; the exposure surface is small but must be checked each session.

**Revisit trigger**: Cloudflare changes Quick Tunnel terms/availability, or a funded test environment replaces it.

---

## ADR-066 — Adapter contract tests and local/production parity

**Status**: Accepted.

**Context**: Local adapters can silently diverge from production. A feature that passes locally may fail on S3, SQS, Stripe, APNs or a licensed provider.

**Decision**: Every port has one shared contract suite. Local adapters must pass it in CI; production adapters must pass it against a sandbox/test account before activation, and again in 18C parity. The suite covers storage ownership/expiry/deletion, queue retry/delay/DLQ/idempotency, email templates/links, payment scenarios/webhooks/idempotency, store receipt verification, push token invalidation, places/moderation failure modes and database migrations/constraints. 18C deploys the same image and runs the same suite before traffic.

**Alternatives rejected**: testing only the production adapter (no local feedback); testing only the local adapter (false confidence); manual parity (not repeatable).

**Consequences**: More test code and sandbox setup; in exchange, provider swaps and production activation are evidence-based.

**Revisit trigger**: a port gains behaviour the suite cannot express, or a provider's sandbox stops representing production.


---

## ADR-067 — Environment and provider timing amendment

**Status**: Accepted (owner direction, 2026-12-06).

**Context**: ADR-016, ADR-047, ADR-051 and ADR-053 were accepted before the zero-upfront-cost amendment. Their decision text contains environment and provider timing that assumes a standing `staging` environment, an early Terraform apply or Stripe test mode in Phase 13. The decisions themselves remain sound; only those clauses conflict with ADR-057…ADR-062. The ADR rules forbid silently editing accepted bodies, so this ADR records the replacement clauses explicitly.

**Decision**: The following clauses are replaced. This ADR does **not** supersede the remaining content of the affected ADRs.

| Affected ADR | Historical clause (retained in the body) | Clause now in force |
|---|---|---|
| ADR-016 | Rehearse certificate rotation in `staging` before Phase 18 | Rehearse against the 18C pre-production hosts before enabling pinning. Closed-test uses platform TLS without pinning. If rotation cannot be rehearsed, do not pin |
| ADR-047 | Apply Terraform with approval for `staging` and `production` | Terraform may be written and planned earlier, but `apply` happens only at 18C after explicit spend approval. There is no standing `staging` environment; any production-shaped validation runs inside 18C |
| ADR-051 | Require TOTP MFA in `staging` and `production` | Require TOTP MFA in `closed-test` and `production`; local development uses the documented bootstrap exception. The staff realm, separate audience/key and 30-minute sessions are unchanged |
| ADR-053 | Build and test against Stripe test mode in Phase 13 | Build the Stripe adapter in Phase 13 behind the payment port, exercised by the fake provider. Stripe test mode starts at 18B after owner authorisation; live mode at 18C. StoreKit/Play adapters remain deferred to 18B |

**Also clarified**: `staging` is retired as a standing environment (ADR-057). Environment B is the local stack exposed to testers, not a deployment. AWS, Apple/Google distribution, the domain, Stripe and licensed providers are activated only at 18B/18C (ADR-062).

**Alternatives rejected**: editing the accepted ADR bodies (violates the append-only rule); leaving the contradiction unrecorded (readers would follow obsolete timing); declaring the whole ADRs superseded (their core decisions still apply).

**Consequences**: Readers must apply this clause table when reading the four affected ADRs. No table, contract or module changes. Future amendments should extend this pattern or supersede an ADR cleanly rather than editing it.

**Revisit trigger**: the owner changes the 18A/18B/18C sequence, or a future ADR supersedes one of the affected decisions in full.

---

## ADR-068 — Maps: MapKit on iOS, MapLibre on Android behind a view abstraction

**Status**: Accepted (2026-12-07). **Supersedes ADR-061.**

**Context**: ADR-061 selected MapLibre Native on both platforms to avoid a Google Maps key. During the Phase 5 implementation the iOS feature was built on MapKit instead: it is the native Apple renderer, requires no SDK dependency or key, and follows Apple's map terms. Android uses MapLibre `11.8.0` with a style URL served by `/v1/config`. Both consume the same venue/event/club read model and return the same venue ids; no backend contract depends on the renderer.

**Decision**: iOS uses MapKit behind a `VenueMap` SwiftUI view; Android uses MapLibre behind a Compose view. A map style/tile URL remains configurable for Android; iOS uses Apple's native map data with no separate key. PostGIS remains the source of truth for search, distance and filters. Place search/geocoding remains behind `PlacesProvider` (fixture locally, licensed Mapbox adapter when configured), independent of the renderer. Selecting any marker opens the same venue detail on both platforms.

**Alternatives rejected**: MapLibre on both platforms (extra iOS SDK and build surface with no functional gain for this phase); Google Maps on both (key and billing dependency); web or static maps (violates the native-map and interaction requirements).

**Consequences**: Rendering and gesture details differ slightly by platform, but data, markers, filters, permissions and distance semantics are shared. Production iOS requires no map key; Android requires a licensed style/tile provider before public launch. Device-level map behaviour remains unverified on this Linux host.

**Revisit trigger**: Cross-platform visual/style parity becomes a product requirement, or MapKit cannot meet a required interaction or licensing requirement.

---

## ADR-069 — Owner-approved visual design phase and the SWOLO design system

**Status**: Accepted (2026-12-10). **Amends `EXC-08`.**

**Context**: `EXC-08` deferred all visual design until the functional platform was complete and a separate design phase was approved. On 2026-12-10 the owner approved that phase and supplied seven reference images: a photographic welcome screen with a large display headline and a pill primary action; a dark home dashboard with a week strip and media cards; a dark editorial statistics/diary layout with oversized condensed headings; a black workout list with rounded cards, dot-matrix month grids and a floating pill bar; a blurred-glass profile header with large name, stat row, tag chips and a white pill action; a dark social feed with a light top section, pill filters and a floating glass bar with a raised centre button; and a black-and-white profile plus glass comment surface. The references establish one visual direction: near-black canvas, off-white inverse surfaces, very large compressed display type, 28 pt card radii, hairline strokes, one ice-mint accent used only for state, and floating capsule navigation.

**Decision**: Implement that direction as a shared token and component layer on each platform, and restyle the existing screens to use it. No feature, endpoint, schema, permission, validation or user journey changes. The design authority is the supplied reference set; it is described in this ADR because the images are owner-supplied and are not vendored into the repository. Tokens live in `SwoloUI/SwoloDesignSystem.swift` and `core/ui/theme/SwoloTheme.kt`; components in `SwoloUI/SwoloComponents.swift` and `core/ui/components/`. Screens may not introduce colours, radii or type sizes outside the tokens. Photography is used only where the references use it: the welcome hero, supplied as a single generated asset per platform (`SwoloHero` / `swolo_hero`), with a gradient scrim that keeps text contrast independent of the image, and the profile header, which blurs the member's own avatar rather than shipping a second photograph. One pastel five-stop gradient (`SwoloGradient`) exists as a shared component for the single primary social action, taken from the reference profile card; screens may not build their own.

**Alternatives rejected**: redesigning each screen ad hoc (drift between screens and platforms, and the exact failure `AGENTS.md` R3 and R9 forbid); copying the references' content (their screens show workout tracking and a casino product — both outside the product, `EXC-01`); introducing a third-party design system or UI kit (a new dependency with no functional gain, and it would replace the established native stack); shipping the existing default Material/iOS surfaces with only a colour change (does not implement the references' type, radii, surfaces or navigation).

**Consequences**: `EXC-08` is amended, not removed: visual design is now authorised as a standing constraint rather than deferred, and any future screen must use the tokens. The functional exclusions stand — no workout tracking, no performance metrics, no engagement-maximising feed, no decorative animation. Native UI remains SwiftUI and Compose; the shared layer is tokens and components per platform, not shared UI code (`EXC-04`). The floating tab bar is a presentation change only: every destination, tag index and deep-link mapping is unchanged, and the bar scrolls because SWOLO has more destinations than the reference app. Accessibility identifiers, touch targets and Reduce Motion behaviour are preserved. Visual verification requires a device or simulator, which this Linux environment cannot provide, so the render itself remains an open item (KI-51).

**Revisit trigger**: The owner supplies a revised reference set; a platform convention (for example, a future iOS tab-bar API) makes the floating bar break navigation; or an accessibility audit finds a contrast or target-size failure in the token set.

---

## ADR-070 — Five-destination navigation and a flat, photography-led canvas

**Status**: Accepted (2026-12-12). **Supersedes the navigation and gradient decisions in ADR-069.**

**Context**: The owner supplied a second reference set on 2026-12-12 and asked for the visual presentation, layout and navigation to be redesigned around it. The set shows: a near-black workout list with huge display type, trailing circular icon buttons, number-led tiles, dot-matrix calendars and a floating four-icon bar; a dense dark market dashboard with a five-icon bar; a photographic black-and-white profile with a name and stat row over the image, grey tag chips and a white pill action; light glass panels over photography; a light account list with row destinations and badges; a dark photo journal with date-led cells; a black social feed and story viewer with a five-icon floating bar. The common language is: flat near-black canvas, monochrome photography, one restrained accent, hairline surfaces, very large tight display type, icon-only floating navigation with five destinations, and number-led grouping. ADR-069's scrolling bar and pastel gradient action do not appear in this set and conflict with it.

**Decision**: Keep the token layer, re-base it on the new set (flat ink `#09090B`, card `#121316`, radius 26, tracking −1.8 display, tabular numerals) and remove the last non-reference decoration: the canvas accent bloom and the five-stop `SwoloGradient` social button. The primary navigation becomes five destinations on both platforms — Feed, Explore, Moments, Messages, Profile — in one floating capsule of icon-only targets with the active destination on a raised tile. Venues, people, clubs and crews, events and coaching move into an Explore destination; check-ins, safety and account move behind the profile's account card; alerts stay one tap from the Feed header on Android and from the profile card on iOS. Every destination, route, deep-link host and screen is unchanged. The profile header stops blurring the avatar: it shows the member's photo with a scrim, or a monogram when no photo exists. `docs/DESIGN_SYSTEM.md` records the tokens, components, states and rules.

**Alternatives rejected**: keeping the scrolling twelve-item bar (a reference mismatch, and the exact anti-pattern the brief names); a Material `NavigationBar` or SwiftUI `TabView` system bar (default styling that conflicts with the references, and a different look per platform); adding a sixth destination for a feature (the set never exceeds five); keeping the pastel gradient (not present in the new references and visually decorative); an Explore screen that stacks each feature's own page header (duplicate headings and wasted vertical space); deleting the features that no longer own a tab (silent feature loss).

**Consequences**: The information architecture is smaller, so the primary experience reads in one pass. Every feature remains reachable; Android maps secondary routes to their owning tab so the bar state is always correct, and iOS reaches them from the profile card or the Explore directory. Deep links to a feature that used to own a tab now open that feature with the owning tab selected. Platform packages keep their own screens; the shared layer stays tokens and components, not shared UI code (`EXC-04`). No endpoint, schema, permission or validation changes. Verification limits are recorded in `PHASE_PROGRESS.md`; iOS is source-only here.

**Revisit trigger**: The owner supplies another reference set; a store or platform convention makes the custom bar fail; or a usability test shows members cannot find a feature that left the bar.

---

## ADR-071 — Approved editorial style, transferred to every screen on both platforms

**Status**: Accepted (2026-12-12). **Supersedes the tokens, typography, accent and bar treatment in ADR-070.**

**Context**: After the ADR-070 pass the owner said the result still read as generic AI design and supplied six new references. One was chosen and built as a standalone study, `docs/preview/profile/`: a dark editorial club profile with a handle bar, ringed portrait, counts, serif name, four actions, five circular highlights, four icon tabs and a 3×3 mixed grid of photographs and print tiles. The owner approved that page and asked for the same tokens, components and references to be applied to every screen on iOS and Android.

**Decision**: Rebuild the shared token layer on the approved page. Warm ink `#0A0A0B`, panels `#111112` and `#17171A`, cream paper `#ECE8DF`, tan accent `#C2B39A`, wine `#4B1B1E`, warm text `#F2F0EA` and mono metadata `#85848A`. Radii drop to 14 (card), 9 (control) and 6 (chip). Display type becomes serif, section labels and stat captions become uppercase monospaced, numerals stay tabular sans. Buttons become 44 pt square-cornered paper or hairline controls; the floating capsule bar becomes a fixed bar with a hairline and an outlined centre control. Shared components gain `SwoloCrestAvatar` (tan ring) and `SwoloPosterTile` (ink, tan, paper, wine print tones). The profile composition is rebuilt to the reference: handle bar, ringed portrait, two count rows, serif name and location, two actions, a horizontal index of real destinations and the existing account sections below. No feature, route, endpoint, schema, permission or validation changes. `docs/DESIGN_SYSTEM.md` is rewritten to match; the study stays in `docs/preview/profile/` as the visual reference.

**Alternatives rejected**: keeping the mint accent and floating capsule (both are absent from the approved page); bundling Instrument Serif and Inter Tight (two font files per platform, licence and size cost, no functional gain — the system serif and sans carry the same hierarchy); copying the reference's fictional club content into the apps (invented data, contrary to R1 and R6); styling only the profile (the owner asked for every screen, and token drift is the failure mode R3/R9 forbid).

**Consequences**: Every screen inherits the editorial language through the shared token and component layer. Surfaces that had bypassed it were moved onto the tokens: the auth form panel, the feed header and action controls, the feed notice, the message cards, bubbles and composer, community badges, trainer and event badges, iOS settings actions, and the Android filter chips, post actions, danger action and auth badge. Platform dialogs keep native Material and UIKit form controls, with colours from the shared scheme; `DESIGN_SYSTEM.md` §5 records that exception. Platform packages keep their own screens; the shared layer remains tokens and components per platform, not shared UI code (`EXC-04`). Android compiles in this environment. iOS is source-only here, so the Swift changes are unverified until Xcode runs; that gap is recorded in `PHASE_PROGRESS.md` (KI-51).

**Revisit trigger**: The owner supplies another reference set; the serif display fails a legibility or Dynamic Type check; or a future platform convention makes the fixed bar fail navigation.

---

## ADR-072 — GitHub-hosted remote mobile toolchain and Maestro screenshot gallery

**Status**: Accepted (2026-12-17).

**Context**: The owner develops on Windows, has no Mac, and will not install Android Studio, Xcode, SDKs, JDKs, Gradle caches or emulators on the PC or in a persistent agent workspace. The existing `ios.yml` compiled and launched a simulator build on GitHub's free macOS runner, and `android.yml` built an APK on Ubuntu, but Android had never been booted, `ios.yml` run #35 failed on a Swift 6 MainActor/sendability error in a `PhotosPicker` label, and neither platform produced a repeatable set of screen captures that an agent could inspect. KI-15 and KI-51 recorded those gaps. The owner asked for a zero-cost remote build, launch, Maestro-driven UI walkthrough, combined visual gallery, and repeatable agent skills.

**Decision**: Keep every toolchain on temporary GitHub-hosted runners and extend the existing workflows instead of replacing them. `ios.yml` fixes the `PhotosPicker` label closures by using standard SwiftUI modifiers and nonisolated token statics (`SwoloType`, `SwoloPalette`), then in its `launch` job installs JDK 17 and the open-source Maestro CLI, starts a test-only Python fixture server on `localhost:3000` (the Debug build's existing API base URL), and runs `.maestro/flows/ios` against the installed simulator app. `android.yml` gains `workflow_dispatch` and an `emulator` job that builds the debug APK in the existing debug-only TEST MODE, boots a Pixel 6 / API 36 emulator through `reactivecircus/android-emulator-runner`, installs the APK and runs `.maestro/flows/android`. Both jobs upload a compact 7-day preview artifact (screenshots, JUnit, Maestro log, fixture log) and surface failures as annotations. A new `mobile-preview.yml` triggers on `workflow_run` completion of `ios`/`android` on `main` (or manual dispatch), downloads the newest completed artifact per platform, builds one combined gallery from `docs/preview/combined/` via `scripts/build-mobile-preview.mjs`, uploads `mobile-preview-gallery`, publishes a rolling `mobile-preview-latest` release zip, and deploys to GitHub Pages only when the Pages API reports `build_type=workflow`; otherwise it prints the exact one-time Pages setting. Test data stays isolated: the iOS fixture in `scripts/mobile-fixture/` is test-only and never referenced by app, backend or production code, and Android uses the compile-time debug-only `DemoMode`, which release builds cannot enter. The 14 screen IDs are shared across both platforms, the flows and the gallery. Agent instructions live in `.agents/skills/swolo-mobile-qa/SKILL.md` and an equivalent `.claude/skills/swolo-mobile-qa/SKILL.md`, with five explicit verification levels.

**Alternatives rejected**: Installing Xcode, Android Studio, SDKs, JDKs or emulators on Windows or in the persistent workspace (large persistent downloads and build caches; the owner explicitly forbids it); paid device farms or Maestro Cloud as a dependency (Appetize, BrowserStack, Sauce Labs; violates the zero-cost rule); a React Native, Flutter, Expo, WebView or web mockup (must exercise the real native apps); fixture or demo data in production API paths or automatic demo entry in release builds (breaks production auth and R1); a second Android build system or duplicate workflows (extend `android.yml`/`ios.yml`); coordinate-based Maestro taps or screenshots without assertions (brittle and cannot fail properly); committing screenshots or build output to the repository (stale, large, and mixes evidence with source).

**Consequences**: Both native apps have a zero-cost, repeatable remote pipeline from source change to visually inspectable screenshots. The pipeline proves compilation, simulator/emulator launch, scripted interaction and single-frame appearance only; real devices, cameras, push, payments, realtime, real third-party sign-in and iOS XCTest remain outside its evidence. GitHub Pages needs a one-time repository setting (`Source: GitHub Actions`) that `GITHUB_TOKEN` cannot apply, so the rolling release zip and artifact are the guaranteed fallback. Maestro adds JDK 17 and its CLI only inside the temporary jobs; Android artifacts store gradients and screenshots within the free 500 MB allowance with 7-day retention. `workflow_run` fits previews only after the workflow files are on `main`; dispatches cover later manual runs. The launch job retries Maestro once with a fresh driver only when JUnit or the console shows an XCUITest disconnect or snapshot timeout (`Device became unreachable`, `Unknown error`, `Maestro driver timed out`, `main thread busy`); assertion and selector failures are never retried. Flow 01 and the shared sign-in subflow also retry the post-sign-in wait once and dismiss the iOS 18+ "Save Password?" sheet with an optional `Not Now` tap; Simulator builds skip the notification permission prompt while physical devices keep it. The simulator jobs stay on `macos-26-intel` because the arm64 `macos-26` runner was not acquired under free capacity limits (run #45).

**Revisit trigger**: GitHub withdraws free standard hosted runners for public repositories; a required interaction cannot be expressed reliably in Maestro and justifies XCUITest/Compose UI tests; GitHub Pages configuration changes; screenshots outgrow the artifact or release budget; or real-backend integration scenarios replace the fixtures.
