# SWOLO — System Architecture

| | |
|---|---|
| Status | Phase 1.5 accepted (2026-12-06); architecture preserved; Phase 2 scaffold implements the local-first environment |
| Last reviewed | 2026-12-06 |
| Authority | Components, module boundaries, client architecture, data flows, integration patterns |
| Companions | [`PRODUCT_SPECIFICATION.md`](PRODUCT_SPECIFICATION.md), [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md), [`API_SPECIFICATION.md`](API_SPECIFICATION.md), [`DECISIONS.md`](DECISIONS.md) |

---

## 1. Principles

1. **One backend, two native clients.** A single versioned REST + WebSocket contract serves both applications. Native code diverges in *implementation*, never in *contract*.
2. **Modular monolith, three processes.** One NestJS codebase, deployed as `api`, `realtime` and `worker`. Modules have explicit boundaries and may be extracted into services later without a rewrite.
3. **PostgreSQL is the system of record.** Redis, CDNs and caches are accelerators. Losing Redis must cost latency, not data.
4. **One write path.** All mutations go through the HTTP API. WebSockets deliver results; they do not perform writes (except ephemeral signals such as typing and presence). This keeps authorisation, validation and idempotency in exactly one place.
5. **Contract-first.** `contracts/openapi` is generated into both clients. A contract change is a reviewable artefact, not a side effect.
6. **Server-decided everything.** Role, ownership, visibility, price, capacity and entitlement are computed server-side on every request.
7. **Boring, supported infrastructure.** Managed services over self-built ones, except where a managed service would compromise the product or lock the business in. Production services are activated only when funded; local adapters run the same product now.
8. **Observable by default.** Every request carries a correlation id; every background job reports success and failure.
9. **Local-first, provider-neutral.** Every external dependency sits behind a port with a free local adapter (ADR-058). The domain never imports AWS, Stripe, Firebase, Google Maps or a mail SDK. The same code runs locally and in production; only the adapter and configuration change.
10. **No paid dependency during development.** No AWS resource, domain, developer account, Stripe key or licensed provider is required before the release gates (ADR-057, ADR-062).

---

## 2. System context

```mermaid
flowchart TB
  subgraph Clients
    IOS[iOS app<br/>Swift / SwiftUI]
    AND[Android app<br/>Kotlin / Compose]
    WEB[Supporting web pages<br/>privacy · support · deletion]
    CONSOLE[Moderation console<br/>internal only]
  end

  subgraph Edge
    CDN[CDN + WAF]
    LB[Load balancer]
  end

  subgraph Platform
    API[API process<br/>NestJS]
    RT[Realtime process<br/>WebSocket gateway]
    WK[Worker process<br/>queues + schedulers]
  end

  subgraph Data
    PG[(PostgreSQL + PostGIS)]
    RD[(Redis)]
    OBJ[(Object storage)]
    Q[[Queues]]
  end

  subgraph External
    APNS[APNs]
    FCM[FCM]
    MAIL[Transactional email]
    PLACES[Places / geocoding provider]
    MOD[Content moderation provider]
    PAY[Payment providers]
    STORE[StoreKit / Play Billing]
    OBS[Telemetry + alerting]
  end

  IOS --> CDN --> LB --> API
  AND --> LB
  IOS -.websocket.-> RT
  AND -.websocket.-> RT
  WEB --> API
  CONSOLE --> API

  API --> PG
  API --> RD
  API --> OBJ
  API --> Q
  RT --> RD
  RT --> PG
  WK --> PG
  WK --> Q
  WK --> OBJ

  API --> APNS
  API --> FCM
  API --> MAIL
  API --> PLACES
  API --> MOD
  API --> PAY
  API --> STORE
  API --> OBS
  WK --> OBS
```

---

## 3. Deployable processes

| Process | Responsibility | Scaling | State |
|---|---|---|---|
| **api** | All HTTP endpoints, authentication, authorisation, validation, synchronous domain logic, webhook ingestion | Horizontal, stateless | None (Postgres/Redis only) |
| **realtime** | Authenticated WebSocket connections, message delivery fan-out, typing, presence | Horizontal, sticky by connection; fan-out via Redis pub/sub | Connection registry in Redis |
| **worker** | Media processing, notifications, email, search indexing, scheduled jobs, reconciliation, moderation sweeps | Horizontal, queue-driven, concurrency-limited per queue | None |

All three are built from one repository and share domain modules through internal packages. They are deployed as separate container services so a realtime storm cannot starve the API.

