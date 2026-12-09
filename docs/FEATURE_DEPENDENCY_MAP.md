# SWOLO — Feature Dependency Map

| | |
|---|---|
| Status | Phase 1 reviewed; dependency order unchanged by the architecture |
| Last reviewed | 2026-12-06 |
| Authority | What must exist before what; resolved circular dependencies; build order |
| Companions | [`ROADMAP.md`](ROADMAP.md), [`PRODUCT_SPECIFICATION.md`](PRODUCT_SPECIFICATION.md) |

The master plan requires this map before implementation, and requires circular dependencies to be resolved rather than discovered in the middle of a phase.

---

## 1. Dependency graph

```mermaid
flowchart TD
  IDN[Identity & sessions<br/>IDN] --> PRF[Profiles & privacy<br/>PRF]
  TAX[Taxonomy<br/>ACT] --> PRF
  TAX --> VEN[Venues & location<br/>VEN]
  PRF --> SOC[Social graph<br/>SOC]
  PRF --> MAT[Matching<br/>MAT]
  SOC --> MAT
  VEN --> MAT
  PRF --> CLB[Clubs & crews<br/>CLB]
  SOC --> CLB
  VEN --> CLB
  CLB --> EVT[Events & attendance<br/>EVT]
  VEN --> EVT
  IDN --> MSG[Messaging<br/>MSG]
  SOC --> MSG
  CLB --> MSG
  MED[Media pipeline<br/>MED] --> FED[Feed & content<br/>FED]
  MSG --> MED
  EVT --> FED
  CLB --> FED
  IDN --> CHK[Check-ins & Moments<br/>CHK]
  VEN --> CHK
  MED --> CHK
  EVT --> TRN[Trainers & bookings<br/>TRN]
  CHK --> TRN
  TRN --> PAY[Payments<br/>PAY]
  EVT --> PAY
  IDN --> NTF[Notifications & search<br/>NTF]
  MSG --> NTF
  EVT --> NTF
  CLB --> NTF
  FED --> NTF
  SOC --> SAF[Trust & safety<br/>SAF]
  MSG --> SAF
  FED --> SAF
  CLB --> SAF
  PAY --> SAF
  SAF --> ADM[Administration<br/>ADM]
  MED --> PLT[Platform, i18n, a11y<br/>PLT]
  NTF --> PLT
  PLT --> OPS[Operations<br/>OPS]
  SAF --> OPS
  PAY --> OPS
  OPS --> LEG[Compliance & launch<br/>LEG]
```

---

## 2. Hard prerequisites (a phase cannot start without these)

| Feature area | Cannot be built without | Why |
|---|---|---|
| Profiles | Identity, taxonomy | A profile is an authenticated identity with typed interests |
| Social graph | Profiles, block model | Relationships are between real, discoverable profiles |
| Venues | Taxonomy, object storage | Venues carry activities and images |
| Matching | Profiles, social graph, venues, availability, consent model | Every scoring factor is a record that must exist and be consented |
| Clubs/crews | Identity, profiles, roles, messaging (for channels) | Membership and channels need permission primitives |
| Events | Clubs, venues, taxonomy, notifications, capacity constraints | Events reference communities and places and must notify |
| Messaging | Identity, social graph, communities, media | Conversations have members, permissions and attachments |
| Feed | Media, communities, events, venues, moderation | Content references entities and must be screened |
| Check-ins | Venues, media, consent, visibility | Location features require places and consent |
| Moments | Camera capability detection, media, moderation, visibility | Capture without a safe publish path is a liability |
| Trainers | Identity, taxonomy, venues, availability, payments (for paid services) | Professional services need places and money |
| Payments | Trainers, events, entitlements, store accounts | Rails are chosen per product type |
| Notifications | Every event source, device registration | A notification needs something to notify about |
| Search | Every searchable entity, geo, moderation state | Search must never surface hidden or blocked content |
| Safety | Every content surface plus staff tooling | Reporting needs targets; enforcement needs records |
| Admin console | Safety, verification workflows, staff auth | The console is an interface over existing operations |

---

## 3. Circular dependencies, and how they are broken

The plan explicitly asks for cycles to be identified and resolved before implementation. These are the cycles that genuinely exist.

### C-01 — Profiles ↔ Matching

**Cycle**: matching needs complete profiles; profiles want "recommended people" as a feature.

**Resolution**: matching consumes profiles; the profile screen *calls* matching. Dependency is one-way at the module level. Profile completeness is computed in `profiles`, not in `matching`.

### C-02 — Communities ↔ Messaging ↔ Events

**Cycle**: club channels are conversations; club events are events; both need membership; membership changes must update channels.

**Resolution**: `communities` owns membership and is the authority. `messaging` and `events` *depend on* `communities` and react to membership events (`community.member_changed`). Communities never import messaging or events. Event-linked and channel-linked conversations are created by the depending module, not by communities.

### C-03 — Content ↔ Moderation

**Cycle**: content cannot publish without screening; screening needs content to exist to screen it.

**Resolution**: content is created in a `pending` state, screened asynchronously by `moderation`, and only becomes retrievable when cleared (fail-closed for public visibility, ADR-026). The content module owns the state machine; moderation owns the verdict.

### C-04 — Media ↔ Content

**Cycle**: a post references media; media visibility is decided by the post.

**Resolution**: media is uploaded and processed *before* the post exists, owned by a user. The post references `media_id`s it owns. Delivery authorisation re-checks the *referencing* content's visibility (MED-10), so the direction is media→content for processing and content→media for delivery checks — both through the media service, no import cycle.

