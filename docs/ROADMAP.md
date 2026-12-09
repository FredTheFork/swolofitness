# SWOLO — Roadmap

| | |
|---|---|
| Status | Phase 0, Phase 1 and Phase 1.5 accepted; Phase 2 implemented, with Codespaces, iOS-test and device verification still open |
| Last reviewed | 2026-12-09 |
| Authority | Phase objectives, gates, sequencing strategy, milestones |
| Companions | [`FEATURE_DEPENDENCY_MAP.md`](FEATURE_DEPENDENCY_MAP.md), [`PHASE_PROGRESS.md`](PHASE_PROGRESS.md), [`PRODUCT_SPECIFICATION.md`](PRODUCT_SPECIFICATION.md) |

---

## 1. How phases work

- Phases run **in order**, one approved at a time by the owner.
- Each phase has an **objective**, **deliverables**, and an **exit gate**. The gate is the acceptance criteria in the phase brief plus the cross-cutting checks in [`TESTING.md`](TESTING.md).
- A phase is not complete because the code exists. It is complete when the gate is evidenced. `PHASE_PROGRESS.md` records the evidence.
- A phase that reveals a structural flaw in an earlier phase **fixes the earlier phase** before continuing. This is normal and expected; it is not a failure.
- The owner may re-scope a phase. The re-scope is recorded here and in `DECISIONS.md` if it changes an architectural commitment.

---

## 2. Milestones

| Milestone | Meaning | Completes at |
|---|---|---|
| **M0 Foundations** | A repository that builds, tests and deploys nothing yet, but can | Phase 2 |
| **M1 Walking skeleton** | A real account, created on one platform, authenticated on the other, editing a real profile stored in PostgreSQL | Phase 4 |
| **M2 Physical world** | Real venues on real maps, discovered by radius, with manual search working without permission | Phase 5 |
| **M3 People** | Real, explainable recommendations from real preferences, availability and venues | Phase 6 |
| **M4 Community** | Clubs and crews with roles, channels and membership enforced server-side | Phase 7 |
| **M5 Real-world activity** | Events created, discovered, joined, capacity-safe, attended | Phase 8 |
| **M6 Conversation** | Persistent, ordered, resumable realtime messaging across both platforms | Phase 9 |
| **M7 Content** | Posts and Moments with media processing, visibility and pre-publication moderation | Phases 10–11 |
| **M8 Commerce** | Bookings and payments with verified rails and entitlements | Phases 12–13 |
| **M9 Discovery** | Notifications, search and personalised discovery wired across every module | Phase 14 |
| **M10 Safe to operate** | Reporting, blocking, moderation, appeals, audit, staff tooling | Phase 15 |
| **M11 Ship-ready** | Full QA, security review, performance and load evidence | Phase 17 |
| **M12 Free-validated** | Complete product verified locally; signed APK, iOS simulator/device build, adapter parity, no paid account | Phase 18A |
| **M13 Distributed** | Store accounts, TestFlight/closed track, domains, Stripe sandbox and store billing verified | Phase 18B |
| **M14 Production** | AWS deployed, live providers, restore/load evidence, store submission | Phase 18C |

---

## 3. Sequencing strategy

The phase order is the owner's. Two execution rules apply inside every phase, because a 19-phase plan executed as a waterfall delivers nothing runnable until month N:

1. **Vertical slices.** Build one capability end-to-end — schema → service → endpoint → iOS → Android → tests — before starting the next capability. Never "write all the schema, then all the API, then both apps".
2. **Walking skeleton first.** Within Phases 3–4, the first slice is deliberately thin: register → verify → log in on both platforms → read and edit a profile → prove the data round-trips. Everything after that builds on a stack that is known to work end to end.

Risk-first ordering inside a phase: the slice most likely to invalidate the design (dual-camera capability detection, capacity races, DST correctness, store receipt verification) is built early, not last.

