# Phase 0 — Project Audit, Requirements and Foundation

| | |
|---|---|
| Status | **Accepted by the owner on 2026-12-06** (audited before submission; findings repaired) |
| Opened | 2026-12-06 |
| Closed | 2026-12-06 |
| Produced | The documentation set (26 files) |

---

## 1. Brief as received

**Objective**: establish exactly what exists, what is required, and how the project should be structured before substantial development begins.

**Instruction**: before implementing any features, perform a complete technical and product audit — inspect the entire development environment including repositories, existing code, project files, dependencies, build systems, available credentials and infrastructure configuration, and establish:

1. Whether there are existing iOS or Android projects.
2. Whether there is an existing backend.
3. Whether any database already exists.
4. Whether existing authentication systems are present.
5. Whether there are existing third-party integrations.
6. Whether existing code conflicts with the required architecture.
7. What can safely be reused.
8. What needs to be created from scratch.

Do not assume the project is already correctly structured.

Then:

- Produce a complete product requirements specification covering every capability in the master plan.
- Produce a feature dependency map, including identifying and resolving circular dependencies before implementation.
- Produce a complete implementation roadmap.
- Produce an initial technical risk register covering security, privacy, location permissions, real-time communication, database scalability, media storage, payments, third-party services, mobile platform differences, App Store requirements, Google Play requirements, and international expansion.
- Set the initial product assumption to an 18+ public launch, and document that supporting younger users would require a separately approved safeguarding and access-control specification.
- Do not implement advanced features at this stage.

**Acceptance requirements**: complete repository audit; complete requirements specification; dependency map; risk register; implementation roadmap; documented assumptions; no unresolved architectural contradictions.

**Owner's instruction for this turn specifically**: do not build anything. Organise, create the reference files and READMEs that later work will return to, record the development journey so it is not forgotten, demonstrate understanding of the final project, and report readiness for Phase 1.

---

## 2. Scope decisions

| Decision | Rationale |
|---|---|
| Documentation only; **zero code** | Explicitly requested, and the brief's acceptance criteria are all documentation artefacts |
| Requirements decomposed into permanent IDs rather than restating the plan | The plan is prose across 19 phases; implementation and tests need stable references. Traceability is the difference between "we built it" and "we can prove which requirement this satisfies" |
| Priorities assigned (P0/P1/P2) | The plan defines a complete product but not a launch boundary. Assigning priority surfaces the decision instead of hiding it, and it is flagged for owner approval (Q-01) rather than assumed |
| Architectural decisions recorded as ADRs with statuses | The plan states several decisions firmly (native, one backend, PostgreSQL, media) and recommends others (Cognito, AWS services). Marking the latter `Proposed` avoids presenting a recommendation as a settled fact |
| Store compliance verified against current policy text | Two obligations materially shape architecture (pre-publication filtering; dual deletion paths). Guessing them would have produced a design that fails review |
| No empty app/backend folders created | Placeholders imply progress. Phase 2 owns repository scaffolding, and the README states plainly that those paths do not exist yet |
| Existing design tensions named rather than smoothed over | `ROADMAP.md` §8 lists the phase-ordering conflicts (events before messaging, routine data before check-ins) with their resolutions, because a hidden conflict becomes a mid-phase surprise |

---

## 3. Execution record

**1. Audit** — see `../PHASE_PROGRESS.md` §2.2. Result: an empty repository. No iOS project, no Android project, no backend, no database, no auth, no integrations, no CI. Two placeholder commits. Nothing to reuse except the repository and the owner's specification; nothing conflicts because nothing exists.

**2. Documentation set** — 26 files: the 24 top-level documents below, plus the phase index and this record.

