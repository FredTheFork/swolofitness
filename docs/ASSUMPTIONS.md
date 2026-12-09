# SWOLO — Assumptions

| | |
|---|---|
| Status | Live (47 assumptions) |
| Last reviewed | 2026-12-07 |
| Authority | Assumptions made where the specification was silent, and what breaks if they are wrong |
| Companions | [`OPEN_QUESTIONS.md`](OPEN_QUESTIONS.md), [`DECISIONS.md`](DECISIONS.md) |

**How to use this file**: an assumption is a decision made without confirmation so work can continue (AGENTS R10). Each one states its impact if wrong, so a late correction is a scoped change rather than a surprise. When an assumption is confirmed, its status changes to `Confirmed` with the source; when refuted, it changes to `Refuted` and the dependent work is scheduled.

| ID | Assumption | Basis | If wrong | Status |
|---|---|---|---|---|
| A-01 | Public launch is **18+ only**; no minor can register | Owner's plan, Phase 0 instruction | This is not a configuration change: supporting younger users requires a separately approved **safeguarding and access-control specification**, and parental consent, restricted discovery, age assurance and store declarations all change. It would invalidate parts of Phases 4, 6, 15 | Confirmed (owner) |
| A-02 | English first, with full internationalisation infrastructure from Phase 16 | Owner's plan | Additional launch languages add translation work and layout testing, not architecture | Confirmed (owner) |
| A-03 | The owner operates from the UK; **UK GDPR** is the baseline, with EU GDPR as the next regime | Owner's plan references UK GDPR | A US-first launch changes lawful-basis choices, retention norms and some store declarations | Assumed (Q-02) |
| A-04 | **AWS is the future production target** (ECS Fargate, RDS, ElastiCache, S3, CloudFront, SQS), not provisioned before 18C | Owner's plan names these services; zero-cost amendment defers activation | Domain layer stays portable via ports; a move is a hosting project, not a rewrite. Local development is unaffected | **Confirmed** (owner, 2026-12-06) |
| A-05 | Backend is **NestJS on Node LTS with strict TypeScript** | Owner's recommendation | A different stack invalidates Phase 2–3 scaffolding and the module map, not the product design | Assumed |
| A-06 | Identity is **self-hosted** (Argon2id credentials + native social token exchange) rather than a managed IdP | Owner delegated the decision (Q-13); ADR-007 | Adopting Cognito/Auth0 replaces Phase 4's credential layer and adds a processor to the privacy register; the user and session model would still be ours | **Confirmed** (owner, 2026-12-06) |
| A-07 | Minimum **iOS 17.0**, **Android `minSdk` 26** | Reasonable current coverage; ADR-028 | Raising the floors loses devices; lowering them removes APIs the design relies on | **Confirmed** (ADR-028) |
| A-08 | iOS 17+ adoption is acceptable for the launch market | Market data; ADR-028 | If not, the iOS deployment target and some API choices change in Phase 2 | **Confirmed** (ADR-028) |
| A-09 | `compileSdk`/`targetSdk` are **36** from Phase 2, raised to the current Play requirement at each submission | Play requires API 36 since 2026-08-31; ADR-028 | A stale target blocks the release; no architectural impact | Confirmed (policy) |
| A-10 | The **trainer marketplace and payments are in v1 scope**, with full payment functionality built now | Owner answer to Q-01, 2026-12-06 | Deferring them would remove the largest compliance/finance workstream from v1; the owner has decided not to defer | **Confirmed** (owner) |
| A-11 | Moderation combines **automated screening with human review**, with a 24-hour response target for reports | Store expectations + feasibility | Fully automated moderation would fail 1.2 in practice; fully manual does not scale | Assumed (Q-04, Q-05) |
| A-12 | Financial records are retained **6 years** after the tax year; other retention follows `PRIVACY.md` §2 | Common UK practice | Retention changes the deletion matrix and the anonymisation depth | Assumed (Q-06) |
| A-13 | Prices are stored in **minor units with an ISO currency**, GBP as the initial default, multi-currency capable | International ambition | A single-currency assumption would have to be unwound before expansion | Assumed |
| A-14 | RPO ≤ 15 minutes, RTO ≤ 4 hours | Reasonable for the product stage | Stricter targets change the backup topology and cost | Assumed |
| A-15 | When production is activated, initial hosting is **single region** (EU/UK), architected to add regions | Cost discipline | A multi-region launch multiplies infra cost and requires data-residency decisions | Assumed (production only) |
| A-16 | There is **no consumer web application**; only static legal/support pages and a restricted staff console | Owner's plan | Any consumer web surface re-opens the native-only decision and adds a full front-end codebase | Confirmed (owner) |
| A-17 | Payments use **Stripe**, with Stripe Connect for trainer payouts, for real-world services | Owner answer to Q-11, 2026-12-06; ADR-053 | A different processor swaps an adapter; the classification matrix is unchanged | **Confirmed** (owner) |
| A-18 | Media limits: images ≤ 15 MB; video ≤ 150 MB and ≤ 180 s (Moments) / ≤ 600 s (posts) | Product judgement | Limits affect cost, transcoding time and the moment-capture UX | Assumed |
| A-19 | Moments **persist** like posts rather than expiring after 24 hours | Simplest consistent model | An expiring-Moments decision changes storage lifecycle, privacy disclosure and the schema | **Open** (Q-07) |
| A-20 | Message history is retained while the conversation exists; leavers lose access, not the record | Feasibility + counterparty expectations | A bounded retention window changes MSG-13 and the privacy matrix | **Open** (Q-08) |
| A-21 | Event capacity ceiling is 500 per event | Product judgement | Higher ceilings affect waitlist and notification fan-out design | Assumed |
| A-22 | Report response target: acknowledge ≤ 24 h, act ≤ 24 h for severe categories | Store expectation ("timely") | Staffing changes; the target is a policy commitment, not a technical one | Assumed (Q-04) |
| A-23 | The owner approves one phase at a time and re-supplies the phase brief | Owner's instruction | Batch approval increases rework risk; it does not change the architecture | Confirmed (owner) |
| A-24 | There is **never** background location collection, in any feature | Owner's plan + privacy posture | A future background feature needs a new consent flow, disclosure, and possibly a Play declaration | Confirmed (design) |
| A-25 | A member is not required to prove legal identity beyond the age gate; trainer verification covers qualifications, not identity documents. Age assurance is a server-enforced self-declared date-of-birth 18+ gate, not identity verification | Product/legal judgement recorded 2026-12-06; strategy in `PRIVACY.md` §6 | A launch market requiring stronger assurance changes Phase 4 registration and adds a verification processor; the product must never claim verified age | **Recorded** (2026-12-06; market review at 18B) |
| A-26 | Paid premium subscription is **not required** for v1 unless Q-17 decides otherwise | Readiness | Adds store billing work to Phase 13, which is already the highest-scrutiny phase | **Open** (Q-17) |
| A-27 | The store review account may contain seeded, clearly-labelled demo people and content | Common practice | Reviewers need another way to exercise social features; the alternative is a review-only Environment B with invited testers | Assumed (Q-15) |
| A-28 | Development is AI-assisted with human review at every phase gate, not autonomous unattended delivery | Reality of the project | If fully autonomous delivery were expected, the phase gates and evidence requirements would need renegotiation | Confirmed (process) |
| A-29 | The product name is **SWOLO**, held provisionally; it may change before submission | Owner answer to Q-03, 2026-12-06 | A rename touches display copy, store records and the bundle/application id, not the domain model. Identifiers stay provisional until Q-03 is settled | Confirmed (provisional) |
| A-30 | **No domain has been purchased.** All hosts use the reserved `.example` TLD until registration | Owner answer to Q-09, 2026-12-06 | Universal links, App Links and the external deletion URL cannot be verified; `.example` must never appear in a release build | Confirmed (owner) |
| A-31 | Beta operates with **one moderator account**; the account is created by CLI and its password is never committed | Owner answer to Q-04, 2026-12-06; ADR-051 | Public launch needs Q-19 staffing; until then the moderation queue has a single reviewer and an appeals conflict | Confirmed (owner) |
| A-32 | Payment **domain and fake-provider integration are built in Phases 12–13**; Stripe test mode starts at 18B and live activation at 18C | Owner answer to Q-01/Q-11 plus the zero-cost amendment, 2026-12-06 | If activation is deferred past 18B, paid features ship disabled behind a flag; the ledger and entitlement design do not change | **Confirmed** (owner) |
| A-33 | Bundle id `com.swolo.app` and Android application id `com.swolo.app` are **provisional** | Follows A-29 | Changing them after the first store record or push certificate means recreating the app records and re-issuing keys | Assumed (provisional) |
| A-34 | When production is activated, it runs in **`eu-west-2` (London)** initially | UK-first launch (A-03), UK GDPR baseline | A different region changes latency, data-residency statements and Terraform variables; the architecture is region-agnostic | Assumed (production only) |
| A-35 | The **staff console is a server-rendered admin surface on a separate host**, not part of the native apps | ADR-052; owner's moderation answer | A native admin app would be a third client and a new distribution channel | Confirmed (design) |
| A-36 | **No money is spent** on hosting, accounts, domains, keys or services until the owner explicitly authorises 18B/18C | Owner's zero-cost amendment, 2026-12-06 | Any accidental spend is a process failure; the local stack and local adapters must remain sufficient | **Confirmed** (owner) |
| A-37 | A development computer with enough RAM/disk and, for iOS, a Mac is available for Environment A/B | The local strategy depends on existing hardware | Without a Mac, iOS verification is deferred; without a host, Environment B is unavailable. Android/backend continue | Assumed |
| A-38 | MapKit on iOS and MapLibre with licence-clean local fixtures on Android are technically suitable; a licensed production tile/places provider is selected at 18C | ADR-068; zero-cost requirement | A renderer change affects one client but not PostGIS or the API; an unlicensed provider is not an option | Assumed |
| A-39 | A **free Apple Personal Team** is sufficient for personal-device iOS testing; production APNs/TestFlight wait for 18B | Apple's free provisioning terms | Without a personal device/Mac, iOS remains simulator-only; 18A records the gap | Assumed |
| A-40 | Free Linux CI capacity is sufficient for backend/Android/contract checks; iOS builds locally | Current free-tier terms | Paid macOS CI is never required; local scripts remain authoritative | Assumed |
| A-41 | Cloudflare Quick Tunnel terms permit this temporary closed-testing use; only test data is sent | Cloudflare terms at time of use | If terms change, use LAN-only testing or another free tunnel after review; never expose the data plane | Assumed (per use) |
| A-42 | The fake payment provider is behaviourally close enough to Stripe/store billing for Phase 13 domain tests | Adapter contract suite; team experience | Real integration must be verified at 18B/18C; a divergence is a defect, not a reason to skip the gate | Assumed |

## Assumptions that would change the architecture if refuted

| Assumption | Architectural consequence |
|---|---|
| A-01 (18+) | Safeguarding model, discovery rules, messaging rules, store declarations |
| A-06 (self-hosted identity) | Credential layer, privacy register, account deletion implementation |
| A-10 (marketplace in v1) | Delivery order and the entire Phase 12–13 workstream |
| A-16 (no web app) | A third client codebase and a second auth surface |
| A-19 (Moments persist) | Storage lifecycle, moderation backlog, privacy disclosure |