### C-05 — Payments ↔ Bookings ↔ Trainers

**Cycle**: bookings need payment confirmation; payment needs a booking to price; trainers need bookings to earn.

**Resolution**: bookings are created in `pending_payment` with a server-computed price snapshot; payments reference the booking; a verified payment transitions the booking. Neither module reads the other's tables — each calls the other's service. Entitlements are the read model both agree on.

### C-06 — Events ↔ Attendance ↔ Feed

**Cycle**: post-event albums need attendance; attendance is a feed interaction.

**Resolution**: attendance is authoritative in `events`. The post-event album is a `content` feature that *reads* attendance via the events service. No write-back from content to attendance.

### C-07 — Notifications ↔ Everything

**Cycle**: every module emits notifications; notifications reference every module.

**Resolution**: notifications subscribe to domain events; they never call back into domain modules for writes. Payloads carry identifiers, and the client fetches the object through normal authorised endpoints — which also prevents a notification becoming a permission bypass.

### C-08 — Search ↔ Visibility

**Cycle**: search indexes content; visibility depends on the viewer, which search does not know.

**Resolution**: search filters *before* ranking using the same visibility resolver, and returns no field the resolver would hide. Indexed documents store a visibility class, not a per-viewer decision.

### C-09 — Safety ↔ Communities

**Cycle**: club moderators need platform moderation tools; platform moderation needs club context.

**Resolution**: platform `moderation` owns cases and enforcement. Community tools call into it through a narrow interface (`report`, `restrict member`, `escalate`). Enforcement is stored centrally and applied by `communities` on read. One authority, no cycle.

### C-10 — Verification ↔ Profiles ↔ Trainers

**Cycle**: trainer profiles need verification; verification is a profile attribute.

**Resolution**: `identity.user_verification` owns verification records for any subject; `trainers` and `profiles` read them and display state. Only `administration` writes decisions.

---

## 4. Build order (topological)

| Order | Area | Phase | Why here |
|---|---|---|---|
| 1 | Repo, free CI, local/closed-test environment | 2 | Nothing is verifiable without it; no paid account required |
| 2 | Identity, sessions, consent, taxonomy, media foundation, core entities | 3–4 | Everything depends on identity and typed interests |
| 3 | Profiles, privacy, onboarding | 4 | Discovery needs a profile and a policy |
| 4 | Venues, geo, maps, places | 5 | Physical context for everything social |
| 5 | Social graph | 6 | Relationships precede matching and messaging permission |
| 6 | Matching, including partner and group search | 6 | Requires profiles, availability, venues, graph — not events |
| 7 | Communities, channels as permissions only | 7 | Groups precede group messaging and group events |
| 8 | Events, without group chat | 8 | Requires communities, venues, taxonomy |
| 9 | Messaging and realtime, lighting up channels and event conversations | 9 | Requires membership (Phase 7) and media |
| 10 | Media processing and feed | 10 | Requires the pipeline and visibility model |
| 11 | Check-ins, routine, Moments | 11 | Requires venues, media, consent |
| 12 | Trainers and bookings | 12 | Requires venues, availability; paid services wait for Phase 13 |
| 13 | Payments | 13 | Requires products and bookings; the fake provider covers the domain, Stripe/store activation waits for 18B |
| 14 | Notifications, search, discovery | 14 | Consume everything above |
| 15 | Safety and administration | 15 | Needs surfaces to moderate; ships *before* public content |
| 16 | i18n, accessibility, platform completeness | 16 | Applies across the whole product |
| 17 | QA, security, performance, load | 17 | Proves the whole |
| 18A | Free pre-release validation | 18A | Proves completeness without spending |
| 18B | Paid distribution activation | 18B | Store accounts, domain, Stripe sandbox |
| 18C | Production infrastructure activation | 18C | AWS/live providers, parity, submission |
| 19 | Operations and scaling | 19 | Keeps it running; deferred until 18C |

The order follows the owner's phase numbering exactly. The one real tension — club channels and event conversations need the messaging transport, which arrives in Phase 9 — is resolved by building channels as **permissions and metadata** in Phase 7 and events **without group chat** in Phase 8, then lighting up the transport in Phase 9. Nothing is built twice, and `ROADMAP.md` §3 states the same resolution; if these two documents ever disagree, `ROADMAP.md` is authoritative.

---

## 5. Cross-cutting prerequisites often forgotten

| Prerequisite | Needed by | If missing |
|---|---|---|
| Visibility resolver | Every read endpoint | Each endpoint invents its own rules; IDOR and leaks |
| Block enforcement | Every list and detail | Harassment via side channels |
| Idempotency keys | Every retryable mutation | Duplicate events, double bookings, duplicate posts |
| Audit log | Every staff and moderation action | No defensible record; insider access untraceable |
| Feature flags | Every risky capability | No way to disable a failing subsystem |
| Consent records | Location, routine, marketing | Unlawful processing; no withdrawal path |
| Time model | Availability, events, reminders | DST bugs that only appear twice a year |
| Device registration | Push, sessions, abuse detection | No notifications, no revocation by device |

---

## 6. What this map is used for

- Before a phase begins: confirm every prerequisite is actually done (not "planned").
- During design: if a feature needs something two layers up, the design is wrong or the order is wrong.
- During review: a pull request that reaches upward across the graph is a signal that a module boundary has been violated.