**One acknowledged tension**: the owner's numbering places events (Phase 8) before messaging (Phase 9), while club channels and event conversations need the messaging infrastructure. The resolution is that Phase 7 delivers channels as *metadata and permissions*, Phase 8 delivers events without group chat, and Phase 9 lights up the conversations. Nothing is built twice; the dependency is simply satisfied in the phase that owns the transport.

---

## 4. Phase plan

Effort sizing is relative, not a schedule: **S** ≤ 1 week-equivalent, **M** 2–3, **L** 4–6, **XL** 8+ for one experienced engineer working to this specification. It excludes device testing time, legal review and store review latency, which are outside engineering control. Any real schedule requires a named team and will be revised after Phases 2–4 give measured velocity.

| Phase | Objective | Key deliverables | Exit gate | Size |
|---|---|---|---|---|
| **0** | Audit and foundation | Repository audit, product specification with IDs, architecture baseline, dependency map, risk register, assumptions, documentation set | Owner accepts the specification and this documentation | S |
| **1** | System architecture and technical design | Formalised architecture (iOS, Android, backend modules, data, API, infrastructure), ERD, ADRs, OpenAPI contract | No unresolved architectural contradictions; owner accepts | M |
| **1.5** | Zero-upfront-cost amendment | Three environment classes, local stack design, provider adapters, release gates 18A/B/C, new ADRs | Documentation and contracts consistent; architecture preserved; no paid account required; owner accepts | S |
| **2** | Repository and zero-cost local environment | Monorepo layout, Xcode project, Gradle project, NestJS api/realtime/worker, Docker Compose PostGIS/Redis/Mailpit, API-served map fixture assets, filesystem storage, BullMQ, local adapter wiring, dev scripts, free CI, secret/dependency scanning | Both apps build; backend builds/tests; local stack starts from one command; health/migrate/seed/reset pass; no AWS or paid account; no committed secrets | L |
| **3** | Backend foundation, database, core services | Full schema v1, migrations, PostGIS, taxonomy seed, auth guards, validation, error envelope, rate limits, media upload foundation, health checks, audit and outbox | Migrations from empty; constraints proven; API boots; invalid requests rejected; core tests pass | XL |
| **4** | Authentication, accounts, profiles, privacy | Registration, verification (Mailpit), login, refresh, recovery, Apple/Google adapters (credentials deferred), sessions, 18+ gate, onboarding, profile editing, privacy settings, deletion, export, external deletion page | **Walking skeleton works on both platforms**; deletion verified end to end; DOB never leaves the server; email/password works without any paid account | L |
| **5** | Venues, location, discovery map | Venue model and import, geo queries, native MapKit and MapLibre maps, places-provider adapter (local fixture now, licensed at 18C), venue detail, claims, duplicates, reporting, location permission handling | Nearby search correct against fixtures; manual search works with permission denied; both platforms consistent; no paid map key | L |
| **6** | Social graph, people discovery, matching | Follow/connect/block/mute, availability, preferences, compatibility scoring, explanations, partner and group search (invitations by connection request; direct messaging arrives in Phase 9), feedback | Recommendations from real records; blocked and non-discoverable excluded; no raw distance or protected attribute anywhere | L |
| **7** | Clubs, crews, community management | Club lifecycle, privacy modes, roles and permission matrix, channels metadata, crews, milestones, newcomer features | Private community content inaccessible by every route; role changes immediate | L |
| **8** | Activities, open invites, events, attendance | Event creation, series with RRULE and DST, capacity with row-lock, waitlists, RSVP vs attendance, cancellation cascades, post-event | 50 concurrent joins into capacity 10 yields exactly 10; DST boundary preserves local time | XL |
| **9** | Messaging and realtime | Conversations of every type, requests, attachments, read state, WebSocket gateway, ordering, resume, multi-device, mute/leave | Delivery under 1 s; offline resume with zero gaps or duplicates; channel permissions enforced | XL |
| **10** | Media processing and social feed | Image and video pipelines, EXIF stripping, transcoding, storage-adapter delivery (local filesystem now; CDN later), posts with tags, feeds, comments, reactions, saves, pre-publication moderation | Published post visible with correct variants; private media unreachable via signed URL; screening blocks before distribution | L |
| **11** | Check-ins, routine discovery, Moments | Check-ins with verification and expiry, active status, opt-in routine learning, Moments with dual-camera detection and sequential fallback, club Moments | No concurrent-camera device crashes; routine resettable; no live location exposed | L |
| **12** | Trainers and professional community | Application, verification workflow, discovery, services, availability, bookings with exclusion constraint, reviews, trainer-led communities | Overlapping bookings impossible at the database; unverified professionals clearly labelled | L |
| **13** | Payments, subscriptions, monetisation | Rail matrix, payment ports, orders, fake provider scenarios, webhooks, refunds, subscriptions, entitlements, ledger; Stripe/store adapters written but not activated | Duplicate charges impossible; forged receipt rejected; entitlement granted only after server verification; **fake-provider scope stated explicitly** | L |
| **14** | Notifications, search, personalisation | In-app notifications, log/test push (optional free FCM), preferences and quiet hours, deep links, federated search, personalised discovery | Cold-start deep link lands correctly; quiet hours honoured; search never returns hidden content; APNs deferred to 18B | L |
| **15** | Trust, safety, moderation, administration | Reports, cases, decisions, enforcement, appeals, screening integration, staff console, audit, DSAR tooling, community policies | Every content surface reportable; enforcement applied within one request; every staff action audited | L |
| **16** | Internationalisation, accessibility, platform completeness | Strings, locale formats, time zones, country model, accessibility, lifecycle handling, offline behaviour, performance budgets | Multi-zone DST suite green; screen-reader pass on core flows; no hardcoded locale in logic | M |
| **17** | Full QA, security, performance, load | Device matrix (where available), cross-platform scenarios, failure injection, ASVS/MASVS review, local load tests, QA report; paid penetration test deferred to 18B | Documented local results with hardware context; no open critical/high finding in the self-assessment; production claims deferred | L |
| **18A** | Free pre-release validation | iOS simulator/device build, signed APK, local E2E, adapter contract suites, release configuration guard, checklists | Complete product locally verified; no store/AWS account; deferred items recorded | M |
| **18B** | Paid distribution activation | Apple/Google accounts, TestFlight/closed track, APNs, domain, Stripe onboarding, store products | Signed builds distributed; sandbox billing verified; owner authorised spend | M |
| **18C** | Production infrastructure activation | AWS via Terraform, live providers, parity, restore drill, load/security evidence, submission | Production deployed and verified; no critical/high findings; stores submitted | L |
| **19** | Operations, scaling, continuous improvement | Monitoring, alerts, runbooks, backups verified, `feature flag` hygiene, scaling reviews, feedback loop | **Runbook and flags implemented locally; production activation deferred until 18C.** Alerts actionable; restore proven; a new feature can be added without touching the core | ongoing |

