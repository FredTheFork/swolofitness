# SWOLO — Product Specification

| | |
|---|---|
| Status | Accepted (2026-12-06) — Phase 0 baseline, amended by Phase 1.5 |
| Version | 1.0 |
| Last reviewed | 2026-12-06 |
| Authority | What SWOLO is, what it must do, and at what priority |
| Companion documents | [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md), [`API_SPECIFICATION.md`](API_SPECIFICATION.md), [`ROADMAP.md`](ROADMAP.md) |
| Source | The owner's master implementation plan (Parts 1–7), decomposed into testable requirements |

---

## 0. How to read this document

Everything SWOLO must do is listed here with a permanent identifier. Implementation, tests, phases and release decisions refer to these identifiers, so that "did we build it?" always has an answer.

**Requirement format**: `DOMAIN-nn`. Identifiers are permanent — a requirement is superseded or marked `WITHDRAWN`, never reused.

**Acceptance criteria**: a requirement is only satisfied when its stated criteria are demonstrated by the evidence named in [`TESTING.md`](TESTING.md). "It compiles" is not evidence.

**Priority**:

| Priority | Meaning |
|---|---|
| **P0** | Required for the v1.0 store submission. Without it, the product is incomplete, unsafe to operate, or rejected in review. |
| **P1** | Required for a credible public launch. May slip to v1.1 only with the owner's explicit approval, and never silently. |
| **P2** | Post-launch. Must not block any earlier phase and must not be half-built in its shadow. |

**Phases** reference [`ROADMAP.md`](ROADMAP.md). Requirement-to-phase mapping is a planning statement, not permission to build out of order.

**Assumption discipline**: where the source plan is silent, a decision is recorded in [`ASSUMPTIONS.md`](ASSUMPTIONS.md) and a question is raised in [`OPEN_QUESTIONS.md`](OPEN_QUESTIONS.md) if it needs the owner.

---

## 1. Product definition

### 1.1 One sentence

SWOLO is a worldwide community-based fitness and sports social network that helps people find others who share their activities, venues, schedules and ambitions, organise and attend real-world sessions, and stay part of a community around them.

### 1.2 The core loop

```
Discover a person, venue or community
        ↓
Connect (follow / connect / join / request)
        ↓
Arrange or join something real (open invite, event, class, session)
        ↓
Attend (RSVP → confirm → attendance)
        ↓
Share what happened (post, Moments, album) and keep the connection
        ↓
Discover the next thing
```

Every feature must fit this loop. A feature that does not is out of scope, regardless of how appealing it is.

### 1.3 What SWOLO is not

| ID | Exclusion | Consequence |
|---|---|---|
| EXC-01 | **Not a workout tracker.** No sets, reps, weights, one-rep maxima, calories, heart rate, programmes, training plans or performance analytics. | No schema, endpoint, screen or notification may record physical performance metrics. |
| EXC-02 | **Not a dating application.** | Matching never uses attractiveness, photos-as-votes, or inferred sensitive/protected characteristics. No "who's near you tonight" framing. |
| EXC-03 | **Not a web application.** | No consumer website, PWA or web product surface. Compliance pages and an internal moderation console only (see LEG-01…LEG-03, ADM-01). |
| EXC-04 | **Not cross-platform-wrapped.** | No React Native, Flutter, Expo, Ionic, Capacitor, Cordova, Kotlin Multiplatform UI, or WebView-hosted functionality. |
| EXC-05 | **Not a media empire.** | No algorithmic engagement maximisation, no infinite novelty feeds, no advertising product in v1. |
| EXC-06 | **Not a marketplace first.** | Commercial features exist, but community and participation take precedence in every trade-off. |
| EXC-07 | **Not for under-18s at launch.** | 18+ gate enforced at registration and carried through all access checks (see IDN-09). |
| EXC-08 | **Not a design project yet** — now amended. | The deferred design phase was approved by the owner on 2026-12-10 and implemented as a shared token and component layer on both platforms (ADR-069). Visual design must use those tokens; decorative animation, marketing polish and any screen that does not serve a real operation remain excluded. |

### 1.4 Platform mandate

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| PLT-00 | Two independently built native applications — iOS (Swift, SwiftUI) and Android (Kotlin, Jetpack Compose) — over one shared backend and one API contract. | P0 | 2 |

---

## 2. Actors

| Actor | Description | First-class capabilities |
|---|---|---|
| **Member** | Any 18+ registered user. The default actor. | Profile, discovery, social graph, events, feed, messaging, check-ins, Moments |
| **Organiser** | A member who creates activities, open invites and events. | Event lifecycle, participant management, announcements |
| **Crew member / Crew lead** | Member of a small recurring group; the lead manages membership. | Crew membership, crew chat, shared sessions |
| **Club role holder** | Owner, administrator, organiser, coach, moderator, ambassador, or member of a club. | Role-scoped community management |
| **Trainer / professional** | Verified or unverified fitness professional offering services. | Professional profile, services, availability, bookings, trainer-led communities |
| **Venue representative** | Person claiming authority over a venue profile. | Venue claim, venue content, venue announcements |
| **Moderator** | SWOLO staff or delegate handling reports and content decisions. | Moderation console, enforcement actions, appeals |
| **Administrator** | SWOLO staff with configuration and verification authority. | Verification workflows, taxonomy, feature flags, account administration |
| **Reviewer** | Apple/Google reviewer or an invited tester using a designated review account. | Full member capability on isolated, seeded data (IDN-17) |
| **System** | Schedulers, workers, webhooks, notification services. | Background processing, reconciliation, delivery |

---

## 3. Identity, accounts and sessions — `IDN`

