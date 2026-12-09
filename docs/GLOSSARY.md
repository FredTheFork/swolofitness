# SWOLO — Glossary

**Status**: living document · **Last reviewed**: 2026-12-06 · **Authority**: the canonical vocabulary

One name per concept, everywhere: schema, API, code, UI copy and documentation. The master plan explicitly warns against duplicate concepts under different names, and divergent vocabulary is how three codebases drift apart.

When a term is added or renamed, update this file **and** every place it appears. Identifiers in code use the `snake_case` name in the right-hand column; the left column is the human name.

## 1. Domain concepts

| Term | Definition | Code identifier |
|---|---|---|
| **Member** | A registered 18+ user of SWOLO. The default actor. | `user` |
| **Profile** | The social presentation of a member: handle, name, bio, interests, preferences. | `profile` |
| **Handle** | Unique, case-insensitive public username, e.g. `@alexruns`. | `username` |
| **Activity** | A *type* of physical activity from the taxonomy, e.g. "Muay Thai", "Trail running". Not a scheduled happening. | `activity_node` |
| **Activity taxonomy** | The hierarchical, database-driven catalogue of activity types, held as one self-referencing tree, plus free tags. | `activity_node`, `activity_tag` |
| **Session / Event** | A scheduled, real-world happening organised by someone: a gym session, a run, a class, a match. **Use "event" in code and API; "session" may appear in UI copy.** | `event` |
| **Event series** | A recurrence rule that generates event instances. Each instance is a normal event row with its own RSVP and attendance. | `event_series`, `event` |
| **Instance** | One occurrence of a series: an `event` row with `series_id` and `series_sequence`, identified by its local start time. There is no separate instance table. | `event.series_id` |
| **Open Invite** | A lightweight event created from a quick-create flow ("gym, 6pm, anyone welcome"). A presentation of `event`, not a separate entity. | `event` with `is_open_invite` |
| **RSVP** | An intention to attend: going, interested, maybe, not going. **Not attendance.** | `event_rsvp` |
| **Attendance** | A record of whether someone actually turned up: confirmed, checked-in, no-show, cancelled. | `event_attendance` |
| **Waitlist** | Ordered queue for a full event; promotion is automatic and notified. | `event_waitlist_entry` |
| **Venue** | A physical place where activity happens: gym, studio, pool, track, climbing wall, field. | `venue` |
| **Venue claim** | A request by a representative to manage a venue profile. | `venue_claim` |
| **Club** | A larger or established community with roles, channels, events and structure. | `club` |
| **Crew** | A small recurring group (roughly 3–8) that trains together regularly. May belong to a club, or stand alone. | `crew` |
| **Channel** | A named conversation inside a club or crew (general, announcements, activity-specific, organiser-only). | `community_channel` |
| **Role** | A member's permission set inside a community: owner, administrator, organiser, head coach, moderator, ambassador, member. Stored on the membership row, not as a separate entity. | `club_member.role`, `crew_member.role` |
| **Connection** | A mutual, accepted relationship. Distinct from following. | `connection` |
| **Follow** | A one-directional subscription to someone's public activity. | `follow` |
| **Block** | A total, bidirectional restriction on interaction and visibility. | `block` |
| **Mute** | A one-directional content suppression that keeps the relationship intact. | `mute` |
| **Check-in** | A user-initiated record that they are at a venue now, with a chosen visibility and an expiry. | `checkin` |
| **Verified check-in** | A check-in whose proximity was validated at creation, as opposed to self-reported. | `checkin.verification` |
| **Active status** | A voluntary, short-lived statement of intent: training now, open to a session, finished. | `active_status` |
| **Routine signal** | A derived pattern (typical days, time windows, venues) computed only with consent and only above a minimum sample. Never raw location history. | `routine_signal` |
| **Moment** | A BeReal-inspired capture: front, rear, or simultaneous cameras, shared to a chosen audience with a prompt and timestamp. | `moment` |
| **Post** | A piece of published content: text, images, video, with tags and visibility. | `post` |
| **Feed** | An ordered list of posts for a context: home, following, club, crew, venue, profile, event. | derived |
| **Reaction** | A lightweight response to content (likes are a reaction type). | `reaction` |
| **Save** | A private bookmark of content. | `save` |
| **Hashtag** | A normalised topic token attached to content. | `hashtag` |
| **Mention** | A reference to a member, community or venue inside content. | `mention` |
| **Trainer / Professional** | A fitness professional offering services. "Trainer" is the UI term; `professional` is the code term for the profile. | `professional_profile` |
| **Verification (professional)** | Administrative confirmation that submitted qualifications were reviewed. Never auto-granted. It is a status on the professional profile plus the reviewed qualification records. | `professional_profile.status`, `qualification` |
| **Service** | A sellable offering by a professional: 1:1, group, class, workshop. | `professional_service` |
| **Booking** | A confirmed reservation of a professional's time. | `booking` |
| **Entitlement** | A member's right to access a paid capability, independent of how it was paid for. | `entitlement` |
| **Order** | A commercial intent to purchase, convertible into one or more payments. | `order` |
| **Purchase rail** | The required billing mechanism for a product: external processor, StoreKit, or Play Billing. It is resolved from the classification, never stored on a product. | `purchase_classification.rail` |
| **Report** | A user's flag on an object, with a reason and optional evidence. | `report` |
| **Case** | A moderation unit of work created from one or more reports or an automated signal. | `moderation_case` |
| **Decision** | The outcome of a case: no action, remove, restrict, suspend, ban. | `moderation_decision` |
| **Enforcement** | The applied restriction on an account or object, with a duration and reason. | `enforcement` |
| **Appeal** | A request to review a decision. | `appeal` |
| **Audit entry** | An immutable record of an administrative or moderation action. | `audit_log` |
| **Feature flag** | A server-side switch that enables capability by segment or percentage. | `feature_flag` |
| **Review account** | A designated store-review or demo account, isolated from real members. | `review_account` |
| **Bounded context** | A domain with one ownership boundary and one canonical model. SWOLO has 20, containing 27 NestJS modules. | `backend/libs/<context>` |
| **Module** | One NestJS deployable-in-future unit within a context (e.g. Events, Attendance). It owns tables and exposes an application service. | `backend/libs/<context>/<module>` |
| **Outbox** | A table written in the same transaction as the state change, from which events are published to SQS after commit. It is how "the database committed" and "the event was sent" cannot disagree. | `outbox_event` |
| **Idempotency key** | A client-generated `Idempotency-Key` header value that makes a retried mutation return the original result instead of performing it twice. Stored server-side for 24 hours. | `idempotency_record` |
| **Capability** | A named permission evaluated against a resource's scope (club role, organiser, professional owner, staff role). Never inferred from the client. | permission constant |
| **Staff realm** | The separate identity and session system for moderators and administrators. Staff are not members. | `staff_user`, `staff_session` |
| **Purchase classification** | The server-side mapping from `(product_kind, region)` to its required billing rail (external processor, StoreKit, Play Billing). The only rail authority. | `purchase_classification` |
| **Distance band** | A coarse range (e.g. "under 2 km") returned instead of a precise distance, to prevent triangulation. | API field `distance_band` |

