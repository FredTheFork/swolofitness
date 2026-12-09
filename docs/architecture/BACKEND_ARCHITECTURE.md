# SWOLO — Backend Architecture

| | |
|---|---|
| Status | Phase 1.5 — architecture preserved; local-first provider ports and runtime amendment applied |
| Last reviewed | 2026-12-06 |
| Authority | Backend bounded contexts, NestJS module boundaries, table ownership, internal contracts, request lifecycle, events and jobs |
| Companions | [`SYSTEM_ARCHITECTURE.md`](../SYSTEM_ARCHITECTURE.md), [`DATABASE_SCHEMA.md`](../DATABASE_SCHEMA.md), [`API_SPECIFICATION.md`](../API_SPECIFICATION.md), [`INFRASTRUCTURE.md`](INFRASTRUCTURE.md), [`DECISIONS.md`](../DECISIONS.md) |
| Built in | Phase 2 (skeleton), Phase 3 (platform foundations), then each feature phase |

This document is the contract between backend engineers and between modules. If a module needs data it does not own, it calls a published application service or listens to a domain event. It never queries another module's tables.

---

## 1. Shape of the backend

One NestJS codebase, three deployable processes (`ADR-002`):

| Process | Contains | Scales on | State |
|---|---|---|---|
| `api` | HTTP controllers, guards, validation, synchronous application services, webhook ingestion; **two listeners**: member `:3000` and a separate staff/admin app on loopback `:3002` (separate ALB target group in production) | Request rate / CPU | Stateless |
| `realtime` | WebSocket gateway, connection registry, presence, delivery fan-out | Concurrent connections / messages | Connection registry in Redis |
| `worker` | Queue consumers, schedulers, outbox relay, media processing, reconciliation | Queue depth / CPU / memory | Stateless |

```
backend/
  api/                    # Nest bootstrap, HTTP adapters, admin console
  realtime/               # Nest bootstrap, WS gateway
  workers/                # Nest standalone bootstrap, consumers, schedulers
  libs/
    platform/             # config, database, redis, outbox, queue, telemetry, security, clock
    contracts/            # cross-module interfaces and shared value types (no logic)
    <context>/            # the 20 bounded contexts (27 Nest modules)
  test/                   # cross-module integration and permission-matrix harness
```

### 1.1 Runtime baseline

See also [`../PROVIDER_ADAPTERS.md`](../PROVIDER_ADAPTERS.md) for the full port catalogue and [`../LOCAL_DEV_INFRASTRUCTURE.md`](../LOCAL_DEV_INFRASTRUCTURE.md) for the local stack.