Phases 4 and 18B: identity in Phase 4, the review-account capability at 18B. Foundation for everything; nothing else can be authorised without it. Email/password and the local identity stack need no paid account.

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| IDN-01 | Email + password registration with mandatory email verification before full access. | P0 | 4 |
| IDN-02 | Sign in with Apple, implemented natively, with token revocation on account deletion. | P0 | 4 |
| IDN-03 | Sign in with Google, implemented natively. | P0 | 4 |
| IDN-04 | Short-lived access token plus rotating refresh token, bound to a device session record. Reuse of a rotated token revokes the family. | P0 | 4 |
| IDN-05 | Log out of this device; log out of all devices. | P0 | 4 |
| IDN-06 | Password recovery by emailed single-use token with expiry; no password ever emailed. | P0 | 4 |
| IDN-07 | Email address change requires verification of the new address and notifies the old one. | P0 | 4 |
| IDN-08 | Session and device list with individual revocation, showing platform, last-seen and approximate location. | P1 | 4 |
| IDN-09 | Age gate: date of birth collected at registration; 18+ enforced server-side; full DOB never exposed to any client or API response; only a derived age band is ever returned. | P0 | 4 |
| IDN-10 | Account deactivation (reversible, content hidden, sessions revoked). | P1 | 4 |
| IDN-11 | Permanent account deletion initiated in-app, with every dependent record resolved per [`PRIVACY.md`](PRIVACY.md) §7, and completion confirmed to the user. | P0 | 4 |
| IDN-12 | Self-service data export (machine-readable archive) requested in-app and delivered by expiring link. | P0 | 4 |
| IDN-13 | Consent records: terms version, privacy version, marketing, precise-location use, routine learning — each with timestamp, version and source. Withdrawal is as easy as granting. | P0 | 4 |
| IDN-14 | Identity verification states (unverified, pending, verified, expired, revoked) with evidence references; never client-set. | P1 | 4 |
| IDN-15 | Authentication responses are enumeration-safe: identical shape and timing class for unknown vs known accounts; strict rate limits on auth endpoints. | P0 | 4 |
| IDN-16 | Account status (active, restricted, suspended, banned, deactivated, deleted) enforced on every authenticated request and reflected in client behaviour. | P0 | 4 |
| IDN-17 | Designated review/test accounts, flag-gated, seeded with consented demo data, excluded from discovery of real users. | P0 | 18B |

**Acceptance**: registration→verification→login→refresh→logout works on both clients against a real database; a banned or deactivated account cannot act on any endpoint; deletion removes or anonymises every record named in the privacy deletion matrix; sign-in with Apple and Google complete natively and can be revoked.

---

## 4. Profiles, onboarding and privacy controls — `PRF`

Phases 4–6: profile and privacy in Phase 4, favourite venues with venues in Phase 5, completeness scoring with matching in Phase 6.

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| PRF-01 | Unique, case-insensitive username with reserved-word list, normalisation rules and rate-limited changes. | P0 | 4 |
| PRF-02 | Display name, avatar, and biography with length and content limits. | P0 | 4 |
| PRF-03 | General location only (city, region, country) — never a street address or precise home coordinates. | P0 | 4 |
| PRF-04 | Activity interests and experience level per activity, linked to the shared taxonomy (ACT-01). | P0 | 4 |
| PRF-05 | Training preferences: intensity, environment (gym/outdoor/studio/home), group size, social intent, frequency, regular-vs-occasional partner preference. | P0 | 4 |
| PRF-06 | Weekly availability as recurring windows in the user's own time zone, plus temporary overrides. | P0 | 4 |
| PRF-07 | Favourite venues, visible only under the user's chosen privacy setting. | P1 | 5 |
| PRF-08 | Profile sections: intro, interests, activities, clubs, crews, connections, posts, upcoming activities, past community events, trainer information. | P0 | 4 |
| PRF-09 | Privacy settings: discoverability, follower approval, messaging policy, availability visibility, check-in visibility, online-presence visibility, matching opt-out, routine-learning toggle. | P0 | 4 |
| PRF-10 | Every profile read passes a single server-side visibility resolver; no endpoint returns a field the viewer may not see. | P0 | 4 |
| PRF-11 | Blocking and account-status filters applied on every read path, including profile, search, feeds and recommendations. | P0 | 4 |
| PRF-12 | Onboarding is resumable, skippable where fields are optional, and never pre-requests a permission. | P0 | 4 |
| PRF-13 | Profile completeness is computed and exposed to the user as a prompt to improve matching quality — never as a public leaderboard. | P1 | 6 |
| PRF-14 | Username change policy preserves a history for moderation and impersonation investigations. | P1 | 4 |

**Acceptance**: a private profile is not discoverable, indexable, messageable or recommendable to a stranger; changing a privacy setting takes effect on the next request with no cache delay; DOB is provably absent from all API responses (contract test).

---

## 5. Activity taxonomy — `ACT`

Phases 3, 5, 8, 15 and 16: seeded in Phase 3, consumed by venue discovery in Phase 5, extended by organisers in Phase 8, managed in Phase 15 and localised in Phase 16. This is the backbone that makes "every sport" possible without shipping an app release for each new one.

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| ACT-01 | Hierarchical taxonomy stored as data in a single self-referencing tree: category → subcategory → optional specialisation, with free tags held separately, stable slugs, display names, translations, icons-by-key and parent/child integrity. | P0 | 3 |
| ACT-02 | Seeded taxonomy covering every activity family in Appendix A. | P0 | 3 |
| ACT-03 | Administrators can add, rename, merge, deprecate and re-parent taxonomy nodes without a client release; merged nodes redirect to the surviving node. | P0 | 15 |
| ACT-04 | Taxonomy labels are localisable and delivered with a version/etag so clients can cache and update. | P1 | 16 |
| ACT-05 | Taxonomy links to users, venues, clubs, crews, events, trainers' specialities, tags and Moments prompts via explicit join tables. | P0 | 3 |
| ACT-06 | No taxonomy values are hardcoded in client business logic; clients render what the backend declares. | P0 | 5 |
| ACT-07 | Organisers may add free-text specialisations to an activity type, moderated like any other user text. | P1 | 8 |

**Acceptance**: adding a new subcategory in the console appears in both apps without a rebuild; a deprecated node's historical references still resolve.

---

## 6. Venues, location and maps — `VEN`