**Deliberately not chosen for v1**: microservices per domain, Kubernetes, event sourcing, GraphQL, a separate search cluster, a custom crypto protocol. Each is a documented decision with a revisit trigger in [`DECISIONS.md`](DECISIONS.md).

---

## 4. Backend module map

The backend has **20 bounded contexts** containing **27 NestJS modules**, matching the 27 concerns in the owner's Phase 1 brief one-to-one. Each module owns its tables and exposes an application service. Cross-module reads go through the owning module's service or a documented read model, never through another module's tables.

**The canonical map — module names, owned tables, dependencies, responsibilities and non-responsibilities — is [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md) §2–§4.** It wins over any summary here.

| # | Bounded context | NestJS modules |
|---|---|---|
| 1 | identity | Auth, Users |
| 2 | profiles | Profiles |
| 3 | social | SocialGraph |
| 4 | taxonomy | Taxonomy |
| 5 | venues | Venues |
| 6 | geolocation | Geolocation |
| 7 | matching | Matching |
| 8 | communities | Clubs, Crews |
| 9 | events | Events, Attendance |
| 10 | messaging | Messaging |
| 11 | media | Media |
| 12 | content | Posts, Comments, Reactions |
| 13 | checkins | CheckIns, Moments |
| 14 | trainers | Trainers, Bookings |
| 15 | payments | Payments |
| 16 | notifications | Notifications |
| 17 | search | Search |
| 18 | moderation | Moderation |
| 19 | administration | Administration |
| 20 | analytics | Analytics |

**Dependency rule**: the module graph is acyclic and enforced in CI by an import-boundary rule. `identity` and `taxonomy` depend on nothing; `analytics` and `administration` are leaves. Where two domains genuinely need each other, both depend on an interface in `libs/contracts` rather than on each other (ADR-043). If a cycle still appears, one side gets an event or a read model — not an upward import.

**Internal packages**: each module's `internal/` folder holds repositories and entities and is the only place that touches that module's tables.

---

## 5. iOS application architecture

| Concern | Choice |
|---|---|
| Language / UI | Swift 6, SwiftUI, Swift Concurrency (`async/await`, actors) |
| Minimum OS | iOS 17.0 (verify at Phase 2 against current adoption; assumption A-08) |
| Structure | Xcode workspace with local Swift packages: one per feature, plus shared core packages. Detail: [`architecture/IOS_ARCHITECTURE.md`](architecture/IOS_ARCHITECTURE.md) §3 |
| Navigation | `NavigationStack` per tab with typed route enums; deep-link router translating universal links and notification payloads into routes |
| Networking | `URLSession` transport + generated request/response models from `contracts/openapi`; a hand-written thin `APIClient` owns auth, retries, decoding and error mapping |
| Concurrency | One actor per repository; `@Observable` view models on `@MainActor`; no shared mutable state across tasks |
| Persistence | GRDB/SQLite for cached read models, drafts, upload jobs and the outbox (ADR-032); Keychain for the refresh token and device id; access token in memory only |
| DI | Protocol-based, resolved in a single composition root per app target. No third-party DI container |
| Location | Core Location, `whenInUse` only, single-shot fixes, explicit per-feature authorisation |
| Maps | MapKit on iOS with markers fed by backend geo queries; no map key (ADR-068) |
| Camera | AVFoundation; `AVCaptureMultiCamSession` where supported with capability probing and sequential fallback |
| Notifications | UserNotifications + APNs registration; deep-link payload handling |
| Media | `URLSession` background upload tasks against presigned URLs; local queue for retry |
| Background | Only what is justified: upload completion and push handling. No background location |
| Errors | Typed domain errors mapped to user-facing states; one global error presenter |

```mermaid
flowchart LR
  UI[SwiftUI views] --> VM[Feature view models]
  VM --> UC[Use cases / application services]
  UC --> REPO[Repositories]
  REPO --> API[APIClient]
  REPO --> STORE[Local store: GRDB/SQLite]
  API --> NET[URLSession]
  REPO --> PLAT[Platform services:<br/>Keychain · Location · Camera · Push]
```

**Rules**: views never call the network; view models never touch `URLSession`; repositories are the only types that know both cache and network; platform services are protocols so they can be faked in tests.

---

## 6. Android application architecture