## 2. Terms we deliberately do not use

| Avoid | Use instead | Reason |
|---|---|---|
| "workout", "training log", "session log" (as recorded performance) | *event*, *attendance* | EXC-01: no performance tracking |
| "match" (as a romantic pairing) | *recommendation*, *compatible member* | EXC-02: not a dating app |
| "friend" | *connection*, *follower* | Two distinct relationships exist |
| "group chat" as an entity name | *conversation* (type: group) | One messaging model, several types |
| "activity" meaning a scheduled happening | *event* | "Activity" is reserved for taxonomy types to avoid a schema collision |
| "instance" as a separate table | *event* with `series_id` | One table, one permission model, one RSVP path |
| "community_role" | `club_member.role` / `crew_member.role` | A role is an attribute of membership, not an entity |
| "professional_verification" | *qualification* + *professional profile status* | Verification is evidence plus state, not a third concept |
| "gym" as a generic venue type | *venue* | Not all venues are gyms |
| "subscriber" | *member with entitlement* | Subscriptions are a payment concept, not an identity |
| "admin" for community managers | *club administrator* / *moderator* | Platform staff are "administrators"; community staff are not |
| "end-to-end encrypted" | *encrypted in transit and at rest* | MSG-15: we must not claim E2EE |

## 3. Technical abbreviations