Phase 5.

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| VEN-01 | Venue entity: name, type, description, address components, country, coordinates as `geography(Point,4326)`, activities, contact details, claim status, verification status. | P0 | 5 |
| VEN-02 | PostGIS spatial index; radius search, bounding-box search and distance ordering with query plans proven against a seeded dataset. | P0 | 5 |
| VEN-03 | Venue discovery with filters: activity, venue type, radius, text, country/city. | P0 | 5 |
| VEN-04 | Native maps — MapKit on iOS, MapLibre on Android — with backend-fed markers for venues, events and clubs, configurable Android style/tile sources and no mandatory Google Maps billing dependency. | P0 | 5 |
| VEN-05 | Manual location search by city, postcode or venue name works fully with location permission denied. | P0 | 5 |
| VEN-06 | Place data comes from a licensed provider (places, geocoding, autocomplete); no scraping of proprietary map data. | P0 | 5 |
| VEN-07 | Venue detail: identity, activities, clubs, trainers, events, posts, announcements, directions handoff to the native map app. | P0 | 5 |
| VEN-08 | Venue claim request with evidence and an administrative verification workflow. | P1 | 5 |
| VEN-09 | Duplicate detection (proximity + name similarity) and a merge operation that preserves references. | P1 | 5 |
| VEN-10 | Any user can report incorrect venue information; reports enter the moderation queue. | P0 | 5 |
| VEN-11 | Foreground, in-context location only; a denied permission leaves the app fully usable by manual search. | P0 | 5 |
| VEN-12 | Precise user coordinates are never exposed to another user. Distances are returned as coarse bands above a minimum threshold. | P0 | 5 |
| VEN-13 | Saved/favourite venues with private-by-default visibility. | P2 | 5 |
| VEN-14 | Distance disclosure policy enforced centrally (rounding, banding, minimum distance) and configurable server-side. | P0 | 5 |

**Acceptance**: nearby search returns correct ordering against known fixture coordinates; results identical (within rounding policy) across both clients; a denied-location device can still find its local gym by name.

---

## 7. Social graph and people discovery — `SOC`

Phase 6.

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| SOC-01 | Follow and unfollow, with follower/following lists subject to privacy. | P0 | 6 |
| SOC-02 | Connection request: send, accept, decline, withdraw — modelled separately from following. | P0 | 6 |
| SOC-03 | Remove a connection (either side), with clear effect on messaging permissions. | P0 | 6 |
| SOC-04 | Mutual connections, shared clubs, shared crews and shared activity interests exposed where privacy allows. | P0 | 6 |
| SOC-05 | Block: bidirectional, total, applied to profile, search, recommendations, feeds, messaging, events and shared communities per [`SECURITY.md`](SECURITY.md) §5. | P0 | 6 |
| SOC-06 | Mute a user's content without ending the relationship. | P1 | 6 |
| SOC-07 | People search with filters (activity, venue, availability, distance band) that never returns a non-discoverable profile. | P0 | 6 |
| SOC-08 | Recommended people (see §8) with an explanation and a dismiss control. | P0 | 6 |
| SOC-09 | Invite flows: share profile link, native share sheet, deep link into the app. | P1 | 6 |
| SOC-10 | Relationship state is a single server-computed value per viewer/target pair, consistent across both clients. | P0 | 6 |

---

## 8. Matching and recommendations — `MAT`

Phases 6 and 11: the scoring engine and explanations in Phase 6, routine-derived availability once check-ins exist in Phase 11. The product's most differentiating feature and its highest privacy risk.

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| MAT-01 | Weighted compatibility score computed server-side from real records: shared activities, schedule overlap, shared venues, distance band, experience compatibility, intensity compatibility, social-intent compatibility, mutual communities/connections, explicit user preferences. | P0 | 6 |
| MAT-02 | Every recommendation carries human-readable reasons generated from the factors actually used. | P0 | 6 |
| MAT-03 | Schedule overlap is computed in absolute time, correct across time zones and daylight-saving transitions. | P0 | 6 |
| MAT-04 | Venue overlap uses consented favourite venues and optional routine signals only. | P0 | 6 |
| MAT-05 | Proximity uses coarse bands, never precise distance or coordinates. | P0 | 6 |
| MAT-06 | Mutual communities and connections produce an explainable boost, not a hidden one. | P1 | 6 |
| MAT-07 | Hard exclusions: self, blocked, blocked-by, muted, non-discoverable, deactivated, suspended, banned, matching-opted-out, or missing required consent. | P0 | 6 |
| MAT-08 | Feature allow-list: scoring may use only enumerated, documented fields. No protected attributes, no photos, no inferred sensitive traits. Enforced by code review and a unit test on the feature set. | P0 | 6 |
| MAT-09 | Activity-specific search: find a partner for a named activity, place, date, time and level, then invite (connection request in Phase 6; direct message once Phase 9 exists). | P0 | 6 |
| MAT-10 | Group matching for small groups (configurable, default 3–8) with organiser-defined constraints. | P1 | 6 |
| MAT-11 | Recommendation feedback (dismiss, "not for me", hide) that materially alters future results and is stored. | P1 | 6 |
| MAT-12 | Routine-derived availability is used only when routine learning is explicitly enabled (CHK-05). | P1 | 11 |
| MAT-13 | Scoring weights are server-configurable, versioned, and recorded per recommendation for reproducibility and audit. | P0 | 6 |
| MAT-14 | Minimum profile completeness and consent required before a user is recommended to anyone. | P0 | 6 |

**Acceptance**: with two seeded accounts sharing a venue, an activity and an evening slot, each receives the other with correct reasons; blocking one removes the other within one request; no recommendation is returned for a non-discoverable account; no raw distance appears in any response.

---

## 9. Clubs and crews — `CLB`

