# Phase 1 — System Architecture and Technical Design

| | |
|---|---|
| Status | **Accepted** (2026-12-06); architecture preserved, with the Phase 1.5 zero-cost amendment appended |
| Opened | 2026-12-06 |
| Closed | 2026-12-06 |
| Produced | 4 architecture specifications, a complete preliminary ERD (127 tables), an OpenAPI 3.1 contract (138 paths), a WebSocket contract, 26 new ADRs |

---

## 1. Brief as received

**Objective**: define the full technical system before building functionality, documented well enough to support every feature in the product specification.

**Required**:

- **A. Mobile application architecture** — independent native iOS and Android specifications covering:
  - iOS: Swift/SwiftUI architecture, modular feature structure, navigation, networking, data repositories, local persistence, Keychain, permission services, camera, location, push, error management.
  - Android: Kotlin/Compose architecture, Gradle module structure, navigation, networking, repositories, Room, Android Keystore, camera, location, push, lifecycle, error management.
  - Consistent business rules and API contracts across both.
- **B. Backend architecture** — the NestJS modular monolith, with modules for Authentication, Users, Profiles, Social graph, Activity taxonomy, Venues, Geolocation, Matching, Clubs, Crews, Events, Attendance, Messaging, Media, Posts, Comments, Reactions, Check-ins, Moments, Trainers, Bookings, Payments, Notifications, Search, Moderation, Administration, Analytics; each with responsibilities, service boundaries and database relationships.
- **C. Infrastructure** — PostgreSQL/PostGIS, Redis, cloud storage, CDN, background job queues, API hosting, realtime hosting, authentication provider, push infrastructure, monitoring, logging, secret management, database backup, disaster recovery, infrastructure as code.
- **D. Database architecture** — the complete preliminary ERD: major entities, primary keys, foreign keys, relationships, indexing, ownership, database-level integrity.
- **E. API architecture** — versioning, authentication, authorisation, validation, pagination, filtering, errors, rate limiting, idempotency, WebSocket event formats, documentation.
- **F. Architecture decision records** — every significant decision with what was selected, why, alternatives, trade-offs and future implications.

**Acceptance requirements**: full architecture documentation; iOS architecture; Android architecture; backend module architecture; database design; API specification; infrastructure specification; ADRs.

**Constraint**: do not begin extensive feature development until the architecture is documented and internally consistent.

### 1.1 Owner answers supplied with this phase

| Question | Answer | Recorded as |
|---|---|---|
| Q-01 marketplace and payments in v1? | Build **full payment functionality now**; **Stripe later** (account activation, not code) | A-10 Confirmed; ADR-012, ADR-053 Accepted |
| Q-13 identity provider? | Owner delegated the decision: "whatever you think is best" | ADR-007 Accepted: self-hosted credentials + native social token exchange |
| Q-03 name; Q-09 domains | Keep **SWOLO** for now; likely to change; **no domains purchased** | A-29, A-30; hosts use the reserved `.example` TLD until registration |
| Q-04/Q-05 moderation staffing | Start with **one moderator account**; create credentials and use them for testing | ADR-051; seed procedure in `BACKEND_ARCHITECTURE.md` §14; A-31 |

The owner also supplied the complete master plan (Parts 1–7) and the Phase 2 brief, so Phase 1 was designed with full knowledge of what Phase 2 must build.

---

## 2. Scope decisions