- Node.js **24 LTS** (Active LTS at the time of writing; pinned in `.nvmrc` and the container image).
- NestJS current stable major, strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`).
- PostgreSQL current supported major with PostGIS; Redis 7+. Object storage, queues, email, payments, push, places, moderation and secrets are **ports**: local adapters (filesystem, BullMQ, Mailpit, fake, log, fixtures) now; S3/SQS/SES/Stripe/APNs/FCM/licensed providers only after activation (ADR-058, ADR-062).
- Package manager: **pnpm workspaces** with the lockfile as the single source of installed versions and `--frozen-lockfile` in CI (the lockfile exists in the working tree; the initial commit is pending, KI-21).
- Validation: `class-validator` + `class-transformer` with `whitelist`, `forbidNonWhitelisted`, `transform`.
- HTTP adapter: Express (default) unless a measured reason requires Fastify; adapter choice is isolated behind the Nest platform.
- Logging: `pino` through `nestjs-pino`, structured JSON, request-scoped correlation id.
- Telemetry: OpenTelemetry SDK (HTTP, pg, redis, aws-sdk instrumentation) exported via OTLP.

---

### 1.2 Provider ports (no SDKs in domain code)

Application services depend on these interfaces in `libs/platform`:

| Port | Local | Production |
|---|---|---|
| `Database` | PostgreSQL/PostGIS container | RDS PostgreSQL/PostGIS |
| `Cache` | Redis container | ElastiCache Redis |
| `ObjectStorage` | Filesystem + HMAC tickets | S3 + CloudFront |
| `JobQueue` | BullMQ on Redis | SQS + scheduler |
| `Email` | Mailpit SMTP | SES/provider |
| `PaymentProvider` | Fake provider | Stripe/Connect |
| `StoreBillingProvider` | Fake receipts in tests | StoreKit/Play verification |
| `PushProvider` | Log/test adapter | APNs/FCM |
| `CrashReportingProvider` | No-op | Sentry/configured provider |
| `AppAttestationProvider` | Test tokens only | Play Integrity / App Attest |
| `PlacesProvider` | Seeded fixture | Licensed provider |
| `MapStyleProvider` | API-served local style/tiles | Licensed style/tile origin |
| `ModerationProvider` | Deterministic local classifier | Licensed provider |
| `SecretsProvider` | `.env.local` | Secrets Manager |
| `TelemetryExporter` | Console/local collector | CloudWatch/OTel |
| `FeatureFlags` | PostgreSQL table | PostgreSQL table |

Domain/application files may not import `@aws-sdk/*`, `stripe`, `nodemailer`, `firebase-admin`, a maps SDK or `fs`. CI enforces the import boundary. Every adapter passes the same contract suite (ADR-066).

**All 27 modules run on local infrastructure**; the module-by-module check is [`../PROVIDER_ADAPTERS.md`](../PROVIDER_ADAPTERS.md) §10. No module requires AWS or a paid key to boot.

---

## 2. The 27 modules, grouped into 20 bounded contexts

The owner's brief names 27 concerns. Each is a **NestJS module**; closely related modules share a bounded context and a database schema, but keep separate services, controllers and public interfaces so they can be extracted independently later.

| # | NestJS module | Bounded context | Responsibility | Owns tables | Phase |
|---|---|---|---|---|---|
| 1 | `AuthModule` | identity | Registration, credentials, email verification, login, refresh rotation, sessions, logout, password reset, Apple/Google token exchange, account status gate | `session`, `email_verification`, `email_change_request`, `password_reset` | 4 |
| 2 | `UsersModule` | identity | User record, identity providers, devices, consent records, verification states, deactivation, deletion orchestration, export | `user`, `user_identity_provider`, `device`, `consent_record`, `user_verification`, `account_deletion_request`, `account_export_request` | 4 |
| 3 | `ProfilesModule` | profiles | Profile, handle, avatar, bio, location fields, privacy settings, activity interests, training preferences, availability, favourite venues, completeness | `profile`, `profile_privacy`, `user_activity_interest`, `user_training_preference`, `availability_window`, `user_favourite_venue`, `username_history` | 4 |
| 4 | `SocialGraphModule` | social | Follow, connection requests, connections, blocks, mutes, relationship state, mutuals | `follow`, `connection`, `connection_request`, `block`, `mute` | 6 |
| 5 | `TaxonomyModule` | taxonomy | Activity tree, translations, merges, tags, validation of activity references, ETag | `activity_node`, `activity_translation`, `activity_merge`, `activity_tag` | 3 |
| 6 | `VenuesModule` | venues | Venue records, activities, claims, verification, duplicate merge, reports, and radius/bbox search over its own `venue.location` | `venue`, `venue_activity`, `venue_claim`, `venue_report` | 5 |
| 7 | `GeolocationModule` | geolocation | Place search and reverse geocoding adapter, distance-band formatting, provider cache. It does **not** own venue records or run venue radius SQL | `place_query_cache` | 5 |
| 8 | `MatchingModule` | matching | Weighted compatibility scoring, explanations, weight sets, feedback, partner and group search | `match_weight_set`, `recommendation`, `recommendation_feedback` | 6 |
| 9 | `ClubsModule` | communities | Club lifecycle, privacy modes, membership, roles, permission matrix, rules, channels metadata, announcements metadata, milestones | `club`, `club_activity`, `club_rules`, `club_member`, `club_invitation`, `club_role_permission`, `community_channel`, `community_milestone` | 7 |
| 10 | `CrewsModule` | communities | Crew lifecycle, membership, recurring availability, club association | `crew`, `crew_member` | 7 |
| 11 | `EventsModule` | events | Event and series lifecycle, RRULE materialisation, discovery, edits, cancellation, capacity, waitlist, albums | `event_series`, `event`, `event_rsvp`, `event_waitlist_entry`, `event_participant_visibility`, `event_change_log`, `event_album`, `event_album_item` | 8 |
| 12 | `AttendanceModule` | events | Attendance states, check-in at event, no-show recording, post-event participation facts | `event_attendance` | 8 |
| 13 | `MessagingModule` | messaging | Conversations of every type, memberships, messages, attachments, read state, requests, mute/leave, channel permission enforcement | `conversation`, `conversation_member`, `message`, `message_attachment`, `message_reaction`, `message_request` | 9 |
| 14 | `MediaModule` | media | Upload tickets, assets, variants, processing jobs, delivery authorisation, quotas, deletion | `media_asset`, `media_variant`, `media_upload_ticket`, `media_processing_job`, `media_usage` | 3 |
| 15 | `PostsModule` | content | Post creation, visibility, tags, event/club association, feeds, saves, hashtags | `post`, `post_media`, `post_revision`, `save`, `hashtag`, `post_hashtag`, `mention`, `feed_entry`, `announcement_read` | 10 |
| 16 | `CommentsModule` | content | Comments and replies, depth rules, moderation state | `comment` | 10 |
| 17 | `ReactionsModule` | content | Reactions on posts and comments, idempotent toggling. Moments and messages own their own reaction tables | `reaction`, `comment_reaction` | 10 |
| 18 | `CheckInsModule` | checkins | Venue check-ins, proximity verification, expiry, visibility, active status, routine signals | `checkin`, `active_status`, `routine_signal` | 11 |
| 19 | `MomentsModule` | checkins | Moment drafts/publishing, capture mode, prompts, club Moments | `moment`, `moment_media`, `moment_prompt`, `moment_comment`, `moment_reaction` | 11 |
| 20 | `TrainersModule` | trainers | Professional application, verification, profile, photos, services, availability, training communities | `professional_profile`, `professional_qualification`, `professional_photo`, `professional_service`, `professional_availability`, `professional_availability_exception` | 12 |
| 21 | `BookingsModule` | trainers | Booking requests, acceptance, reschedule, cancellation, reviews | `booking`, `booking_review` | 12 |
| 22 | `PaymentsModule` | payments | Products, purchase classification, connected accounts, orders, payments, refunds, subscriptions, entitlements, payouts, disputes, tax records, webhooks, ledger | `product`, `purchase_classification`, `connected_account`, `order`, `payment`, `payment_attempt`, `refund`, `subscription`, `entitlement`, `payout`, `payment_dispute`, `tax_record`, `payment_webhook_event`, `ledger_entry` | 13 |
| 23 | `NotificationsModule` | notifications | Notification records, preferences, quiet hours, push tokens, delivery attempts, email dispatch | `notification`, `notification_preference`, `notification_delivery`, `push_token` | 14 |
| 24 | `SearchModule` | search | Search documents, indexing pipeline, query composition, discovery ranking | `search_document` | 14 |
| 25 | `ModerationModule` | moderation | Reports, cases, screening, decisions, enforcement, appeals, repeat offenders | `report`, `moderation_case`, `case_report`, `moderation_decision`, `enforcement`, `appeal`, `screening_result` | 15 |
| 26 | `AdministrationModule` | administration | Staff identity and roles, MFA, feature flags, audit log, verification queues, operational health, taxonomy tooling | `staff_user`, `staff_session`, `audit_log`, `feature_flag` | 15 |
| 27 | `AnalyticsModule` | analytics | Product event ingest, aggregate views, operational metrics export | `product_event` | 14 |

**Platform tables** (owned by `libs/platform`, not a business module): `outbox_event`, `processed_event`, `idempotency_record`. They are infrastructure, exist in every environment, and are never exposed through a domain service. `idempotency_record` backs the `Idempotency-Key` contract: one unique row per principal and key, returning the original response for 24 hours (`API_SPECIFICATION.md` §6).

**Every table in [`DATABASE_SCHEMA.md`](../DATABASE_SCHEMA.md) appears exactly once in this table or in the platform list.** That is a verification check, not an aspiration.

---

## 3. Responsibilities and non-responsibilities

A module boundary is only real if it states what the module refuses to do.

| Module | Does | Explicitly does **not** |
|---|---|---|
| `AuthModule` | Proves who the caller is; issues and revokes sessions | Decide whether the caller may see a resource; store profile data |
| `UsersModule` | Owns the account record and lifecycle | Authenticate a password; edit a profile; send push |
| `ProfilesModule` | Owns social presentation and privacy settings | Authenticate; decide blocks; compute matching scores; store media bytes |
| `SocialGraphModule` | Owns relationships and block/mute state | Read private content; decide club membership; send notifications directly |
| `TaxonomyModule` | Owns the activity tree and validates activity ids | Decide who can use an activity; render client UI |
| `VenuesModule` | Owns venue identity, location, claims and reports; performs radius/bbox search on its own table | Own events; geocode arbitrary addresses (geolocation does) |
| `GeolocationModule` | Executes provider place search/geocoding; formats distance bands | Own venue records; run SQL against `venue`; expose raw coordinates to clients |
| `MatchingModule` | Scores and explains compatibility from allowed features | Read hidden profile fields; use protected attributes; send messages |
| `ClubsModule` | Owns clubs, roles, membership, rules | Deliver chat messages (messaging does); own posts |
| `CrewsModule` | Owns crews and their membership | Duplicate club roles; deliver chat |
| `EventsModule` | Owns events, series, RSVPs, capacity, waitlist | Record actual attendance (attendance does); process payments |
| `AttendanceModule` | Records who actually attended | Treat an RSVP as attendance; change capacity |
| `MessagingModule` | Owns conversations, messages, read state | Decide whether a user may message another (policy port does); store media bytes |
| `MediaModule` | Owns media objects and processing state | Decide whether a post may reference a media id (content does); serve bytes |
| `PostsModule` | Owns posts, feeds, tags, hashtags | Own comments/reactions tables; skip screening |
| `CommentsModule` | Owns comments and replies | Modify a post's visibility |
| `ReactionsModule` | Owns post and comment reactions | Own Moment or message reactions (their modules do); notify users directly (emits an event) |
| `CheckInsModule` | Owns check-ins, active status, routine signals | Track location continuously; expose live coordinates |
| `MomentsModule` | Owns Moments and their media links | Capture camera frames (client does); bypass content rules |
| `TrainersModule` | Owns professional profile, verification, services, availability | Process payments; own bookings |
| `BookingsModule` | Owns booking lifecycle and reviews | Charge a card; verify a store receipt |
| `PaymentsModule` | Owns products, orders, payments, entitlements, ledger | Decide trainer eligibility (port does); trust a client confirmation |
| `NotificationsModule` | Owns notification records and delivery | Decide whether an event happened; duplicate the source of truth |
| `SearchModule` | Owns search documents and ranking | Read a table it does not own; bypass visibility |
| `ModerationModule` | Owns reports, cases, decisions, enforcement, appeals | Delete content directly without an owner-module operation; act without audit |
| `AdministrationModule` | Staff identity, flags, audit, verification tooling | Read member private content without a moderation case; mutate domain data directly |
| `AnalyticsModule` | Ingests product events and aggregates | Store PII; influence user-visible decisions |

---

## 4. Module dependency graph

```mermaid
flowchart TD
  TX[Taxonomy] --> PR[Profiles]
  ID[Identity] --> PR
  ID --> SO[Social graph]
  SO --> PR
  PR --> MA[Matching]
  SO --> MA
  VE[Venues] --> MA
  TX --> VE
  VE --> GE[Geolocation]
  PR --> CO[Communities]
  TX --> CO
  CO --> EV[Events]
  VE --> EV
  CO --> ME[Messaging]
  EV --> ME
  SO --> ME
  CT[Content] --> MD[Media]
  CO --> CT
  EV --> CT
  CT --> MO[Moderation]
  ME --> MO
  CO --> MO
  VE --> CK[Check-ins]
  CK --> MD
  CK --> MO
  TX --> TR[Trainers]
  VE --> TR
  BK[Bookings] --> TR
  BK --> PA[Payments]
  PR --> PA
  TR --> PA
  EV --> PA
  ID --> NO[Notifications]
  SO --> NO
  EV --> NO
  CT --> NO
  ME --> NO
  MO --> NO
  AD[Administration] --> ALL[(all modules, read-only)]
  AN[Analytics] --> NONE[(no dependencies)]
  SE[Search] --> PORTS[(owner query ports)]
```

Arrows mean "calls a published interface". The graph must stay acyclic. Bookings ↔ Trainers and Bookings/Events ↔ Payments are inverted through `bookings-contracts` and `payments-contracts`: each side consumes the interface, neither imports the other, and only the dominant call direction is drawn. **§4.1 is the complete contract-consumer list.** An inverted seam that would close a cycle — for example Content → Venues through `venues-contracts`, given Venues → Events → Content — is listed in §4.1 but deliberately not drawn. Two legitimate ways to break a cycle, in order of preference:

1. **Dependency inversion through `libs/contracts`.** Both sides depend on an interface package, not on each other. Used for moderation ↔ content, payments ↔ bookings/events, notifications ↔ auth, feature flags ↔ everything.
2. **A domain event.** The producer emits; the consumer reacts asynchronously. Used for search indexing, analytics, notification fan-out, and conversation creation for events and channels.

A direct import between two feature modules that creates a cycle fails CI.

### 4.1 Contract packages

`libs/contracts/*` contains **types and interfaces only** — no Nest decorators, no repositories, no database access. They are the seams that keep the graph acyclic.

| Package | Exposes | Implemented by | Consumed by |
|---|---|---|---|
| `identity-contracts` | `Principal`, `AccountStatus`, `SessionRef` | identity | everything |
| `profiles-contracts` | `ProfileSummary`, `ProfileLookup`, `AvailabilitySummary` | profiles | social, matching, communities, content, trainers |
| `social-contracts` | `RelationshipState`, `BlockPolicy`, `MessagingPermission` | social | profiles, matching, messaging, content, communities |
| `venues-contracts` | `VenueSummary`, `VenueGeoReader` | venues | matching, events, check-ins, content, search |
| `media-contracts` | `MediaReference`, `MediaLookup`, `MediaOwnership` | media | profiles, content, messaging, checkins, trainers |
| `moderation-contracts` | `ScreeningPort`, `ModerationTargetPort`, `EnforcementCheck` | moderation (screening), content/messaging/communities (targets) | content, messaging, moments, trainers |
| `payments-contracts` | `PaymentsFacade`, `PurchaseRail`, `EntitlementLookup` | payments | events, bookings, trainers, profiles (badges) |
| `notifications-contracts` | `NotificationPort`, `EmailPort` | notifications | auth, social, events, messaging, moderation, administration |
| `search-contracts` | `SearchDocumentPort`, `SearchVisibility` | profiles, communities, events, venues, content, trainers | search |
| `feature-flags-contracts` | `FeatureFlagPort` | administration | all processes |
| `taxonomy-contracts` | `ActivityRef`, `ActivityValidation` | taxonomy | profiles, venues, communities, events, trainers |
| `audit-contracts` | `AuditPort`, `AuditEntry` | administration | every staff/mutation-sensitive module |

### 4.2 The rule in practice

```ts
// correct: depend on the interface, not the module
@Injectable()
export class PostPublishService {
  constructor(
    @Inject(SCREENING_PORT) private readonly screening: ScreeningPort,
    @Inject(MEDIA_LOOKUP) private readonly media: MediaLookup,
  ) {}
}

// forbidden: importing another module's repository or entity
import { MediaRepository } from '../../media/internal/media.repository';
```

CI checks:

- `eslint-plugin-boundaries` (or an equivalent dependency-cruiser rule) forbids `libs/<a>/**` importing `libs/<b>/**` unless the edge is in an allow-list.
- A module's `internal/` directory is not exported from its `index.ts`.
- A controller may only be imported by an app bootstrap, never by another module.
- A raw table name outside its owning module fails a grep-based check in review.

---

## 5. Layering inside a module

```
libs/events/
  src/
    index.ts                     # PUBLIC surface: application services + contracts only
    events.module.ts             # Nest wiring
    domain/
      event.entity.ts
      event.policy.ts            # capacity, visibility, cancellation rules
      event.errors.ts
    application/
      event-query.service.ts
      event-command.service.ts
      event-series.service.ts
      ports/                     # interfaces this module needs from others
    infrastructure/
      event.repository.ts        # the only code touching `event` tables
      event.mapper.ts
    api/
      events.controller.ts
      dto/
    events/
      event.published.event.ts
      handlers/
    internal/                    # not exported
```

**Layer rules**

- `domain` has no Nest, no SQL, no HTTP. It is plain TypeScript and is unit-tested without a container.
- `application` orchestrates domain objects and repositories inside a transaction; it may call contract ports.
- `infrastructure` implements repositories and external adapters.
- `api` contains controllers and DTOs; it maps HTTP to application calls and never contains business rules.
- `events` contains domain event definitions and handlers.
- Cross-module calls use `application` services, never `infrastructure`.

---

## 6. Request lifecycle (api process)

```
Request
  → WAF / ALB (TLS, coarse limits)
  → Helmet, CORS (native clients only, no browser origin), body limit 1 MB
  → RequestContextMiddleware        (request id, trace id, start time, principal placeholder)
  → JwtAuthGuard                    (verify access JWT; load principal + account status)
  → CapabilityGuard                 (named capability, resource scope)
  → ValidationPipe                  (whitelist, transform, forbid unknown)
  → IdempotencyInterceptor          (for routes that require it)
  → Controller
  → ApplicationService              (transaction boundary via UnitOfWork)
      → Domain policy
      → Repository (SQL)
      → Outbox append (same transaction)
  → ResponseSerializer              (visibility-filtered DTO, ETag where applicable)
  → ExceptionFilter                 (problem+json, stable code, trace id)
  → AccessLogInterceptor            (status, duration, route template — no bodies)
```

Guards run in a fixed order: **authenticate → authorise → load → filter fields → serialise**. Loading before authorising is how IDOR bugs happen (`SECURITY.md` §4).

### 6.1 Unit of work

- One HTTP request has at most one write transaction. Read-only requests use a read path without an explicit transaction.
- `UnitOfWork.run(async (tx) => { … })` provides the transaction-scoped repositories; repositories never open their own transactions.
- Nested service calls join the existing transaction; a service that needs a separate transaction (e.g. audit that must survive a rollback) uses `UnitOfWork.independent(...)` explicitly and documents why.
- No transaction is held open across an external network call. Provider calls happen before or after the transaction, with an outbox/job in between.
- `statement_timeout` and `idle_in_transaction_session_timeout` are set on every connection.

### 6.2 Transactional outbox

```sql
outbox_event(
  id uuid primary key,
  aggregate_type text not null,
  aggregate_id uuid not null,
  event_type text not null,
  event_version int not null,
  payload jsonb not null,
  trace_id text,
  occurred_at timestamptz not null,
  published_at timestamptz,
  attempts int not null default 0,
  last_error text
)
```

- Written in the same transaction as the state change. A committed state change without its event is impossible.
- The worker's outbox relay claims rows with `FOR UPDATE SKIP LOCKED`, publishes to SNS, and marks `published_at`.
- Consumers are at-least-once. Each consumer records `(consumer, event_id)` in `processed_event` inside its own transaction, so a redelivery is a no-op.
- Payloads are versioned and additive; a consumer must ignore unknown fields.
- An event that fails repeatedly goes to a dead-letter queue and raises an alert; it is never silently dropped.

### 6.3 Queues

| Queue | Producer | Consumer | Idempotency key |
|---|---|---|---|
| `media.process` | media | worker | `media_id + kind` |
| `media.sweep` | scheduler | worker | run id |
| `notifications.push` | notifications | worker | `notification_id + channel` |
| `notifications.email` | notifications | worker | `notification_id` |
| `search.index` | outbox relay | worker | `entity_type + entity_id + version` |
| `moderation.screen` | content/messaging/media | worker | `target_type + target_id + content_hash` |
| `payments.webhook` | API webhook endpoint | worker | `provider + provider_event_id` |
| `payments.reconcile` | scheduler | worker | run id |
| `analytics.ingest` | api | worker | `event_id` |
| `maintenance.retention` | scheduler | worker | run id |

Each queue has a DLQ, a visibility timeout tuned to its work, and a maximum receive count. A message is never deleted before its handler commits.

---

## 7. Authentication and authorisation

### 7.1 Member realm

- `JwtAuthGuard` verifies the access JWT with `jose`, checking `iss`, `aud`, `exp`, `typ` and `kid`. Keys rotate via a key set; the current and previous key are accepted during overlap.
- Claims are only `sub`, `sid`, `iat`, `exp`, `typ`. Roles, status and entitlements are loaded per request from the session cache backed by the database (`ADR-008`).
- `AccountStatusGuard` rejects `suspended`, `banned`, `deactivated` and `deleted` for mutating routes; read routes apply the status-specific concealing rules.
- Session validity is cached in Redis for a short TTL and invalidated on logout, ban, password change and refresh-token reuse.

### 7.2 Capability model

A capability is a named permission evaluated in a resource scope:

```ts
@RequireCapability('club.post.create', { scope: 'club', param: 'clubId' })
```

| Capability family | Examples |
|---|---|
| Profile | `profile.update.self`, `profile.privacy.update` |
| Social | `social.follow`, `social.block`, `social.message` |
| Community | `club.manage`, `club.member.invite`, `club.channel.create`, `crew.manage` |
| Events | `event.create`, `event.manage`, `event.attendance.record` |
| Content | `post.create`, `comment.create`, `post.delete.own`, `post.delete.moderate` |
| Professional | `professional.apply`, `professional.service.publish`, `booking.accept` |
| Payments | `order.create`, `subscription.manage` |
| Moderation | `moderation.case.review`, `moderation.decision.issue`, `moderation.appeal.resolve` |
| Administration | `staff.manage`, `flag.manage`, `taxonomy.manage`, `venue.verify` |

Evaluation order: **principal status → scope membership → role permission → resource state → block/visibility**. The result is a `VisibilityDecision` (`allowed`, `denied`, `concealed`), and `concealed` is returned as `404`.

### 7.3 Staff realm

- Staff authenticate against `staff_user`, not `user`. A staff member may also have a member account, but the two are never the same principal.
- Separate JWT audience (`swolo-admin`), separate signing key (`STAFF_JWT_SIGNING_KEY`), 30-minute lifetime, `mfa: true` claim required.
- TOTP MFA is mandatory; enrolment is completed before the account can act. Recovery codes are hashed.
- Admin routes are served on the admin listener/host only (`127.0.0.1:3002` locally; admin host and separate ALB target group to port 3002 in production), behind WAF IP allow-listing where practical, with a strict CSP and no public links.
- Every mutation writes an `audit_log` row in the same transaction, including before/after state and a reason.
- **Bootstrap**: the first staff account is created by a CLI command (`pnpm staff:create --email … --role owner_admin`) run by an operator with database access. It prints a one-time password and forces MFA enrolment at first login. No default credentials exist in any environment (see §14).

### 7.4 Object-level authorisation

Every query that returns user-owned data takes the principal, not just an id:

```ts
// repository signature — the principal cannot be forgotten
findVisibleEvent(eventId: EventId, viewer: Viewer): Promise<EventRecord | null>
```

A repository method that takes only an id is allowed only for internal, already-authorised call sites and is marked `@internal`. Review rejects a controller that passes a path id straight to such a method.

---

## 8. Validation, errors and serialisation

- DTOs are classes with explicit validators; no `Partial<Entity>` bodies; no spread of a request body into a repository call.
- Unknown fields are rejected (`forbidNonWhitelisted`), preventing mass assignment.
- Identifiers are validated as UUIDs; cursor strings are opaque and decoded with a signature check.
- Every error is a domain error (`EventFullError`, `BookingConflictError`, `BlockedError`) mapped by a filter to the register in `API_SPECIFICATION.md` §4.3. No controller throws a raw `Error` with a message that reaches the client.
- `problem+json` includes `type`, `title`, `status`, `code`, `detail`, `instance`, `trace_id` and field errors.
- Database constraint violations are translated: unique violation → `409 conflict`; exclusion violation → `409 booking_conflict`; FK violation → `409` or `422` depending on the caller's intent, never `500`.
- Serialisation is explicit: each module has a response mapper that takes the viewer and returns only permitted fields. There is no "return the entity" path.

---

## 9. Cross-module flows

### 9.1 Join an event (capacity-safe)

```
POST /v1/events/{id}/rsvp
  → EventsController → EventCommandService.join(eventId, principal)
  → UnitOfWork:
      SELECT … FROM event WHERE id = $1 FOR UPDATE
      assert visible, published, not cancelled, not started
      participantCount = COUNT(DISTINCT user_id) from active RSVP + attendance
      if state = going and capacity full → if waitlist: insert waitlist entry, else EventFullError
      upsert event_rsvp(state)
      append outbox: rsvp.created
  → 200/201 with viewer-specific event state
  → worker: notification fan-out, search document refresh
```

### 9.2 Send a message

```
POST /v1/conversations/{id}/messages (Idempotency-Key)
  → MessagingController
  → MessagingCommandService.send()
      → SocialGraph MessagingPermission port (block/mute/policy)
      → conversation membership check
      → UnitOfWork: lock conversation row, seq = last_message_seq + 1,
        insert message, update last_message_seq, insert outbox message.created
  → 201 message
  → realtime: Redis publish conversation:{id} → fan-out to members
  → worker: push notification per recipient preference
```

### 9.3 Publish a post with media

```
POST /v1/posts
  → PostsController
  → PostsCommandService.create()
      → MediaLookup: every media id is owned by the author and status=ready
      → ScreeningPort: text + media moderation state
      → visibility check: club membership / event participation / connection
      → UnitOfWork: insert post, post_media, hashtags, mentions, outbox post.published
  → 201 post
  → worker: search index, feed fan-out (if materialised), notification for mentions
```

### 9.4 Book and pay for a session

```
POST /v1/orders          → PaymentsFacade.createOrder(productId, principal)
                             → purchase_classification decides StoreKit / Play / Stripe
POST /v1/bookings        → BookingsCommandService.request()
                             → Trainers availability check
                             → PaymentsFacade.assertPaidOrAuthorised(orderId)
                             → UnitOfWork: insert booking (exclusion constraint protects overlap)
POST /v1/webhooks/stripe → signature verify → enqueue payment event → worker reconciles
                             → payment.succeeded → entitlement granted → booking confirmed
```

No client ever confirms a payment. A booking that requires payment stays `pending_payment` until the server-verified webhook or store verification grants the entitlement.

---

## 10. Data ownership in practice

- A module's repository is the only code with SQL against its tables. A reporting query that spans domains uses a read model owned by the consuming module, refreshed by events — not a join across another module's tables.
- The first cross-domain read model is `search_document` (owned by search), written from events and from owner query ports.
- `feed_entry` is owned by content and is the only materialised fan-out in v1; if the home feed stays pull-based, it remains unused rather than half-maintained.
- Foreign keys across bounded contexts are allowed **in the database** (integrity is a database concern) but are never navigated in code outside the owning module. Example: `post.club_id` references `club.id`, but Posts calls `ClubsModule.getPublicSummary()` rather than joining `club`.
- Cross-context deletes are coordinated by events and explicit service calls, never by `ON DELETE CASCADE` across a boundary.

---

## 11. Caching

| Key pattern | Contents | TTL | Invalidation |
|---|---|---|---|
| `v1:session:{sid}` | principal status, account status | 30 s | explicit on logout/ban/refresh reuse |
| `v1:profile:{userId}:summary` | public summary | 5 min | on profile update event |
| `v1:taxonomy:{version}` | full tree | 24 h | version bump |
| `v1:event:{id}:viewer:{uid}` | near-real-time event state | 10 s | on RSVP/capacity change |
| `v1:ratelimit:{scope}:{key}` | token bucket | window | expiry |
| `v1:presence:{userId}` | last-seen, online | 60 s | heartbeat |
| `v1:idempotency:{principal}:{key}` | response hash | 24 h | expiry |

Rules:

- Redis is never the only copy of a business fact (`ADR-005`). A cache miss must be recoverable from PostgreSQL.
- Cache keys include the environment and a schema version, so a deploy cannot read a stale shape.
- Authorisation decisions are cached only as a short-lived hint, and every mutation re-evaluates from the database.
- Invalidation is event-driven where it matters (ban, block, membership change) and TTL-based where a short lie is acceptable (profile summary).

---

## 12. Background work and schedulers

| Job | Schedule | Guard |
|---|---|---|
| Check-in expiry | every minute | `pg_try_advisory_lock` per job name |
| Waitlist offer expiry and promotion | every minute | advisory lock |
| Event reminders (24 h / 1 h) | every 5 minutes | idempotent notification key |
| Recurring event materialisation | hourly, horizon 90 days | advisory lock + unique `(series_id, instance_local_date)` |
| Media orphan sweep | daily | advisory lock |
| Retention and deletion completion | daily | advisory lock + audit |
| Payment reconciliation | hourly | provider idempotency |
| Search reindex drift check | daily | advisory lock |
| Backup verification | daily (18C production; local dump/restore check in Phase 3) | infra job |
| Outbox relay | continuous | `FOR UPDATE SKIP LOCKED` |

Every scheduler is safe to run on multiple replicas: the advisory lock ensures one runner, and the work itself is idempotent if the lock is lost mid-run.

---

## 13. Performance and scale rules

1. Every list endpoint is cursor-paginated with a bounded `limit`; no offset pagination and no unbounded `findMany`.
2. Every list query has a supporting index, named in `DATABASE_SCHEMA.md` §18, and an `EXPLAIN (ANALYZE, BUFFERS)` capture in the phase evidence.
3. N+1 is prevented at the query-service layer: related summaries are fetched in batches (`WHERE id = ANY($1)`), not per row.
4. Expensive aggregates (member counts, reaction counts) are maintained transactionally or by an idempotent counter update, never `COUNT(*)` on a hot path.
5. Media never passes through the API; only presigned URLs and metadata do.
6. Search queries are bounded by type, limit and visibility before ranking.
7. Geospatial queries use GiST indexes and a bounding box before `ST_DWithin`; a radius query without a bbox prefilter is rejected in review.
8. `max_connections` is sized per process; each process has its own pool, and the total stays below the database limit with headroom.
9. Heavy CPU work (image/video) never runs in the API process (`ADR-011`).

---

## 14. Staff bootstrap and the single-moderator decision

The owner approved starting with **one moderator account**. That is a valid beta operating model, and it is implemented without weakening the production design:

- `staff_user` and `staff_session` are separate from member identity (`SAF-11`).
- The first account is created by a CLI command, not a seed script in production, and not a hardcoded credential in the repository.
- Local/closed-test seed creates `moderator@swolo.local` with a password read from `SEED_MODERATOR_PASSWORD`; if the variable is absent, the script generates a random password and prints it once. It is never committed, never logged by the app, and never reused in production.
- MFA is mandatory in `closed-test` and production; local development may disable it behind an explicit `AUTH_ALLOW_STAFF_MFA_BYPASS=true` flag that is refused when `APP_ENV=production` (ADR-063).
- A single moderator means some decisions (permanent bans, appeals of their own decisions) have a conflict-of-interest risk. The system records the actor and requires a written reason; a second reviewer is a role capability that can be added without schema change. This is recorded as `RISK-35` and revisited before public launch (`Q-04`).
- Every action is auditable and reversible where the domain allows it.

---

## 15. Testing the backend

| Test type | Scope | Tool |
|---|---|---|
| Domain unit | Policies: capacity, visibility, RRULE, scoring, purchase rail | Jest/Vitest |
| Repository integration | Real PostgreSQL + PostGIS; constraints, transactions, locks | Testcontainers |
| API integration | Booted Nest app, real guards, real database | Supertest |
| Permission matrix | Actor × action × resource state, three-valued assertions | Table-driven per module |
| Contract | Response validates against OpenAPI; generated client builds | Spectral/Redocly + schema validator |
| Consumer | Event handler is idempotent and tolerates unknown fields | In-memory queue + duplicate delivery |
| Failure | DB/Redis/provider failures, timeouts, duplicate webhooks | Fault injection |
| Architecture | Import boundaries, no cross-module table access | dependency-cruiser / ESLint |
| Performance | Query plans, p95 on seeded dataset | k6 + EXPLAIN capture |

A module is not accepted until its permission matrix includes every route it adds and every relationship state that can reach it (`TESTING.md` §4).

---

## 16. Extraction path (why this is a modular monolith, not a pile)

Each module can become a service without a rewrite because:

- It owns its tables and exposes an application interface.
- It communicates through contracts or events, not shared transactions across boundaries.
- Its controllers live in `api/` and can be mounted in a separate process.
- Its jobs consume from queues with idempotent handlers.

The likely first extractions, if measurement demands them: `media` (CPU-heavy), `search` (query-heavy), `notifications` (fan-out), `realtime` (already separate). None is planned for v1; each requires an ADR and measured pressure (`SYSTEM_ARCHITECTURE.md` §17).

---

## 17. Module acceptance checklist

Before a module is marked complete in any phase:

- [ ] Tables created by migration, with constraints and indexes named per `CONVENTIONS.md`
- [ ] Repository is the only SQL; no cross-module table access
- [ ] Application service methods take a `Principal` or explicit `Viewer`
- [ ] Capability checks on every mutating route; visibility checks on every read
- [ ] DTO validation rejects unknown fields
- [ ] Domain errors map to the error register; no 500 for a user error
- [ ] Outbox event emitted for every fact another module needs
- [ ] Idempotency on every retryable mutation
- [ ] Permission-matrix tests cover allowed/denied/concealed
- [ ] Contract updated and response schema validated
- [ ] `EXPLAIN` captured for every list query
- [ ] Audit entries for staff and destructive actions
- [ ] Documentation updated in the same change (`AGENTS.md` §7)

---

## 18. Open items affecting the backend

| Item | Impact | Owner |
|---|---|---|
| Identity provider confirmed as self-hosted (`ADR-007`, now Accepted) | Removes a hosted-IdP dependency; Phase 4 owns credential security | Owner approved by delegation |
| Stripe account and live keys (DEP-10) | Phase 13 uses the fake provider; Stripe test at 18B, live at 18C | Owner |
| Moderation provider (`Q-05`, DEP-09) | `ScreeningPort` has a local deterministic adapter; licensed provider at 18C | Owner |
| Transactional email provider (`Q-12`, DEP-08) | `EmailPort` uses Mailpit locally; production provider at 18C | Owner |
| Places provider (`Q-10`, DEP-06) | `GeolocationModule` uses a seeded fixture locally; licensed provider at 18C. Clients use MapKit on iOS and MapLibre on Android (ADR-068) | Owner |
| Primary domain (`Q-09`) | Hosts, CORS, cookies (admin only), links — 18B | Owner |
| Search engine threshold (`ADR-014`) | PostgreSQL FTS until measured otherwise | Engineering |