Phases 7–10 and 15: community structure and roles in Phase 7, club events in Phase 8, channels in Phase 9, the club feed in Phase 10, community moderation tooling in Phase 15.

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| CLB-01 | Club creation with unique handle, description, image, activity categories, operating area, privacy mode, membership rules, club rules. | P0 | 7 |
| CLB-02 | Privacy modes: public, private, invite-only, approval-required. | P0 | 7 |
| CLB-03 | Membership lifecycle: join, request, approve, reject, invite, leave, remove, suspend, ban — each with notifications and audit records. | P0 | 7 |
| CLB-04 | Roles: owner, administrator, organiser, head coach, moderator, ambassador, member — with a documented permission matrix. | P0 | 7 |
| CLB-05 | Every role permission enforced server-side on every club endpoint; never inferred from UI state. | P0 | 7 |
| CLB-06 | Channels: general, announcements, activity-specific, organiser-only, event-linked, member-created (where enabled). | P0 | 9 |
| CLB-07 | Channel access = membership ∩ role permission ∩ channel visibility, evaluated per request. | P0 | 9 |
| CLB-08 | Club events, including recurring series, managed by permitted roles. | P0 | 8 |
| CLB-09 | Club feed for member posts, event posts, announcements and media. | P1 | 10 |
| CLB-10 | Announcements with read tracking and notification policy. | P1 | 9 |
| CLB-11 | Crews: small private groups with membership, group chat, recurring availability, shared sessions and history. | P0 | 7 |
| CLB-12 | A crew may optionally belong to a club; it must also work standalone. | P1 | 7 |
| CLB-13 | Milestones (anniversary, membership counts, first session, first inter-club event) computed from real records and expressed as community participation, never individual performance. | P2 | 7 |
| CLB-14 | Newcomer features: beginner-friendly and all-abilities flags, welcome message template, optional ambassador, optional buddy. | P1 | 7 |
| CLB-15 | Club moderation tools: remove post, mute member, temporary restriction, report escalation to platform moderation. | P0 | 15 |
| CLB-16 | Ownership transfer and club deletion with data-retention rules and member notification. | P1 | 7 |
| CLB-17 | Club and crew discovery with privacy-respecting search. | P0 | 7 |

**Acceptance**: a private club's contents are inaccessible to a non-member via every route (list, detail, channel, post, media, search); role changes take effect immediately; a banned member loses access on the next request.

---

## 10. Activities, events and attendance — `EVT`

Phases 8 and 13: the full event lifecycle in Phase 8, paid events once the payment rails exist in Phase 13.

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| EVT-01 | Create an activity with: title, description, taxonomy node, organiser, location or meeting point, date, start time, duration, capacity, level, intensity, equipment, accessibility notes, price (if any), visibility, join rules, cancellation policy. | P0 | 8 |
| EVT-02 | Open Invite: a fast path to publish "I'm training at X on Y, anyone welcome", creating a real event with sensible defaults. | P0 | 8 |
| EVT-03 | Visibility: public, followers, connections, club, crew, invite-only — enforced on read and search. | P0 | 8 |
| EVT-04 | Recurring series using RRULE semantics with local-time preservation across DST changes. | P0 | 8 |
| EVT-05 | Edit a single instance or the whole series; every material change notifies affected participants with a diff of what changed. | P0 | 8 |
| EVT-06 | RSVP states: going, interested, maybe (if permitted), not going; join-request workflow for approval events. | P0 | 8 |
| EVT-07 | Capacity enforced atomically under concurrency: no overbooking, ever, including via retries or races. | P0 | 8 |
| EVT-08 | Waitlist with automatic, notified promotion on cancellation, in fair order, with expiry of unclaimed places. | P0 | 8 |
| EVT-09 | Cancellation of an instance or series with correct cascades: RSVPs, waitlists, notifications, payments/refunds where applicable. | P0 | 8 |
| EVT-10 | Attendance is a separate record from RSVP: confirmed, checked-in, no-show, cancelled. RSVP alone never counts as attendance. | P0 | 8 |
| EVT-11 | Event discovery: nearby, by activity, by date range, by community, by level. | P0 | 8 |
| EVT-12 | Post-event: recap, shared album, connect-with-attendees, feedback, related upcoming activities. | P1 | 8 |
| EVT-13 | Event safety block: organiser identity, meeting-point clarity, participant visibility control, accessibility, reporting, and an optional trusted-contact sharing mechanism. | P0 | 8 |
| EVT-14 | Participants can see only what the event's visibility permits (no full attendee lists for public events unless the organiser opts in). | P0 | 8 |
| EVT-15 | Paid events surface price and billing rail determined by PAY-02; free events never trigger a payment path. | P1 | 13 |
| EVT-16 | Calendar export (`.ics`) and add-to-native-calendar. | P2 | 8 |
| EVT-17 | Join/leave is idempotent; duplicated client retries cannot create a second RSVP or attendance record. | P0 | 8 |

**Acceptance**: 50 concurrent joins against a capacity of 10 produce exactly 10 confirmed and 40 waitlisted; cancelling one promotes exactly one; a DST boundary does not shift a recurring 18:00 session by an hour.

---

## 11. Messaging and realtime — `MSG`

