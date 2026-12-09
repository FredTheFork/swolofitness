# SWOLO — Privacy

| | |
|---|---|
| Status | Phase 1.5 amendment; Phase 5/6 location, venue and matching rules added; requires legal review before launch (18B) |
| Last reviewed | 2026-12-07 |
| Authority | Data inventory, purposes, lawful bases, location policy, visibility, retention, deletion, subject rights |
| Companions | [`SECURITY.md`](SECURITY.md), [`STORE_COMPLIANCE.md`](STORE_COMPLIANCE.md), [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md) |

> This document defines what the engineering must do to be privacy-compliant. It is **not** the customer-facing privacy policy, and it is **not legal advice**. The policy itself is drafted in Phase 15 and reviewed by counsel at 18B, before submission; every claim in it must be true in the code.

---

## 1. Position

SWOLO is a social product that reveals real-world behaviour, so the privacy posture is deliberately conservative: **collect the minimum needed for the feature in front of the user, coarsen anything that reveals where a person is, and make every sharing decision explicit.**

Launch assumption: **18+ only** (spec §1.3, EXC-07). Regulatory frame assumed: UK GDPR and EU GDPR as the baseline, with additional launch-market requirements layered on per country (assumption A-03, `Q-02`).

---

## 2. Data inventory

| Category | Data | Purpose | Lawful basis | Retention |
|---|---|---|---|---|
| Identity | Email, password hash, provider subject, email-verified flag | Account creation, authentication, security notices | Contract | Account lifetime + 30-day deletion grace |
| Age | Date of birth (server-only), derived age band | 18+ enforcement, safety | Legal obligation / legitimate interest (safety) | DOB retained while the account exists; age band retained in anonymised audit |
| Profile | Handle, display name, bio, avatar, city/region/country, timezone, locale | Social identity, localisation | Contract | Account lifetime |
| Activity interests | Activity choices, experience level, preferences | Matching, discovery | Contract | Account lifetime |
| Availability | Recurring day/time windows, temporary overrides | Scheduling and matching | Contract (with visibility control) | Account lifetime; overrides expire |
| Location (transient) | A single foreground fix at check-in or search | Proximity validation, nearby venues | Consent (permission) + contract | The fix itself is not stored; only a coarsened venue association with expiry |
| Check-ins | Venue, timestamp, visibility, verification type, coarsened point | "Who is here", social presence | Consent (feature opt-in) | 30 days active visibility; history retained 12 months unless deleted by user |
| Routine signals | Derived patterns with sample counts and confidence | Optional availability inference | Explicit consent, withdrawable | Until consent withdrawn or user resets; never raw history |
| Content | Posts, comments, reactions, Moments, media | Core product | Contract | Until deleted by the user or moderation |
| Messages | Conversation content, attachments, read state | Communication | Contract | Until deleted; retention rule per §7 |
| Social graph | Follows, connections, requests, blocks, mutes | Product function | Contract | Account lifetime; blocks retained after deletion in pseudonymised form for safety |
| Communities | Memberships, roles, invitations | Product function | Contract | Membership history retained in audit form |
| Events | Organiser, venue, time, RSVPs, attendance | Product function | Contract | Event + attendance retained 24 months for community history, then aggregated |
| Professional | Qualifications, evidence documents, services, bookings | Marketplace function | Contract | Account lifetime + financial retention for bookings |
| Payments | Provider references, amounts, entitlements, invoices | Commercial function, tax, disputes | Contract + legal obligation | Per financial retention (assumption A-12: 6 years for tax-relevant records) |
| Device | Push token, platform, app version, locale, timezone | Notifications, compatibility | Contract | Until token invalidated or account deleted |
| Session/security | IP hash, user agent, timestamps | Security, fraud prevention | Legitimate interest | 90 days |
| Consents | Type, version, timestamp, source, withdrawal | Compliance evidence | Legal obligation | 6 years after withdrawal |
| Reports/moderation | Reports, decisions, enforcement, evidence | Safety, legal defensibility | Legitimate interest + legal obligation | Case records retained per policy; evidence reviewed for minimisation |
| Audit | Staff and moderation actions | Accountability | Legal obligation | Retained per financial/legal schedule |
| Staff identity | Work email, MFA secret (encrypted), role, session metadata, audit trail | Access to the moderation and administration console | Legal obligation + legitimate interest (security) | Employment or engagement + 6 years; MFA secret deleted on account closure |
| Analytics | Internal product events, no PII, no free text | Product improvement | Legitimate interest | Aggregated after 13 months |

