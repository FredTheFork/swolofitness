# Phase 1.5 — Zero-Cost Development Amendment

| | |
|---|---|
| Status | **Accepted by the owner on 2026-12-06**; Phase 2 implements the local environment |
| Opened | 2026-12-06 |
| Closed | 2026-12-06 |
| Amends | Phase 0 and Phase 1 infrastructure timing; does not replace the architecture |
| Preserved | 127 tables, 27 NestJS modules / 20 contexts, 138 API paths / 168 operations, the WebSocket contract, 253 requirements, and all existing product scope |
| Added | 11 ADRs (057–067), five Phase 1.5 documents, a local-first provider model, release gates 18A/18B/18C |

---

## 1. Brief as received

The owner introduced a zero-upfront-cost development strategy before Phase 2:

- All possible development, local testing and functional verification must be achievable at **zero monetary cost** until public distribution and production hosting are funded.
- Scope, features, native applications and production architecture must not be reduced.
- Three environment classes: **A local**, **B free closed testing**, **C future production**.
- Every external service must sit behind a provider abstraction with a local/free implementation.
- No AWS provisioning, no Stripe activation, no paid Apple/Google accounts, no domains, no paid infrastructure until launch.
- Phase 1 documents must be amended, not regenerated; new ADRs rather than silent changes to accepted ones.
- Do not begin Phase 2 until the amendment passes its own consistency checks.

The full brief is preserved in the owner's message; this record captures the scope decisions and evidence.

---

## 2. Scope decisions

| Decision | Rationale |
|---|---|
| Preserve the 127-table schema exactly | Local PostgreSQL/PostGIS runs the same schema. No simplified development database. No table was added or removed for cost reasons |
| Preserve 27 modules / 20 contexts | Every module runs locally; provider adapters sit under application services, not in the module map |
| Preserve 138 paths / 168 operations | The API is environment-independent. No dev-only path was added to the public contract; local storage uses a non-contract route that is absent in production |
| Preserve 253 requirements and priorities (185/62/6) | Scope did not change. Two requirement wordings were amended for the new environment/map decisions (OPS-01, VEN-04); IDs and priorities are unchanged |
| Add ADR-057…067 rather than rewrite accepted ADRs | The rules require a new ADR for a reversal or material amendment. ADR-055 (MapKit/Google Maps) is superseded by ADR-061 |
| Retire `staging` as a standing environment | The owner specified three environment classes. Closed testing uses Environment B; an optional production-shaped validation can exist **inside 18C** after spend approval |
| Keep AWS as the production target | Zero-cost changes *when* it is provisioned, not *what* production is |
| Use native maps without a mandatory Google Maps key | MapKit on iOS needs no key or SDK; Android uses MapLibre with configurable style/tiles. PostGIS remains the geo source of truth (ADR-068) |
| Use a fake payment provider now, Stripe/store adapters later | Full payment domain is built and tested without live money. The fake provider is refused in production |
| Use local filesystem storage, BullMQ and Mailpit | Free, real persistence and real processing; no MinIO/ElasticMQ emulation layer is required |
| Use Cloudflare Quick Tunnel for Environment B | Free, no account, supports HTTP/WebSocket. Scoped to API/realtime only; documented as temporary and not production |
| No paid macOS CI dependency | Backend/Android/contracts run on free Linux CI; iOS is verified on a local Mac or self-hosted runner, or recorded as not verified |

---

## 3. What changed

### 3.1 New documents

| Document | Authority |
|---|---|
| [`COST_ZERO_DEVELOPMENT_PLAN.md`](../COST_ZERO_DEVELOPMENT_PLAN.md) | Strategy, three environments, spend rules, free/deferred register |
| [`LOCAL_DEV_INFRASTRUCTURE.md`](../LOCAL_DEV_INFRASTRUCTURE.md) | Local stack, ports, data, commands, device networking, tunnel runbook |
| [`PROVIDER_ADAPTERS.md`](../PROVIDER_ADAPTERS.md) | Ports, local/production adapters, config matrix, contract tests, startup guards |
| [`RELEASE_GATES.md`](../RELEASE_GATES.md) | 18A free validation, 18B paid distribution, 18C production, 19 deferred; status vocabulary |
| This record | Amendment scope, preserved invariants, verification and open items |

### 3.2 Amended documents