Phases 9–15: transport in Phase 9, message push in Phase 14, reporting and abuse controls in Phase 15.

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| MSG-01 | Conversation types: direct, ad-hoc group, crew, club channel, event, trainer↔client. | P0 | 9 |
| MSG-02 | Message requests for non-connections, with accept/decline, enforced by the recipient's messaging policy. | P0 | 9 |
| MSG-03 | Message content: text, image, video, reply, reaction, edit (time-windowed), delete (own), with server-side validation. | P0 | 9 |
| MSG-04 | Read state and unread counts synchronised across devices and conversations. | P0 | 9 |
| MSG-05 | Messaging permission policy enforced server-side: who may start a conversation with whom, given relationship, privacy setting and block state. | P0 | 9 |
| MSG-06 | Realtime delivery over authenticated WebSocket connections; no polling loop as the delivery mechanism. | P0 | 9 |
| MSG-07 | Ordering guarantees per conversation, duplicate suppression via client-generated idempotency keys, delivery acknowledgement, cursor pagination. | P0 | 9 |
| MSG-08 | Reconnection with exponential backoff and resume-from-cursor so no message is missed while offline. | P0 | 9 |
| MSG-09 | Per-conversation mute, archive, leave, and block-within-conversation. | P1 | 9 |
| MSG-10 | Club channel permissions (CLB-07) enforced on send, read and history fetch. | P0 | 9 |
| MSG-11 | Attachments flow through the media pipeline (MED) with signed access. | P0 | 9 |
| MSG-12 | Push notifications for messages honouring preview and quiet-hours preferences. | P0 | 14 |
| MSG-13 | Access to history revoked when membership or permission ends, under a documented retention rule; leavers do not silently keep private channel history. | P0 | 9 |
| MSG-14 | Report a message and block the sender directly from the conversation. | P0 | 15 |
| MSG-15 | Transport and at-rest encryption only. The product and documentation must never describe messaging as end-to-end encrypted. | P0 | 9 |
| MSG-16 | Abuse controls: per-user send rate limits, attachment limits, and spam heuristics feeding moderation. | P0 | 15 |
| MSG-17 | Multi-device consistency: reading on one device clears the badge on the others. | P0 | 9 |

---

## 12. Media pipeline — `MED`

Phase 3 foundation (tickets, storage, validation), attachments used from Phase 9, processing and delivery completed in Phase 10.

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| MED-01 | Direct-to-storage uploads authorised by a server-issued, short-lived, ownership-bound presigned ticket. | P0 | 3 |
| MED-02 | Server-side validation of MIME type, extension, magic bytes, dimensions/duration and size limits; rejected uploads never become readable. | P0 | 3 |
| MED-03 | Image processing: orientation correction, resize ladder, thumbnails, metadata (including GPS EXIF) stripped, modern format delivery. | P0 | 10 |
| MED-04 | Video processing: probe, transcode to a playback ladder, poster frame, duration limits; asynchronous with status reporting. | P0 | 10 |
| MED-05 | CDN delivery; restricted media served only via short-lived signed URLs after an authorisation check. | P0 | 10 |
| MED-06 | Upload progress, resumable or restartable behaviour, and recovery from a failed upload without data loss. | P1 | 10 |
| MED-07 | Deletion removes objects and derived variants; storage lifecycle rules handle orphans. | P0 | 10 |
| MED-08 | Moderation hooks run before a media item becomes publicly retrievable. | P0 | 10 |
| MED-09 | No media is stored as a database blob. | P0 | 3 |
| MED-10 | Media visibility is re-checked at delivery time, not just at upload time. | P0 | 10 |
| MED-11 | Per-user storage quotas and abuse limits. | P1 | 10 |

---

## 13. Social feed and content — `FED`

Phase 10.

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| FED-01 | Create posts: text, single image, multi-image, video; with caption, mentions, hashtags, venue/activity/club/event tags. | P0 | 10 |
| FED-02 | Feeds: home, following, club, crew, venue, profile, event. | P0 | 10 |
| FED-03 | Ranking is chronological or explicitly relationship-based. No engagement-maximising black box. | P0 | 10 |
| FED-04 | Reactions, comments, replies, saves, shares (native share + share-to-conversation). | P0 | 10 |
| FED-05 | Visibility enforced on every read: public, followers, connections, club, crew, event-only. | P0 | 10 |
| FED-06 | Report, hide, mute author, block author, delete own content. | P0 | 10 |
| FED-07 | Pre-publication moderation baseline: text filtering and media screening, with a defined behaviour when screening is unavailable (fail closed for public visibility). | P0 | 10 |
| FED-08 | Cursor pagination with bounded page sizes; no unbounded queries; feed loads are measurable. | P0 | 10 |
| FED-09 | Mentions and hashtags resolve to real entities and drive notifications. | P0 | 10 |
| FED-10 | Event-linked albums shared by attendees. | P1 | 10 |
| FED-11 | Hashtag, venue and activity content pages. | P1 | 10 |
| FED-12 | Caption edit window with an edit indicator and audit record. | P2 | 10 |
| FED-13 | Content sharing to a conversation respects both the content's visibility and the conversation's membership. | P1 | 10 |

---

## 14. Check-ins, routine discovery and Moments — `CHK`

Phase 11.

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| CHK-01 | User-initiated venue check-in, manual or proximity-assisted, with an explicit choice of visibility. | P0 | 11 |
| CHK-02 | Proximity validation uses a single foreground fix at the moment of check-in; no continuous or background tracking. | P0 | 11 |
| CHK-03 | Check-ins expire automatically after a configured duration; users can cancel; expired check-ins disappear from discovery. | P0 | 11 |
| CHK-04 | Visibility per check-in (public, followers, connections, club, private) enforced server-side. | P0 | 11 |
| CHK-05 | Optional routine learning: consent-gated, minimum sample thresholds before any inference, derived signals only (never raw location history) exposed to the user, fully resettable and deletable. | P1 | 11 |
| CHK-06 | Voluntary training status ("training now", "open to a session", "finished") with audience control and short TTL. | P1 | 11 |
| CHK-07 | SWOLO Moments: front, rear, and simultaneous dual-camera capture where hardware supports it, with capability detection and a rapid sequential fallback that is a first-class path, never a crash or a dead end. | P0 | 11 |
| CHK-08 | Optional daily/community prompts; notification-driven, never forced; camera never opened without an explicit user action. | P1 | 11 |
| CHK-09 | Moment publishing to selected audiences including clubs, with the same visibility and moderation rules as other content. | P0 | 11 |
| CHK-10 | Reactions, comments and reporting on Moments. | P0 | 11 |
| CHK-11 | No feature exposes a user's live precise location, at any visibility setting. | P0 | 11 |
| CHK-12 | Check-in abuse prevention: rate limits, implausible-travel detection, venue confirmation where available, duplicate suppression. | P0 | 11 |
| CHK-13 | Check-in history visible to the user, individually deletable, and excluded from routine learning when deleted. | P1 | 11 |