| File | Purpose |
|---|---|
| `AGENTS.md` | Process authority: rules, session protocol, phase protocol, documentation matrix, anti-patterns |
| `README.md` | Front door: what SWOLO is and is not, components, doc map, status |
| `docs/README.md` | Index, authorities, role-based reading paths, hygiene rules |
| `docs/PRODUCT_SPECIFICATION.md` | 253 requirements across 20 domains, 8 exclusions, activity taxonomy coverage, NFRs, cross-cutting rules |
| `docs/SYSTEM_ARCHITECTURE.md` | Three processes, 20 bounded contexts (27 modules after Phase 1), iOS and Android architectures, realtime, media, search, observability, scaling ramps |
| `docs/DATABASE_SCHEMA.md` | Conventions, 14 domain groups, integrity rules, indexes, retention, migrations |
| `docs/API_SPECIFICATION.md` | Envelopes, auth, authorisation order, errors, pagination, idempotency, limits, endpoint catalogue, WebSocket protocol, uploads, versioning |
| `docs/SECURITY.md` | Assets, threat model (14 threats), authn/authz, mobile hardening, gates, incident response |
| `docs/PRIVACY.md` | Data inventory, location policy, visibility defaults, deletion matrix, subject rights, processor list, design checklist |
| `docs/STORE_COMPLIANCE.md` | Apple and Google obligations mapped to features, permission register, billing rail matrix, submission checklist |
| `docs/TESTING.md` | Layers, permission matrix suite, time/DST testing, gates, device matrix, performance method, evidence pack |
| `docs/DEPLOYMENT.md` | Environments, infrastructure, CI/CD, migrations, rollback, backup/DR, releases, alerting |
| `docs/DECISIONS.md` | 30 ADRs with alternatives, consequences and revisit triggers |
| `docs/FEATURE_DEPENDENCY_MAP.md` | Graph, hard prerequisites, 10 resolved cycles, build order |
| `docs/RISK_REGISTER.md` | 34 risks with scoring, mitigation, owner and early warning |
| `docs/ROADMAP.md` | Phase plan with gates and sizing, milestones, sequencing strategy, scope sequencing, tensions |
| `docs/ASSUMPTIONS.md` | 28 assumptions with impact-if-wrong |
| `docs/OPEN_QUESTIONS.md` | 18 owner decisions with defaults so work never stalls |
| `docs/KNOWN_ISSUES.md` | 9 open items, 8 accepted limitations |
| `docs/CONVENTIONS.md` | Code, naming, branches, commits, reviews, definition of done |
| `docs/GLOSSARY.md` | One name per concept; terms deliberately avoided |
| `docs/EXTERNAL_SERVICES.md` | 18 dependencies, env var names, owner action order |
| `docs/PHASE_PROGRESS.md` | Authoritative state |
| `docs/DEV_LOG.md` | Development journal |

**3. Requirement coverage** — every capability named in the master plan maps to a domain: identity, profiles, taxonomy, venues, matching, communities, events, messaging, media, content, check-ins and Moments, trainers, payments, notifications and search, safety, administration, platform completeness, operations, and compliance.

---

## 4. Acceptance

The canonical acceptance record — criterion by criterion, with evidence — is [`../PHASE_PROGRESS.md`](../PHASE_PROGRESS.md) §2.4. It is **not** duplicated here: two records of the same decision drift apart, and the duplicate is always the one nobody checks.

Result at submission: every acceptance criterion in the brief is met, and no advanced feature was implemented. The repository contains documentation only.

| Owner decision | Date | Scope accepted |
|---|---|---|
| **Accepted** | 2026-12-06 | Phase 0 audit, requirements and documentation baseline |

**Post-acceptance notes**:

- Phase 1 (2026-12-06) added the architecture, ERD, contracts and ADRs; Phase 0's counts in §3 are the historical snapshot, not current inventory.
- Phase 1.5 (2026-12-06) added the zero-upfront-cost amendment. The Phase 0 assumptions that implied immediate AWS/paid account provisioning (A-04, A-15, A-34 and the DEP-01…DEP-04 timing) are amended: those activations are deferred to 18B/18C and are not Phase 2 blockers. See [`PHASE_01_5_COST_AMENDMENT.md`](PHASE_01_5_COST_AMENDMENT.md).
- The requirement set is unchanged at 253 IDs; current documents carry 67 ADRs.
