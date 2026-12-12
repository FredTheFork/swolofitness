# SWOLO — Database Schema and Physical Migrations

| | |
|---|---|
| Status | Phases 3–15 physical schema implemented (`0001`–`0026`); migrations are the authority |
| Last reviewed | 2026-12-08 |
| Engine | PostgreSQL (current supported major) with PostGIS, `pg_trgm`, `btree_gist`, `citext`, `pgcrypto` |
| Authority | Entities, primary keys, foreign keys, relationships, ownership, constraints, indexes, retention hooks |
| Companions | [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md), [`API_SPECIFICATION.md`](API_SPECIFICATION.md), [`PRIVACY.md`](PRIVACY.md), [`DECISIONS.md`](DECISIONS.md) |

This document began as the preliminary entity model and is now reconciled with the physical schema. Numbered migrations in `backend/db/migrations/` are the physical truth; this document is updated in the same change whenever they diverge. Every entity below appears exactly once in the module ownership table in [`BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md) §2. The register below remains the conceptual model; §23.1 records physical deviations and verification evidence.

---

## 1. Conventions

| Concern | Rule |
|---|---|
| Primary keys | `uuid` generated in the application as **UUIDv7** (time-ordered), never sequential integers exposed to clients (`ADR-017`) |
| Naming | `snake_case`; singular table names (`user`, `event`), join tables named for the relationship (`club_member`) |
| Timestamps | `timestamptz`, stored UTC; `created_at`/`updated_at` on every mutable table; `deleted_at` only where soft delete is genuinely required |
| Money | integer minor units + ISO-4217 `currency_code`; never floats; never a bare amount without a currency |
| Geography | `geography(Point,4326)` for worldwide correctness; GiST indexes; distances computed by PostGIS, not the application |
| Enumerations | lookup tables for sets the UI references and may extend (roles, reasons, statuses); `CHECK` constraints for small, stable sets |
| Text identity | `citext` (or a `lower()` unique index) for `user.email` and `profile.username` |
| Free text | length caps enforced by `CHECK`, matching the API contract limits |
| Deletion | hard delete by default; soft delete only for legal, moderation or audit purpose |
| Audit columns | `created_by`/`updated_by` on administrative tables; immutable `audit_log` for every staff action |
| Tenancy | single platform; multi-region by column (`country_code`, `timezone`), not by database |
| Ownership | one module owns each table; no module reads another's tables (see §4) |
| Foreign keys | real FKs, `ON DELETE RESTRICT` by default; `CASCADE` only where the child has no independent meaning; never across an audited boundary |
| Derived data | a value is stored twice only when the duplication is transactional and documented (e.g. `club.member_count`); otherwise compute it |

---

## 2. Relationship overview

The model has five clusters that meet at `user`, `venue`, `event` and `club`. These diagrams show cardinality, not every column.

### 2.1 Identity, profiles and social graph

```mermaid
erDiagram
  USER ||--o{ USER_IDENTITY_PROVIDER : "has"
  USER ||--o{ SESSION : "authenticates"
  USER ||--o{ DEVICE : "registers"
  USER ||--o| PROFILE : "presents as"
  USER ||--o| PROFILE_PRIVACY : "controls"
  USER ||--o{ CONSENT_RECORD : "consents"
  USER ||--o{ USER_ACTIVITY_INTEREST : "prefers"
  USER ||--o{ AVAILABILITY_WINDOW : "available"
  USER ||--o{ USER_FAVOURITE_VENUE : "saves"
  USER ||--o{ USERNAME_HISTORY : "renames"
  USER ||--o{ FOLLOW : "follows"
  USER ||--o{ CONNECTION_REQUEST : "requests"
  USER ||--o{ BLOCK : "blocks"
  USER ||--o{ MUTE : "mutes"
  USER ||--o{ ACCOUNT_DELETION_REQUEST : "requests"
  USER ||--o{ ACCOUNT_EXPORT_REQUEST : "exports"
  USER ||--o{ USER_VERIFICATION : "verifies"
```

### 2.2 Taxonomy, venues, communities and events

```mermaid
erDiagram
  ACTIVITY_NODE ||--o{ ACTIVITY_NODE : "parent of"
  ACTIVITY_NODE ||--o{ ACTIVITY_TRANSLATION : "translated"
  ACTIVITY_NODE ||--o{ VENUE_ACTIVITY : "offered at"
  VENUE ||--o{ VENUE_ACTIVITY : "offers"
  VENUE ||--o{ VENUE_CLAIM : "claimed"
  VENUE ||--o{ VENUE_REPORT : "reported"
  VENUE ||--o{ EVENT : "hosts"
  CLUB ||--o{ CLUB_MEMBER : "has"
  CLUB ||--o{ CLUB_INVITATION : "invites"
  CLUB ||--o{ COMMUNITY_CHANNEL : "owns"
  CLUB ||--o{ CREW : "may contain"
  CREW ||--o{ CREW_MEMBER : "has"
  CLUB ||--o{ EVENT : "organises"
  CREW ||--o{ EVENT : "organises"
  EVENT_SERIES ||--o{ EVENT : "materialises"
  EVENT ||--o{ EVENT_RSVP : "has"
  EVENT ||--o{ EVENT_WAITLIST_ENTRY : "queues"
  EVENT ||--o{ EVENT_ATTENDANCE : "records"
  EVENT ||--o{ EVENT_ALBUM : "collects"
  EVENT_ALBUM ||--o{ EVENT_ALBUM_ITEM : "contains"
```

### 2.3 Messages, media and content

```mermaid
erDiagram
  CONVERSATION ||--o{ CONVERSATION_MEMBER : "includes"
  CONVERSATION ||--o{ MESSAGE : "contains"
  MESSAGE ||--o{ MESSAGE_ATTACHMENT : "attaches"
  MESSAGE ||--o{ MESSAGE_REACTION : "reacted to"
  MEDIA_ASSET ||--o{ MEDIA_VARIANT : "renders"
  MEDIA_ASSET ||--o{ MEDIA_UPLOAD_TICKET : "authorises"
  MEDIA_ASSET ||--o{ MEDIA_PROCESSING_JOB : "processes"
  MEDIA_ASSET ||--o{ MEDIA_USAGE : "referenced by"
  POST ||--o{ POST_MEDIA : "contains"
  POST ||--o{ POST_REVISION : "edited as"
  POST ||--o{ COMMENT : "commented on"
  POST ||--o{ REACTION : "reacted to"
  COMMENT ||--o{ COMMENT_REACTION : "reacted to"
  POST ||--o{ POST_HASHTAG : "tagged"
  HASHTAG ||--o{ POST_HASHTAG : "appears in"
  USER ||--o{ MOMENT : "captures"
  MOMENT ||--o{ MOMENT_MEDIA : "contains"
  MOMENT ||--o{ MOMENT_REACTION : "reacted to"
  MOMENT_PROMPT ||--o{ MOMENT : "prompts"
```

### 2.4 Check-ins, trainers and commerce

```mermaid
erDiagram
  USER ||--o{ CHECKIN : "checks in"
  VENUE ||--o{ CHECKIN : "receives"
  USER ||--o{ ACTIVE_STATUS : "sets"
  USER ||--o{ ROUTINE_SIGNAL : "derives"
  USER ||--o| PROFESSIONAL_PROFILE : "professionally is"
  PROFESSIONAL_PROFILE ||--o{ PROFESSIONAL_QUALIFICATION : "holds"
  PROFESSIONAL_PROFILE ||--o{ PROFESSIONAL_SERVICE : "offers"
  PROFESSIONAL_PROFILE ||--o{ PROFESSIONAL_AVAILABILITY : "available"
  PROFESSIONAL_SERVICE ||--o{ BOOKING : "booked as"
  BOOKING ||--o| BOOKING_REVIEW : "reviewed by"
  PRODUCT ||--o{ ORDER : "ordered as"
  ORDER ||--o{ PAYMENT : "paid by"
  PAYMENT ||--o{ REFUND : "refunded"
  PAYMENT ||--o{ PAYMENT_DISPUTE : "disputed by"
  ORDER ||--o{ TAX_RECORD : "taxed as"
  PAYMENT ||--o{ TAX_RECORD : "taxed as"
  USER ||--o{ SUBSCRIPTION : "subscribes"
  USER ||--o{ ENTITLEMENT : "entitled"
  USER ||--o| CONNECTED_ACCOUNT : "onboarded as"
  CONNECTED_ACCOUNT ||--o{ PAYOUT : "paid out"
  PAYMENT ||--o{ LEDGER_ENTRY : "recorded as"
```

### 2.5 Matching, moderation, notifications, platform

```mermaid
erDiagram
  USER ||--o{ RECOMMENDATION : "receives"
  MATCH_WEIGHT_SET ||--o{ RECOMMENDATION : "scores with"
  RECOMMENDATION ||--o{ RECOMMENDATION_FEEDBACK : "receives"
  USER ||--o{ NOTIFICATION : "receives"
  USER ||--o{ NOTIFICATION_PREFERENCE : "configures"
  NOTIFICATION ||--o{ NOTIFICATION_DELIVERY : "delivered by"
  USER ||--o{ PUSH_TOKEN : "registers"
  USER ||--o{ REPORT : "files"
  REPORT ||--o{ CASE_REPORT : "grouped into"
  MODERATION_CASE ||--o{ CASE_REPORT : "contains"
  MODERATION_CASE ||--o{ MODERATION_DECISION : "decided by"
  MODERATION_DECISION ||--o{ APPEAL : "appealed"
  USER ||--o{ ENFORCEMENT : "subject to"
  STAFF_USER ||--o{ STAFF_SESSION : "authenticates"
  STAFF_USER ||--o{ AUDIT_LOG : "acts in"
```

---

## 3. Entity register

Format: **table** — primary key; the foreign keys that define its relationships; owning module; the non-obvious rule. Column detail for each domain follows in §5–§19. Every row is a real table to be created in Phase 3.

### 3.1 Identity — `AuthModule`, `UsersModule` (11 tables)

| Table | PK | Key FKs / relationships | Owner | Notes |
|---|---|---|---|---|
| `user` | `id` | — | Users | `email citext unique`; `password_hash` nullable for social-only; `status`; `date_of_birth date`; DOB never selected by a member-facing query — `age_band` is **computed at read time**, not a generated column (PostgreSQL cannot generate from `CURRENT_DATE`) |
| `user_identity_provider` | `id` | `user_id → user.id` | Users | unique `(provider, provider_subject)`; provider ∈ apple/google/password |
| `session` | `id` | `user_id → user.id`, `device_id → device.id` | Auth | `refresh_token_hash unique`; `family_id`; `revoked_at`; reuse of a rotated token revokes the family |
| `device` | `id` | `user_id → user.id` | Users | installation id, platform, app version, locale, timezone, `push_enabled`; **tokens live in `push_token`, not here** |
| `email_verification` | `id` | `user_id → user.id` | Auth | `token_hash unique`; single use; short TTL |
| `email_change_request` | `id` | `user_id → user.id` | Auth | new address, token hash, old-address notification timestamp (`IDN-07`) |
| `password_reset` | `id` | `user_id → user.id` | Auth | `token_hash unique`; single use; expiry; consumed_at |
| `consent_record` | `id` | `user_id → user.id` | Users | append-only; `(consent_type, version)`; withdrawn_at; never updated in place |
| `user_verification` | `id` | `user_id → user.id` | Users | type, status, reviewed_by, expires_at; evidence linked through `media_usage`, not an array column |
| `account_deletion_request` | `id` | `user_id → user.id` | Users | `scheduled_for`, `completed_at`, `source` (app/web), `reason_code` |
| `account_export_request` | `id` | `user_id → user.id`, `archive_media_id → media_asset.id` | Users | archive is an expiring object, never emailed; `state`, `expires_at` |

### 3.2 Profiles — `ProfilesModule` (7 tables)

| Table | PK | Key FKs / relationships | Owner | Notes |
|---|---|---|---|---|
| `profile` | `user_id` | `user_id → user.id` | Profiles | 1:1 with user; `username citext unique`; display name, bio, city/region/country, IANA timezone, `profile_completeness` |
| `profile_privacy` | `user_id` | `user_id → user.id` | Profiles | one row per user; defaults protective; discoverability, messaging policy, availability/check-in/presence visibility, matching opt-out, routine learning |
| `user_activity_interest` | `(user_id, activity_node_id)` | both FKs | Profiles | `experience_level`, `is_favourite` |
| `user_training_preference` | `user_id` | `user_id → user.id` | Profiles | intensity, environment, group size, social intent, frequency, partner preference |
| `availability_window` | `id` | `user_id → user.id` | Profiles | weekday + local start/end + IANA zone; `kind` recurring/override; `valid_from/to`; DST preserved (`ADR-024`) |
| `user_favourite_venue` | `(user_id, venue_id)` | both FKs | Profiles | `visibility` enum; never public by default |
| `username_history` | `id` | `user_id → user.id` | Profiles | previous/new username; retained for impersonation investigation, never public |

### 3.3 Social graph — `SocialGraphModule` (6 tables)

| Table | PK | Key FKs / relationships | Owner | Notes |
|---|---|---|---|---|
| `follow` | `(follower_id, followee_id)` | both → `user.id` | Social | `CHECK (follower_id <> followee_id)` |
| `connection` | `(user_a_id, user_b_id)` | both → `user.id` | Social | stored once with `CHECK (user_a_id < user_b_id)`; unique pair; distinct from follow |
| `connection_request` | `id` | requester/recipient → `user.id` | Social | `status`; partial unique index on pending pairs in both directions |
| `block` | `(blocker_id, blocked_id)` | both → `user.id` | Social | directional storage, **bidirectional enforcement** on read (`SECURITY.md` §5) |
| `follow_request` | `id` | requester/target → `user.id` | Social | pending/accepted/declined/withdrawn; partial unique index on a pending pair; used when the target requires follower approval |
| `mute` | `(user_id, muted_user_id)` | both → `user.id` | Social | content suppression only; optional expiry |

### 3.4 Activity taxonomy — `TaxonomyModule` (4 tables)

| Table | PK | Key FKs / relationships | Owner | Notes |
|---|---|---|---|---|
| `activity_node` | `id` | `parent_id → activity_node.id`, `merged_into_id → activity_node.id` | Taxonomy | one self-referencing tree; `node_type` category/subcategory/specialisation; unique slug; materialised `path`; active flag. **No separate category/subcategory tables** — eight modules need one FK target |
| `activity_translation` | `(activity_node_id, locale)` | `activity_node_id` | Taxonomy | localised display name |
| `activity_merge` | `id` | from/to → `activity_node.id` | Taxonomy | permanent redirect trail (`ACT-03`) |
| `activity_tag` | `id` | — | Taxonomy | organiser free tags, moderated; separate namespace from the tree |

### 3.5 Venues and geolocation — `VenuesModule`, `GeolocationModule` (10 tables)

| Table | PK | Key FKs / relationships | Owner | Notes |
|---|---|---|---|---|
| `venue` | `id` | `merged_into_id → venue.id` | Venues | unique slug; address components; `location geography(Point,4326)`; GiST; claim/verification status; timezone; contact details |
| `venue_activity` | `(venue_id, activity_node_id)` | both FKs | Venues | many-to-many |
| `venue_claim` | `id` | `venue_id`, `user_id` | Venues | evidence via `media_usage`; status/reviewer |
| `venue_report` | `id` | `venue_id`, `reporter_id` | Venues | enters the moderation queue (`VEN-10`) |
| `venue_announcement` | `id` | venue, author | Venues | manager-authored title/body with optional expiry; loaded in venue detail |
| `venue_manager` | `(venue_id, user_id)` | venue, user, granting staff | Venues | owner/manager; created only by an approved claim or staff action |
| `venue_merge` | `id` | source/target venue, staff | Venues | immutable merge trail; source venue is retained inactive with `merged_into_id` |
| `club_venue` | `(club_id, venue_id)` | club, venue | Venues | many-to-many training locations; first is primary |
| `profile_location` | `user_id` | user | Geolocation | deliberately coarsened home point (or town with no point), source and accuracy; never returned to another member; distance band only |
| `place_query_cache` | `id` | — | Geolocation | provider, query hash, response, expiry; no personal data; used within provider terms |

**No user location track exists.** The only retained user geo data is `profile_location` (a coarsened area, never a device fix) and a coarsened check-in location with expiry (`ADR-027`).

### 3.6 Communities — `ClubsModule`, `CrewsModule` (10 tables)

| Table | PK | Key FKs / relationships | Owner | Notes |
|---|---|---|---|---|
| `club` | `id` | `created_by → user.id` | Clubs | unique slug; `privacy_mode`; `approval_required`; `member_count` maintained transactionally; operating area + optional location |
| `club_activity` | `(club_id, activity_node_id)` | both FKs | Clubs | |
| `club_rules` | `(club_id, version)` | `club_id` | Clubs | immutable versions; acceptance recorded per member |
| `club_member` | `(club_id, user_id)` | both FKs | Clubs | `role`, `status` (invited/requested/active/suspended/banned), `rules_accepted_version`, `joined_at` |
| `club_invitation` | `id` | club, inviter, invitee | Clubs | expiry; status |
| `club_role_permission` | `(role, permission_key)` | — | Clubs | data-driven permission matrix; `allowed boolean` (`CLB-04/05`) |
| `community_channel` | `id` | `club_id` nullable, `crew_id` nullable, `conversation_id → conversation.id` nullable | Clubs | `CHECK` exactly one parent; `kind`, `visibility`, `is_archived`; messaging sets `conversation_id` |
| `crew` | `id` | `club_id` nullable, `created_by`, `activity_node_id` | Crews | optional club association; standalone by default (`CLB-12`) |
| `crew_member` | `(crew_id, user_id)` | both FKs | Crews | role/status |
| `community_milestone` | `id` | `club_id`/`crew_id` (exactly one), `kind`, `achieved_at`, `payload` | Clubs | computed from real records; never individual performance |

### 3.7 Events and attendance — `EventsModule`, `AttendanceModule` (9 tables)

| Table | PK | Key FKs / relationships | Owner | Notes |
|---|---|---|---|---|
| `event_series` | `id` | organiser, club, crew | Events | `rrule`, IANA `timezone`, `local_start_time`, duration, `starts_on`/`ends_on`; recurrence in local wall clock (`ADR-023`) |
| `event` | `id` | `series_id`, organiser, club, crew, `venue_id`, `activity_node_id`, `product_id` | Events | `starts_at timestamptz` **and** `instance_local_date`; unique `(series_id, instance_local_date)`; `meeting_point geography`; `capacity`; `waitlist_enabled`; `join_policy`; `status`; `is_open_invite`; **price lives on `product`, not here** |
| `event_rsvp` | `id` | event, user | Events | unique `(event_id, user_id)`; state going/interested/maybe/not_going/requested |
| `event_waitlist_entry` | `id` | event, user | Events | unique `(event_id, user_id)`; unique `(event_id, position)`; `offer_expires_at` |
| `event_participant_visibility` | `(event_id, user_id)` | both FKs | Events | `visible_to_others`; default depends on event visibility (`EVT-14`) |
| `event_change_log` | `id` | event, changed_by | Events | material diff for participant notification (`EVT-05`) |
| `event_album` | `id` | event, created_by | Events | shared post-event collection |
| `event_album_item` | `id` | album, `media_id`, added_by | Events | unique `(album_id, media_id)`; ordered |
| `event_attendance` | `id` | event, user, recorded_by | Attendance | unique `(event_id, user_id)`; state confirmed/checked_in/no_show/cancelled; **separate from RSVP** (`EVT-10`) |

### 3.8 Messaging — `MessagingModule` (6 tables)

| Table | PK | Key FKs / relationships | Owner | Notes |
|---|---|---|---|---|
| `conversation` | `id` | created_by; `event_id` nullable | Messaging | `kind` direct/group/crew/club_channel/event/professional; `last_message_seq` is the ordering authority; archived_at |
| `conversation_member` | `(conversation_id, user_id)` | both FKs | Messaging | role, joined_at, left_at, **`last_read_seq` (single source of read state)**, muted_until, notification_level |
| `message` | `id` | conversation, sender | Messaging | `seq` unique per conversation; unique `(conversation_id, sender_id, client_message_id)`; body, kind, reply_to, edited_at, deleted_at |
| `message_attachment` | `id` | message, media | Messaging | position |
| `message_reaction` | `(message_id, user_id, reaction)` | message, user | Messaging | idempotent toggle |
| `message_request` | `id` | conversation, requester, recipient | Messaging | accept/decline governed by the recipient's messaging policy (`MSG-02`) |

Read state is **not** duplicated in a second table: `conversation_member.last_read_seq` is the single record, updated across devices, and the server emits `message.read` for synchronisation.

### 3.9 Media — `MediaModule` (5 tables)

| Table | PK | Key FKs / relationships | Owner | Notes |
|---|---|---|---|---|
| `media_asset` | `id` | owner | Media | purpose, status, content type, size, checksum, dimensions/duration, storage key, visibility, moderation state; **never bytes** (`MED-09`) |
| `media_variant` | `id` | media | Media | thumb/small/medium/large/poster/playback; storage key, dimensions, codec |
| `media_upload_ticket` | `id` | media | Media | single-use presigned authorisation; expiry; constraints |
| `media_processing_job` | `id` | media | Media | kind, state, attempts, last_error; idempotent retries |
| `media_usage` | `id` | media | Media | `(owner_type, owner_id)` reference tracking; unique triple; drives safe deletion |

### 3.10 Content — `PostsModule`, `CommentsModule`, `ReactionsModule` (12 tables)

| Table | PK | Key FKs / relationships | Owner | Notes |
|---|---|---|---|---|
| `post` | `id` | author, club, crew, event, venue, activity | Posts | body, visibility, moderation state, edited_at, deleted_at; `kind` post/announcement |
| `post_media` | `(post_id, position)` | post, media | Posts | ordered carousel |
| `post_revision` | `id` | post, edited_by | Posts | immutable edit history (`FED-12`) |
| `save` | `(post_id, user_id)` | both FKs | Posts | private bookmark |
| `hashtag` | `id` | — | Posts | unique slug; `post_count` maintained |
| `post_hashtag` | `(post_id, hashtag_id)` | both FKs | Posts | |
| `mention` | `id` | source (type+id), target user/club/venue (exactly one) | Posts | polymorphic source documented; target FKs real |
| `feed_entry` | `id` | viewer scope, post | Posts | optional materialised fan-out; chronological first (`FED-03`) |
| `announcement_read` | `(post_id, user_id)` | both FKs | Posts | read tracking for club announcements (`CLB-10`) |
| `comment` | `id` | post, author, parent_comment_id | Comments | depth capped by contract; moderation state |
| `reaction` | `(post_id, user_id, reaction_type)` | post, user | Reactions | likes are a reaction type; **posts only** |
| `comment_reaction` | `(comment_id, user_id, reaction_type)` | comment, user | Reactions | same reaction vocabulary; separate table because the target FK differs |

### 3.11 Check-ins, routine and Moments — `CheckInsModule`, `MomentsModule` (8 tables)

| Table | PK | Key FKs / relationships | Owner | Notes |
|---|---|---|---|---|
| `checkin` | `id` | user, venue | CheckIns | created_at, expires_at, visibility, verification (self_reported/proximity_verified), **coarsened** location; cancelled_at; partial index on active rows |
| `active_status` | `id` | user | CheckIns | kind, audience, short TTL |
| `routine_signal` | `id` | user | CheckIns | derived kind/value/confidence; `sample_size` enforces minimums; `enabled`; never raw history (`CHK-05`) |
| `moment` | `id` | author, prompt, club | Moments | capture_mode front/rear/dual/sequential, visibility, moderation state |
| `moment_media` | `id` | moment, media | Moments | `lens` front/rear; position |
| `moment_prompt` | `id` | — | Moments | localised text, active window, audience |
| `moment_comment` | `id` | moment, author | Moments | mirrors comment rules |
| `moment_reaction` | `(moment_id, user_id, reaction_type)` | both FKs | Moments | |

### 3.12 Trainers and bookings — `TrainersModule`, `BookingsModule` (8 tables)

| Table | PK | Key FKs / relationships | Owner | Notes |
|---|---|---|---|---|
| `professional_profile` | `user_id` | user | Trainers | professional name, bio, specialities, operating area, location, status draft/pending/verified/rejected/suspended/revoked |
| `professional_qualification` | `id` | user, reviewed_by | Trainers | evidence via `media_usage`; verification status; expiry |
| `professional_photo` | `id` | user, media | Trainers | ordered gallery |
| `professional_service` | `id` | user, activity, venue, `product_id` | Trainers | kind, duration, capacity, cancellation policy; **price comes from `product`; the rail is resolved by `purchase_classification`** |
| `professional_availability` | `id` | user | Trainers | weekday + local window + zone; valid range |
| `professional_availability_exception` | `id` | user | Trainers | blocks one-off windows |
| `booking` | `id` | service, client, trainer, order | Bookings | `tstzrange(starts_at, ends_at)`; **`EXCLUDE USING gist (trainer_id WITH =, tstzrange(...) WITH &&) WHERE (status IN ('pending','confirmed'))`**; price snapshot |
| `booking_review` | `id` | booking, author | Bookings | unique per booking; only after a completed, verified interaction |

### 3.13 Payments — `PaymentsModule` (14 tables)

| Table | PK | Key FKs / relationships | Owner | Notes |
|---|---|---|---|---|
| `product` | `id` | owner (polymorphic: event/service/subscription/boost) | Payments | kind, amount_minor, currency, store product id, active. **The single sellable unit and the only source of price**. It does **not** store a rail |
| `purchase_classification` | `id` | — | Payments | `(product_kind, region)` → rail, rationale, `valid_from`/`valid_to`; **the only rail authority** (`PAY-02`). An exclusion constraint on the effective range prevents overlapping rows, so at most one current rail exists per pair |
| `connected_account` | `id` | `user_id → user.id` | Payments | provider, `provider_account_id unique`, country, default currency, KYC status, `payouts_enabled`, requirements due; one per professional |
| `order` | `id` | buyer, product, event/booking context | Payments | unique `(buyer_id, idempotency_key)`; amount snapshot; state |
| `payment` | `id` | order | Payments | provider, provider reference, amount, state, captured_at, failure_code; **unique `(provider, provider_reference)`** |
| `payment_attempt` | `id` | order | Payments | provider, state, error code; attempts are not charges |
| `refund` | `id` | payment | Payments | amount, state, provider reference, reason; **unique `(provider, provider_reference)`** |
| `subscription` | `id` | user, product | Payments | provider, provider reference, state, period, grace_until, cancel_at_period_end; **unique `(provider, provider_reference)`** |
| `entitlement` | `id` | user, source (type+id) | Payments | key, starts/ends/revoked; **unique `(user_id, key, source_type, source_id)`**; access is derived from here, never from payment rows |
| `payout` | `id` | professional user, connected account | Payments | period, gross, commission, net, currency, state, provider, `provider_payout_id unique`; **unique `(connected_account_id, period_start, period_end)`**; **v1, not P2** |
| `payment_dispute` | `id` | payment | Payments | provider, `provider_dispute_id unique`, status, amount, currency, reason, evidence due, outcome, closed_at |
| `tax_record` | `id` | order, payment | Payments | jurisdiction, tax amount, rate, provider reference; unique `(payment_id, jurisdiction)` |
| `payment_webhook_event` | `id` | — | Payments | unique `(provider, provider_event_id)`; payload, processed_at, attempts; replay protection |
| `ledger_entry` | `id` | reference (type+id) | Payments | append-only double-entry style record |

**Never stored**: card numbers, CVVs, bank details, provider secrets.

### 3.14 Matching — `MatchingModule` (4 tables)

| Table | PK | Key FKs / relationships | Owner | Notes |
|---|---|---|---|---|
| `match_weight_set` | `id` | created_by staff | Matching | versioned weights JSON; one active version; recorded per recommendation for reproducibility (`MAT-13`) |
| `recommendation` | `id` | viewer, candidate, weight set | Matching | score, factors JSON (allow-listed), explanation, computed_at, expires_at, context and bucket; unique `(viewer_id, candidate_id, bucket, context)` |
| `recommendation_feedback` | `id` | recommendation, viewer | Matching | dismiss/not-for-me/hide; feeds future ranking (`MAT-11`) |
| `partner_invitation` | `id` | sender, recipient, activity, venue | Matching | specific activity/venue/start time, level, note, expiry; pending/accepted/declined/withdrawn/expired; unique pending tuple |

### 3.15 Notifications, search, moderation, administration, analytics (17 tables)

| Table | PK | Key FKs / relationships | Owner | Notes |
|---|---|---|---|---|
| `notification` | `id` | recipient | Notifications | type, subject, payload, read_at, `dedupe_bucket`; unique `(recipient_id, type, subject_id, dedupe_bucket)` |
| `notification_preference` | `(user_id, category)` | user | Notifications | push/email/in-app, quiet hours, timezone; server-evaluated |
| `notification_delivery` | `id` | notification | Notifications | channel, state, attempts, provider reference, last error |
| `push_token` | `id` | user, device | Notifications | platform, token (unique), valid, last_seen; **tokens are not stored on `device`** |
| `search_document` | `id` | — | Search | entity type/id, title, body, generated `tsv`, trigram, country, location, visibility; GIN + GiST |
| `report` | `id` | reporter | Moderation | target type/id, reason, detail, status |
| `moderation_case` | `id` | assigned staff | Moderation | state, priority, opened/closed, resolution |
| `case_report` | `(case_id, report_id)` | both FKs | Moderation | many reports, one case |
| `moderation_decision` | `id` | case, deciding staff | Moderation | decision, reason, decided_at; immutable |
| `enforcement` | `id` | target, deciding staff | Moderation | kind, scope, starts/ends, reason, revoked_at; drives account status |
| `appeal` | `id` | decision, appellant | Moderation | body, state, resolver, resolved_at |
| `screening_result` | `id` | target (type+id) | Moderation | provider, label, score, action taken |
| `staff_user` | `id` | — | Administration | separate from member identity; email unique; role; MFA secret encrypted; active |
| `staff_session` | `id` | staff user | Administration | short-lived; refresh hash; IP hash; revoked_at |
| `audit_log` | `id` | actor (type+id), target | Administration | append-only; before/after JSON; reason; trace id. **UPDATE/DELETE revoked from the app role** |
| `feature_flag` | `key` | — | Administration | enabled, rollout, segments, owner, delete_after, updated_by/at |
| `product_event` | `id` | user nullable | Analytics | append-only; name/properties with no PII; retention per `PRIVACY.md` |

### 3.16 Platform tables (owned by `libs/platform`, 3 tables)

| Table | PK | Key FKs | Owner | Notes |
|---|---|---|---|---|
| `outbox_event` | `id` | aggregate (type+id) | Platform | transactional outbox; `published_at`, attempts, last_error |
| `processed_event` | `(consumer, event_id)` | — | Platform | consumer idempotency; written in the handler's transaction |
| `idempotency_record` | `id` | principal (type+id) | Platform | unique `(principal_type, principal_id, key)`; `request_hash`; `response_status`; `response_body`; `expires_at` (24 h). A retried mutation returns the original result instead of repeating it (`API_SPECIFICATION.md` §6) |

**Total: 134 tables across 20 bounded contexts.** Verification counts this register against the ownership table in `BACKEND_ARCHITECTURE.md` §2 and fails on any table that appears in one and not the other.

---

## 4. Ownership rules

1. **One owner per table.** The owner is the module named in §3 and in `BACKEND_ARCHITECTURE.md` §2.
2. **No cross-module SQL.** A module's repository is the only code that names its tables. A review that finds a join across owners is a defect, even if it "works".
3. **Foreign keys cross boundaries; code does not.** `post.club_id → club.id` is a real FK for integrity. Posts calls `ClubsModule.getSummary()`, never `SELECT … FROM club`.
4. **Cross-domain reads use events or query ports.** `search_document` is a read model fed by events and owner ports. `recommendation` is computed from ports, not joins.
5. **Deletion is coordinated, not cascaded across contexts.** Deleting a user runs a deletion saga in `UsersModule` that calls owner modules; a cross-context `ON DELETE CASCADE` is forbidden. The Phase 4 saga is implemented as an ordered, transactional erase sequence in `DeletionService`; it is the privacy-required coordinator and does not expose another module's data to clients.
6. **Shared tables are a design smell.** If two modules need to write the same table, one owns it and exposes a command. The only shared tables in this model are the platform outbox and processed-event tables, and they are infrastructure rather than domain.
7. **Two documented read-model exceptions.** (a) `DeletionService` performs the cross-context erase sequence described in rule 5. (b) `ProfileSectionsService` runs aggregate `count` queries across the domain tables to populate the public profile-section counts; it returns numbers only, applies public-visibility filters and never returns rows or rules from another domain. A future refactor can replace these counts with owner query ports without changing the response shape.

---

## 5. Identity detail

### 5.1 `user`

| Column | Type | Rule |
|---|---|---|
| `id` | uuid | PK, UUIDv7 |
| `email` | citext | unique, normalised, not exposed except to the owner |
| `email_verified_at` | timestamptz | null until verified |
| `password_hash` | text | nullable for social-only accounts; Argon2id |
| `status` | text | active/restricted/suspended/banned/deactivated/deleted |
| `date_of_birth` | date | required at registration; **never returned by any API** |
| `created_at`, `updated_at`, `deleted_at` | timestamptz | |
| `last_active_at` | timestamptz | coarse, used for inactivity retention |

`age_band` is not a column. It is derived in the identity query layer as `18-24`, `25-34`, `35-44`, `45-54`, `55+` from `date_of_birth` and today's date. Storing it as a generated column is impossible in PostgreSQL because `CURRENT_DATE` is not immutable; storing it as a plain column would go stale on every birthday. The API contract exposes only the derived band (`IDN-09`).

### 5.2 Sessions and devices

- `session` holds one row per login on a device. `family_id` groups rotations. `refresh_token_hash` is unique and hashed with a server-side pepper.
- Rotation updates the row in place and records the previous hash in a short-lived reuse-detection cache; a second use of a rotated token revokes the family and writes a security event.
- `device` is the installation, not the person: `platform`, `app_version`, `locale`, `timezone`, `push_enabled`, `last_seen_at`. Push tokens live in `push_token` because a device can have more than one (reinstall, FCM rotation).
- Deleting a device revokes its sessions; deleting a user deletes devices and tokens through the deletion saga.

### 5.3 Consent and deletion

- `consent_record` is append-only: granting and withdrawing each create a row, with `version` and `source` (app/web). The current state is the latest row per `(user_id, consent_type)`.
- `account_deletion_request` supports the 30-day grace period and an immediate path. `scheduled_for` drives a daily worker job; `completed_at` is set only after every module's deletion handler has acknowledged.
- `account_export_request` produces an archive in `swolo-exports` with a 7-day life and a signed download; the link is never emailed as an attachment.

---

## 6. Profiles and privacy

- `profile_privacy` defaults: discoverable **true within the product**, follower approval **false**, messaging policy **connections only**, availability visibility **connections**, check-in visibility **private**, presence visibility **nobody**, matching opt-in **false**, routine learning **off**. These are the documented defaults in `PRIVACY.md` §5 and are enforced by column defaults, not application code alone.
- `availability_window` stores local wall-clock times plus the IANA zone. Overlap is computed on the server by converting to absolute instants; a client never compares two local times directly (`ADR-024`).
- `username_history` is written on every change and is visible only to moderation and the account owner.
- `profile.profile_completeness` is a cached score recomputed on the writes that affect it; it gates recommendation eligibility (`MAT-14`) but is never a public leaderboard.

---

## 7. Social graph integrity

- `connection` stores the pair once, ordered. A `CHECK (user_a_id < user_b_id)` plus a unique constraint makes a duplicate pair impossible.
- `connection_request` uses a partial unique index that prevents two pending requests in either direction:

```sql
CREATE UNIQUE INDEX uq_connection_request_pending
  ON connection_request (least(requester_id, recipient_id), greatest(requester_id, recipient_id))
  WHERE status = 'pending';
```

- `block` is stored directionally but every read applies it in both directions. A block also removes follows/connections? **No** — the relationship rows remain for moderation history, but all visibility and interaction paths treat the pair as blocked. Unblocking does not silently restore a connection; the user must reconnect.
- A block in a shared club does not remove either member from the club, but it hides each from the other in member lists, posts, and event participation, and prevents direct messaging (`SAF-02`).

---

## 8. Taxonomy integrity

One self-referencing table, because eight modules need one foreign-key target and PostgreSQL cannot reference a view.

```sql
CHECK (
  (node_type = 'category'      AND parent_id IS NULL) OR
  (node_type = 'subcategory'   AND parent_id IS NOT NULL) OR
  (node_type = 'specialisation' AND parent_id IS NOT NULL)
);
```

- `slug` is unique across the whole tree, so a URL and a merge target are unambiguous.
- `path` is materialised (`gym-strength/bodybuilding`) and maintained on insert/re-parent; a cycle is rejected by a trigger or by the service inside a transaction.
- `merged_into_id` must point to an active node of the same type. Reads resolve through the merge chain, and clients receive the surviving node with a `redirected_from` hint.
- `activity_translation` has a unique `(activity_node_id, locale)`; the default locale `en` is required for every active node.
- `activity_tag` is a separate namespace so organiser free text cannot collide with the curated tree (`ACT-07`).

---

## 9. Venues and geospatial rules

- `venue.location` is `geography(Point,4326)` with a GiST index. **Venues owns this query** because it owns the table: radius search uses a bounding-box prefilter and `ST_DWithin`; distance ordering uses `ST_Distance`. The application never computes haversine in TypeScript. `GeolocationModule` handles provider geocoding and distance-band formatting, not SQL against `venue`.
- Venue deduplication uses name trigram similarity plus a distance threshold; a merge sets `merged_into_id` and preserves references (`VEN-09`).
- `venue_claim` and `venue_report` enter the administration/moderation queues; neither changes the venue record directly.
- `place_query_cache` stores provider responses keyed by a hash of the query, with a short TTL and no user identity. This keeps us inside provider caching terms and avoids repeated billed calls.

---

## 10. Events, capacity and recurrence

### 10.1 Capacity algorithm (binding)

Joining runs in one transaction:

1. `SELECT … FROM event WHERE id = $1 FOR UPDATE` — serialises concurrent joins for that event.
2. Count participants as `COUNT(DISTINCT user_id)` over the **union** of:
   - `event_rsvp` in state `going`, and
   - `event_attendance` in state `confirmed` or `checked_in`.
3. If the count is below `capacity` (or capacity is null), upsert the RSVP to `going`.
4. Otherwise insert a waitlist entry if enabled, or raise `event_full`.

The union matters: a member who RSVP'd and then confirmed attendance has two rows but occupies **one** place. Counting the two tables additively would under-admit and fail `EVT-07`.

Against the acceptance test — 50 concurrent joins, capacity 10 — each transaction counts committed participants while holding the row lock, producing exactly 10 `going` RSVPs and 40 waitlist entries.

### 10.2 Waitlist

- `position` is assigned as `MAX(position) + 1` for the event; an existing `waiting`/`offered` row keeps its original position on duplicate requests.
- Cancelling a `going` RSVP or leaving the waitlist promotes the lowest-position `waiting` entry inside the same event-row lock, inserts a `going` RSVP, marks the entry `promoted`, and writes an `event.waitlist.promoted` notification. The implemented flow promotes immediately; the `offer_expires_at` columns remain available for a future expiring-offer policy.
- Promotion is idempotent: only `waiting` rows are selected and capacity is re-counted after every promotion.

### 10.3 Recurrence and DST

- `event_series` stores the RRULE, the IANA zone and the local start time. The API materialises instances at series creation (bounded to 366 occurrences) rather than relying on a worker.
- `event.instance_local_date` plus `series_id` is unique, so a re-run cannot duplicate an instance.
- Instances store the absolute `starts_at` computed from the local time in the series zone. A weekly 18:00 series stays at 18:00 across a DST boundary; the `starts_at` UTC value shifts, the local value does not (`ADR-023`).
- Editing a series does not rewrite past instances; future instances are regenerated, and every affected participant receives a change notification with a diff.

### 10.4 Attendance

`event_attendance` is written by the organiser or by the attendee's check-in flow. It is never inferred from an RSVP. A no-show is a distinct state, not a deletion. Attendance counts shown to users are `COUNT(*)` over confirmed/checked_in, computed from this table only.

---

## 11. Messaging

- `conversation.last_message_seq` is the ordering authority. `message.seq` is assigned inside the insert transaction by locking the conversation row and incrementing the counter (`ADR-029`).
- Unique `(conversation_id, seq)` guarantees a total order. Unique `(conversation_id, sender_id, client_message_id)` makes retries idempotent.
- `conversation_member.last_read_seq` is the only read-state record; a single update advances it monotonically (`GREATEST(existing, new)`), and the server emits `message.read` so other devices clear their badges.
- Leaving a conversation sets `left_at` and revokes history access according to the retention rule; it does not delete the member row, because moderation and counterparty history need the record (`MSG-13`).
- `message` is partitioned by `created_at` monthly once volume requires it; the unique constraints include the partition key. Before partitioning, the indexes are `(conversation_id, seq DESC)` and the idempotency unique index.
- Message bodies are not searched by the general search index; only conversation metadata is. This is a privacy decision, not a technical limit.

---

## 12. Media

- `media_asset` stores metadata and a storage key, never bytes (`MED-09`).
- `media_variant` holds every derived object. A `ready` asset must have at least a thumbnail and one display variant; the worker enforces this before setting status.
- `media_usage` records every reference. Deletion is refused while a usage row exists, except when the owner module is being deleted, in which case the deletion saga removes usages first.
- `media_upload_ticket` is single-use, owner-bound, and expires. The storage key is derived server-side from the asset id, so a client cannot overwrite a foreign object.
- Rejected media is kept for 7 days for appeal/moderation, then deleted by the lifecycle job (`MED-07`).

---

## 13. Content and feeds

- `post.visibility` is one of public/followers/connections/club/crew/event. Every read passes the single visibility resolver; a feed query joins membership and block state **before** ranking, never after.
- `post_revision` is immutable and stores the previous body on each edit; the post keeps `edited_at` for the indicator (`FED-12`).
- `mention` has a polymorphic source (`post`, `comment`, `message`, `moment`) and real target FKs for user/club/venue, with a `CHECK` that exactly one target is set. The source is validated by the owning module when the mention is created.
- `feed_entry` is optional in v1. The home and following feeds are pull-based with cursor pagination; if measurement shows fan-out is needed, `feed_entry` becomes the materialised model without changing the API. It is not half-written in the meantime.
- `announcement_read` gives club announcements read tracking without a second content table; an announcement is a `post` with `kind='announcement'` and `club_id` set.
- `reaction` is idempotent by primary key; toggling is an insert/delete, and the count is maintained transactionally or by an idempotent counter job.

---

## 14. Check-ins, routine and Moments

- `checkin.location` is coarsened to a grid (approximately 100 m) **before** insert; the raw fix is never stored. `expires_at` drives discovery and a partial index keeps the active set small.
- `verification` distinguishes self-reported from proximity-verified; the client cannot set `proximity_verified` without a server-side distance check against the venue.
- `routine_signal` is derived only when `profile_privacy.routine_learning_enabled` is true and `sample_size` meets the threshold. Resetting routine deletes every signal row for the user; there is no raw history to delete because none is kept (`CHK-05`).
- `moment_media` has one row per lens; dual capture produces two rows with `lens` front and rear, sequential produces two rows with the same labels plus a `capture_mode` on the moment. The backend labels what actually happened.
- `moment_prompt` is content-managed; a prompt is never pushed as a requirement to publish (`CHK-08`).

---

## 15. Trainers and bookings

- One `professional_profile` per user; a user may be a trainer and a member with the same identity but different capabilities.
- Verification status lives on the profile and on each qualification. `verified` is never inferred from submitted text; a staff decision sets it (`TRN-02`).
- `professional_service.product_id` points to the sellable product, so price has one source. The **rail** is resolved by `purchase_classification` from the product kind and seller region, never chosen by the client (`PAY-13`). A free service has a null product and no purchase path.
- Availability is stored as local wall-clock windows; booking converts to instants in the trainer's zone and the client's zone for display.
- The exclusion constraint on `booking` is the last line of defence against double booking:

```sql
ALTER TABLE booking
  ADD CONSTRAINT ex_booking_trainer_time
  EXCLUDE USING gist (
    trainer_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  ) WHERE (status IN ('pending', 'confirmed'));
```

A race between two clients cannot violate it, because PostgreSQL checks it at write time.

---

## 16. Payments and entitlements

- `product` is the single sellable unit. `event.product_id` and `professional_service.product_id` reference it; price lives only on `product`.
- `purchase_classification` maps `(product_kind, region)` to a rail and rationale. It is the **only** rail authority; a product whose kind/region has no classification cannot be sold (`PAY-02`), and the service refuses to create the order. A product never stores a rail that could go stale.
- `order` snapshots the amount, currency and resolved rail at creation. A later price or classification change does not alter an existing order.
- `payment`, `refund` and `subscription` are unique on `(provider, provider_reference)`; a replayed provider object cannot create a second financial row. `payment_attempt` is deliberately not unique — retries are expected, and an attempt is not a charge.
- `payout` has one identity: `provider_payout_id` is unique once the provider creates it, and `(connected_account_id, period_start, period_end)` is unique from the moment the internal payout row is created. That prevents two settlement rows for the same professional and period before the provider responds.
- `purchase_classification` allows exactly one **current** row per `(product_kind, region)`: an exclusion constraint on the effective range prevents overlaps, and `valid_from`/`valid_to` preserve history. Two active rails for the same pair are impossible, so rail resolution cannot be ambiguous.

```sql
ALTER TABLE purchase_classification
  ADD CONSTRAINT ex_purchase_classification_effective
  EXCLUDE USING gist (
    product_kind WITH =,
    region WITH =,
    tstzrange(valid_from, COALESCE(valid_to, 'infinity'::timestamptz), '[)') WITH &&
  );
```
- `entitlement` is the only table access control reads; a payment row alone grants nothing. Its uniqueness is `(user, key, source)`, so replaying a receipt cannot grant the same entitlement twice.
- `connected_account` holds Stripe Connect onboarding and KYC state per professional. `payout` references it and stores the provider payout id, so a payout is never just an internal number.
- `payment_dispute` records chargebacks and evidence deadlines; `tax_record` records the tax component per jurisdiction for reporting. Both are v1 because v1 takes money.
- `payment_webhook_event` is unique per `(provider, provider_event_id)`, so a replayed webhook is a no-op. Processing is idempotent and ordered per order where the provider guarantees order.
- `ledger_entry` is append-only. Corrections are new entries, never edits. The app role has `INSERT` and `SELECT` only.
- `payout` is **v1 scope**, not P2. The ledger model and Phase 13 acceptance assume payouts exist.

---

## 17. Moderation, staff and audit

- `report` covers every reportable object through `(target_type, target_id)`. The target type is validated against an allow-list; the owning module is asked to confirm existence at intake.
- `moderation_case` groups reports about the same object or actor. `case_report` preserves the many-to-one relationship.
- `moderation_decision` is immutable. A changed decision is a new row linked to the previous one, not an update.
- `enforcement` is the applied restriction. Account status is derived from active enforcement plus the account's own state; a ban is an enforcement with `kind='ban'` and no end date, not a direct column edit.
- `appeal` links to a decision, not to a report. One appeal per decision per appellant.
- `staff_user` is a separate identity table. It has no profile, no social graph and no member capabilities. `staff_session` is short-lived and MFA-gated.
- `audit_log` is append-only. The application role has `INSERT`/`SELECT`; `UPDATE`/`DELETE` are revoked, and a trigger rejects both. Every staff mutation writes one row with before/after state and a reason.
- `feature_flag` carries an owner and a `delete_after` date so flag debt is visible.

---

## 18. Matching

- `match_weight_set` stores a versioned JSON weight map. Exactly one row is active; a new version is a new row, never an edit, so a historical recommendation remains reproducible.
- `recommendation` stores the score, the ordered contributing factors, the human-readable explanations, and the weight-set version. The explanation is generated from the same factors used to score, not invented afterwards (`ADR-025`).
- `recommendation_feedback` is per viewer per recommendation; a dismissal excludes the candidate for a cooling-off period, recorded in the row.
- No table stores attractiveness, photos-as-scores, protected attributes or inferred sensitive traits. A unit test asserts the scoring feature list against an allow-list (`MAT-08`).

---

## 19. Integrity rules that matter

1. **Unique identities**: `user.email`, `profile.username`, `club.slug`, `venue.slug`, `session.refresh_token_hash`, `push_token.token`.
2. **One relationship per pair**: ordered `connection` with a check; partial unique pending `connection_request`; directional unique `block`; unique `follow`.
3. **One RSVP and one attendance per (event, user)** — both unique; RSVP and attendance are distinct facts.
4. **Capacity**: row lock + union count, never a client-supplied number (`§10.1`).
5. **Bookings**: GiST exclusion constraint on trainer time ranges for active bookings (`§15`).
6. **Orders**: unique `(buyer_id, idempotency_key)`; webhook events unique per provider event.
7. **Messages**: unique `(conversation_id, seq)` and `(conversation_id, sender_id, client_message_id)`.
8. **Single-parent community channel**: `CHECK ((club_id IS NOT NULL)::int + (crew_id IS NOT NULL)::int = 1)`.
9. **Single target mention**: `CHECK` exactly one of target_user/target_club/target_venue is non-null.
10. **Positive values**: `capacity > 0`, `amount_minor >= 0`, `ends_at > starts_at`, `expires_at > created_at`.
11. **Referential integrity**: `ON DELETE RESTRICT` by default; `CASCADE` only where the child has no independent meaning (e.g. `post_media` when a post is hard-deleted), never across an audited boundary.
12. **No orphan media**: `media_usage` reference counting plus a lifecycle sweep.
13. **Append-only tables**: `audit_log`, `ledger_entry`, `consent_record`, `moderation_decision`, `screening_result` reject updates at the database role level.

---

## 20. Indexing requirements

| Access pattern | Index | Notes |
|---|---|---|
| Venue radius / bbox | `GIST (venue.location)` | bbox prefilter then `ST_DWithin` |
| Venue name search | `GIN (venue.name gin_trgm_ops)` | fuzzy dedupe and search |
| Event discovery by date + status | `(starts_at, status) WHERE status='published'` | partial index |
| Event by community | `(club_id, starts_at)`, `(crew_id, starts_at)` | |
| Event geo | `GIST (event.meeting_point)` | |
| User's events | `event_rsvp (user_id, state)`, `event_attendance (user_id, state)` | |
| Feed by author | `(author_id, created_at DESC) WHERE deleted_at IS NULL` | |
| Feed by club | `(club_id, created_at DESC)` | |
| Message history | `(conversation_id, seq DESC)` | primary access path |
| Unread counts | `conversation_member (user_id, conversation_id)` + `last_read_seq` | |
| Search | `GIN (search_document.tsv)`, `GIN (title gin_trgm_ops)` | |
| Block filtering | `block (blocker_id, blocked_id)` and reverse | both directions checked |
| Moderation queue | `(state, priority, opened_at) WHERE state='open'` | partial |
| Notifications | `(recipient_id, created_at DESC) WHERE read_at IS NULL` | unread inbox |
| Push tokens | `push_token (user_id, is_valid)` | |
| Recommendations | `(viewer_id, bucket, score DESC)` | |
| Outbox relay | `(published_at, occurred_at) WHERE published_at IS NULL` | partial, keeps the relay cheap |
| Session lookup | `session (refresh_token_hash)`, `(user_id, revoked_at)` | |
| Provider object replay | unique `(provider, provider_reference)` on `payment`, `refund`, `subscription`; `payout` unique on `provider_payout_id` | makes duplicate webhooks a no-op |
| Payout period | unique `(connected_account_id, period_start, period_end)` on `payout` | one settlement row per professional per period |
| Rail resolution | `EXCLUDE USING gist` on `(product_kind, region, tstzrange(valid_from, valid_to))` | no overlapping effective ranges; exactly one current rail per pair |
| Connected account lookup | unique `connected_account (user_id)`, `(provider_account_id)` | one account per professional; provider id resolves onboarding |
| Disputes and tax | `payment_dispute (payment_id)`, unique `(provider_dispute_id)`; `tax_record (payment_id, jurisdiction)` unique | chargeback and tax queries stay indexed |
| Idempotent retry | unique `(principal_type, principal_id, key)` on `idempotency_record`; `(expires_at)` for purge | 24-hour retention |
| Handle lookup | `profile (lower(username))` unique | citext |
| Availability | `(user_id, weekday)` | |

Rules:

- Every hot query gets an `EXPLAIN (ANALYZE, BUFFERS)` capture in the phase evidence pack. An index without a measured query is a guess.
- Partial indexes are preferred for soft-deleted and state-filtered sets.
- No index on a low-cardinality boolean alone.
- Index names follow `ix_<table>_<columns>`; constraints `uq_`/`ck_`/`fk_`/`ex_` (`CONVENTIONS.md` §5).

---

## 21. Partitioning and growth plan

| Table | Trigger | Strategy |
|---|---|---|
| `message` | > 50 M rows or index bloat | Range partition by `created_at` monthly; unique constraints include the partition key |
| `notification` | > 100 M rows | Range partition by `created_at` monthly |
| `audit_log` | > 50 M rows | Range partition by `created_at` monthly; retain per policy |
| `product_event` | > 200 M rows | Range partition by `occurred_at` monthly; drop old partitions |
| `checkin` | > 50 M rows | Range partition by `created_at`; old partitions dropped after retention |
| `search_document` | > 20 M rows | Consider splitting per entity type before partitioning |

Partitioning is introduced by migration with a measured trigger, not pre-emptively (`ADR-004` revisit). The API and repositories are written so a partition key is always available in the query.

---

## 22. Retention and deletion hooks

Full matrix: [`PRIVACY.md`](PRIVACY.md) §7. Schema-level consequences:

- Deletion is a **saga**, not a single `DELETE`. `UsersModule` orchestrates: sessions and devices revoked, profile and social rows removed, content anonymised or removed per the matrix, media objects deleted, messages retained with the author anonymised where the counterparty's history requires it.
- `audit_log`, `ledger_entry`, `payment*` and `report`/`moderation_*` rows survive in anonymised or staff-only form where financial, safety or legal obligations require it; this is disclosed.
- `checkin.location` and `routine_signal` are deleted immediately on request or consent withdrawal; there is no residual copy because none is retained elsewhere.
- `account_export_request.archive_media_id` is deleted after the download window; the export archive has a 7-day lifecycle.
- `verification` evidence is retained for 90 days after review, then deleted; the decision and reviewer remain in the audit record.
- `idempotency_record` rows are purged 24 hours after `expires_at`; the response body is not a second copy of business data and is never used as one.

---

## 23. Migrations

### 23.1 Implemented physical schema (Phase 3)

| Concern | Implemented state |
|---|---|
| Migration set | `0001_extensions.sql` through `0026_scheduled_engagement_prompts.sql`, applied in order by `backend/libs/platform/src/cli/migrate.ts`; the ledger is `schema_migrations`. |
| Fresh-database verification | The migrated development database was inspected on 2026-12-08 after the Phase 14/15 work: **150 application base tables** plus `schema_migrations` and `spatial_ref_sys`; **286 foreign keys**; **8 GiST indexes**; **26 applied migrations**. Migration `0025` adds Phase 14–18 delivery/search/admin support and feature-flag seeds; `0026` seeds seven real SWOLO Moments prompt texts used by the engagement scheduler. A true empty-database replay was last recorded at the Phase 3 checkpoint; re-run the migration chain from empty before production (KI-20/18C). |
| PostGIS | PostGIS **3.7** with `geography(Point,4326)` venue/check-in columns and GiST spatial indexes; verified with `postgis_version()` and a fresh migration run. |
| Physical naming | The conceptual `user` table is physical **`app_user`** because `user` is reserved in PostgreSQL. The order aggregate is physical **`payment_order`**. Every other conceptual table keeps its documented name. |
| Identity | `app_user`, `user_credential`, `session`, `device`, `push_token`, `consent_record`, `user_verification`, `account_status_history`, `user_identity_provider` (migration `0008`), `username_history`, `account_deletion_request`, `account_export_request`. |
| Credentials and sessions | Argon2id hashes only; opaque refresh tokens stored as HMAC-SHA-256 hashes with a server pepper; rotating sessions grouped by `family_id`; reuse detection revokes the family. |
| Age gate | `app_user.date_of_birth` is nullable only to permit the deletion tombstone (migration `0009`); registration requires a date and the API enforces 18+. DOB is never serialised by an account or profile response. |
| Profile/privacy extensions | Profile sections, `profile_privacy`, activity interests, training preferences including `community_preference` (`0012`), availability windows and favourite venues are persisted and owner-scoped. |
| Phase 9/10/11 extensions (`0017`–`0018`) | `0017` adds conversation invites, post shares and hidden posts, and enriches messaging/content/check-in/Moment tables without duplicating the Phase 3 models. `0018` relaxes `post_body_check` so media-only posts are legal while the service still requires text or at least one attachment. Conversation history, read state, message requests, reactions, tombstones, reports and group roles persist in PostgreSQL; attachments remain media assets with owner-scoped usage rows. Check-in proximity stores only coarsened coordinates, and Moments persist capture mode/lens labels. |
| Phase 7/8 extensions (`0016`) | Aligns club privacy modes to `public`, `private`, `invite_only` and `approval_required`; expands club roles to owner/administrator/organiser/head_coach/moderator/ambassador/member and adds `club_permission` plus `club_trainer`. Adds newcomer/beginner/all-abilities/welcome fields, club activity and venue associations, crew availability and invitations, channel kinds (`general`, `announcements`, `activity`, `organisers`, `event`, `introductions`, `member_created`) with role visibility, event invitation/feedback/report/attendance-confirmation tables, event level/intensity/equipment/accessibility/price/cancellation/recap/safety fields and expanded milestone kinds. |
| Phase 5/6 extensions (`0013`–`0015`) | 14 venue types (legacy values migrated); `venue_announcement`, `venue_manager`, `venue_merge`, `club_venue`, `follow_request`, `profile_location` and `partner_invitation`; routine-signal kinds, recommendation context and versioned match weights. Venue and profile-location GiST indexes support nearby searches; no raw location history. `0014` repoints claim reviewers to `staff_user` so staff approval cannot violate the member foreign key. `0015` extends routine-signal uniqueness to `(user_id, kind, value)` and adds the `enabled` flag, so one value can be removed durably without suppressing other values of the same kind. |
| Media | `media_asset` stores purpose, moderation state and variants; binary objects remain outside the database. |
| Timestamps, constraints and indexes | Every mutable table has `created_at`/`updated_at`; foreign keys are declared; unique/partial/check constraints enforce identity, social-pair, capacity and privacy invariants. Soft deletion is limited to rows that must survive for moderation, financial or audit reasons (`app_user.deleted_at`, content, media, reports). |
| Audit and jobs | `audit_log`, `outbox_event`, `processed_event`, `idempotency_record`, notification and feature-flag tables exist; the API writes audit rows for privileged mutations and the worker consumes the outbox/domain queues. |
| Retention hooks | Deletion is an application saga with per-table handling; financial, tax, moderation and audit rows are retained or anonymised. The full matrix remains [`PRIVACY.md`](PRIVACY.md) §7. |

**Not implemented in this phase:** production backups/restore rehearsal, partitioning at volume, read replicas and cross-region retention jobs remain later-phase/18C obligations. No claim is made that the development database has production capacity or disaster recovery.

- Forward-only, numbered, idempotent where practical, run by a dedicated migration job — never by application start-up in production.
- **Expand → backfill → contract** for every change to a live column or constraint, so old and new code run concurrently during a rolling deploy.
- Every migration is tested from an empty database **and** from a production-shaped snapshot.
- Destructive migrations require an ADR and a verified backup taken immediately before.
- No `DROP` in the same release that stops writing the column.
- Long index builds use `CREATE INDEX CONCURRENTLY` outside a transaction that would block writes.
- A migration that locks a hot table for more than a second is rejected in review.
- Extensions (`postgis`, `pg_trgm`, `btree_gist`, `citext`, `pgcrypto`) are created by migration with `IF NOT EXISTS`; the application never assumes they exist.

---

## 24. Open schema questions

Tracked in [`OPEN_QUESTIONS.md`](OPEN_QUESTIONS.md):

- Whether the home feed needs materialised fan-out at launch or a pull-based following feed suffices (affects `feed_entry`).
- Whether `search_document` stays a single table or splits per entity at volume.
- Whether Moment retention is bounded (24 hours) or persistent — currently persistent (`A-19`, `Q-07`), with schema consequences if changed.
- Jurisdiction-specific financial retention affecting anonymisation depth (`A-12`, `Q-06`).
- Whether paid club memberships are enabled (mixed digital/physical rail) — currently not in v1 (`Q-18`).

---

## Revision 0030 additions (2026-12-10)

Migration `0027_staff_mfa.sql` adds `staff_recovery_code` and MFA columns on `staff_user` (pending secret, last counter, enrolled time). `0028_store_billing_receipts_holds.sql` adds `payment_due_at` on `booking`, the `expired` booking state, `store_notification` and `order_receipt`. `0029_member_invites_paid_events_outbox.sql` adds `member_invite`, `member_invite_acceptance`, paid-event columns on `event_rsvp` and `payment_order`, and `available_at`/`dead_lettered_at` on `outbox_event`. `0030_enable_marketplace.sql` turns the `payments.marketplace` feature flag on. The application table count after these migrations is **156**.