**Acceptance**: on a device with no concurrent-camera support the Moments flow completes via sequential capture with no error state; a check-in on a device with location disabled can still be created as self-reported and is labelled as such.

---

## 15. Trainers and professional services — `TRN`

Phase 12.

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| TRN-01 | Professional application: professional name, bio, specialities, experience, service types, operating areas, insurance/qualification evidence, agreement to professional terms. | P1 | 12 |
| TRN-02 | Administrative verification workflow: submit, review, approve, reject with reason, expire, renew, suspend, revoke; verified vs unverified displayed unambiguously. | P1 | 12 |
| TRN-03 | Trainer discovery by location, activity, speciality, service type, price, availability, experience, group/individual, beginner suitability. | P1 | 12 |
| TRN-04 | Trainer profile: description, photos, qualifications and their verification state, services, prices, locations, upcoming sessions, reviews, associated clubs. | P1 | 12 |
| TRN-05 | Service catalogue: one-to-one, group, class, workshop, with duration, capacity, location, price and cancellation policy. | P1 | 12 |
| TRN-06 | Trainer-led communities (club/crew) with the same role and permission rules as CLB. | P1 | 12 |
| TRN-07 | Availability and booking: slots, request, accept/decline, reschedule, cancel, confirmation and reminders. | P1 | 12 |
| TRN-08 | Double-booking prevention enforced at the database level (exclusion constraint over trainer + time range) so no client race can violate it. | P1 | 12 |
| TRN-09 | Group classes with capacity and waitlist reusing EVT-07/EVT-08. | P1 | 12 |
| TRN-10 | Reviews only from completed, verified interactions; duplicate and fake-review prevention; reporting. | P1 | 12 |
| TRN-11 | Suspension or revocation cascades: services delisted, bookings resolved, community access reviewed. | P1 | 12 |

---

## 16. Payments, subscriptions and monetisation — `PAY`

Phase 13. **Rail selection is a policy decision, not a UI decision** — see [`STORE_COMPLIANCE.md`](STORE_COMPLIANCE.md) §5.

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| PAY-01 | Payment abstraction with provider adapters (processor, StoreKit, Play Billing) behind one internal interface. | P1 | 13 |
| PAY-02 | A server-side purchase classification matrix mapping every product type to its required billing rail, so no product can be sold down the wrong path. | P0 | 13 |
| PAY-03 | Permanent records: orders, payments, attempts, refunds, subscriptions, entitlements, payouts, commission, provider references, receipts. | P1 | 13 |
| PAY-04 | Server-side verification of every confirmation: webhook signature verification, StoreKit/Play receipt validation. The client never declares success. | P0 | 13 |
| PAY-05 | Idempotency and duplicate-charge prevention on every payment and webhook path. | P0 | 13 |
| PAY-06 | Refunds, disputes, partial refunds and provider reconciliation. | P1 | 13 |
| PAY-07 | Subscription lifecycle: create, renew, cancel, expire, grace period, upgrade/downgrade, failed renewal, entitlement revocation. | P1 | 13 |
| PAY-08 | Entitlements modelled separately from payments, so access survives provider record shape changes. | P1 | 13 |
| PAY-09 | Trainer payouts: connected account onboarding, KYC dependency, commission, settlement, refund clawback, tax fields. | P0 | 13 |
| PAY-10 | No raw card data touches SWOLO systems; hosted fields or provider SDKs only. | P0 | 13 |
| PAY-11 | Auditable financial reporting: liabilities, commission, payouts, refunds, reconciliation state. | P1 | 13 |
| PAY-12 | Webhook replay protection, ordering tolerance, retry handling and dead-letter review. | P0 | 13 |
| PAY-13 | Price is server-authoritative; the client may display a price but never submit one. | P0 | 13 |
| PAY-14 | Store billing compliance: restore purchases, manage-subscription links, required disclosures, receipt validation on both stores. | P1 | 13 |

---

## 17. Notifications, search and discovery — `NTF`

Phase 14, except transactional email (NTF-04), which is required from Phase 4.

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| NTF-01 | Device registration for APNs and FCM, with token refresh, rotation, invalidation and per-device enable/disable. | P0 | 14 |
| NTF-02 | In-app notification records with read state, independent of push delivery. | P0 | 14 |
| NTF-03 | Per-category preferences, quiet hours and frequency caps enforced server-side. | P0 | 14 |
| NTF-04 | Transactional email for security and account events (verification, password reset, deletion confirmation). | P0 | 4 |
| NTF-05 | Deep links from every notification to the correct native destination, including cold-start handling. | P0 | 14 |
| NTF-06 | Delivery deduplication, retry with backoff, and delivery logs. | P0 | 14 |
| NTF-07 | Central search across people, clubs, crews, events, activities, venues, trainers, posts and hashtags, with category, location, distance, availability and activity filters. | P0 | 14 |
| NTF-08 | PostgreSQL full-text search with trigram support and geospatial filtering, with maintained indexes; a dedicated search engine is added only with measured justification. | P0 | 14 |
| NTF-09 | Personalised discovery service recommending people, clubs, crews, events, venues, trainers and activities from real preferences and social context, respecting privacy and blocks. | P1 | 14 |
| NTF-10 | Search and discovery ranking rules documented and reproducible for a given viewer and query. | P1 | 14 |
| NTF-11 | Anti-spam notification policy: batching, digests, and no duplicate alerts for the same event. | P1 | 14 |
| NTF-12 | Admin push for operational announcements, always opt-outable except critical security notices. | P2 | 14 |

---

## 18. Trust, safety and moderation — `SAF`

