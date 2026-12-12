# Architecture specifications

| | |
|---|---|
| Status | Phase 1 and Phase 1.5 accepted; Phase 2 scaffold implements the local-first architecture |
| Last reviewed | 2026-12-06 |
| Authority | The deep technical specifications linked below. The system overview is [`../SYSTEM_ARCHITECTURE.md`](../SYSTEM_ARCHITECTURE.md) |
| Companions | [`../../contracts/`](../../contracts/), [`../DATABASE_SCHEMA.md`](../DATABASE_SCHEMA.md), [`../API_SPECIFICATION.md`](../API_SPECIFICATION.md), [`../DECISIONS.md`](../DECISIONS.md) |

These four documents define how SWOLO is built. They are separate because each is reviewed, changed and owned by a different part of the work; the system overview links them and holds no competing detail.

---

## 1. The set

| Specification | Covers | Read it when |
|---|---|---|
| [`IOS_ARCHITECTURE.md`](IOS_ARCHITECTURE.md) | Swift 6/SwiftUI, SPM feature modules, typed navigation and deep links, session and Keychain, URLSession stack, repositories, GRDB, permissions, camera, location, push, uploads, errors, lifecycle, accessibility, testing, build configs | Building or changing anything in `apps/ios` |
| [`ANDROID_ARCHITECTURE.md`](ANDROID_ARCHITECTURE.md) | Kotlin/Compose, Gradle modules and convention plugins, Hilt, Navigation Compose, Retrofit/OkHttp, Room and DataStore, Keystore, CameraX, FusedLocation, FCM, WorkManager, lifecycle, errors, accessibility, testing, build variants | Building or changing anything in `apps/android` |
| [`BACKEND_ARCHITECTURE.md`](BACKEND_ARCHITECTURE.md) | 27 modules in 20 bounded contexts, responsibilities and non-responsibilities, owned tables, contract packages, dependency graph, layering, request lifecycle, outbox, queues, authn/authz, staff realm, validation, flows, caching, jobs, performance, tests, extraction path | Building or changing anything in `backend/` |
| [`INFRASTRUCTURE.md`](INFRASTRUCTURE.md) | Future AWS production topology plus the local-first environment model: ECS/RDS/Redis/S3/CloudFront/SQS, secrets/OIDC, Terraform, local equivalents, observability, backup/DR, cost, per-phase ownership | Building environments, pipelines or anything in `infrastructure/` |

---

## 2. Reading order

1. [`../SYSTEM_ARCHITECTURE.md`](../SYSTEM_ARCHITECTURE.md) — the system view, boundaries and cross-cutting flows.
2. [`BACKEND_ARCHITECTURE.md`](BACKEND_ARCHITECTURE.md) §2–§4 — what owns what, and why the graph is acyclic.
3. [`../DATABASE_SCHEMA.md`](../DATABASE_SCHEMA.md) §3–§4 — the tables each module owns.
4. [`../API_SPECIFICATION.md`](../API_SPECIFICATION.md) and [`../../contracts/`](../../contracts/) — the contract both clients consume.
5. The client specification for the platform in hand.
6. [`INFRASTRUCTURE.md`](INFRASTRUCTURE.md) — where it runs.
7. [`../DECISIONS.md`](../DECISIONS.md) — why each choice was made, and what would reverse it.

---

## 3. Rules that keep the three codebases one system

- **One contract.** `contracts/openapi/swolo.v1.yaml` is authored and authoritative; generated clients are never hand-patched. The socket envelope is `contracts/websocket/events.schema.json`.
- **One owner per table.** The entity register and the backend module map must agree. `DATABASE_SCHEMA.md` §3 is the register; `BACKEND_ARCHITECTURE.md` §2 is the ownership map.
- **No cycles.** Closely coupled domains share an interface in `backend/libs/contracts`; they do not import each other.
- **No client-side business rules.** Prices, permissions, capacity, visibility and payment success are server decisions. The clients render and cache.
- **No provider SDK in domain code.** External services are ports; local/free adapters are the default until 18B/18C. The production architecture is unchanged, but it is not provisioned early (ADR-057, ADR-058, ADR-062).
- **Same schema, same contract, same rules locally and in production.** Only adapters and configuration change. A simplified local model is a defect.
- **Native, independently.** iOS and Android share the contract, not UI code. A platform-specific capability (multi-camera, location, push) is implemented with the platform's own API and a documented fallback.
- **No styling decisions here.** These documents specify structure and behaviour. Visual design is the shared token layer from ADR-069 (`SwoloUI` / `:core:ui`).

---

## 4. Changing a specification

A change that alters a module boundary, a table owner, a process split, an API shape or an infrastructure component is an architectural change:

1. Write or amend the ADR in [`../DECISIONS.md`](../DECISIONS.md).
2. Update the specification in the same change.
3. Update the affected register, contract or Terraform description.
4. Record the phase impact in [`../PHASE_PROGRESS.md`](../PHASE_PROGRESS.md) if the change lands mid-phase.

A change that only fills in detail the document already implies does not need an ADR, but it still updates the document.