| Decision | Rationale |
|---|---|
| Separate deep specifications for iOS, Android, backend and infrastructure, linked from `SYSTEM_ARCHITECTURE.md` | One 1,500-line document would be unreviewable and would mix authorities. Each file now owns one area and is updated only by changes to that area (R9) |
| 20 bounded contexts, **27 NestJS modules** | The brief names 27 concerns. Treating each as an independent context would create artificial boundaries; collapsing them would lose ownership. The mapping is explicit in `BACKEND_ARCHITECTURE.md` §2 |
| Complete entity register (127 tables), not only an ERD diagram | An ERD shows relationships but not ownership, keys or integrity. The register is what Phase 3 turns into migrations |
| The OpenAPI document is **authored**, not generated from decorators | The contract must be reviewable before code and authoritative over both clients (ADR-056). Generation would let a decorator mistake silently change the public API |
| Contracts written now, in Phase 1 | The roadmap promised an OpenAPI skeleton, and Phase 2's CI contract job needs a document to lint. It covers every path in the API catalogue, plus payment and staff operations; Phase 3 completes per-operation schemas and examples |
| ADRs for client architecture choices, not only backend | The owner's brief asks for every significant decision, and GRDB vs SwiftData or Hilt vs alternatives are significant, reversible only at cost |
| No application code, no empty project folders | Phase 2 owns scaffolding. Creating an Xcode project or Gradle build now would produce unbuildable placeholders and blur the acceptance boundary |
| Resolve Phase 0 defects found during the ERD work | The ERD is where inconsistencies surface. Four were found and fixed (§4) rather than carried into Phase 3 |

### 2.1 Explicitly not in this phase

- Any Swift, Kotlin, TypeScript or SQL implementation.
- Screens, visual design or copy (`EXC-08`).
- Provider accounts, live credentials or deployed infrastructure (owner dependencies).
- Full per-operation request/response schemas beyond the current generic envelopes (Phase 3, as the roadmap states).
- Legal review or store submission material (Phases 15/18).

---

## 3. Execution record

### 3.1 Architecture documents

| Document | Covers | Brief item |
|---|---|---|
| [`../architecture/IOS_ARCHITECTURE.md`](../architecture/IOS_ARCHITECTURE.md) | Swift 6/SwiftUI, SPM module graph, navigation/deep links, session and Keychain, networking, repositories, GRDB, permissions, camera, location, push, uploads, errors, lifecycle, accessibility, testing, build configurations | A (iOS) |
| [`../architecture/ANDROID_ARCHITECTURE.md`](../architecture/ANDROID_ARCHITECTURE.md) | Kotlin/Compose, Gradle modules and convention plugins, Navigation Compose, Hilt, Retrofit/OkHttp, Room/DataStore, Keystore, permissions, CameraX, location, FCM, WorkManager, lifecycle, errors, accessibility, testing, build variants | A (Android) |
| [`../architecture/BACKEND_ARCHITECTURE.md`](../architecture/BACKEND_ARCHITECTURE.md) | 20 contexts/27 modules, responsibilities and non-responsibilities, table ownership, contract packages, dependency graph, layering, request lifecycle, outbox, queues, authn/authz, validation, flows, caching, jobs, tests, extraction path | B |
| [`../architecture/INFRASTRUCTURE.md`](../architecture/INFRASTRUCTURE.md) | AWS topology, network, ECS services, RDS/PostGIS, Redis, S3, CloudFront, SQS/SNS, secrets, KMS, Terraform layout, local equivalents, observability, backup/DR, cost, security | C |
| [`../DATABASE_SCHEMA.md`](../DATABASE_SCHEMA.md) | Conventions, five ER diagrams, 127-table entity register with PK/FK/owner, domain rules, integrity constraints, indexes, partitioning, retention, migrations | D |
| [`../API_SPECIFICATION.md`](../API_SPECIFICATION.md) + [`contracts/`](../../contracts/README.md) | Conventions, envelopes, auth model, authorisation order, error register, pagination, filtering, idempotency, limits, endpoint catalogue, WebSocket protocol, uploads, versioning; machine-readable OpenAPI 3.1 and JSON Schema | E |
| [`../DECISIONS.md`](../DECISIONS.md) | ADR-001…056, each with selection, reason, alternatives, trade-offs and future implications | F |
| [`../SYSTEM_ARCHITECTURE.md`](../SYSTEM_ARCHITECTURE.md) | The system view that links the above and records processes, data flows, scaling ramps and extension points | A–E overview |