---

## 5. Critical path

```
Phase 1.5 ──▶ Phase 2 ──▶ Phase 3 ──▶ Phase 4 ──▶ Phase 5 ──▶ Phase 6 ──▶ Phase 7 ──▶ Phase 8 ──▶ Phase 9
                                                                                    │
                                          ┌─────────────────────────────────────────┘
                                          ▼
                              Phase 10 ──▶ Phase 11 ──▶ Phase 12 ──▶ Phase 13
                                          │
                                          ▼
                              Phase 14 ──▶ Phase 15 ──▶ Phase 16 ──▶ Phase 17 ──▶ Phase 18A
                                                                                    │
                                                                                    ▼
                                                                      Phase 18B ──▶ Phase 18C ──▶ Phase 19
```

Slack exists in Phases 10–13 (content, check-ins, trainers, payments are more independent of each other than they look). No slack exists in 2–4: every later phase assumes a working identity, profile and contract pipeline.

---

## 6. Scope and cost sequencing (owner decisions — Q-01, zero-cost amendment)

**Owner decision (2026-12-06): the complete plan is v1.** Phases 12–13 are not deferred. The marketplace, bookings and payments are built and tested in full against the fake provider; the **Stripe account, live keys and connected-account onboarding are activated later**, which is a provider/legal dependency rather than a scope reduction. Recorded as A-10, A-32, ADR-053 and ADR-060.

