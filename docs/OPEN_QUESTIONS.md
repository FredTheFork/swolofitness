# SWOLO — Open Questions

| | |
|---|---|
| Status | Live (22 questions; Q-10 answered) |
| Last reviewed | 2026-12-06 |
| Authority | Decisions only the product owner can make |
| Companions | [`ASSUMPTIONS.md`](ASSUMPTIONS.md), [`EXTERNAL_SERVICES.md`](EXTERNAL_SERVICES.md) |

Each question states why it matters, the options, a **default if unanswered** (so work never stalls), and the phase that becomes blocked. Questions are answered by the owner and then recorded: the answer becomes a `Confirmed` assumption or an `Accepted` ADR, and the question moves to §3.

---

## 1. Blocking or high impact

### Q-02 — Which countries are we launching in?

**Why it matters**: Drives lawful basis and retention, localisation, currency, payment rails, age assurance, tax and store declarations.

**Default**: United Kingdom first, then EU/EEA, English only. Architecture stays international from Phase 3 (`country_code`, `currency_code`, IANA zones) regardless.

**Blocks**: Phase 5 (venue data), Phase 16 (localisation), Phase 15 (legal).

---

### Q-05 — Which content moderation provider?

**Why it matters**: Screening happens before public publication (ADR-026); the provider must cover text and image, and ideally short video.

**Default**: the deterministic local classifier is used for development and tests; a mainstream provider with text + image classification is activated only at Phase 18C, with video screened by sampled frames until volume justifies more. The adapter interface is already fixed in `BACKEND_ARCHITECTURE.md` §17.

**Blocks**: Phase 18C for the production provider; Phase 10 uses the local adapter.

---

### Q-06 — Legal review of policies, retention and payouts

**Why it matters**: The privacy policy must be true of the code; retention periods and payout structures have legal consequences.

**Needed**: engagement of counsel, and answers on retention (A-12), moderation-evidence retention, and marketplace terms. Payout terms are now definitely in v1 scope (A-10).

**Default**: proceed with documented assumptions, flagging every policy statement as draft pending review. Legal engagement is a Phase 18B cost.

**Blocks**: Phase 18B submission readiness.

---

## 2. Phase-specific

| ID | Question | Why it matters | Default | Blocks |
|---|---|---|---|---|
| Q-09 | Which domain, and when is it registered? (API, admin, support/legal, deep-link host) | Certificates, associated domains, universal links, Play App Links, deletion URL. Until then `.example` hosts cannot be verified | `swolo.app`-style family, registered before Phase 18B; `.example`/localhost placeholders until then | Phase 18B |
| Q-12 | Production transactional email provider | Deliverability of verification and reset mail; a weak provider blocks public registration | Mailpit locally; a reputable provider with a verified sending domain at 18C | Phase 18C (Phase 4 uses Mailpit) |
| Q-07 | Do Moments expire after 24 hours? | Storage lifecycle, moderation backlog, privacy disclosure, expectations | They persist like posts | Phase 11 |
| Q-08 | Message retention: indefinite while the conversation exists, or bounded? | Privacy matrix, user expectation, storage cost | Indefinite while the conversation exists; leavers lose access | Phase 9 |
| Q-14 | Marketplace commission model, and are trainer payouts in v1? | Affects ledger design, store rules and finance operations. Scope is confirmed (A-10); the rate is not | Commission on real-world bookings; fake payout records in Phase 13; live Stripe Connect payouts at 18C | Phases 13, 18C |
| Q-15 | Reviewer access policy: seeded demo accounts, or invited real testers? | A reviewer must be able to exercise social features without a private invitation | Seeded, labelled demo accounts in Environment B / review environment | Phase 18B |
| Q-17 | Is a paid SWOLO subscription planned for v1 at all? | Adds store-billing scope to Phase 13 beyond trainer services | No premium tier in v1 | Phase 13 |
| Q-18 | Do clubs charge membership fees in v1? | Mixed digital/physical purchase is the riskiest store-billing case | No paid club memberships in v1 | Phase 13 |
| Q-19 | Who moderates at **public launch**, with what coverage and response time? | One moderator is accepted for build and beta. Apple 1.2 requires timely responses once the app is public; a single person with no cover is a safety and rejection risk | One moderator plus a documented escalation route; 24 h acknowledge / 24 h severe action; decide before 18B | Phases 15, 18B |
| Q-20 | Company/legal entity for store accounts, Stripe, payouts and regulator correspondence | Store and payment accounts must belong to a real entity; trainer payouts and tax cannot be configured without it | Owner supplies the entity before 18B; it is not needed for local development or Phase 13 fake-provider work | Phase 18B |
| Q-21 | When does Stripe live activation begin (business verification, Connect platform profile, payout bank account)? | Stripe is not activated now. Test-mode work starts at 18B; live charges, payouts and tax reporting at 18C | Begin onboarding at 18B after explicit approval; keep the fake provider until then | Phases 18B/18C |
| Q-22 | Do paid **event tickets** exist in v1, or only trainer services? | Event tickets for real-world entry use the external rail; digital event access would use store billing. The rail matrix must reflect the answer | Real-world event tickets via Stripe; no digital event access product. Fake provider in Phase 13, live at 18C | Phases 13, 18C |

---

## 3. Answered

| ID | Question | Answer | Date | Recorded as |
|---|---|---|---|---|
| Q-01 | Is the trainer marketplace and payments in v1? | **Full plan in v1, including complete payment functionality.** The payment domain and adapter are built now against the fake provider; Stripe test mode starts at 18B and live activation at 18C | 2026-12-06 | A-10, A-32; ADR-012, ADR-053, ADR-060 |
| Q-13 | Identity: self-hosted or managed IdP? | Owner delegated the decision: **self-hosted Argon2id credentials + native Apple/Google token exchange** | 2026-12-06 | ADR-007 Accepted; A-06 |
| Q-03 | Is "SWOLO" the confirmed product name? | **Keep SWOLO for now; likely to change.** Bundle id `com.swolo.app` and application id are provisional | 2026-12-06 | A-29, A-33 |
| Q-04 | Who moderates, and to what response time? | **Start with one moderator account**; credentials may be created and used for testing. Launch staffing is Q-19 | 2026-12-06 | ADR-051; A-31 |
| Q-11 | Payment processor and marketplace structure | **Stripe** (Connect for trainer payouts); adapter now against the fake provider, Stripe test mode at 18B, live activation at 18C | 2026-12-06 | A-17, A-32; ADR-053, ADR-060 |
| Q-16 | Confirm platform floors (iOS 17, Android 8/API 26) | **iOS 17+, `minSdk` 26, `compileSdk`/`targetSdk` 36**; Play requires API 36 for updates since 2026-08-31 | 2026-12-06 | ADR-028; A-07, A-08 |
| Q-10 | Maps and places provider | **MapKit on iOS and MapLibre on Android**, configurable Android style/tiles; PostGIS is the geo source of truth; no Google Maps billing dependency. Places/tiles provider terms re-checked at 18C | 2026-12-07 | ADR-068 (supersedes ADR-061); A-38 |

**Partially answered**: Q-09 — the owner confirmed no domains are purchased yet. The choice and registration date remain open above.
