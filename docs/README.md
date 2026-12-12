# SWOLO documentation index

**Status**: living document · **Last reviewed**: 2026-12-09 · **Authority**: the canonical index of every document in this repository, including the zero-cost amendment and Phase 2 scaffold

This directory is the project's memory. It is written so that a session starting months from now — or an agent with no prior context — can reconstruct *what we are building, why, what exists, and what to do next* without asking.

Start here, then follow the path that matches your role.

- **The process** (how to work, what is forbidden, how phases are executed): [`../AGENTS.md`](../AGENTS.md)

## 1. The set

| Document | Authority over | Update when | Primary phases |
|---|---|---|---|
| [`../AGENTS.md`](../AGENTS.md) | The working process: rules, session protocol, phase protocol, documentation matrix, anti-patterns | Any process change | All |
| [`../README.md`](../README.md) | Project identity, exclusions, components, curated reading order | The product's identity, components or status changes | All |
| [`README.md`](README.md) | This index — which document is authoritative for what | A document is added, renamed or retired | All |
| [`PRODUCT_SPECIFICATION.md`](PRODUCT_SPECIFICATION.md) | What exists, requirement IDs, launch priority, explicit exclusions | Any requirement, scope or priority change | All |
| [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md) | The system view: components, processes, data flows, realtime, media, search, scaling, extension points | Any structural or integration change | 1–3, 9, 10, 14 |
| [`architecture/IOS_ARCHITECTURE.md`](architecture/IOS_ARCHITECTURE.md) | iOS modules, navigation, networking, persistence, Keychain, permissions, camera, location, push, errors, lifecycle, testing | Any iOS structural change | 2, 4–14, 16 |
| [`architecture/ANDROID_ARCHITECTURE.md`](architecture/ANDROID_ARCHITECTURE.md) | Android modules, Gradle, navigation, networking, Room/DataStore, Keystore, camera, location, FCM, lifecycle, testing | Any Android structural change | 2, 4–14, 16 |
| [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md) | The 27 NestJS modules, responsibilities, boundaries, owned tables, dependency graph, request lifecycle, jobs, authz, extraction path | Any backend module or boundary change | 2, 3, 9, 14 |
| [`architecture/INFRASTRUCTURE.md`](architecture/INFRASTRUCTURE.md) | Future AWS production topology plus the local-first environment model; network, ECS/RDS/Redis/S3/CloudFront/SQS, Terraform, observability, backup, DR, cost | Any environment or infrastructure change | 2, 3, 18A–C, 19 |
| [`../contracts/`](../contracts/) | The machine-readable HTTP and WebSocket contracts, generation rules and validation commands | Any contract change | 2–14 |
| [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) | Entities, keys, relationships, constraints, indexes, tenancy, retention | Any schema or migration change | 3–13, 15 |
| [`API_SPECIFICATION.md`](API_SPECIFICATION.md) | Endpoints, envelopes, auth, pagination, errors, rate limits, WS events, webhooks | Any contract change | 3–14 |
| [`SECURITY.md`](SECURITY.md) | Threat model, controls, authz model, uploads, secrets, dependency policy | Any security-relevant change | 3–18 |
| [`PRIVACY.md`](PRIVACY.md) | Data inventory, lawful basis, location policy, visibility, retention, deletion, export | Any data-collection or visibility change | 4, 5, 11, 15 |
| [`STORE_COMPLIANCE.md`](STORE_COMPLIANCE.md) | Apple/Google obligations mapped to features, permissions, metadata, billing | Any store-facing feature, permission or product change | 4, 5, 10–13, 15, 18A/18B |
| [`TESTING.md`](TESTING.md) | What "verified" means, test layers, gates, evidence, load targets | Any strategy, tooling or gate change | 2–19 |
| [`DEPLOYMENT.md`](DEPLOYMENT.md) | Environment classes, local/closed-test/production, free CI/CD, migrations, releases, rollback, DR, monitoring | Any environment, pipeline or release change | 2, 3, 14, 18A–C, 19 |
| [`APPETIZE_TESTING.md`](APPETIZE_TESTING.md) | The Appetize test path: the two upload files, workflow inputs, tunnel-backed builds, account verification, limits | The Appetize workflow, file names or steps change | 2, 18A |
| [`CODESPACE_BACKEND.md`](CODESPACE_BACKEND.md) | The GitHub Codespaces backend path: dev container, one start command, ports, public origins, Appetize, security, limits | The dev container, Codespaces helper or port rules change | 2, 18A |
| [`ANDROID_EMULATOR_WINDOWS.md`](ANDROID_EMULATOR_WINDOWS.md) | The Android test path on a Windows PC: the free Google emulator, the helper script, deep links into the app, troubleshooting | The emulator script, the test path or its prerequisites change | 2, 18A |
| [`ANDROID_STUDIO.md`](ANDROID_STUDIO.md) | The Android Studio run path: opening the Gradle project, the Java 17 setting, the temporary in-app test mode, using the real backend, removing test mode, limits | The Studio run path, the test-mode flag or the demo sandbox changes | 2, 18A |
| [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) | Design tokens, type scale, components, states, navigation rules and accessibility; the screen gallery and its twelve screenshots live in [`preview/`](preview/) | A token, component, navigation rule or screen set changes | 2, 18A |
| [`COST_ZERO_DEVELOPMENT_PLAN.md`](COST_ZERO_DEVELOPMENT_PLAN.md) | Zero-upfront-cost strategy, three environment classes, spend rules, free/deferred register | Any cost, environment-class or activation-timing change | All |
| [`LOCAL_DEV_INFRASTRUCTURE.md`](LOCAL_DEV_INFRASTRUCTURE.md) | Local services, ports, data, commands, device networking, tunnel runbook, local security | Any local stack or developer-workflow change | 2–17 |
| [`PROVIDER_ADAPTERS.md`](PROVIDER_ADAPTERS.md) | Provider ports, local/production adapters, configuration matrix, contract tests, startup guards | Any external service or adapter change | 2–14, 18C |
| [`RELEASE_GATES.md`](RELEASE_GATES.md) | 18A free validation, 18B paid distribution, 18C production activation, status vocabulary | Any release, store or spend gate change | 17–19 |
| [`DECISIONS.md`](DECISIONS.md) | Architecture decision records — the "why" behind every significant choice | Any significant or reversed decision | All |
| [`ROADMAP.md`](ROADMAP.md) | Phase objectives, gates, milestones, sequencing strategy | Any scope or order change | All |
| [`MASTER_BRIEF_TRACEABILITY.md`](MASTER_BRIEF_TRACEABILITY.md) | Audit map from the owner's master brief Parts 2–4 to the owning documents; coverage vocabulary and gap register | A brief clause, owning document or gap changes | All |
| [`FEATURE_DEPENDENCY_MAP.md`](FEATURE_DEPENDENCY_MAP.md) | Dependency edges, build order, resolved circular dependencies | New feature or dependency discovered | 0, 1, then per phase |
| [`RISK_REGISTER.md`](RISK_REGISTER.md) | Risks with likelihood, impact, mitigation, owner, trigger | Any risk review, or a risk materialises | 0, then per phase |
| [`ASSUMPTIONS.md`](ASSUMPTIONS.md) | Assumptions made where the specification was silent | A new assumption, or one is confirmed/refuted | All |
| [`OPEN_QUESTIONS.md`](OPEN_QUESTIONS.md) | Decisions only the product owner can make | Question raised or answered | All |
| [`KNOWN_ISSUES.md`](KNOWN_ISSUES.md) | Current defects, gaps, blockers, accepted limitations | Discovery or resolution | All |
| [`PRELAUNCH_AUDIT.md`](PRELAUNCH_AUDIT.md) | The 2026-12-10 pre-launch audit: blockers, missing plan features, verification gaps, fix order | A finding is fixed, added or disproved | 18A–18C |
| [`PHASE_PROGRESS.md`](PHASE_PROGRESS.md) | **Authoritative** phase status and acceptance evidence | Every working session | All |
| [`DEV_LOG.md`](DEV_LOG.md) | Append-only narrative journal of the build | Every working session | All |
| [`CONVENTIONS.md`](CONVENTIONS.md) | Code style, naming, structure, commits, reviews | Any convention change | 2 onward |
| [`GLOSSARY.md`](GLOSSARY.md) | Domain vocabulary — one name per concept | Any new or renamed concept | All |
| [`EXTERNAL_SERVICES.md`](EXTERNAL_SERVICES.md) | Accounts, credentials, configuration outstanding per provider | Any provider added, configured or blocked | 2 onward |
| [`phases/`](phases/) | The approved brief and execution record per phase, including Phase 1.5 and the Phase 2 implementation record | Each phase starts and closes | All |