**Never collected**: precise continuous location, background location, health or medical data, biometric data, advertising identifiers, contact-book uploads (unless a later opt-in feature is approved), payment card details.

---

## 3. Purposes, and the rule against secondary use

Data collected for one purpose is not silently reused for another. Concretely:

- Location is used to answer "what is near me" and "is this check-in plausible". It is **not** used for behavioural advertising, and no such product exists (EXC-05).
- Activity interests feed matching and discovery. They are **not** used to infer health conditions, and no such inference is made or sold.
- Moderation evidence is used for safety decisions. It is **not** used to train third-party models without a recorded decision and disclosure.

---

## 4. Location policy (the highest-risk area)

| Rule | Implementation |
|---|---|
| Foreground only | Core Location / Fused Location used while the app is open, for a single fix at the moment of an action. No background modes, no significant-change monitoring, no region monitoring for presence |
| Just-in-time permission | The prompt appears when the user first taps a feature that needs location, preceded by a plain-language explanation. Never during onboarding |
| Denial is supported | Manual city/postcode/venue search uses the places provider, not device location (VEN-05) |
| Precision minimisation | Coordinates are coarsened before storage for check-ins; other users only ever receive a **distance band**, with a configurable minimum (VEN-12/14) |
| No live location | No feature exposes a moving dot for another user. "Training now" is a status, not a map pin |
| Check-in expiry | Check-ins expire automatically (CHK-03); expired records leave discovery |
| Routine learning | Opt-in only, minimum sample thresholds, derived signals only, user-visible, resettable, deletable (CHK-05) |
| Third-party sharing | In production, coordinates sent to the licensed places provider are the minimum required and are not used for other purposes under contract (`DEP-06`). Locally, the seeded fixture receives no network request. MapLibre tile requests reveal an approximate viewport to the tile provider; production tile/place providers are reviewed at 18C (`DEP-07`, `DEP-20`) |
| Coarse home area | `profile_location` stores only a deliberately rounded point (minimum 1 km accuracy) or a manual town with no point. It is owner-write-only and never returned to another member; matching receives a distance band |
| Venue visibility | Venue coordinates are public because the venue is a public place. A member's favourite venue is private by default and only a `public` favourite can contribute a shared-venue reason |
| Matching reasons | Explanations name shared activities, venues, clubs, common availability windows or coarse proximity bands; they never reveal exact coordinates, a full schedule, contact details or protected attributes |
| Routine reset | Reset deletes derived signals and disables routine matching; retained check-ins are not immediately re-analysed into a new routine without the member re-enabling it |

**Prohibited**: storing a location track, deriving a home address, inferring a commute, exposing a user's position to another user in real time, or using location for anything other than the immediate feature.

---

## 5. Visibility model

Defaults are protective. Each row is a user-controlled setting (PRF-09).