Phase 15. Foundation-level: several requirements land earlier as dependencies.

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| SAF-01 | Report any object: profile, post, comment, message, club, crew, event, trainer, venue — with reason, detail and optional evidence. | P0 | 15 |
| SAF-02 | Block semantics enforced consistently across every module, including shared clubs, shared events and group conversations. | P0 | 15 |
| SAF-03 | Content screening: text classification and media screening before public distribution, plus report-driven review. | P0 | 15 |
| SAF-04 | Moderation case management: queue, evidence, decision, enforcement, notes, and a full audit trail. | P0 | 15 |
| SAF-05 | Appeals process for enforcement decisions, with a reviewable record. | P1 | 15 |
| SAF-06 | Repeat-offender handling with escalating, recorded actions. | P0 | 15 |
| SAF-07 | Organiser tools for community-level moderation (CLB-15). | P0 | 15 |
| SAF-08 | Real-world meeting safety: organiser identity, participant limits, public meetup guidance, trusted-contact option, block/report from event screens. | P0 | 15 |
| SAF-09 | Age policy enforcement with no adult→under-18 path, and architecture that can support a future minors policy without redesign. | P0 | 15 |
| SAF-10 | Immutable audit log for every administrative and moderation action, with actor, target, reason and timestamp. | P0 | 15 |
| SAF-11 | Administrative access hardened: separate staff identity, MFA, least privilege, network restriction, session timeouts. | P0 | 15 |
| SAF-12 | Data-subject request handling: access, correction, export, deletion, objection — with SLA tracking. | P0 | 15 |
| SAF-13 | Illegal-content escalation procedure implemented and documented (including child-safety reporting obligations), with preservation of evidence. | P0 | 15 |
| SAF-14 | Spam and scam detection for messages, posts and events (link policy, burst behaviour, new-account velocity). | P1 | 15 |

---

## 19. Administration — `ADM`

Phase 15.

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| ADM-01 | Restricted internal console: report queue, evidence viewer, decisions, user lookup. Not consumer-facing; hardened per SAF-11. | P0 | 15 |
| ADM-02 | Verification workflows for venues (VEN-08), trainers (TRN-02) and identity (IDN-14). | P1 | 15 |
| ADM-03 | Feature flags with targeting and kill switches, evaluated server-side. | P0 | 15 |
| ADM-04 | Account administration: restrict, suspend, ban, unban, force-logout, with mandatory reasons. | P0 | 15 |
| ADM-05 | Taxonomy management (ACT-03). | P0 | 15 |
| ADM-06 | Operational health view: queue depth, job failures, webhook lag, error rates. | P1 | 15 |

---

## 20. Platform completeness — `PLT`

Phase 16, with minimum-platform and client-version compatibility established in Phase 2.

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| PLT-01 | All user-facing strings externalised for translation; English at launch; no concatenated sentences in code. | P0 | 16 |
| PLT-02 | Locale-aware dates, times, numbers and currency; all persisted timestamps in UTC. | P0 | 16 |
| PLT-03 | Time-zone and DST correctness for availability, recurring events, reminders and quiet hours. | P0 | 16 |
| PLT-04 | Country model, international phone formatting, per-country configuration hooks. | P0 | 16 |
| PLT-05 | Accessibility: screen-reader labels, dynamic type, contrast, non-colour-dependent state, focus order, touch targets. | P0 | 16 |
| PLT-06 | Lifecycle correctness: background/foreground, interruptions, rotation, restoration, permission revocation, low storage, memory pressure. | P0 | 16 |
| PLT-07 | Offline and degraded-network behaviour defined per feature, with recovery and no silent data loss. | P0 | 16 |
| PLT-08 | Performance budgets for launch time, list scrolling, image loading, map interaction and battery use, measured on real devices. | P1 | 16 |
| PLT-09 | Minimum supported OS versions declared and enforced; client version/API compatibility handled server-side. | P0 | 16 |

---

## 21. Operations — `OPS`

Phases 2, 3, 17, 18 and 19. Detail in [`DEPLOYMENT.md`](DEPLOYMENT.md).

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| OPS-01 | Three isolated environment classes — local, closed-test and production — with CI as a disposable run of local, no credential or data overlap, and production provisioned only after approval. | P0 | 2 |
| OPS-02 | CI pipelines for backend, iOS and Android: build, lint, type-check, test, dependency and secret scanning; production deploy gated by approval. | P0 | 2 |
| OPS-03 | Observability: structured logs with PII redaction, metrics, traces, dashboards and actionable alerts; local logging now, production backends at 18C. | P0 | 18C |
| OPS-04 | Backups with documented, rehearsed restore; stated RPO/RTO targets. Local dumps now; production restore drill at 18C. | P0 | 18C |
| OPS-05 | Feature flags and kill switches able to disable a failing subsystem without a full outage. Local implementation now; production verification at 18C. | P0 | 18C |
| OPS-06 | Edge rate limiting and abuse protection on authentication, upload, search and write endpoints. | P0 | 3 |
| OPS-07 | Secrets in a managed store with rotation; none in source, images, logs or client binaries. | P0 | 2 |
| OPS-08 | Zero-downtime migrations using an expand/contract discipline. | P0 | 3 |
| OPS-09 | Load and performance evidence against stated targets, with published results and known limits. | P1 | 17 |
| OPS-10 | Incident runbooks for database, queue, realtime, media, payment and push failures. | P1 | 19 |
| OPS-11 | Signed iOS release artefacts: archive, App Store export, correct bundle identifier and build number, entitlements and privacy manifest present, uploaded to App Store Connect / TestFlight. | P0 | 18B |
| OPS-12 | Signed Android release bundle: upload-key custody recorded, release-variant AAB built, uploaded to a Play testing track. | P0 | 18B |
| OPS-13 | Staged rollout on both stores with explicit crash-rate and error-rate halt criteria between each step. | P1 | 18B/18C |
| OPS-14 | Release-readiness gate: no open critical or high security finding, a recorded restore drill, published load results and green cross-platform scenarios before submission. 18A proves local completeness; 18C proves production. | P0 | 17, 18A |

---

## 22. Legal and compliance — `LEG`

Phases 4, 15, 18. Detail in [`PRIVACY.md`](PRIVACY.md) and [`STORE_COMPLIANCE.md`](STORE_COMPLIANCE.md).