### 3.2 Contracts

| Artefact | Content | Validation |
|---|---|---|
| [`contracts/openapi/swolo.v1.yaml`](../../contracts/openapi/swolo.v1.yaml) | OpenAPI 3.1; 138 paths, 74 schemas; security schemes for member and staff realms; problem+json errors; cursor pagination; idempotency headers; every module represented | `openapi-spec-validator`: **valid** |
| [`contracts/websocket/events.schema.json`](../../contracts/websocket/events.schema.json) | JSON Schema 2020-12 for client and server envelopes, 22 server event types, resume/ack/token-expiry semantics | `Draft202012Validator.check_schema`: **valid** |
| [`contracts/README.md`](../../contracts/README.md) | Authority, generation rules, CI commands, change policy, placeholder hosts | — |

### 3.3 ADRs added or resolved

**Resolved from Proposed/Provisional to Accepted**: ADR-007 (identity), ADR-011 (media processing), ADR-012 (payment rails), ADR-016 (certificate pinning, conditional), ADR-028 (platform versions).

**New (ADR-031…056)**:

| Group | ADRs |
|---|---|
| iOS | 031 module structure, 032 GRDB persistence, 033 navigation and composition |
| Android | 034 Gradle modules, 035 Room/DataStore, 036 Navigation Compose and Hilt |
| Cross-client | 037 offline outbox, 038 token storage, 039 camera strategy, 040 location strategy, 041 push strategy, 042 time and recurrence |
| Backend | 043 internal contracts, 044 module boundaries, 045 outbox delivery |
| Infrastructure | 046 realtime hosting, 047 Terraform, 048 secrets and workload identity, 049 observability, 050 backup and DR |
| Operations and access | 051 staff access and single-moderator bootstrap, 052 admin console architecture |
| Commercial and data | 053 Stripe + Connect, 054 analytics posture, 055 maps/places, 056 authored OpenAPI |

### 3.4 Defects found and fixed during this phase

The ERD work exposed four Phase 0 inconsistencies. All were repaired in place, not deferred:

1. **`user.age_band` was described as a generated column.** PostgreSQL cannot generate a value from `CURRENT_DATE` (not immutable), and a plain column would go stale on every birthday. Replaced with a read-time derivation; the API exposes only the band.
2. **Push tokens were stored twice** — on `device` and in `push_token` — with no rule for which was authoritative. `device` now owns installation metadata; `push_token` owns tokens (a device can have several over its life).
3. **Read state was duplicated** between `conversation_member.last_read_seq` and a `message_read_state` table. Removed the mirror; one row per member is the single source and multi-device sync is an event, not a second table.
4. **Price and purchase rail were duplicated** across `event`, `professional_service` and `product`. `product` is now the single sellable unit and the only source of price/rail; events and services reference it. This is also what makes the billing rail matrix enforceable server-side.

Two smaller alignments: the glossary used `event_instance` and `community_role`, which do not exist in the schema, and `conversation.club_channel_id` would have created a circular foreign key with `community_channel.conversation_id`. All three are corrected.

### 3.5 Independent audit and repairs

Three audit passes were run before asking for approval. Each found material defects; all were repaired and re-checked.