| Data | Default | Who can see it | Setting |
|---|---|---|---|
| Profile basics (handle, name, avatar, bio, city) | Discoverable within the app | Any signed-in member, subject to block | Discoverability + profile visibility |
| Activity interests | Visible on profile | Any signed-in member | Profile-level |
| Availability | **Connections** | Connections by default; the user can widen, narrow or disable it | Availability visibility |
| Favourite venues | **Private** | Nobody until enabled | Venue visibility |
| Check-in | **Private by default at first use** | Chosen audience per check-in | Per-check-in + default |
| Training status ("training now") | **Off** | Chosen audience | Per-status + default |
| Online presence | **Off** | Connections or nobody | Presence visibility |
| Routine-derived availability | **Off** | Never shown directly; may influence matching only if enabled | Routine learning toggle |
| Connections/followers | Visible | Members | Profile-level |
| Posts | Chosen per post | Audience selector | Per post |
| Messages | Participants only | Conversation members | — |
| Trainers' professional details | Public | Anyone (professional intent) | — |
| Attendance at an event | Organiser + attendees where the organiser enables it | Per EVT-14 | Per event |

Search engines: no public SEO surface exists for member content because there is no consumer website (EXC-03). Public pages are limited to legal/support content.

**Enforcement status (Phase 6):** profile visibility, discoverability, follow approval, blocks, favourite-venue visibility, availability visibility, routine-learning/routine-matching settings and matching opt-out are enforced by the read and matching paths. Messaging, presence and check-in display consumers arrive with Phases 9 and 11; until then those remaining settings are stored only and must not be described as affecting a surface that does not exist.

---

## 6. Age and minors

- 18+ enforced at registration from date of birth, re-derived server-side on every access decision that depends on age.
- Full DOB is never returned by any API; only an age band.
- If a member is later found to be under 18, the account is suspended immediately, access is removed, and the incident is recorded.
- Architecture supports a future minors policy (age bands, guardian consent, restricted discovery) without schema redesign — but **no such policy exists at launch**, and no under-18 path may be enabled by configuration alone without a separately approved safeguarding **and access-control** specification.
- **Age-assurance strategy (recorded 2026-12-06):** registration requires a self-declared date of birth; the backend calculates age from it, rejects under-18 registration, and re-derives age for access decisions that depend on it. This is an 18+ gate, **not identity verification**: members are not asked for documents, and the product and store copy must not claim that they are. The choice is proportionate to the UK/EU baseline and avoids collecting identity data before it is justified. Launch-market legal review at 18B either accepts it for each market or names stronger assurance as a scoped Phase 4 change; it is never assumed to satisfy an unexamined market requirement (A-25, G-02).

---

## 7. Deletion and retention matrix

Account deletion must be complete, not cosmetic. `DELETE` semantics per data class:

| Data | On account deletion | Retained? |
|---|---|---|
| Profile, username, bio, avatar | Removed; handle released (tombstoned to prevent impersonation) | No |
| Posts, comments, reactions, saves | Removed | No |
| Moments and media objects | Removed from storage, including derived variants | No |
| Direct messages | Author's message rows are deleted. The counterparty keeps their own messages and the conversation shell, but not the deleted author's content | No |
| Group/club message authorship | Author's message rows are deleted | No |
| Check-ins, active status, routine signals | Deleted immediately | No |
| Coarse profile area (`profile_location`), partner invitations, recommendations | Deleted immediately | No |
| Availability, preferences, interests | Deleted | No |
| Connections/follows | Removed | No |
| Blocks | Retained pseudonymised so the other party's block continues to work | Pseudonymised identifier only |
| Club memberships, roles | Removed; historical authorship anonymised | Membership audit record |
| Events organised | Future events cancelled; past events retained with organiser anonymised | Community record |
| Professional profile, services | Delisted | No |
| Bookings and payment records | Retained for financial/tax obligations | Yes, minimum legally required |
| Entitlements | Revoked at end of any paid period | Minimal record |
| Notifications, device tokens | Deleted; push token invalidated | No |
| Sessions | Revoked | No |
| Consent records | Retained against the pseudonymous tombstone as legal evidence | Yes, no contact data |
| Reports and moderation records | Retained for safety and legal defensibility | Yes, minimised |
| Audit log | Retained | Yes, actor pseudonymised |
| Analytics events | De-identified at export | Aggregated |