| ID | Requirement | Priority | Phase |
|---|---|---|---|
| LEG-01 | Published privacy policy, terms of service and community guidelines at stable public URLs, versioned, with acceptance recorded (IDN-13). | P0 | 15 |
| LEG-02 | Published support contact page and in-app support access (an explicit store requirement for UGC apps). | P0 | 15 |
| LEG-03 | Public account-deletion request page, linked from the app and declared in Play Console, that works without installing the app. | P0 | 4 |
| LEG-04 | Data inventory and retention schedule maintained and reflected in code. | P0 | 15 |
| LEG-05 | Accurate age rating and content declarations on both stores. | P0 | 18B |
| LEG-06 | Apple privacy manifest and nutrition label, plus Google Play Data safety declarations, matching actual behaviour. | P0 | 18B |
| LEG-07 | Payment policy matrix reviewed against current store rules before submission. | P0 | 18B |
| LEG-08 | Accessibility statement for the supporting web pages. | P2 | 18B |

---

## 23. Non-functional requirements

| Area | Target | Verified by |
|---|---|---|
| API read latency | p95 < 300 ms excluding third-party calls | Phase 17 load test |
| API write latency | p95 < 500 ms excluding provider processing | Phase 17 load test |
| API availability | 99.9% monthly for authenticated reads | Phase 19 monitoring |
| Realtime delivery | < 1 s p95 within a region, at documented connection counts | Phase 17 test |
| Feed pagination | bounded pages, no full-history fetch, no unbounded query | Code review + query plans |
| Cold app start | < 2 s to interactive on a mid-tier device, warm < 1 s | Phase 16/17 device measurements |
| Crash-free sessions | ≥ 99.5% before broad rollout | 18C/19 (store telemetry activates at 18B) |
| RPO / RTO | ≤ 15 min / ≤ 4 h for the primary database (assumption A-14) | Restore drill |
| Data integrity | All referential rules enforced by constraints, not application hope | Phase 3 tests |
| Duplicate prevention | Idempotency on every mutation that a client can retry | Phase 3/8/13 tests |
| Accessibility | Screen-reader usable core flows, dynamic type, contrast | Phase 16 audit |
| Internationalisation | No hardcoded locale assumptions in business logic | Phase 16 review |

---

## 24. Cross-cutting product rules

1. **Privacy defaults are protective.** New users are discoverable within the product's defaults, but location precision, availability, check-ins and presence are off or coarse until chosen. Anything that reveals *when and where a person physically is* requires an explicit opt-in.
2. **Permission requests are just-in-time and explained.** No permission is requested during onboarding before the feature that needs it. Denial is a supported path, not an error.
3. **Every list has an empty state, an error state and a loading state** that a user can act on. A spinner that never resolves is a defect.
4. **No dark patterns.** No pre-ticked consents, no hidden unsubscribe, no nagging, no fake urgency, no confirm-shaming on account deletion.
5. **Destructive actions are reversible where possible and explicit where not.** Deletion, leaving a community and cancelling an event all confirm what will happen.
6. **Numbers shown to users are real.** Distance, attendance, membership counts and ratings are computed from records, never decorated.
7. **Two platforms, one truth.** Any divergence between iOS and Android results for the same account is a P0 defect.
8. **Moderation is visible.** Every surface that accepts content offers a report path and every blocking relationship is honoured immediately.
9. **No silent failure.** If a write does not reach the server, the user is told and given a retry; optimistic UI must reconcile.
10. **Offline is a state, not an excuse.** Cached reads are labelled as cached where staleness matters; queued writes show their pending state.

---

## 25. Appendix A — Required activity taxonomy coverage

Seeded in Phase 3 (ACT-02). The taxonomy must be data, must be expandable, and must include at minimum:

| Family | Coverage |
|---|---|
| Gym & strength | general gym training, bodybuilding, strength training, powerlifting, Olympic weightlifting, calisthenics, CrossFit, functional fitness, HYROX, circuits, boot camps |
| Running & endurance | road, trail, sprint, long distance, track & field, walking, hiking, trail hiking, marathon communities, triathlon |
| Mind & flexibility | yoga, Pilates, reformer Pilates, hot yoga, barre, mobility, stretching, meditation-movement classes |
| Combat sports | boxing, Muay Thai, kickboxing, Brazilian Jiu-Jitsu, wrestling, judo, karate, taekwondo, MMA, self-defence |
| Cycling | road, mountain, BMX, indoor, gravel, casual |
| Water sports | swimming, open-water swimming, diving, surfing, paddleboarding, kayaking, rowing, water fitness |
| Team & racquet | football, basketball, rugby, volleyball, tennis, badminton, squash, padel, hockey, cricket, table tennis, netball, ultimate frisbee |
| Other | rock climbing, bouldering, dance fitness, gymnastics, parkour, horse riding, skiing, snowboarding, ice skating, obstacle course, outdoor fitness, adaptive sports, disability-inclusive fitness |

Each node requires: stable slug, display name, parent, sort order, icon key, optional localisation, active/deprecated state.

---

## 26. Appendix B — Launch scope summary

| Priority | Count | Meaning for the v1.0 submission |
|---|---|---|
| P0 | 185 | Must be complete, tested and evidenced |
| P1 | 62 | Target v1.0; may slip to v1.1 only with written owner approval |
| P2 | 6 | Post-launch |
| **Total** | **253** | Across 20 requirement domains, plus 8 explicit exclusions (EXC-01…08) |

Counts verified mechanically against the tables above (2026-12-06).

**Why P0 is large**: at 73% of requirements, P0 is not a discriminator between features — it reflects that a social platform's launch scope is genuinely broad, because safety, deletion, moderation and identity are all launch-blocking by store policy. The owner has confirmed the complete plan is v1, including payments ([`ROADMAP.md`](ROADMAP.md) §6; Q-01), so time-to-submission is a delivery question rather than a scope-demotion one. Nothing is removed from this specification without the owner's decision.

---

## 27. Change log

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-12-06 | Initial baseline derived from the owner's master implementation plan (Parts 1–7). |