## 2. Reading paths

### A new session picking up the next phase

1. [`../AGENTS.md`](../AGENTS.md) — the rules (§5 is a checklist; follow it).
2. [`PHASE_PROGRESS.md`](PHASE_PROGRESS.md) — what is genuinely finished.
3. [`DEV_LOG.md`](DEV_LOG.md) — last three entries only.
4. `phases/PHASE_NN_*.md` for the phase in hand, and [`ROADMAP.md`](ROADMAP.md) for its gate.
5. [`FEATURE_DEPENDENCY_MAP.md`](FEATURE_DEPENDENCY_MAP.md) — confirm prerequisites exist.
6. The documents the phase touches (`AGENTS.md` §7 matrix).
7. [`KNOWN_ISSUES.md`](KNOWN_ISSUES.md) and [`OPEN_QUESTIONS.md`](OPEN_QUESTIONS.md).

### Someone checking the zero-cost strategy

`COST_ZERO_DEVELOPMENT_PLAN.md` → `LOCAL_DEV_INFRASTRUCTURE.md` → `PROVIDER_ADAPTERS.md` → `RELEASE_GATES.md` → `EXTERNAL_SERVICES.md`. The Phase 1.5 record is [`phases/PHASE_01_5_COST_AMENDMENT.md`](phases/PHASE_01_5_COST_AMENDMENT.md); the Phase 2 implementation and its remaining unverified items are in [`phases/PHASE_02_REPOSITORY_AND_LOCAL_ENV.md`](phases/PHASE_02_REPOSITORY_AND_LOCAL_ENV.md). Phase 3 is recorded in [`phases/PHASE_03_BACKEND_FOUNDATION.md`](phases/PHASE_03_BACKEND_FOUNDATION.md) and Phase 4 in [`phases/PHASE_04_AUTH_ACCOUNTS_PROFILES_PRIVACY.md`](phases/PHASE_04_AUTH_ACCOUNTS_PROFILES_PRIVACY.md).

