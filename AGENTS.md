# AGENTS.md — how to work on SWOLO

**Status**: living document · **Last reviewed**: 2026-12-08 · **Authority**: the working process for this repository

**This file is the process authority for this repository.** If any other document, prompt, ticket or habit conflicts with it, this file wins and the conflict is logged in [`docs/KNOWN_ISSUES.md`](docs/KNOWN_ISSUES.md).

It exists for one reason: SWOLO is delivered over many sessions, by many hands, across three codebases that must never drift apart. Read it before touching anything.

---

## 1. What we are building

SWOLO is an international, community-based fitness and sports social network for iOS and Android: two independently native applications over one shared, secure, scalable backend. It connects people through shared activity, venues, availability and communities, so that a user can discover someone, connect, organise or join a real session, attend it, and share the result.

Full definition, with requirement IDs and launch priorities: [`docs/PRODUCT_SPECIFICATION.md`](docs/PRODUCT_SPECIFICATION.md).

One sentence to keep in mind when a decision is ambiguous: **every feature must connect a person to a real activity with other real people, and the backend must be able to prove it happened.**

## 2. Scope discipline — never build these

Not "later", not "small for now": **never** without an approved change to the specification.

| Forbidden | Why |
|---|---|
| Workout tracking: sets, reps, weights, calories, heart rate, programmes, PRs, training analytics | Explicit product exclusion — `EXC-01` |
| Dating mechanics: attractiveness ratings, swipe-on-photo, "hot or not", inferred protected traits in matching | Explicit product exclusion — `EXC-02`, and a store-policy risk |
| A consumer website, PWA, or WebView-hosted product surface | Native-only mandate — `EXC-03` |
| React Native, Flutter, Expo, Ionic, Capacitor, Cordova, Kotlin Multiplatform UI, or shared UI code | Native-only mandate — `EXC-04` |
| Background/continuous location tracking to infer schedules | Privacy and safety posture — `ADR-027`, `PRIVACY.md` §4 |
| A claim of end-to-end encryption for messaging | Not implemented; a false security claim — `MSG-15`, `ADR-019` |
| Minors / under-18 support | 18+ launch gate — `EXC-07`, assumption `A-01` |
| Visual values outside the shared design tokens, decorative animation, brand redesign | The owner approved the design phase on 2026-12-10; screens must use `SwoloUI` / `:core:ui` tokens (ADR-069, amended `EXC-08`) |
| Micropayments or monetisation products without an approved rail | Billing must be classified explicitly — `PAY-02`, `STORE_COMPLIANCE.md` §5 |

If a request seems to need one of these, stop and raise it via [`docs/OPEN_QUESTIONS.md`](docs/OPEN_QUESTIONS.md). Do not "just add it quietly".

## 3. The rules

**R1 — Real functionality only.** Every interactive element calls a real endpoint that performs a real, authorised, persisted operation. No mock data, hardcoded arrays, fake auth, simulated payments, placeholder API responses, static map pins or decorative buttons in any build that a human could mistake for the product. Mocks are allowed **only** inside test code and must be obviously named (`Fake…`, `Stub…`, `…Fixture`). The **fake payment provider** is a real local adapter selected by `PAYMENT_DRIVER=fake`; it is allowed in `local` and `closed-test`, must be clearly identified in developer tooling, and is refused in production (ADR-060, ADR-063). It is not a simulated success in a shipped build.

**R2 — The backend is the source of truth.** The client never decides permissions, ownership, prices, capacity, membership, identity or payment success. Every mutation is validated server-side against the authenticated principal. Client-side checks are UX only.

**R3 — Native, both platforms, same contract.** A feature is not done on one platform. iOS and Android consume the same versioned contract from `contracts/openapi`. Platform-specific native behaviour is expected; divergent request/response shapes are a defect.

**R4 — Contract first.** Change `contracts/openapi` (and the WS event schema) before or with the implementation, never after. Generated or hand-maintained clients must be regenerated, not hand-patched into divergence.

**R5 — No phase skipping.** Follow [`docs/ROADMAP.md`](docs/ROADMAP.md) order. A later phase may not begin while the current phase has a failed acceptance criterion, an unresolved critical security finding, or a broken build on either platform.