| Pass | Finding | Repair |
|---|---|---|
| 1 | Contract had 104 paths while the prose catalogue had more; payment, Connect, payout, refund and staff surfaces were thin | Contract expanded to **138 paths / 168 operations**, covering every catalogue path plus payment and staff operations; unique operation ids and declared path parameters |
| 1 | Payouts marked P2, no Connect/KYC, dispute or tax storage | `payout` is v1; PAY-09 is P0 (185/62/6); added `connected_account`, `payment_dispute`, `tax_record` (127 tables) |
| 1 | Infrastructure omitted authentication-provider and push-delivery design | §5.5 identity and §5.6 push added |
| 1 | Backend graph reversed four dependencies; layout disagreed with the repo; reactions ownership was impossible | Directions corrected, `venues-contracts` added, layout unified to `backend/api`, `backend/realtime` and `backend/workers`; post/comment vs Moment/message reaction tables separated |
| 1 | ADR-002/003/007/011/012/016 contradicted the accepted architecture | Corrected in place; statuses unchanged |
| 1 | 16 KB page-size statement was incomplete for a new app | Corrected to the 2025-11-01 new-app rule and 2027-02-01 wider deadline |
| 2 | Payout had two conflicting unique identities | `provider_payout_id` unique; `(connected_account_id, period_start, period_end)` unique from internal creation |
| 2 | Two active rail rows were possible for one kind/region | Effective-range exclusion constraint on `(product_kind, region)`; no `active` column is needed |
| 2 | `Product.purchase_rail` could be read as client-settable | Marked `readOnly` and described as resolved; only the order carries an authoritative resolved rail |
| 2 | Graph omitted Profiles→Payments and Content→Venues | Edges added to match §4.1 |
| 2 | Phase 0 snapshot counts read as current | Labelled historical, with current counts stated |
| 3 | `professional_service` still said price and rail came from `product` | Corrected: price from `product`, rail from `purchase_classification` |
| 3 | The `WHERE active` predicate named a column the register does not define | Replaced with the effective-range exclusion constraint, which uses the existing `valid_from`/`valid_to` columns |
| 3 | Audit trail described two passes, not three | This table and `DEV_LOG.md` record all three |

---

## 4. Acceptance

### 4.1 The brief's criteria

| Criterion | Status | Evidence |
|---|---|---|
| Full architecture documentation | Met | `SYSTEM_ARCHITECTURE.md` plus four linked specifications; `PHASE_PROGRESS.md` §3 |
| iOS architecture | Met | `architecture/IOS_ARCHITECTURE.md`, 24 sections covering every named concern |
| Android architecture | Met | `architecture/ANDROID_ARCHITECTURE.md`, 24 sections covering every named concern |
| Backend module architecture | Met | `architecture/BACKEND_ARCHITECTURE.md` §2 (27 modules), §3 (responsibilities), §4 (dependencies), §10 (ownership) |
| Database design | Met | `DATABASE_SCHEMA.md` §2 (ERDs), §3 (127-table register), §19 (integrity), §20 (indexes) |
| API specification | Met | `API_SPECIFICATION.md` plus a valid OpenAPI 3.1 document and a valid WebSocket schema |
| Infrastructure specification | Met | `architecture/INFRASTRUCTURE.md` §2–§12, with Terraform layout and per-environment isolation |
| Architecture decision records | Met | `DECISIONS.md` ADR-001…056 at Phase 1 (ADR-057…067 added by Phase 1.5); every ADR has selection, reasons, alternatives, trade-offs and revisit trigger |
| Internally consistent | Met — verified mechanically | Entity register vs module ownership; ADR index vs bodies; contract references; link graph; stated counts; all checks in §4.3 |
| No extensive feature development | Met | No application code, schema DDL or migration exists |

### 4.2 Brief items A–F, item by item

| Brief item | Where |
|---|---|
| A — iOS modular feature structure | `IOS_ARCHITECTURE.md` §3–§4 |
| A — iOS navigation | §5 |
| A — iOS networking / repositories / persistence / Keychain | §7–§10 |
| A — iOS permissions / camera / location / push | §11–§14 |
| A — iOS error management | §16 |
| A — Android Gradle structure | `ANDROID_ARCHITECTURE.md` §3 |
| A — Android navigation | §5 |
| A — Android networking / repositories / Room / Keystore | §7–§10 |
| A — Android camera / location / push / lifecycle | §12–§14, §17 |
| A — Android error management | §16 |
| A — consistent rules and contracts | Both documents §7, §8, §23; `contracts/` |
| B — modules, responsibilities, boundaries, database relationships | `BACKEND_ARCHITECTURE.md` §2–§4, §10 |
| C — every infrastructure concern | `INFRASTRUCTURE.md` §2–§10 |
| C — infrastructure as code | §7 |
| D — entities, keys, relationships, indexes, ownership, integrity | `DATABASE_SCHEMA.md` §2, §3, §19, §20 |
| E — versioning, auth, authz, validation, pagination, filtering, errors, rate limits, idempotency, WS, docs | `API_SPECIFICATION.md` §1–§13; `contracts/` |
| F — every significant decision | `DECISIONS.md` ADR-001…056 at Phase 1 (67 total after Phase 1.5) |