| Abbreviation | Meaning |
|---|---|
| **ADR** | Architecture Decision Record (`DECISIONS.md`) |
| **APNs / FCM** | Apple Push Notification service / Firebase Cloud Messaging |
| **CDN** | Content delivery network |
| **DSAR** | Data subject access request |
| **ERD** | Entity relationship diagram |
| **FTS** | Full-text search |
| **HA** | High availability |
| **IaC** | Infrastructure as code |
| **IdP** | Identity provider |
| **JWT** | JSON Web Token |
| **KYC** | Know your customer (payment onboarding) |
| **SPM** | Swift Package Manager |
| **TOTP** | Time-based one-time password (MFA) |
| **IAP** | In-app purchase (Apple/Google terminology) |
| **IDOR** | Insecure direct object reference |
| **MASVS / ASVS** | OWASP Mobile Application Security Verification Standard / Application Security Verification Standard |
| **p95** | 95th percentile |
| **PostGIS** | PostgreSQL geospatial extension |
| **RPO / RTO** | Recovery point objective / recovery time objective |
| **RRULE** | iCalendar recurrence rule |
| **SLO / SLI** | Service level objective / indicator |
| **UGC** | User-generated content |
| **WS** | WebSocket |

### 3.1 Zero-cost and provider terms

| Term | Definition |
|---|---|
| **Environment A / `local`** | The full product running on a developer computer with free containers and native toolchains. |
| **Environment B / `closed-test`** | Environment A exposed to authorised testers over LAN or a temporary Cloudflare Quick Tunnel; not a deployment, not production. |
| **Environment C / `production`** | The future AWS + managed-provider deployment, activated only at 18C after explicit spend approval. |
| **CI** | A disposable run of Environment A on free runners; not a fourth environment. |
| **Provider port** | A TypeScript interface in `libs/platform` that hides an external service from domain code. |
| **Adapter** | A concrete implementation of a port: local/free or production. |
| **Fake payment provider** | The local `PaymentProvider` adapter used to exercise payment scenarios without money; refused in production. |
| **Log push adapter** | The local `PushProvider` that records delivery attempts without contacting APNs/FCM. |
| **Quick Tunnel** | A temporary Cloudflare tunnel with a random hostname, used only for Environment B. |
| **Spend gate** | An explicit owner authorisation required before 18B or 18C can activate paid services. |
| **MapLibre** | The native map renderer used on Android, with a configurable style/tile source. iOS uses MapKit (ADR-068). |
| **BullMQ** | The Redis-backed local job queue adapter. |
| **Mailpit** | The local SMTP capture server and web UI for development email. |
| **Parity suite** | The shared adapter contract tests that local and production adapters must both pass. |

## 4. Identifiers

| Prefix | Meaning |
|---|---|
| `IDN-` `PRF-` `SOC-` `ACT-` `VEN-` `MAT-` `CLB-` `EVT-` `MSG-` `MED-` `FED-` `CHK-` `TRN-` `PAY-` `NTF-` `SAF-` `ADM-` `PLT-` `OPS-` `LEG-` | Product requirements (`PRODUCT_SPECIFICATION.md`) |
| `EXC-` | Explicit product exclusion |
| `ADR-` | Architecture decision |
| `RISK-` | Register entry (`RISK_REGISTER.md`) |
| `A-` | Assumption (`ASSUMPTIONS.md`) |
| `Q-` | Open question (`OPEN_QUESTIONS.md`) |
| `KI-` | Known issue (`KNOWN_ISSUES.md`) |
| `DEP-` | External dependency (`EXTERNAL_SERVICES.md`) |