**R6 — Safety before scale.** Reporting, blocking, moderation and account deletion are foundation work, not launch-week patches. Any user-visible content path must have a working report path and a working block path before it accepts public content.

**R7 — Verify, then claim.** Never report "works" from a compile. Evidence is required: test output, a recorded request/response, a database row, a device log. Report what was *not* verified, explicitly. See [`docs/TESTING.md`](docs/TESTING.md).

**R8 — Documentation is part of the change.** A change that alters behaviour, data, contracts, security, privacy, environments or phase state updates the affected documents **in the same commit**. Stale docs are treated as defects.

**R9 — One canonical fact.** Each fact has exactly one authoritative home (see §4). Elsewhere, link to it rather than restating it. When two documents disagree: the more specific document wins, the conflict is fixed immediately, and it is logged in `KNOWN_ISSUES.md` if it cannot be fixed in the same change.

**R10 — Assume, document, continue.** Missing minor detail is not a blocker. Make the production-appropriate assumption, record it in [`docs/ASSUMPTIONS.md`](docs/ASSUMPTIONS.md), continue. Never invent credentials, provider confirmations, legal approval, trainer qualifications, store approval or test results.

**R11 — No secrets in the repository, ever.** No keys, tokens, certificates, signing material or connection strings in source, fixtures, logs, docs, screenshots or chat. `.env*` files (except templates) stay untracked. Real values live in the secrets manager and are referenced by name in [`docs/EXTERNAL_SERVICES.md`](docs/EXTERNAL_SERVICES.md).

**R12 — Do not break what works.** Do not delete or rewrite working functionality without a recorded technical reason in [`docs/DECISIONS.md`](docs/DECISIONS.md). If a later phase reveals a structural flaw in an earlier one, fix the earlier one properly before continuing.

**R13 — Do not widen scope to look productive.** The user asked for a specific outcome. Deliver that outcome; offer the rest as a follow-up. Extra unrequested features cost review time and introduce risk.

**R14 — Zero upfront cost.** Do not provision AWS, purchase a domain, create paid Apple/Google accounts, activate Stripe, or enable any billable service without explicit owner approval. Implement the provider port and local/free adapter instead; record the deferred activation in `EXTERNAL_SERVICES.md` and `RELEASE_GATES.md`. Never ask the owner for billing details to continue ordinary development.

## 4. Where the truth lives

The canonical document index — authority, update trigger and owning phase for every file — is [`docs/README.md`](docs/README.md) §1. The table below is the quick question→authority lookup used while working; it must not grow into a second index.

| Question | Authoritative document |
|---|---|
| How must I work? | `AGENTS.md` (this file) |
| What are we building, exactly? | `docs/PRODUCT_SPECIFICATION.md` |
| How is it structured? | `docs/SYSTEM_ARCHITECTURE.md` |
| What does the data look like? | `docs/DATABASE_SCHEMA.md` |
| What does the API look like? | `docs/API_SPECIFICATION.md` + `contracts/openapi/` |
| What are the security constraints? | `docs/SECURITY.md` |
| What are the privacy constraints? | `docs/PRIVACY.md` |
| What do Apple and Google require? | `docs/STORE_COMPLIANCE.md` |
| How is "verified" defined? | `docs/TESTING.md` |
| How is it built, released, recovered? | `docs/DEPLOYMENT.md` |
| How do we build for free, and what is deferred? | `docs/COST_ZERO_DEVELOPMENT_PLAN.md`, `docs/RELEASE_GATES.md` |
| What runs locally, and how? | `docs/LOCAL_DEV_INFRASTRUCTURE.md` |
| How are providers abstracted? | `docs/PROVIDER_ADAPTERS.md` |
| Why was this decided? | `docs/DECISIONS.md` |
| What is the order of work? | `docs/ROADMAP.md`, `docs/FEATURE_DEPENDENCY_MAP.md` |
| What is done, right now? | `docs/PHASE_PROGRESS.md` (authoritative), `docs/DEV_LOG.md` (narrative) |
| What is broken / unknown? | `docs/KNOWN_ISSUES.md`, `docs/RISK_REGISTER.md`, `docs/ASSUMPTIONS.md` |
| What do words mean here? | `docs/GLOSSARY.md` |
| What still needs the owner? | `docs/OPEN_QUESTIONS.md`, `docs/EXTERNAL_SERVICES.md` |

## 5. Session start protocol

