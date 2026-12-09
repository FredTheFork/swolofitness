# SWOLO — Risk Register

| | |
|---|---|
| Status | Phase 1.5 baseline (44 risks); reviewed at every phase gate |
| Last reviewed | 2026-12-06 |
| Authority | Risks, likelihood, impact, mitigation, owner, early warning |
| Scoring | Likelihood × Impact, each 1–5. **Critical** ≥ 20, **High** 12–19, **Medium** 6–11, **Low** ≤ 5 |

---

## 1. Top risks

| Rank | ID | Risk | Score |
|---|---|---|---|
| 1 | RISK-01 | Real-world harm from location and routine disclosure | 20 |
| 2 | RISK-02 | Store rejection for UGC moderation or deletion flow | 20 |
| 3 | RISK-03 | Fake/incomplete functionality shipped as working | 20 |
| 4 | RISK-04 | Integrated complexity handled by "later" — never | 15 |
| 5 | RISK-05 | Moderation capacity insufficient for launch | 16 |
| 6 | RISK-06 | Dual-camera capability gap crashes or blocks a device class | 15 |
| 7 | RISK-39 | Local adapters pass while production providers behave differently | 16 |

---

## 2. Register

| ID | Category | Risk | L | I | Score | Mitigation | Early warning | Owner |
|---|---|---|---|---|---|---|---|---|
| RISK-01 | Privacy / safety | Triangulation of a member's home or routine from check-ins, distances or availability | 4 | 5 | 20 | Location minimisation (ADR-027), distance bands with floor, expiring check-ins, private-by-default routine, no live coordinates, block enforcement everywhere | Any feature that returns a distance, a timestamp and a venue together | Lead engineer |
| RISK-02 | App Store / Play | Rejection over user-generated content, moderation, or account deletion | 4 | 5 | 20 | 1.2 controls built at Phase 10 and 15; deletion in Phase 4 plus external page; review checklist in `STORE_COMPLIANCE.md` §7 | First submission; a moderation surface shipping without a report path | Owner + lead |
| RISK-03 | Process | A screen that looks functional but performs no real operation — the specific failure the owner warned against | 4 | 5 | 20 | AGENTS R1; demo requires a database row and a network log; no mock data outside tests; permission tests | A demo that cannot show the persisted record | Lead engineer |
| RISK-04 | Scope / integration | Phases completed in isolation, integration deferred, nothing works together | 3 | 5 | 15 | Vertical slices, walking skeleton at Phase 4, cross-platform scenario suite from Phase 6 | A phase "done" without the other platform | Lead engineer |
| RISK-05 | Operations | No human moderation capacity at launch; reports ignored | 4 | 4 | 16 | Staffing plan and SLA before public content; automated screening reduces volume; escalation process | Reports older than 24 h in the queue | Owner |
| RISK-06 | Platform | Dual-camera capture implemented as if universal; crashes or a dead end on unsupported devices | 3 | 5 | 15 | Capability probing, sequential fallback as a first-class path, device matrix includes a non-supporting device | A test plan with only modern flagship devices | iOS/Android leads |
| RISK-07 | Database | Capacity races cause overbooking; double bookings | 4 | 4 | 16 | Row-lock and count inside the transaction; GiST exclusion constraint for bookings; concurrency tests at every gate | A join implemented as count-then-insert | Backend lead |
| RISK-08 | Database | Geospatial queries degrade as venues and events grow | 4 | 3 | 12 | GiST indexes, query plans at seeded scale, bounding boxes for map viewports, pagination | Sequential scan on `venue.location` in any plan | Backend lead |
| RISK-09 | Realtime | Missed or out-of-order messages after reconnection | 4 | 4 | 16 | Per-conversation `seq`, resume cursor, outbox publish after commit, duplicate suppression | Any client that sorts by timestamp | Realtime lead |
| RISK-10 | Media | Cost blowout from video hosting and transcoding | 4 | 3 | 12 | Duration and size limits, AV1/HEVC where supported, CDN cache policy, lifecycle rules, budget alarms | Storage growth outpacing user growth | Backend lead |
| RISK-11 | Media | Malicious upload or private media exposure | 3 | 5 | 15 | Magic-byte validation, re-encode, transcode, signed delivery after authorisation, separate origin | A media URL that works without a session | Security lead |
| RISK-12 | Payments | Store rejection for incorrect billing rail | 3 | 5 | 15 | Server-side classification matrix, re-verification before submission, mixed-product rule | Any product kind/region without a `purchase_classification` row | Owner + lead |
| RISK-13 | Payments | Duplicate charge or entitlement granted on a forged receipt | 3 | 5 | 15 | Idempotency constraints, receipt verification, webhook signature verification, ledger reconciliation | A payment path that trusts the client | Backend lead |
| RISK-14 | Third party | Places provider cost, licensing or outage | 3 | 3 | 9 | Provider abstraction, caching within licence terms, manual search fallback | Geocoding latency or quota alerts | Backend lead |
| RISK-15 | Third party | Moderation provider accuracy or unavailability | 4 | 3 | 12 | Human review queue, fail-closed for public (ADR-026), appeals | Screening rejection rate anomalies | Trust & safety |
| RISK-16 | Platform divergence | iOS and Android interpret the contract differently | 4 | 3 | 12 | Generated models from one spec, shared scenario suite, contract breaking-change gate | A field nullable on one platform and required on the other | Both client leads |
| RISK-17 | International | Time-zone or DST defects make scheduled events wrong | 4 | 3 | 12 | UTC storage plus IANA zone, multi-zone DST tests, recurring materialised server-side | Bug reports clustering twice a year | Backend lead |
| RISK-18 | International | Hardcoded UK assumptions block expansion | 3 | 3 | 9 | Country/currency/locale columns from Phase 3; no locale logic in business rules | Any `"GBP"` or `"+44"` literal outside a test | Backend lead |
| RISK-19 | Legal | Insufficient legal review of policies, retention and payouts | 4 | 4 | 16 | Draft policy text in Phase 15; engage counsel (DEP-14) at 18B before submission; retention matrix reviewed; store declarations derived from the data inventory | Policy text written by engineers alone | Owner |
| RISK-20 | Security | Object-level authorisation gap (IDOR) exposes private data | 3 | 5 | 15 | One visibility resolver, permission matrix per resource, pen test before launch | An endpoint that loads by ID then checks ownership | Security lead |
| RISK-21 | Security | Account takeover via credential stuffing | 3 | 4 | 12 | Argon2id, breach-list checks, progressive lockout, refresh rotation and reuse detection, device session list | Auth failure spikes | Security lead |
| RISK-22 | Cost | Cloud spend grows faster than usage | 3 | 3 | 9 | Local quotas/caps from Phase 2; AWS Budgets and alarms at 18C; per-queue concurrency caps; media limits; right-sized tasks | Weekly cost per active user rising | Owner |
| RISK-23 | Delivery | Documentation goes stale and future sessions work from wrong assumptions | 4 | 4 | 16 | Docs updated in the same change (AGENTS R8), authoritative status in `PHASE_PROGRESS.md`, review checklist | A document referencing a file that no longer exists | Lead engineer |
| RISK-24 | Delivery | Context loss between sessions causes repeated or contradictory work | 4 | 4 | 16 | AGENTS session-start protocol, append-only `DEV_LOG.md`, permanent requirement and ADR identifiers, `KNOWN_ISSUES.md` | A session starting work already done | Lead engineer |
| RISK-25 | Delivery | Scope grows beyond the specification | 3 | 3 | 9 | AGENTS §2 forbidden list, `OPEN_QUESTIONS.md` for anything new, owner approval per phase | A feature no requirement ID maps to | Owner |
| RISK-26 | Quality | Tests written to pass rather than to prove | 3 | 4 | 12 | Tests must fail if behaviour regresses; permission matrix; failure injection; no suppression to go green | Coverage high, defects found by users | Lead engineer |
| RISK-27 | Quality | Only simulated devices tested; real hardware surprises at launch | 4 | 4 | 16 | Physical device requirement at every phase gate; device matrix includes older and unsupported-hardware devices | A phase accepted entirely on emulators | Both client leads |
| RISK-28 | Operations | No restore capability when the database is actually lost | 3 | 5 | 15 | Automated snapshots, cross-region copy, **rehearsed restore drill** at 18C (local dump/restore checked in Phase 3) | A backup that has never been restored | Backend lead |
| RISK-29 | Operations | Payment webhooks silently stop processing | 3 | 4 | 12 | Delivery logs, lag alerts, dead-letter queue, reconciliation job | Reconciliation drift | Backend lead |
| RISK-30 | Community | Harassment through side channels (club membership, event attendance) despite blocking | 3 | 4 | 12 | Block enforcement across communities; organiser tools; reporting from every surface | Reports mentioning a blocked user still interacting | Trust & safety |
| RISK-31 | Accessibility | Core flows unusable with a screen reader | 3 | 3 | 9 | Accessibility checks at every phase gate from Phase 4; audit in Phase 16 | VoiceOver/TalkBack unlabeled controls | Both client leads |
| RISK-32 | Talent | Two native codebases require skills the team may not have simultaneously | 3 | 3 | 9 | Documented platform-specific patterns, generated contract models, phase gates that require real device verification | One platform perpetually behind | Owner |
| RISK-33 | Location permissions | A feature dead-ends when location is denied or revoked mid-session, or review flags a permission request as unnecessary | 3 | 3 | 9 | Manual fallback for every location feature (`VEN-05`), just-in-time prompts with a plain-language pre-prompt, permission state re-checked on resume (`PLT-06`), no background location to declare | A flow with no path forward after denial; a permission requested before the feature that needs it | Both client leads |
| RISK-34 | Cost | Video storage and CDN egress outgrow the business model once Moments are widely used | 3 | 3 | 9 | Duration and size caps (`API_SPECIFICATION.md` §9), poster-first loading, adaptive variants, lifecycle rules, per-user quota (`MED-11`), local caps from Phase 2, AWS budget alarms at 18C | Monthly media cost per active member rising faster than retention | Backend lead |
| RISK-35 | Operations / safety | A **single moderator** is the only reviewer, including of appeals against their own decisions; conflicts of interest and burnout | 3 | 4 | 12 | Every action audited with a written reason; reversible where the domain allows; second-reviewer capability is a role, not a schema change; staffing revisited before public launch (Q-04, ADR-051) | An appeal handled by the same person who made the decision; queue age rising | Owner |
| RISK-36 | Payments | Phase 13 is built against the fake provider; Stripe test mode starts only at 18B and live activation then waits on a company entity, KYC and account approval — or fake/test assumptions diverge from live behaviour | 3 | 4 | 12 | Provider adapter and contract tests from Phase 13; Stripe test mode at 18B; a documented go-live checklist; reconciliation against test and live webhooks; no live key in code | Any payment path the fake provider cannot exercise; onboarding not started by 18B | Owner + backend lead |
| RISK-37 | Platform | Store requirements move under the project: Play target API 36 since 2026-08-31, Apple Xcode 26+/iOS 26 SDK since 2026-04-28, 16 KB support required for new Android 15+ apps since 2025-11-01 (all Android 14+ apps from 2027-02-01) | 3 | 3 | 9 | Pin the toolchain and target in Phase 2; CI reports the compiled SDK/API levels; verify 16 KB support of every native dependency at first submission; re-verify store rules at every submission and at 18A/18B | A dependency without 16 KB support; an out-of-date CI runner image | Both client leads |
| RISK-38 | Cost / tooling | A free tool (container runtime, tunnel, CI, tile source) changes its terms or disappears | 3 | 3 | 9 | Prefer open-source/local tools; document alternatives (Colima/Podman, LAN-only, local scripts); no production dependency on a free tier | A licence prompt, quota exhaustion or terms change | Lead engineer |
| RISK-39 | Parity | Local adapters pass all tests while S3/SQS/Stripe/APNs/licensed providers behave differently | 4 | 4 | 16 | One adapter contract suite for every port (ADR-066); production adapters tested in sandbox at 18B; 18C parity suite is a hard gate | A production-only failure that local tests could not reproduce | Backend lead |
| RISK-40 | Data loss | The development computer is lost, stolen or its disk fails; local media/database are not backed up | 3 | 4 | 12 | `dev-reset` is explicit; local dumps/media backups documented; production data never lives only on the laptop; 18C backup/restore is separate | No recent local backup; a single copy of a demo dataset | Lead engineer |
| RISK-41 | Security | A tunnel exposes PostgreSQL, Redis, Mailpit, admin or debug endpoints | 2 | 5 | 10 | Tunnel script allow-lists ports 3000/3001; exposure matrix; loopback-bound data plane; pre-flight probe; stop after session (ADR-065) | Any non-API/realtime port reachable from the tunnel | Security lead |
| RISK-42 | Delivery | No Mac or physical iOS device is available; iOS verification is deferred repeatedly | 4 | 3 | 12 | Simulator coverage; free Personal Team path documented; 18A explicitly records the gap; do not claim device verification | A phase accepted with simulator-only iOS and no recorded gap | iOS lead |
| RISK-43 | Launch | 18B/18C activation compresses store review, KYC, legal and production hardening into the end | 4 | 4 | 16 | Prepare checklists/docs earlier; activate accounts as soon as approved; 18A proves completeness; staged 18B then 18C | KYC/store review not started when the build is ready | Owner + lead |
| RISK-44 | Maps | MapLibre local fixtures give poor coverage; a licensed production tile/place provider is unavailable or unaffordable | 3 | 3 | 9 | Seeded-city fixtures; PostGIS search independent of tiles; terms/pricing review at 18C; renderer abstraction preserved | Map testing blocked on a provider decision; inaccurate venue search | Both client leads |

---

## 3. Assumptions underpinning this register

- **No infrastructure or store account is funded before 18B/18C**; local adapters and free tooling cover development (A-36).
- A development computer and, for iOS, a Mac are available (A-37, A-39).
- Legal review is engaged before 18B (DEP-14).
- Moderation staffing exists before 18B/public content (DEP-16).
- At least one physical device per platform is available for the relevant phase gates; gaps are recorded, not hidden (RISK-42).

If any assumption fails, the dependent risks escalate — particularly RISK-02, RISK-05 and RISK-19.

---

## 4. Review process

- Reviewed at every phase gate; scores updated with evidence rather than opinion.
- A risk with no mitigation owner is not registered, it is ignored — every row above has one.
- A materialised risk becomes a `KI-` entry in [`KNOWN_ISSUES.md`](KNOWN_ISSUES.md) and, where structural, an ADR.