Two-step process: immediate deactivation of access, a **30-day** grace period during which the user can restore, then irreversible deletion executed by a worker with a completion record (IDN-11). The user is told plainly what will happen, including the retained categories above. A user may also request immediate deletion.

### 7.1 Implemented deletion behaviour (Phase 4)

| Behaviour | Implemented state |
|---|---|
| In-app deletion | `POST /v1/me/delete` requires the current password (or a verified provider token), supports `immediate: true` or a 30-day schedule, and is idempotent. Access ends immediately. |
| Scheduled deletion | The account is set to `deactivated` and every session is revoked immediately; signing in during the grace period cancels the pending request. A Redis-locked scheduler claims due requests and executes them once; `completed_at` is written and an outbox `user.deleted` event is published. The scheduler is disabled under `NODE_ENV=test`. |
| External/Google Play deletion | `GET /account-deletion` is a plain HTML compliance page (JavaScript is required to submit its forms); `POST /v1/account/deletion-requests` emails a single-use confirmation, and `/confirm` erases the account. It never depends on a support email or a consumer web app. |
| Data erased | Profile and username history, interests, training preferences, availability, favourite venues, sessions, devices and push tokens, identity-provider links, email verification/change and password-reset tokens, verification records, club/crew memberships and invitations, event attendance/RSVPs/waitlists, venue claims, follows/connections/requests, mutes, notifications, recommendations, posts/comments/reactions/media and their storage objects, messages authored, conversation membership, check-ins, active status, routine signals, trainer profile/qualifications/services/availability, search documents and export requests. |
| Data minimised but retained | `app_user` becomes a tombstone: status `deleted`, email `deleted+<uuid>@deleted.invalid`, password hash, DOB and verification cleared. Audit logs, the deletion request, bookings/payment/tax records, reports/moderation records, consent evidence and block rows remain pseudonymously linked to the tombstone. Retained blocks contain no profile data and preserve the other party's safety boundary. |
| Completion notice | The original address receives a completion email before the tombstone replacement; no support mailbox is involved. |
| Export archives | Any stored export object and its `account_export_request` row are deleted during the erasure; a previously downloaded copy outside SWOLO is outside its control. |
| Future events | Published events organised by the deleted member are cancelled before their attendance rows are removed; past events retain their community history with the organiser pseudonymised. |
| Known limit | Providers and downstream systems (for example a push provider holding an invalidated token or a payment processor's own records) retain data under their own policies; those are governed by the processor terms, not by this database. |

---

## 8. Subject rights

| Right | Mechanism | Target |
|---|---|---|
| Access | In-app export request; machine-readable archive (JSON + media manifest) via expiring link (IDN-12) | ≤ 30 days, aim 24 hours |
| Correction | Profile and settings edit; support route for anything not self-service | ≤ 30 days |
| Erasure | In-app deletion (§7) and the external web request page (LEG-03) | 30-day grace, then immediate |
| Portability | Same export | ≤ 30 days |
| Objection / restriction | Privacy settings plus a support route; marketing consent withdrawal is one tap | Immediate for settings |
| Withdraw consent | Consent screen reflects state; withdrawal is as easy as grant | Immediate; dependent features degrade |
| Automated decision-making | Matching is explainable (MAT-02) and can be opted out (PRF-09); no solely automated decision has legal effect | — |

Requests are logged with a case reference and completion evidence.

---

## 9. Processors and transfers

Third parties that process personal data must be listed in [`EXTERNAL_SERVICES.md`](EXTERNAL_SERVICES.md) with purpose, data categories, region and contract status.

| Category | Processing | Transfer mechanism |
|---|---|---|
| Cloud hosting | Compute, database, storage, queues | **Production only (18C)**; region-pinned; SCCs/IDTA where applicable |
| Push delivery | Device tokens, notification payloads (minimised — no message bodies by default) | Production (18B/18C); local log adapter sends nothing |
| Email | Address, transactional content | Production (18C); Mailpit locally captures on the machine |
| Places/geocoding | Query coordinates or text | Production (18C); local fixture sends nothing |
| Moderation screening | Content to be screened | Production (18C); local classifier stays local |
| Payments | Identity for KYC (professionals), transaction data | Production (18B/18C); fake provider locally handles no real money |
| Error/performance monitoring | Diagnostics with PII redacted | Production (18C); local logs stay local |
| Closed-test tunnel | Tunneled HTTP/WebSocket traffic, including test account data | **Temporary (B)**; Cloudflare sees traffic; test data only; no real member data (ADR-065) |
| Map tiles/style | Approximate viewport/IP | Production (18C); local fixtures send nothing |

**Rule**: no processor receives more data than the function requires, and no processor is added without updating this table and the privacy policy. Local adapters are not processors because they do not send data off the machine.

---

## 10. Store privacy declarations

Both stores require declarations that must match reality. The mapping lives in [`STORE_COMPLIANCE.md`](STORE_COMPLIANCE.md) §6, derived from §2 above:

- **Apple**: privacy nutrition label data types, plus a privacy manifest (`PrivacyInfo.xcprivacy`) declaring required-reason API usage and tracking (none).
- **Google**: Data safety form — collected/shared categories, purpose, encryption in transit, deletion route.
- **Both**: "data is not used to track you across apps/websites" must be true; it is, because there is no ad SDK and no cross-app identifier.

Declarations are produced from the data inventory, not from memory, and are re-verified at 18B before submission.

---

## 11. Breach and complaints

- Breach handling follows [`SECURITY.md`](SECURITY.md) §11, including the 72-hour regulator notification assessment.
- A privacy complaint route is published with the support pages and tracked with an SLA.
- Records of processing activities are maintained from the inventory above (LEG-04).

---

## 12. Privacy-by-design checklist for every new feature

Before a feature ships, answer in the PR description:

1. What personal data does it collect, and is each field necessary?
2. What is the lawful basis, and does the privacy policy already cover it?
3. Who can see it, and what is the default?
4. Does it reveal location, routine or presence — and if so, is it opt-in and coarsened?
5. How long is it retained, and what deletes it?
6. Is it in the export? Is it in the deletion matrix?
7. Does it add a processor? Has §9 and `EXTERNAL_SERVICES.md` been updated?
8. Does it change a store declaration?
9. Could it be misused to harass or locate someone, and what stops that?
10. Is the user told plainly what happens?

---

## 13. Development and closed-test data

- Environment A/B use **synthetic test data only**. Never copy production data, real member media or real payment details onto a development machine.
- Closed-test accounts are clearly labelled test accounts and are removed/reset at the end of a testing window.
- Cloudflare Quick Tunnel carries test traffic through Cloudflare; that is disclosed in the processor table and accepted only for Environment B. No admin, database, Redis, Mailpit or filesystem traffic is tunneled.
- Local Mailpit stores verification/reset emails on the development machine only; it is never exposed through the tunnel.
- The local database and `.local/media` are deleted by `dev-reset`; testers are told that Environment B is disposable.
- A production boot with local/fake adapters is refused (ADR-063), so a development shortcut cannot silently become a production data flow.

---

## 14. Open items

| ID | Item |
|---|---|
| Q-02 | Launch markets and therefore applicable regimes beyond UK/EU GDPR |
| Q-06 | Legal review of retention periods and moderation-evidence retention |
| Q-07 | Whether Moments expire (affects retention and disclosure) |
| Q-08 | Whether message retention is indefinite by default or bounded |
| DEP-09 | Moderation provider selection (affects §9; local adapter now) |
| DEP-08 | Production email provider (Mailpit locally) |
| DEP-07/DEP-20 | Production map tile/style and places provider terms |
| DEP-19 | Cloudflare Quick Tunnel processor terms for closed testing |