Do this before writing any code. It takes minutes and prevents rework.

1. Read `AGENTS.md` (this file).
2. Read `docs/PHASE_PROGRESS.md` — what is actually finished, what is in flight.
3. Read the last ~3 entries of `docs/DEV_LOG.md` — what the previous session intended and left behind.
4. Read the current phase brief in `docs/phases/` and the matching section of `docs/ROADMAP.md`.
5. Read the documents the phase touches (per the matrix in §7).
6. Read `docs/KNOWN_ISSUES.md` and `docs/OPEN_QUESTIONS.md`.
7. Inspect the working tree: `git status`, build state, last CI result.
8. **State the plan**: which requirement IDs the increment satisfies, which files will change, which checks will prove it. Then work.

If steps 1–7 contradict each other, fix the documents before writing code.

## 6. Phase execution protocol

Every phase, without exception:

1. **Inspect** the current implementation of everything the phase touches.
2. **Read** the phase brief, the requirement IDs it satisfies, and the affected docs.
3. **Map dependencies** — confirm the prerequisites in `FEATURE_DEPENDENCY_MAP.md` are genuinely in place.
4. **Slice** the phase into vertical increments (schema → API → iOS → Android → tests) and order them by risk, highest first.
5. **Implement** one increment at a time, contract-first.
6. **Connect** to the backend: real persistence, real authorisation, real validation.
7. **Implement iOS** natively (SwiftUI + platform services as specified).
8. **Implement Android** natively (Compose + platform services as specified).
9. **Update** API, database, security, privacy, compliance and architecture docs affected by the change.
10. **Test** at every layer named in `docs/TESTING.md` for that increment.
11. **Run** the full relevant gate set and fix every failure. A skipped test is a failure.
12. **Verify cross-platform consistency** for the same account on both clients.
13. **Update** `docs/PHASE_PROGRESS.md` (status + evidence) and append to `docs/DEV_LOG.md`.
14. **Report** completion, remaining gaps and technical debt honestly. Then stop for approval.

## 7. Documentation update matrix

Update these documents when the trigger occurs — in the same change.

| If you changed… | Update |
|---|---|
| Any requirement, priority or launch scope | `PRODUCT_SPECIFICATION.md`, `PHASE_PROGRESS.md` |
| A module boundary, process split, data flow, client architecture | `SYSTEM_ARCHITECTURE.md`, `DECISIONS.md` |
| A table, column, index, constraint or migration | `DATABASE_SCHEMA.md` |
| An endpoint, field, error code, WS event or webhook | `API_SPECIFICATION.md`, `contracts/` |
| Authn/z, validation, uploads, rate limits, logging, dependencies | `SECURITY.md` |
| Data collected, purpose, retention, visibility, deletion, permissions | `PRIVACY.md` |
| Permissions declarations, UGC surfaces, billing products, store metadata | `STORE_COMPLIANCE.md` |
| Test strategy, fixtures, gates, coverage expectations | `TESTING.md` |
| Env vars, CI pipelines, release process, infra, backups, DR | `DEPLOYMENT.md` |
| A provider, adapter, local substitute or paid activation | `PROVIDER_ADAPTERS.md`, `EXTERNAL_SERVICES.md`, `RELEASE_GATES.md` |
| Environment class, zero-cost rule or spend gate | `COST_ZERO_DEVELOPMENT_PLAN.md`, `RELEASE_GATES.md` |
| A significant technical choice or a reversal of one | `DECISIONS.md` (new ADR, never edit history) |
| Phase scope, order, gate | `ROADMAP.md`, `PHASE_PROGRESS.md` |
| A discovered defect, blocker or accepted gap | `KNOWN_ISSUES.md` |
| A new/changed assumption or a new required account or key | `ASSUMPTIONS.md`, `EXTERNAL_SERVICES.md` |
| A new domain term or a renamed concept | `GLOSSARY.md` (one name per concept, everywhere) |

## 8. Verification expectations

Minimum bar, per [`docs/TESTING.md`](docs/TESTING.md):

- Backend compiles under strict TypeScript with no `any` escape hatches added to silence errors; lint passes; unit + integration + permission tests pass.
- Migrations run from an empty database **and** forward from the previous revision.
- iOS compiles for a real simulator destination; unit tests pass.
- Android assembles (`assembleDebug`) and unit tests pass.
- The contract validates and generated clients build.
- The specific behaviour changed has at least one test that fails if the behaviour regresses.