### A reviewer or auditor

`AGENTS.md` §11 (auto-fail patterns) → `TESTING.md` §7 (gates) → `PHASE_PROGRESS.md` (claimed evidence) → `SECURITY.md` §9 and `STORE_COMPLIANCE.md` (release blockers) → `KNOWN_ISSUES.md`.

### The product owner

`ROADMAP.md` (where we are going) → `PHASE_PROGRESS.md` (where we are) → `OPEN_QUESTIONS.md` (what needs you) → `RISK_REGISTER.md` (what could hurt us) → `EXTERNAL_SERVICES.md` (what to set up).

### Someone joining to work on one platform only

The platform's own specification in [`architecture/`](architecture/) (iOS or Android), the system view in `SYSTEM_ARCHITECTURE.md`, the contract in `API_SPECIFICATION.md` and `contracts/`, the relevant domain section of `PRODUCT_SPECIFICATION.md`, and `CONVENTIONS.md` — then the platform's own `README` in `apps/ios/` or `apps/android/`.

## 3. Document hygiene

- **Dates and status.** Every document that can go stale carries a status line and a "last reviewed" date. A document that describes unbuilt work says so plainly.
- **No duplicated facts.** Restating another document is how three projects drift apart; link instead.
- **Requirement IDs are permanent.** `MSG-04` means the same thing forever. Supersede, never recycle. Retired requirements are marked `WITHDRAWN`, not deleted.
- **ADR numbers are permanent.** Same rule.
- **Diagrams are text.** Mermaid or ASCII, so they review in a diff and never rot into a screenshot.
- **Placeholders are marked.** `TBD` with an owner and a question id beats a confident guess.
- **This file is the map.** If a document is added, renamed or retired, update the table in §1 in the same change.

## 4. What is deliberately not here

- Legal documents served to users (privacy policy, terms, community guidelines) are product content, drafted in Phase 15 and reviewed by counsel at 18B, published via the supporting web pages before submission. `PRIVACY.md` and `STORE_COMPLIANCE.md` define what they must cover; they are not the policies themselves.
- Store listing copy, screenshots and marketing material — Phase 18B, after 18A functional validation and the design phase approved on 2026-12-10 (ADR-069).
- Per-provider integration guides — those live next to the code they configure, and are indexed by `EXTERNAL_SERVICES.md`.