| Concern | Choice |
|---|---|
| Language / UI | Kotlin 2.x, Jetpack Compose, Material 3 defaults (functional, unstyled) |
| Minimum OS | `minSdk` 26, `compileSdk`/`targetSdk` **36** (Play requirement since 2026-08-31; ADR-028) |
| Structure | Gradle multi-module: `app`, `core:network`, `core:database`, `core:datastore`, `core:ui`, `core:platform`, then `feature:*` modules per domain |
| Navigation | Navigation Compose with type-safe routes; deep-link intents mapped by a single router |
| Networking | Retrofit + OkHttp + kotlinx.serialization; generated DTOs from `contracts/openapi`; one `ApiClient` with auth interceptor and token refresh |
| Concurrency | Coroutines + Flow; `StateFlow` for UI state; repositories expose cold flows where appropriate |
| Persistence | Room: `swolo-cache.db` for derived read models and `swolo-state.db` for outbox/drafts with tested migrations; DataStore for preferences; Keystore-backed token storage (ADR-035) |
| DI | Hilt |
| Location | Fused location provider, foreground only, one-shot fixes |
| Maps | MapLibre Native with a configurable style/tile source and the same backend geo queries as iOS (ADR-068) |
| Camera | CameraX with `ConcurrentCamera` capability probing and sequential fallback |
| Notifications | FCM + notification channels per category |
| Media | WorkManager-driven uploads against presigned URLs |
| Lifecycle | ViewModel + `SavedStateHandle`; explicit handling of process death |

**Rules**: no Compose UI in `core:*`; feature modules never depend on each other; `app` is only a composition root; all user-visible strings in resources.

---

## 7. Contract and client generation

- `contracts/openapi/swolo.v1.yaml` is the single source of truth for HTTP shapes. It is **authored**, not generated from decorators (ADR-056); CI validates responses against it.
- `contracts/websocket/events.schema.json` is the source of truth for socket envelopes and event payloads.
- [`contracts/README.md`](../contracts/README.md) documents authority, generation and change rules.
- CI validates the spec (lint + breaking-change check against the previous release) before any client build.
- Swift models and Kotlin DTOs are generated from the spec, committed, and regenerated in CI to detect drift. Transport, retry, auth and error mapping stay hand-written — generated code must not own policy.
- WebSocket events are documented in `contracts/websocket/events.md` with the same rigour (envelope, versioning, event names, payloads) and mirrored by generated types.
- A contract change that breaks a shipped client requires either a versioned endpoint or an additive-only change plus a deprecation window (`API_SPECIFICATION.md` §4).

---

## 8. Authentication and session flow

```mermaid
sequenceDiagram
  participant C as Native client
  participant A as API
  participant D as PostgreSQL
  participant K as Keychain / Keystore

  C->>A: POST /v1/auth/login (email, password)
  A->>D: verify credential hash (argon2id), check account status
  A->>D: create session (device, platform, ip, ua)
  A-->>C: access token (15 min) + refresh token (rotating, 30 d)
  C->>K: store refresh token + device id
  C->>A: GET /v1/me (Bearer access)
  A->>D: load principal + status + entitlements
  A-->>C: 200 profile

  Note over C,A: access expiry
  C->>A: POST /v1/auth/refresh (refresh token)
  A->>D: validate family, rotate, revoke old
  A-->>C: new access + new refresh
  C->>A: security event: reuse of a rotated token
  A->>D: revoke entire session family
```

- Access tokens are short-lived bearer JWTs carrying only `sub`, `sid`, `iat`, `exp` and a token type. **Authorisation data is never in the token** — role, status and visibility are read per request so a ban or role change is immediate.
- Refresh tokens are opaque, hashed at rest, rotated on use, bound to a device session, and revoke their family on reuse (theft detection).
- Social sign-in exchanges a native Apple/Google identity token for a SWOLO session server-side. No browser redirect flows are used in-app.

---

## 9. Realtime architecture

**Model**: delivery-only sockets.

```mermaid
sequenceDiagram
  participant A as Client A
  participant API as API process
  participant DB as PostgreSQL
  participant R as Redis pub/sub
  participant RT as Realtime process
  participant B as Client B

  A->>API: POST /v1/conversations/{id}/messages (Idempotency-Key)
  API->>DB: BEGIN; insert message (seq = next per conversation); insert outbox event; COMMIT
  API-->>A: 201 message
  DB-->>API: outbox row
  API->>R: publish conversation:{id} {seq, messageId}
  R-->>RT: fan-out
  RT->>B: WS event message.created
  B->>RT: WS ack {seq}
```