- `README.md`, `AGENTS.md`, `docs/README.md` — status, zero-cost rules, document index.
- `SYSTEM_ARCHITECTURE.md` — environment profiles, provider ports, MapLibre.
- `architecture/INFRASTRUCTURE.md` — local-first present; AWS labelled future production; local adapter table corrected.
- `architecture/BACKEND_ARCHITECTURE.md` — local runtime for all 27 modules, provider ports, MapLibre/places.
- `API_SPECIFICATION.md` — environment-independent base URLs, local/closed-test origins, fake payment semantics.
- `DECISIONS.md` — ADR-057…067; ADR-055 superseded; ADR-067 records the environment/provider clauses that replace obsolete timing in ADR-016/047/051/053.
- `DEPLOYMENT.md` — three environments, free CI, tunnel, release gates.
- `EXTERNAL_SERVICES.md` — every paid account moved to 18B/18C with a local equivalent.
- `OPEN_QUESTIONS.md` — map, domain, entity and Stripe timing defaults.
- `KNOWN_ISSUES.md`, `RISK_REGISTER.md`, `ASSUMPTIONS.md` — new local-first risks, assumptions and deferred statuses.
- `TESTING.md`, `SECURITY.md`, `PRIVACY.md`, `STORE_COMPLIANCE.md` — local adapter tests, tunnel rules, store-account deferral, MapLibre.
- `ROADMAP.md`, `PHASE_PROGRESS.md`, `DEV_LOG.md` — Phase 1.5 insertion, Phase 2 re-scope, 18A/B/C, evidence.
- `architecture/IOS_ARCHITECTURE.md`, `architecture/ANDROID_ARCHITECTURE.md` — MapLibre, local API hosts, free signing, push adapters.
- `PRODUCT_SPECIFICATION.md` — VEN-04 (MapLibre) and OPS-01 (three environment classes) wording only.
- `CONVENTIONS.md`, `GLOSSARY.md` — adapter/local-first conventions and terms.
- `phases/PHASE_00_AUDIT_AND_FOUNDATION.md`, `phases/PHASE_01_ARCHITECTURE.md`, `phases/README.md` — acceptance/amendment notes.

### 3.3 New ADRs

| ADR | Decision |
|---|---|
| 057 | Zero-upfront-cost development with three environment classes |
| 058 | External providers behind ports with local-first adapters |
| 059 | Local stack: Docker Compose, filesystem media, BullMQ, Mailpit, self-hosted identity |
| 060 | Fake payment provider now; Stripe/StoreKit/Play adapters later |
| 061 | MapLibre Native with configurable style/tiles; supersedes ADR-055 |
| 062 | Paid distribution and production infrastructure deferred to 18B/18C with explicit spend approval |
| 063 | Production configuration refuses development adapters, seeds and debug privileges |
| 064 | Free CI: Linux for backend/Android/contracts; local Mac/self-hosted for iOS |
| 065 | Closed testing through scoped Cloudflare Quick Tunnel |
| 066 | Adapter contract tests and local/production parity |

---

## 4. Preserved invariants

| Invariant | Value | Evidence |
|---|---|---|
| Database tables | 127 | Entity register and module ownership check |
| Backend modules / contexts | 27 / 20 | Module table and count check |
| API paths / operations | 138 / 168 | OpenAPI validator; operation count |
| OpenAPI schemas | 74 | OpenAPI validator |
| WebSocket contract | Valid Draft 2020-12 | `jsonschema` check |
| Requirements | 253 (185 P0 / 62 P1 / 6 P2) | Requirement counter |
| ADRs | 56 pre-existing + 11 new = **67** | Index/body check |
| Product scope | Unchanged | No requirement removed or deferred |

No table, module, path or requirement was removed. The only requirement wording changes are infrastructure/map implementation statements, recorded in §2.

---

## 5. Environment and provider outcome

| Concern | Environment A (local) | Environment B (closed test) | Environment C (production, deferred) |
|---|---|---|---|
| Compute | Local Node processes | Same local processes | ECS Fargate |
| Database | PostGIS container | Same | RDS PostgreSQL/PostGIS |
| Cache/queues | Redis + BullMQ | Same | ElastiCache + SQS/SNS |
| Media | Local filesystem + HMAC tickets | Same | S3 + CloudFront |
| Email | Mailpit | Mailpit | SES/provider |
| Identity | Self-hosted Argon2id | Same | Same, with Apple/Google credentials |
| Payments | Fake provider | Fake provider | Stripe/StoreKit/Play |
| Push | Log/test adapter | Log/FCM optional | APNs/FCM |
| Maps | MapLibre + local fixtures | Same | MapLibre + licensed tiles/places |
| Cost | £0 | £0 | Metered, authorised at 18C |

The complete port/adaptor matrix is [`PROVIDER_ADAPTERS.md`](../PROVIDER_ADAPTERS.md) §2–§4.

---

## 6. Every module runs locally