**Owner decision (2026-12-06): zero upfront cost.** Development, testing and closed testing run on the local stack; AWS, Apple/Google distribution, Stripe, domains and licensed providers are activated only at 18B/18C with explicit spend approval. See `COST_ZERO_DEVELOPMENT_PLAN.md`, `PROVIDER_ADAPTERS.md`, `RELEASE_GATES.md` and ADR-057…067. This changes environment timing, not scope.

Phase 1 previously recommended launching as a free platform and adding commerce in v1.1. That recommendation was not adopted and is withdrawn; the delivery order below is unchanged, so commerce still lands before discovery, safety and release.

Consequences the plan must carry:

- A company/legal entity is needed before 18B for live payments and store accounts (Q-20).
- Trainer KYC, refunds, disputes, tax and payouts are in v1 scope; the domain and fake-provider scenarios are Phase 12–13 work, live Stripe at 18C.
- The billing rail matrix (`STORE_COMPLIANCE.md` §5) must be implemented before the first submission — no product can exist without a classified rail.
- Fake-provider and adapter work proceeds without any account; Stripe test mode starts at 18B and live at 18C. 18A is the free completeness gate.

---

## 7. Phase 0 acceptance (this phase)

| Requirement | Evidence |
|---|---|
| Complete repository audit | Every file in the repository inspected; result recorded in `DEV_LOG.md` and the Phase 0 section of `KNOWN_ISSUES.md` (KI-01, closed by Phase 2) |
| Complete requirements specification | `PRODUCT_SPECIFICATION.md` with 253 requirement IDs across 20 domains |
| Dependency map | `FEATURE_DEPENDENCY_MAP.md` §1–§3, including ten resolved cycles |
| Risk register | `RISK_REGISTER.md` |
| Implementation roadmap | This document |
| Documented assumptions | `ASSUMPTIONS.md` |
| No unresolved architectural contradictions | Recorded in §8 |

---

Phase 1's acceptance record — the brief's eight criteria, the mechanical checks and the owner decision — is [`phases/PHASE_01_ARCHITECTURE.md`](phases/PHASE_01_ARCHITECTURE.md) §4 and `PHASE_PROGRESS.md` §3. The zero-cost amendment is recorded in [`phases/PHASE_01_5_COST_AMENDMENT.md`](phases/PHASE_01_5_COST_AMENDMENT.md) and `PHASE_PROGRESS.md` §4.

---

## 8. Known architectural tensions (resolved, but worth naming)

| Tension | Resolution |
|---|---|
| Events numbered before messaging, but club channels need messaging | Channels exist as permissions in Phase 7; transport lights up in Phase 9 (§3) |
| Matching needs routine data; routine data comes from check-ins (Phase 11) | Matching works from declared availability and venues first (Phase 6); routine is an optional enhancement (MAT-12) |
| Payments need trainers; trainers need payments for paid services | Unpaid trainer features ship in Phase 12; paid services are enabled only when Phase 13 exists |
| Moderation must exist before public content, but content ships in Phase 10 | Screening integration lands in Phase 10; the full case-management and appeals suite lands in Phase 15. Public launch requires both |
| Search must respect visibility across every entity | A single visibility resolver is built in Phase 4 and reused, rather than each module inventing one |
| Two platforms double the work | Accepted deliberately (ADR-001); the contract and generated clients absorb the consistency cost |
| Local adapters can diverge from production | Shared adapter contract suites (ADR-066); 18C parity is a hard gate, not a formality |
| Closed testing depends on the developer's computer | Documented in `LOCAL_DEV_INFRASTRUCTURE.md`; testers are told the window; no production dependency |
| Paid activation postponed to the end | 18A proves completeness first; 18B/18C are explicit spend gates; no feature code changes at activation |

---

## 9. Change control

Any change to phase order, scope or gate requires an owner decision recorded here and, where architectural, a new ADR. A phase cannot be marked complete by the implementer alone.