- **Ordering**: each conversation has a monotonically increasing `seq` assigned inside the insert transaction. Clients display by `seq` and use it as the resume cursor.
- **Durability**: the message is committed *before* it is published. If publishing fails, the client still sees it on next fetch; the outbox worker republishes.
- **Offline recovery**: on reconnect the client sends `resume` with the highest `seq` per conversation and receives everything after it, then resumes live.
- **Duplicates**: client-generated `clientMessageId` is unique per sender/conversation; the API returns the existing message on replay.
- **Typing and presence**: ephemeral, Redis-only, never persisted. Presence is opt-out; last-seen precision is configurable.
- **Scaling**: realtime processes subscribe to Redis channels for the conversations their connected users participate in; presence keys use TTLs; connections are re-established with backoff.
- **Security**: the socket is authenticated with the same access token, re-validated on refresh; every subscription is authorised against conversation membership at subscribe time *and* re-checked on permission revocation events.

---

## 10. Media pipeline

```mermaid
sequenceDiagram
  participant C as Client
  participant API as API
  participant S3 as Object storage
  participant W as Worker
  participant CDN as CDN

  C->>API: POST /v1/media/uploads {purpose, contentType, size, checksum}
  API->>API: validate quota, type, size; authorise principal
  API-->>C: {mediaId, uploadUrl, fields, expiresAt}
  C->>S3: PUT object (upload prefix, progress)
  C->>API: POST /v1/media/{id}/complete
  API->>W: enqueue process (image | video)
  W->>S3: fetch original
  W->>W: validate magic bytes · strip EXIF · resize ladder · transcode video · poster frame
  W->>S3: write variants to delivery prefix
  W->>W: moderation screening
  W->>API: mark ready (or rejected)
  C->>API: poll / push status
  C->>CDN: GET signed or public variant URL
```

- Originals with EXIF/GPS are never served. Stripping happens in the worker, not the client.
- Restricted media gets short-lived signed URLs minted after a per-request authorisation check (MED-05, MED-10).
- Videos are transcoded to a small playback ladder; Moments clips are short by design.
- Processing is idempotent and retryable; failed jobs retry with backoff, then dead-letter with an operator notification.

---

## 11. Search and geospatial

- **Geo**: PostGIS `geography(Point,4326)` on venues, events (meeting point) and coarsened user locations where consented. GiST indexes; `ST_DWithin` for radius, `ST_Distance` for ordering. Distance is converted to a band before leaving the server (VEN-12/14).
- **Text**: PostgreSQL full-text search (`tsvector` generated columns + GIN) with `pg_trgm` for fuzzy names and handles. Entity-specific documents (`person`, `club`, `crew`, `event`, `venue`, `trainer`, `post`, `hashtag`, `activity`).
- **Indexing**: search documents are written by the owning module on change and refreshed by a worker queue, so a search outage never blocks a write.
- **Ranking**: deterministic, documented, and privacy-filtered before scoring (never score then filter).
- **Revisit trigger**: introduce OpenSearch only when measured query latency or corpus size exceeds Postgres capability, recorded as an ADR.

---

## 12. Notifications

- One `notifications` record per recipient per event, created in the same transaction as the originating action where possible (outbox pattern), then delivered asynchronously.
- Push is a delivery channel, not the record. In-app inbox always exists (NTF-02).
- Preferences are evaluated server-side at send time, including quiet hours in the recipient's time zone (PLT-03).
- Category-specific Android notification channels; iOS interruption levels used conservatively.
- Deduplication by `(recipient, type, subject, bucket)` within a window; no duplicate alerts for the same event (NTF-06).

---

## 13. Caching, performance and limits

| Layer | Use | Never |
|---|---|---|
| Redis | sessions lookup, rate limits, presence, hot counters, idempotency keys, pub/sub | sole storage of any business record |
| HTTP | `ETag` on taxonomy, profile summary, feed pages; short-TTL CDN caching for public images | caching authorised responses without `Vary`/private directives |
| Client | local read models with staleness markers | treating cache as truth for permissions or capacity |

Hard limits, enforced server-side and documented in `API_SPECIFICATION.md` §9: page size caps, upload size caps, message length, post media count, event capacity bounds, request body size, query timeouts.

---

## 14. Observability

- **Correlation**: every request gets a `traceId` propagated to jobs, logs and (redacted) client error reports.
- **Logs**: structured JSON, no PII, no tokens, no message bodies. Redaction list maintained in `SECURITY.md` §8.
- **Metrics**: request rate/latency/error by route; DB pool saturation; queue depth and job duration; WS connections and delivery lag; push success; media processing time; payment webhook lag.
- **Traces**: API → DB and API → external provider spans; worker job spans.
- **Alerts**: error-rate and latency SLOs, queue backlog, webhook failure, auth failure spikes, restore checks. Alert rules live with the infrastructure code.