All 27 modules use only local PostgreSQL/PostGIS, Redis, BullMQ, filesystem storage, Mailpit, the fake payment provider, the log push adapter, the places fixture and the local moderation adapter. No module imports an AWS/Stripe/Firebase SDK or requires a paid key to boot.

The module-by-module table is [`PROVIDER_ADAPTERS.md`](../PROVIDER_ADAPTERS.md) §10. External-dependent paths (social sign-in, real payments, production push, licensed places/tiles, production moderation, email delivery) are adapters with a typed "not configured" response or a local implementation; they do not block the rest of the module.

---

## 7. Verification

Run on 2026-12-06 against the amended documentation set:

| Check | Method | Result |
|---|---|---|
| OpenAPI 3.1 | `openapi-spec-validator` | **Valid — 138 paths, 74 schemas** |
| WebSocket schema | `jsonschema` Draft 2020-12 | **Valid** |
| ADR numbering | index vs bodies | **67 / 67** |
| Contract environment independence | scan the OpenAPI and WebSocket files for `servers`, `staging`, `localhost`, `127.0.0.1` | **None** |
| Entity ownership | register vs backend module table | **127 / 127** |
| Module/context counts | counted mechanically | **27 / 20** |
| Requirements | counted mechanically | **253 (185 / 62 / 6)** |
| Requirement citations | cited IDs resolved | **261 distinct, all resolve** |
| Markdown links | 277 relative links resolved | **0 broken** |
| Stale paid-account assumptions | scan for Phase 2 AWS/Apple/Google/Stripe requirements, legal review before Phase 15, AWS budgets before 18C | **None** |
| Obsolete map stack | scan for MapKit/Google Maps as current decisions | **None** (ADR-055 marked superseded; historical text retained) |
| Placeholder hosts | no host embedded in the contract; `.example` only for future production | **Consistent** |
| Secret values | pattern sweep | **None** |
| Temporary files | `.venv`, merge fragments, checker scripts | **None in the working tree at handoff** |

**Not run:** Docker Compose, Xcode, Gradle, migrations, API boot, device builds, tunnel, fake payment scenarios. No application code exists in Phase 1.5; these are Phase 2 verification obligations, recorded in [`LOCAL_DEV_INFRASTRUCTURE.md`](../LOCAL_DEV_INFRASTRUCTURE.md) §11.

---

## 8. Remaining external activations

| Item | Gate | Status | What remains |
|---|---|---|---|
| AWS account and resources | 18C | Deferred | Account, budget, Terraform apply, parity/restore/load tests |
| Domain | 18B | Deferred | Registration, DNS/TLS, universal links/App Links |
| Apple Developer Program / APNs / TestFlight | 18B | Deferred | Membership, app record, APNs key, distribution |
| Google Play Console | 18B | Deferred | Account, app record, signing, tracks |
| Stripe/Connect live | 18B test / 18C live | Deferred | Account, KYC, Connect, live keys, reconciliation |
| Production email/places/moderation/monitoring/maps | 18C | Deferred | Provider selection, contract, keys, adapter parity |
| App Attest / Play Integrity | 18B | Deferred | App registration, keys, adapter parity; local test adapter now |
| Legal review / pen test | 18B | Deferred | Engagement and remediation; Phase 17 self-assessment is free |

None of these blocks Phase 2. Details and current status are in [`EXTERNAL_SERVICES.md`](../EXTERNAL_SERVICES.md).

---

## 9. Known limitations

1. MapLibre development tiles cover seeded cities only; a production basemap needs a licensed provider at 18C.
2. iOS push, universal links and TestFlight cannot be verified without the paid Apple programme; free Personal Team profiles expire after 7 days. Environment B does not give remote iOS testers an install path; remote iOS testing waits for 18B.
3. The fake payment provider proves the domain, not Stripe/store integration. Stripe test mode starts only after 18B authorisation.
4. Environment B depends on the development computer staying online; the Quick Tunnel URL is temporary and has no SLA.
5. No production-scale load, restore or penetration evidence exists; load/restore are 18C gates and the paid pen test is an 18B gate.
6. A local adapter can diverge from production behaviour; contract tests reduce but do not eliminate this. 18C parity is mandatory.
7. `staging` is retired as a standing environment; optional pre-production validation happens inside 18C.

---

## 10. Owner decision

| Decision | Date | Scope accepted |
|---|---|---|
| **Accepted** | 2026-12-06 | Phase 1.5 amendment; the owner instructed continuation into Phase 2 |

Phase 2 follows the zero-cost repository and local environment brief in [`ROADMAP.md`](../ROADMAP.md) §4. No paid account is requested.

**Phase 2 must not:** provision AWS, create paid accounts, activate Stripe, purchase a domain, or claim Docker/Xcode/device verification that the environment cannot perform.