### 4.3 Mechanical verification performed

| Check | Result |
|---|---|
| Internal markdown links resolve | 0 broken |
| Entity register tables vs backend module ownership | 127 / 127, no table in one and not the other |
| ADR index vs ADR bodies | 56 / 56 at Phase 1, no duplicate or missing number; 67 / 67 after Phase 1.5 |
| OpenAPI 3.1 validity | Valid (`openapi-spec-validator`) |
| OpenAPI path and schema counts | 138 paths, 74 schemas |
| WebSocket JSON Schema validity | Valid (`jsonschema` 2020-12) |
| Placeholder-host sweep | No `.swolo.app` host remains; `.example` used consistently |
| Requirement IDs cited by the architecture | Resolve to `PRODUCT_SPECIFICATION.md` |
| Stated counts | Module count 27, context count 20, table count 127 — each counted mechanically |
| Secret sweep | No credential, key or password value in any document; only variable names |

### 4.4 Owner decision

| Decision | Date | Scope accepted |
|---|---|---|
| **Accepted** | 2026-12-06 | Phase 1 architecture, ERD, contracts and ADR-001…056 |

**Post-acceptance notes**:

- **Phase 1.5 (2026-12-06):** zero-upfront-cost amendment. Added ADR-057…067, the local stack, provider ports and release gates 18A/B/C. The 127-table schema, 27 modules / 20 contexts, 138 paths / 168 operations and 253 requirements are preserved. See [`PHASE_01_5_COST_AMENDMENT.md`](PHASE_01_5_COST_AMENDMENT.md).
- The current ADR count is 67; this file's Phase 1 delivery count of 56 remains the historical record.

---

## 5. What Phase 2 can now build without further design

- The monorepo layout, Xcode workspace, Gradle build, NestJS apps and CI pipelines (Phase 2 brief).
- The local container stack and free CI; Terraform modules may be written/validated but **not applied** before 18C.
- Generated client models from the committed OpenAPI document.
- The module skeleton in `backend/libs`, with the 27 modules and ownership map already decided.
- The database migration framework, with the entity register as the target schema.

What Phase 2 must **not** pre-empt: feature implementation (Phase 3+), auth flows (Phase 4), or any screen beyond a buildable shell.

---

## 6. Open items carried into Phase 2

| Item | Effect | Owner |
|---|---|---|
| Product domain not purchased (`Q-09`) | Placeholder hosts; App Links / universal links cannot be verified | Owner |
| Bundle id / application id provisional (`Q-03`) | Must be confirmed before the first store record | Owner |
| AWS account(s) (DEP-01) | **Not a Phase 2 dependency.** Terraform can be written/validated; apply deferred to 18C | Owner |
| Apple and Google developer accounts (DEP-03/04) | **Not a Phase 2 dependency.** Simulator/APK builds work now; signing/distribution at 18B | Owner |
| Stripe account (DEP-10) | Fake provider covers Phase 13; Stripe test at 18B, live at 18C | Owner |
| Moderation provider (Q-05) | Local adapter covers development; licensed provider at 18C | Owner |
| Transactional email (Q-12) | Mailpit covers Phase 4 registration end to end; production provider at 18C | Owner |
| Maps/places (Q-10) | **Answered:** MapLibre + local fixtures now; licensed places/tiles at 18C | Owner |
| 16 KB page-size support | Verify native dependencies at Phase 2 and 18 | Engineering |
