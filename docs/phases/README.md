# Phase records

**Status**: living document · **Last reviewed**: 2026-12-07 · **Authority**: the brief and execution record of each phase

Every approved phase keeps its brief and its execution record here, so that months later it is still clear **what was asked**, **what was delivered**, and **what was accepted**.

## Convention

- One file per phase: `PHASE_NN_SHORT_SLUG.md` (zero-padded number).
- Each file has four sections, in this order:
  1. **Brief as received** — the owner's phase instruction, preserved faithfully (structure kept, wording condensed only where it repeats the master specification, which lives in `../PRODUCT_SPECIFICATION.md`).
  2. **Scope decisions** — how the brief was interpreted, what was included and excluded, and why.
  3. **Execution record** — increments delivered, mapped to requirement IDs.
  4. **Acceptance** — the brief's own criteria with evidence, plus the owner's decision and date.
- A phase file is never edited after acceptance except to append the acceptance decision and any post-acceptance notes. Corrections are appended, not rewritten.
- If a phase is re-scoped mid-flight, the change is recorded in section 2 with the date and the owner's approval.

## Index

| Phase | File | Status |
|---|---|---|
| 0 | [`PHASE_00_AUDIT_AND_FOUNDATION.md`](PHASE_00_AUDIT_AND_FOUNDATION.md) | Accepted (2026-12-06) |
| 1 | [`PHASE_01_ARCHITECTURE.md`](PHASE_01_ARCHITECTURE.md) | Accepted (2026-12-06); Phase 1.5 amendment appended |
| 1.5 | [`PHASE_01_5_COST_AMENDMENT.md`](PHASE_01_5_COST_AMENDMENT.md) | Accepted (2026-12-06) |
| 2 | [`PHASE_02_REPOSITORY_AND_LOCAL_ENV.md`](PHASE_02_REPOSITORY_AND_LOCAL_ENV.md) | Implemented — iOS/Compose/CI verification incomplete; backend, database and Android verified |
| 3 | [`PHASE_03_BACKEND_FOUNDATION.md`](PHASE_03_BACKEND_FOUNDATION.md) | Implemented — backend verified from empty DB; native/iOS verification incomplete |
| 4 | [`PHASE_04_AUTH_ACCOUNTS_PROFILES_PRIVACY.md`](PHASE_04_AUTH_ACCOUNTS_PROFILES_PRIVACY.md) | Backend verified; native session cores implemented, native UI and iOS build incomplete |
| 5 | `PHASE_05_VENUES_AND_LOCATION.md` | Implemented — backend verified; Android compiled; iOS simulator build/launch verified; device unrun |
| 6 | `PHASE_06_SOCIAL_AND_MATCHING.md` | Implemented — backend verified; Android compiled; iOS simulator build/launch verified; device unrun |
| 7 | `PHASE_07_COMMUNITIES.md` | Implemented — backend verified; Android compiled; iOS simulator build/launch verified; device unrun |
| 8 | `PHASE_08_EVENTS_AND_ATTENDANCE.md` | Implemented — backend verified; Android compiled; iOS simulator build/launch verified; device unrun |
| 9 | [`PHASE_09_MESSAGING_AND_REALTIME.md`](PHASE_09_MESSAGING_AND_REALTIME.md) | Implemented — backend verified; Android compiled; iOS simulator build/launch verified; device unrun |
| 10 | [`PHASE_10_MEDIA_AND_FEED.md`](PHASE_10_MEDIA_AND_FEED.md) | Implemented — backend verified; Android compiled; iOS simulator build/launch verified; device unrun |
| 11 | [`PHASE_11_CHECKINS_AND_MOMENTS.md`](PHASE_11_CHECKINS_AND_MOMENTS.md) | Implemented — backend verified; Android compiled; iOS simulator build/launch verified; device unrun |
| 12 | [`PHASE_12_TRAINERS.md`](PHASE_12_TRAINERS.md) | Implemented — backend verified; Android compiled; iOS simulator build/launch verified; device unrun |
| 13 | [`PHASE_13_PAYMENTS.md`](PHASE_13_PAYMENTS.md) | Implemented — backend verified; Android compiled; iOS simulator build/launch verified; device unrun; external providers unconfigured |
| 14 | `PHASE_14_NOTIFICATIONS_SEARCH_DISCOVERY.md` | Not started |
| 15 | `PHASE_15_SAFETY_AND_ADMIN.md` | Not started |
| 16 | `PHASE_16_I18N_A11Y_PLATFORM.md` | Not started |
| 17 | `PHASE_17_QA_SECURITY_PERFORMANCE.md` | Not started |
| 18A | `PHASE_18A_FREE_PRE_RELEASE_VALIDATION.md` | Not started |
| 18B | `PHASE_18B_PAID_DISTRIBUTION_ACTIVATION.md` | Deferred — explicit spend approval required |
| 18C | `PHASE_18C_PRODUCTION_ACTIVATION.md` | Deferred — explicit spend approval required |
| 19 | `PHASE_19_OPERATIONS_AND_SCALING.md` | Deferred until 18C |

Files are created when their phase begins, not in advance — an empty placeholder is a promise the project cannot yet keep.