Never weaken an assertion, skip a test, add a suppression or swallow an error to make a gate green. If a gate must change, the change is an ADR and it lands with the evidence.

## 9. Environments, credentials and data

- Environment classes: `local` (A), `closed-test` (B) and `production` (C), defined in `docs/COST_ZERO_DEVELOPMENT_PLAN.md`; CI is a disposable run of A, not a fourth environment. `staging` is retired as a standing environment.
- Local development uses the documented scripts and containerised services only. Never point a local client at production data.
- `closed-test` is the local stack exposed through a scoped tunnel, not a deployment: test accounts only, no real member data, and only API/realtime exposed.
- No paid account or cloud resource is required before Phase 18B/18C; do not provision one.
- Seed data is test-only, lives in `testing/`, and is never reachable from production code paths.
- Real credentials are supplied by the owner, stored in the secret manager, and referenced by **name** only. Never ask for a key to be pasted into chat or written into a file.

## 10. Branches, commits and review

- Branch per increment: `phase<N>/<short-slug>` (e.g. `phase3/core-entities`).
- Commits are small, imperative and scoped: `add venue proximity query`, not `updates`.
- Every commit must leave the tree buildable. No "WIP, fixes later" on the main line.
- A phase is merged only when §6 is complete and `PHASE_PROGRESS.md` is updated.
- Do not force-push, rewrite shared history or push to a branch another session owns.

## 11. Auto-fail anti-patterns

Recognise these in yourself before someone else does.

1. Shipping a screen that renders but performs no real operation.
2. A feature that exists on one platform only, marked "done".
3. Client-side permission or price logic.
4. Polling where the specification requires realtime delivery.
5. Storing user media as database blobs.
6. Location captured without a feature-specific, in-context permission request.
7. An endpoint that trusts a path/body ID for ownership without checking the principal.
8. A migration that cannot run on an existing production-shaped database.
9. Documentation updated "next time".
10. Reporting success without a test, log or response to show for it.
11. Adding a dependency without a recorded reason and a licence/security check.
12. Designing around a store policy by hoping it is not enforced (e.g. routing digital purchases outside billing).
13. Treating a local/fake adapter as proof that a production provider works.
14. Provisioning a billable service or creating a paid account without explicit approval.
15. Claiming Docker, Xcode, device, tunnel or payment verification that was not actually run.

## 12. Ask vs. assume

**Ask** (via `OPEN_QUESTIONS.md`, with a default proposed) when the answer changes architecture, legal exposure, cost, store approval or the product's identity: launch markets, billing products enabled at v1, moderation staffing, identity provider, mapping provider, media transcoding approach, brand/domain identity, reviewer-account policy, or **any spend**.

**Assume and document** everything reversible or conventional: naming, folder shape, pagination style, error-code taxonomy, retry policy, test framework choice, index strategy, seed contents.

Never assume a fact that only an external party can confirm.

## 13. Session end protocol

Before ending a working session:

1. Update `docs/PHASE_PROGRESS.md` with status, evidence and what remains.
2. Append a dated entry to `docs/DEV_LOG.md`: what was attempted, what shipped, what was left, what the next session should pick up first.
3. Move any new defect/blocker into `docs/KNOWN_ISSUES.md`; move any resolved item out.
4. Record new assumptions and new required accounts/keys.
5. Leave the tree buildable; state clearly anything that is not.

**Report format** — use it every time, because the owner reviews phases one at a time:

```
Phase: N — <name>
Completed:      <increments, with requirement IDs>
Evidence:       <commands run + results, links to tests/logs>
Not verified:   <what was not exercised, and why>
Open issues:    <KNOWN_ISSUES ids>
Owner action:   <decisions, credentials or approvals needed>
Next increment: <what starts the next session>
```

## 14. Current state