---

## 15. Environments and topology

| Environment | Purpose | Data | Access |
|---|---|---|---|
| `local` (A) | Development on a laptop | PostgreSQL/PostGIS, Redis, Mailpit, filesystem media, BullMQ; seed scripts | Developer |
| `closed-test` (B) | Authorised testers | The same local stack through LAN or a scoped Quick Tunnel; test accounts only | Testers with credentials |
| `production` (C) | Live, after 18C approval | Managed RDS/ElastiCache/S3/CloudFront/SQS, live providers | Least privilege, break-glass audited |
| CI | Automated verification | Ephemeral containers per run; no deployment before 18C | CI only |

`closed-test` is not a separate deployment and `staging` is retired as a standing environment; a production-shaped validation can run inside 18C. The full model is [`COST_ZERO_DEVELOPMENT_PLAN.md`](COST_ZERO_DEVELOPMENT_PLAN.md).

Production infrastructure is Terraform-managed with no shared state and is not provisioned before 18C. Local/closed-test run from documented scripts and containers. Details, CI gates and release procedures: [`DEPLOYMENT.md`](DEPLOYMENT.md); local stack: [`LOCAL_DEV_INFRASTRUCTURE.md`](LOCAL_DEV_INFRASTRUCTURE.md).

---

## 15.1 Provider ports and the local profile

The same application code runs in both environments through these ports:

| Capability | Local adapter | Production adapter |
|---|---|---|
| Object storage | Filesystem + HMAC tickets | S3 + CloudFront signed URLs |
| Job queue | BullMQ on Redis | SQS + scheduler |
| Email | Mailpit SMTP | SES or configured provider |
| Payments | Fake provider with full scenarios | Stripe/Connect; StoreKit/Play verification |
| Push | Log/test adapter | APNs/FCM |
| Places | Seeded fixture | Licensed provider |
| Moderation | Deterministic local classifier | Licensed provider |
| Maps | MapKit iOS + MapLibre local style/tiles (Android) | MapKit iOS + MapLibre licensed style/tiles (Android) |
| Secrets | `.env.local` | Secrets Manager |

The complete port catalogue, configuration matrix and contract tests are in [`PROVIDER_ADAPTERS.md`](PROVIDER_ADAPTERS.md). A production boot with a local/fake adapter is refused (ADR-063).

---

## 16. Cross-module flows

**Create an open invite (iOS).**
`POST /v1/events` → validate organiser, taxonomy, venue, capacity, visibility → insert event + instance → enqueue `event.published` → notification fan-out to nearby/following users inside discovery rules → search document write → response with the canonical event → iOS inserts into local cache and renders. Android reads the same event on next fetch.

**Send a message (Android) → receive (iOS).**
`POST /v1/conversations/{id}/messages` with idempotency key → permission check (membership ∩ messaging policy ∩ block state) → insert with `seq` → outbox → Redis publish → realtime fan-out to iOS socket → iOS displays and acks → read state write clears unread counts on all devices.

**Upload a post with video (either).**
Upload ticket → direct PUT → complete → worker transcode + moderate → post created referencing `mediaId` → feed read re-checks visibility → CDN serves signed variant.

---

## 17. Scaling path (explicit exit ramps)

| Pressure | First move | Later move |
|---|---|---|
| API latency | read replicas, query/index tuning, cache hot reads | extract `search` and `content` read models |
| Realtime connections | more realtime processes, Redis cluster | regional realtime clusters with geo routing |
| Media throughput | worker concurrency, provider-side processing | dedicated transcode pipeline |
| Search | better indexes, materialised views | OpenSearch with dual-write migration |
| Database size | partitioning by time on high-volume tables (`messages`, `notifications`, `audit_log`) | shard by region/community |
| Payments load | idempotent webhook queue scaling | provider-side marketplace accounts |

Each move is triggered by measurement, not anticipation (OPS-09).

---

## 18. Extension points designed in now, used later

- **Region/locale**: `country_code` on venues, profiles and events; `timezone` on availability and events; currency on prices; translations table for taxonomy and strings.
- **Moderation providers**: one interface, swappable implementation, plus fail-closed behaviour for public visibility (FED-07).
- **Identity providers**: a provider interface so adding passkeys or another social provider does not touch domain modules.
- **Payments**: provider adapters plus a classification matrix; adding a rail is configuration plus an adapter.
- **New content types**: visibility and moderation are cross-cutting policies, so a new content type inherits safety by construction.