- **Phase 0** — audit, specification and documentation. **Accepted by the owner on 2026-12-06.**
- **Phase 1** — system architecture and technical design. **Accepted by the owner on 2026-12-06.** Delivered: `docs/architecture/` (iOS, Android, backend, infrastructure), the 127-table ERD, ADR-001…056, and validated `contracts/openapi` + `contracts/websocket`.
- **Phase 1.5** — zero-upfront-cost amendment. **Accepted by the owner on 2026-12-06.** Added ADR-057…067, the local environment, provider adapters and release gates; preserved 127 tables, 27 modules, 138 paths and 253 requirements.
- **Phase 2** — repository and local environment. **Implemented, verification incomplete; not accepted.** Backend, Android, migrations, the database integration suite and the live API/realtime/worker processes have been verified against native PostgreSQL/PostGIS and Redis; the iOS simulator build/launch pass in hosted CI, and the Docker Compose stack plus its integration suite pass in the hosted local-stack job. iOS XCTest, a real Codespaces session and Android device runs have not run. See `docs/phases/PHASE_02_REPOSITORY_AND_LOCAL_ENV.md`.
- **Phase 3** — backend foundation, database and core services. **Implemented; locally verified on the backend, verification incomplete on iOS.** Migrations `0001`–`0016` run from an empty database (142 application tables, PostGIS 3.7, 258 foreign keys). The NestJS foundation, validation, guards, rate limits, transactions, outbox/jobs, media signing, health checks and OpenAPI contract are in place. 48 integration tests pass. The owner asked Phase 4 to proceed before Phase 2 formal acceptance; that exception is recorded here rather than treated as a normal skip.
- **Phase 4** — authentication, accounts, profiles and privacy. **Implemented on the backend and in both native apps; iOS simulator build/launch verified in CI; no device-run pass.** Real registration, verification, login/logout, refresh rotation/reuse detection, password recovery, profile/privacy editing, account export, deactivation, permanent deletion, external Google Play deletion and notification preferences are implemented and covered by the integration suite. Both apps now have login, registration, verification, recovery, onboarding with optional activities, a searched preferred facility and training preferences, profile/avatar/privacy and account-settings screens over the same API. Android builds and its six session tests pass; iOS builds and launches in hosted CI. Profile visibility is enforced; privacy settings whose consumers belong to later phases remain stored-only, and native Apple/Google SDK sign-in still needs client IDs.
- **Phase 5** — venues, location and discovery. **Implemented; backend verified, Android compiled, iOS simulator build/launch verified, no device-run pass.** 14 venue types, PostGIS radius/filter search, claims/verification/merge, MapKit/MapLibre maps, favourites, reports, announcements and consented check-ins. The native map provider is behind an adapter; licensed places/map credentials remain owner items.
- **Phase 6** — social graph, people discovery and matching. **Implemented; backend verified, Android compiled, iOS simulator build/launch verified, no device-run pass.** Follow/connect/block/mute, preferences, DST-aware availability with overrides, optional routine learning, explainable server-side matching, partner/group matching and discoverability controls. Shared context, avatar upload and preferred-facility selection are implemented in the native code; iOS XCTest and a two-platform device run remain the verification gaps.
- **Phase 7** — clubs, crews and community management. **Implemented; backend verified, Android compiled, iOS simulator build/launch verified, no device-run pass.** Club lifecycle and all four privacy modes, seven roles with per-club configurable permissions, role-restricted channels, posts/comments/reactions, milestones, newcomer buddies, crews with invitations/chat/availability and channel membership revocation on removal. 8 focused Phase 7/8 integration tests and the full 48-test suite pass.
- **Phase 8** — activities, open invites, events and attendance. **Implemented; backend verified, Android compiled, iOS simulator build/launch verified, no device-run pass.** Event discovery, one-off and DAILY/WEEKLY recurring creation, instance/series edit and cancellation, RSVP vs join requests, capacity and waitlists, separate confirmed/checked-in/no-show attendance, recap, albums, feedback, change history, invitations, reporting and participant visibility. The same 8 focused tests and full suite pass.
- No deployment exists. Nothing is production-ready.
- Next action: run the iOS XCTest targets on macOS/Xcode, open one real GitHub Codespace session, and run Android instrumentation on a device. The source is pushed, GitHub Actions passes, and the free simulator release is available. Add native Apple/Google sign-in once client IDs exist. The Phase 1–6 implementation is present apart from the venue-edit UI (KI-30), but it is not finished: Phase 2 remains unaccepted until its iOS-test/Codespace/device/tunnel gates run.

This section is a pointer, not the record. `docs/PHASE_PROGRESS.md` is authoritative.
