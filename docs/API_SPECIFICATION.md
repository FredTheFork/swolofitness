# SWOLO — API Specification

| | |
|---|---|
| Status | Phases 3–15 identity, account, profile, venue/discovery, matching, community, event, messaging, feed, check-in, Moments, trainer marketplace, payments, notifications, search, safety, moderation and privacy surface implemented; OpenAPI 3.1 contract validates at **163 paths / 207 operations / 103 schemas** |
| Last reviewed | 2026-12-08 |
| Authority | Endpoint conventions, envelopes, auth, pagination, errors, rate limits, realtime protocol, webhooks |
| Companions | [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md), [`DATABASE_SCHEMA.md`](DATABASE_SCHEMA.md), [`SECURITY.md`](SECURITY.md) |

**The OpenAPI document is the contract; this file explains it.** Where they disagree, the contract wins and this file is corrected. Both native clients are generated from the contract, so a hand-written divergence is a defect.

---

## 1. Fundamentals

| Property | Rule |
|---|---|
| Base URL | Environment-relative, never hardcoded in the contract. Local: `http://localhost:3000`. Closed-test: the API Quick Tunnel URL. Production: `https://api.<primary-domain>` only after 18B. Contracts use `.example` for the future host |
| Versioning | Path version: `/v1/...`. Breaking changes ship as `/v2` with a documented deprecation window of at least two release cycles |
| Media type | `application/json; charset=utf-8`; errors use `application/problem+json` |
| Transport | HTTPS in closed-test and production; `http://` allowed on localhost and the developer LAN. The tunnel itself is HTTPS/WSS |
| Time format | RFC 3339 with explicit offset, always UTC on the wire (`2026-12-06T18:00:00Z`) |
| Local scheduling | Event and availability payloads carry both the absolute instant and the local wall-clock plus IANA zone where recurrence matters |
| IDs | UUIDv7 strings. Never sequential integers |
| Naming | `snake_case` in JSON bodies and query parameters (matched by both platforms' serialisers) |
| Nullability | `null` means "known to be absent"; an omitted field means "not provided / not applicable". Clients must handle both |
| Enum evolution | Clients must tolerate unknown enum values and degrade gracefully — new values are not breaking changes |
| Money | `{"amount_minor": 4500, "currency": "GBP"}` — never a bare number, never a float |
| Idempotency | Mutations that a client may retry accept `Idempotency-Key`; the same key returns the original result |
| Compression | gzip/brotli accepted; large list responses are paginated, never dumped |

---

## 2. Authentication

| Mechanism | Detail |
|---|---|
| Access token | JWT bearer, 15-minute lifetime, claims limited to `sub`, `sid`, `iat`, `exp`, `typ` |
| Refresh token | Opaque, 30 days, rotating, hashed at rest, bound to a device session |
| Transport | `Authorization: Bearer <access>` |
| Refresh | `POST /v1/auth/refresh` with `{refresh_token, device_id}` |
| Reuse detection | A rotated refresh token used again revokes the whole session family and raises a security event |
| Social sign-in | `POST /v1/auth/apple` / `POST /v1/auth/google` with the native identity token; the server verifies with the provider and issues a SWOLO session. Until Apple/Google client credentials are supplied, these return `503 provider_not_configured`; email/password remains fully functional |
| Logout | `POST /v1/auth/logout` (current session) and `POST /v1/auth/logout-all` |
| Unauthenticated routes | `auth/*`, public profile-by-handle (respecting visibility), public event detail (respecting visibility), taxonomy read, health, the external account-deletion page and its two endpoints |
| Password storage | Argon2id with per-user salt; passwords are never logged, returned or stored reversibly |
| Verification | Single-use, hashed email tokens with a short expiry; the verification link uses the `swolo://auth/verify-email` deep link (with an HTTPS equivalent) |
| Recovery | `POST /v1/auth/password/forgot` always answers `202` to avoid account enumeration. Reset tokens are single-use, hashed, and a successful reset revokes every session |
| Device registration | `POST /v1/devices` upserts the authenticated installation and returns its database UUID; every auth response also carries `device_id` |

**Implemented in Phase 3/4:** registration, email verification, login, refresh rotation and reuse detection, logout, logout-all, password recovery/reset, account recovery by sign-in after deactivation, session listing/revocation, consent state, export, deactivation, permanent deletion and the Google Play external deletion path. Apple/Google token exchange is implemented and returns `503 provider_not_configured` until the owner supplies the native client IDs; no token is accepted without provider verification.

**Authorisation is never encoded in the token.** Account status, roles, membership and visibility are resolved per request so that a ban, role change or block applies immediately.

### 2.1 Staff realm

The moderation and administration console is a **separate identity realm**, not a member with a flag:

- `staff_user` and `staff_session` are distinct tables; a staff member has no profile or social graph.
- Staff tokens use audience `swolo-admin` and a separate signing key; lifetime 30 minutes; `mfa: true` is required.
- TOTP MFA is mandatory outside local development; an explicit local bypass is refused in production (ADR-063).
- Admin routes are served by a separate admin listener/application (local `127.0.0.1:3002`; production separate admin host/target), never on the member API port, and **never tunneled**. Host routing alone is not treated as a security boundary; the member API does not register admin controllers. They are never reachable from the member app's credentials.
- Every staff mutation is audited with actor, target, before/after state and reason (ADR-051, ADR-052).

---

## 3. Authorisation model

Three layers, all server-side:

1. **Authenticated principal** — the session resolves to a `user_id` with an `account_status`. Non-active statuses fail all mutating routes.
2. **Capability check** — a named permission (`club.post.create`, `event.manage`, `professional.service.publish`, `moderation.report.review`) evaluated against the principal's role in the resource's scope.
3. **Resource visibility** — a single resolver per resource type answers "may this viewer see this object/field", using ownership, relationship, membership, block state, visibility setting and moderation state.

Ordering is fixed: **authenticate → authorise → load → filter fields → serialise**. Never load-and-hope.

Failure semantics: `401` when unauthenticated or the session is invalid; `403` when authenticated but not permitted; `404` when the object exists but the viewer may not know it exists (this is deliberate, to avoid leaking existence).

---

## 4. Request and response shapes

### 4.1 Success envelope (list responses)

```json
{
  "data": [ { "id": "…" } ],
  "page": {
    "next_cursor": "eyJ2IjoxLCJrIjpbIjIwMjYtMTItMDZUMTg6MDA6MDBaIiwidXVpZCJdfQ",
    "has_more": true,
    "limit": 20
  }
}
```

Single-resource responses return the object directly (no `data` wrapper) to keep client models simple. Collection resources always use the envelope.

### 4.2 Error envelope

```json
{
  "type": "https://api.<primary-domain>/problems/event-full",
  "title": "Event is full",
  "status": 409,
  "code": "event_full",
  "detail": "This event reached its capacity of 12. You can join the waitlist.",
  "instance": "/v1/events/0f0b…/rsvp",
  "trace_id": "8f2c…",
  "errors": [
    { "field": "state", "code": "invalid_value", "message": "must be one of: going, interested, not_going" }
  ]
}
```

`code` is the machine-readable contract; `detail` is human-facing (clients localise their own copy from `code`). `errors[]` carries field-level validation failures.

### 4.3 Error code register

| HTTP | `code` | Meaning |
|---|---|---|
| 400 | `validation_failed` | Malformed or invalid input |
| 400 | `unsupported_media_type` | Wrong content type |
| 401 | `unauthenticated` | Missing, expired or invalid access token |
| 401 | `invalid_credentials` | Login failure (identical for unknown account and wrong password) |
| 401 | `token_reused` | Refresh token reuse detected; session revoked |
| 403 | `forbidden` | Authenticated but not permitted |
| 403 | `account_restricted` | Account status blocks the action |
| 403 | `consent_required` | Explicit consent missing (e.g. routine learning) |
| 403 | `blocked` | Relationship prevents the action |
| 404 | `not_found` | Absent, or intentionally concealed |
| 409 | `conflict` | State conflict (already member, already connected) |
| 409 | `event_full` | Capacity reached |
| 409 | `booking_conflict` | Trainer time already booked |
| 409 | `capacity_exceeded` | Generic capacity violation |
| 409 | `idempotency_conflict` | Same key, different payload |
| 409 | `purchase_rail_required` | Product must be purchased via store billing |
| 413 | `payload_too_large` | Body or upload over limit |
| 415 | `media_type_rejected` | Upload type not permitted |
| 422 | `moderation_rejected` | Content blocked by screening |
| 429 | `rate_limited` | Too many requests; see `Retry-After` |
| 451 | `unavailable_for_legal_reasons` | Region-restricted capability |
| 500 | `internal_error` | Unexpected failure (never leaks internals) |
| 502/503 | `dependency_unavailable` | Upstream provider failure |
| 503 | `feature_disabled` | Feature flag off |

New codes are additive. Removing or renaming a code is a breaking change.

---

## 5. Pagination, filtering and sorting

- **Cursor pagination only.** No offsets: offsets break under concurrent inserts and produce duplicate rows in feeds.
- Cursors are opaque, server-generated, signed, and encode `(sort_key, id)` plus the sort order. Clients never construct them.
- Default `limit` 20; maximum 100 for reference lists, 50 for feeds, 50 for messages. Invalid values clamp rather than fail.
- Filters are explicit query parameters with documented enums; unknown parameters are ignored, invalid values return `validation_failed`.
- Sort orders are enumerated per endpoint (`-created_at` for descending is not used; use `sort=recent|oldest|distance|compatibility`).
- Time-range filters use `from`/`to` with RFC 3339 values.

**Filter grammar**: each filter is a top-level query parameter. Repeatable filters use comma-separated values (`types=person,club,event`). Range filters are `from`/`to` (inclusive lower, exclusive upper). Boolean filters accept only `true`/`false`. A filter that is valid but unsupported for an endpoint is ignored; a filter with an invalid value is `validation_failed` with the field name. No filter accepts raw SQL, field names, or a sort expression.

**Sorting**: `sort` is an enum per endpoint. Unknown values fail validation rather than silently falling back, because a silent fallback changes what a user sees.

---

## 6. Idempotency

Required on: `POST /v1/events`, `POST /v1/events/{id}/rsvp`, `POST /v1/conversations/{id}/messages`, `POST /v1/posts`, `POST /v1/moments`, `POST /v1/bookings`, `POST /v1/orders`, `POST /v1/reports`, `POST /v1/media/uploads`.

- Client sends `Idempotency-Key: <uuid-v4>`, reused across retries of the same intent.
- Server stores `(principal, key, request_hash, response)` for 24 hours.
- Same key + same body → the original response, with `Idempotent-Replay: true`.
- Same key + different body → `409 idempotency_conflict`.
- Idempotency is enforced by a database unique constraint, not by in-memory state.

---

### 6.1 Payment provider modes

The payment API shape is identical in every environment; the provider behind it changes.

- `PAYMENT_DRIVER=fake` is the default for `local` and `closed-test`. The fake provider supports success, decline, cancel, full/partial refund, dispute, duplicate webhook and out-of-order webhook. A local CLI/test harness drives the scenario; the client creates an order and reads server state, and never declares success itself.
- `POST /v1/webhooks/fake` uses the same signed-webhook contract and idempotency rules as a real provider; the signature is HMAC with a local-only secret.
- Stripe (`POST /v1/webhooks/stripe`) and store receipts (`POST /v1/store/verify`) are implemented behind their adapters but are not activated before 18B. A `503 provider_not_configured` is the correct response before activation.
- The fake provider is refused when `APP_ENV=production`. A fake-provider test never justifies a claim that real payments work.

No development-only endpoint is added to the public contract. Local media tickets use a separate `/_local/storage/{token}` route that exists only with the local storage adapter; it is not part of the OpenAPI document.

---

## 7. Rate limits

| Scope | Default | Notes |
|---|---|---|
| Authentication (`login`, `register`, `refresh`, `reset`) | 10/min per IP + per account, exponential lockout | Strictest surface in the API |
| General authenticated reads | 600/min per user | Burst allowance |
| Writes | 120/min per user | |
| Messages | 60/min per user, 20/min per new conversation | Abuse control |
| Search | 60/min per user | Expensive queries |
| Upload ticket creation | 30/hour per user | Quota-aware |
| Reports | 30/hour per user | Prevent report flooding |
| Webhooks | Provider-specific, no user limit | Verified by signature |

Headers on every response: `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`. `429` includes `Retry-After`. Limits are enforced at the edge where possible and always re-checked in the service.

---

## 8. Endpoint catalogue (v1)

Each row notes its requirement IDs. Phase 3/4 operations are implemented with request DTO validation and documented security requirements.

The tables below are the **catalogue**: a readable index of the surface. [`../contracts/openapi/swolo.v1.yaml`](../contracts/openapi/swolo.v1.yaml) is authoritative: **163 paths / 207 operations / 103 schemas**, including the external deletion page and endpoints. Adding an endpoint here without updating the contract (and `pnpm check:contracts`) is a defect.

### 8.0 System and configuration

| Method | Path | Purpose | Auth |
|---|---|---|---|
| GET | `/v1/health` | Liveness/readiness for the load balancer — not a product feature | – |
| GET | `/v1/config` | Minimum client version, capability flags, upload limits, realtime URL, map style URL, locales — PLT-09, ADR-022 | optional |
| GET | `/v1/taxonomy` | Full activity tree with `ETag` — ACT-01/04/06 | – |

`/v1/config` is cached by the client for 15 minutes and re-fetched on foreground when stale. `map_style_url` is resolved against the request host: local/closed-test points at the API's `/v1/map/*` fixture route; production points at the licensed style origin. Capability flags hide UI; the server enforces the same flag on the endpoint.

### 8.1 Authentication and account

| Method | Path | Purpose | Auth |
|---|---|---|---|
| POST | `/v1/auth/register` | Create account (email, password, DOB, locale, timezone) — IDN-01, IDN-09 | – |
| POST | `/v1/auth/verify-email` · `/v1/auth/verify-email/resend` | Consume or resend a verification token — IDN-01 | – |
| POST | `/v1/auth/login` | Password login — IDN-15 | – |
| POST | `/v1/auth/apple` · `/v1/auth/google` | Social token exchange — IDN-02/03 | – |
| POST | `/v1/auth/refresh` | Rotate session — IDN-04 | refresh token |
| POST | `/v1/auth/logout` · `/v1/auth/logout-all` | End session(s) — IDN-05 | bearer |
| POST | `/v1/auth/password/forgot` · `/v1/auth/password/reset` | Recovery — IDN-06 | – |
| POST | `/v1/devices` | Register or refresh the current installation — IDN-14 | bearer |
| GET | `/v1/me` · `PATCH /v1/me` | Principal, status, entitlements; locale/timezone update | bearer |
| PATCH | `/v1/me/email` | Change email with re-verification — IDN-07 | bearer |
| GET | `/v1/me/sessions` · `DELETE /v1/me/sessions/{id}` | Device session management — IDN-08 | bearer |
| DELETE | `/v1/me/devices/{deviceId}` | Remove a device and revoke its sessions — IDN-08 | bearer |
| POST | `/v1/me/deactivate` · `/v1/me/delete` | Account lifecycle — IDN-10/11 | bearer + re-auth |
| POST | `/v1/me/export` · `GET /v1/me/export/{id}` | Data export — IDN-12 | bearer |
| GET/PUT | `/v1/me/consents` | Consent state and withdrawal — IDN-13 | bearer |
| GET | `/account-deletion` | Plain HTML explanation and request form for Google Play; no consumer web app — IDN-11 | – |
| GET | `/account-deletion` | Public Google Play deletion instructions page (HTML) — LEG-03 | – |
| POST | `/v1/account/deletion-requests` · `/confirm` | External deletion request and single-use email confirmation — IDN-11 | – |

### 8.2 Profiles

| Method | Path | Purpose | Auth |
|---|---|---|---|
| GET | `/v1/profiles/{handle}` | Profile view, visibility filtered — PRF-08/10 | optional |
| PATCH | `/v1/me/profile` | Edit own profile — PRF-02 | bearer |
| PUT | `/v1/me/username` | Change handle — PRF-01/14 | bearer |
| GET/PUT | `/v1/me/privacy` | Privacy settings — PRF-09 | bearer |
| GET/PUT | `/v1/me/activities` | Activity interests + levels — PRF-04 | bearer |
| GET/PUT | `/v1/me/preferences` | Training preferences — PRF-05 | bearer |
| GET/PUT | `/v1/me/availability` | Recurring windows + overrides — PRF-06 | bearer |
| GET/PUT | `/v1/me/favourite-venues` | Saved venues — PRF-07 | bearer |
| GET/PUT | `/v1/notifications/preferences` | Notification category preferences — PRF-13 | bearer |

### 8.3 Taxonomy and venues

| Method | Path | Purpose | Auth |
|---|---|---|---|
| GET | `/v1/taxonomy` | Full tree with `ETag` — ACT-01/04/06 | – |
| GET | `/v1/venues` | Search/filter by activity, type, radius, text; returns map markers for public events and clubs at the returned venues — VEN-02/03 | optional |
| GET | `/v1/venues/{id}` | Detail with clubs, trainers, events — VEN-07 | optional |
| POST | `/v1/venues/{id}/claim` | Claim request — VEN-08 | bearer |
| POST | `/v1/venues/{id}/report` | Incorrect information — VEN-10 | bearer |
| GET | `/v1/places/search` | Licensed place autocomplete — VEN-06 | bearer |
| GET | `/v1/places/reverse` | Geocode a coordinate to a coarse area — VEN-05 | bearer |
| GET/PUT | `/v1/me/favourite-venues` | List or replace saved venues with `private`/`connections`/`public` visibility | bearer |
| POST/DELETE | `/v1/venues/{id}/favourite` | Idempotent favourite toggle | bearer |
| PUT | `/v1/me/location` | Store a coarse area or manual town; no coordinates returned | bearer |
| GET | `/v1/me/claims` | Owner-visible claim states | bearer |
| POST | `/v1/venues/{id}/announcements` | Venue-manager announcement | bearer + manager |

Phase 5 is implemented end to end: PostGIS radius/filter search, detail aggregates, claims and staff verification/merge, licensed-place fallback, announcements, public consented check-ins and favourites. Provider-backed place search returns `503 provider_not_configured` when a licensed driver has no key; the default fixture adapter is development-only and serves no invented production data.

### 8.4 Social and matching

| Method | Path | Purpose | Auth |
|---|---|---|---|
| POST/DELETE | `/v1/users/{id}/follow` | Follow/unfollow — SOC-01 | bearer |
| POST | `/v1/connections/requests` | Send request — SOC-02 | bearer |
| POST | `/v1/connections/requests/{id}/accept` · `/decline` | Respond — SOC-02 | bearer |
| DELETE | `/v1/connections/{userId}` | Remove connection — SOC-03 | bearer |
| POST/DELETE | `/v1/blocks/{userId}` | Block/unblock — SOC-05 | bearer |
| POST/DELETE | `/v1/mutes/{userId}` | Mute/unmute — SOC-06 | bearer |
| GET | `/v1/people` | Search with filters — SOC-07 | bearer |
| GET | `/v1/recommendations/people` | Explained recommendations — MAT-01/02 | bearer |
| POST | `/v1/recommendations/{id}/feedback` | Dismiss / not-for-me — MAT-11 | bearer |
| POST | `/v1/recommendations/groups` | Group suggestions — MAT-10 | bearer |
| GET | `/v1/partner-search` | Activity-specific partner search — MAT-09 | bearer |
| GET | `/v1/me/connections/requests` | Incoming/outgoing connection requests | bearer |
| GET | `/v1/connections/{userId}/mutual` · `/shared` | Mutual connections and privacy-filtered shared clubs/venues | bearer |
| GET/PUT | `/v1/me/privacy` | Discoverability, matching opt-out, routine learning/matching, visibility | bearer |
| GET/PUT | `/v1/me/training-preferences` | Intensity, environment, group size, social intent, partner preference | bearer |
| GET/POST | `/v1/me/availability` | Recurring/override windows with IANA timezone | bearer |
| GET/DELETE | `/v1/me/routine` · `/v1/me/routine/signals/{id}` | Derived routine, reset and signal removal | bearer |
| GET | `/v1/partner-invitations` | Sent/received invitations | bearer |
| POST | `/v1/partner-invitations/{id}/accept` · `/decline` · `/withdraw` | Invitation lifecycle | bearer |

Phase 6 is implemented end to end: the server loads owner records through module services, expands schedules in the member's IANA zone (DST-correct), applies versioned weights, excludes blocked/opted-out/undiscoverable candidates, stores the score/factors/reasons, and exposes partner/group suggestions. No client can submit a score or see another member's raw coordinates or detailed schedule.

### 8.5 Clubs, crews and communities

| Method | Path | Purpose | Auth |
|---|---|---|---|
| POST · GET | `/v1/clubs` | Create / discover — CLB-01/02 | bearer / optional |
| GET · PATCH | `/v1/clubs/{clubId}` | Detail / edit (role-gated) — CLB-17/05 | optional / bearer |
| POST | `/v1/clubs/{clubId}/join` · `/leave` | Join, request, accept invitation state / leave — CLB-03 | bearer |
| GET · DELETE | `/v1/clubs/{clubId}/members` · `/members/{userId}` | Member list / remove — CLB-03 | bearer |
| GET | `/v1/clubs/{clubId}/members/requests` | Pending approval requests — CLB-03 | bearer |
| POST | `/v1/clubs/{clubId}/members/{userId}/accept` · `/reject` · `/suspend` · `/ban` · `/reinstate` · `/remove` | Membership moderation — CLB-03 | bearer |
| PUT · PATCH | `/v1/clubs/{clubId}/members/{userId}/role` | Role change — CLB-04/05 | bearer |
| POST | `/v1/clubs/{clubId}/invitations` | Invite by `user_id` and role — CLB-03 | bearer |
| GET | `/v1/me/club-invitations` | Own pending invitations — CLB-03 | bearer |
| POST | `/v1/club-invitations/{invitationId}/accept` · `/decline` | Invitation response — CLB-03 | bearer |
| GET · PUT | `/v1/clubs/{clubId}/permissions` | Effective matrix / configure role permissions — CLB-04 | bearer |
| GET · POST | `/v1/clubs/{clubId}/channels` | Visible channels / create member channel — CLB-06/07 | bearer |
| GET · POST | `/v1/community-channels/{channelId}/messages` | Channel history / post — CLB-06/07 | bearer |
| GET · POST | `/v1/clubs/{clubId}/posts` | Club feed / publish post or announcement — FED-01 | bearer |
| GET · POST | `/v1/posts/{postId}/comments` | Comments / reply — FED-04 | bearer |
| POST · DELETE | `/v1/posts/{postId}/reactions` · `/reactions/{reactionType}` | React / remove reaction — FED-04 | bearer |
| GET | `/v1/clubs/{clubId}/milestones` | Community achievements — CLB-13 | bearer |
| POST | `/v1/clubs/{clubId}/members/{userId}/buddy` | Assign a newcomer buddy — CLB-14 | bearer |
| GET · POST | `/v1/crews` | Search/list and create — CLB-11 | bearer |
| GET · PATCH | `/v1/crews/{crewId}` | Detail / edit (leader) — CLB-11 | bearer |
| POST | `/v1/crews/{crewId}/join` · `/leave` | Join/request / leave — CLB-11 | bearer |
| GET · DELETE | `/v1/crews/{crewId}/members` · `/members/{userId}` | Member list / remove — CLB-11 | bearer |
| GET | `/v1/crews/{crewId}/requests` | Pending crew requests — CLB-11 | bearer |
| POST | `/v1/crews/{crewId}/members/{userId}/accept` · `/reject` | Approve/decline requests — CLB-11 | bearer |
| POST | `/v1/crews/{crewId}/invitations` | Invite a member — CLB-11 | bearer |
| GET | `/v1/me/crew-invitations` | Own crew invitations — CLB-11 | bearer |
| POST | `/v1/crew-invitations/{invitationId}/accept` · `/decline` | Crew invitation response — CLB-11 | bearer |
| GET | `/v1/crews/{crewId}/channels` | Crew channels — CLB-11 | bearer |
| GET · PUT | `/v1/crews/{crewId}/availability` | Recurring availability — CLB-11 | bearer |

### 8.6 Events

| Method | Path | Purpose | Auth |
|---|---|---|---|
| POST | `/v1/events` | Create one-off/open invite (idempotent) — EVT-01/02 | bearer |
| POST | `/v1/events/series` | Create recurring series — EVT-04 | bearer |
| GET | `/v1/events` | Discovery: nearby, activity, date, community, open invite — EVT-11 | optional |
| POST | `/v1/events/by-ids` | Visible details for a set of events — EVT-11 | bearer |
| GET · PATCH · DELETE | `/v1/events/{eventId}` | Detail / edit / cancel instance — EVT-03/05/09 | optional / bearer |
| GET · PATCH · DELETE | `/v1/events/series/{seriesId}` | Series detail / edit future / cancel series — EVT-04/05/09 | bearer |
| POST · DELETE | `/v1/events/{eventId}/rsvp` | Going/interested/maybe/not_going/requested / withdraw — EVT-06/07/09 | bearer |
| POST | `/v1/events/{eventId}/rsvp/{userId}/accept` · `/reject` | Approve or reject a join request — EVT-06 | bearer |
| POST · DELETE | `/v1/events/{eventId}/waitlist` | Join / leave waitlist — EVT-08 | bearer |
| POST | `/v1/events/{eventId}/attendance` · `/attendance/confirm` | Record or confirm attendance — EVT-10 | bearer |
| GET | `/v1/events/{eventId}/attendance` | Organiser attendance ledger and summary — EVT-10 | bearer |
| PATCH | `/v1/events/{eventId}/visibility` | Participant-list visibility — EVT-14 | bearer |
| GET | `/v1/events/{eventId}/participants` | Visibility-controlled participant list — EVT-14 | bearer |
| POST | `/v1/events/{eventId}/recap` | Publish organiser recap — EVT-12 | bearer |
| GET · POST | `/v1/events/{eventId}/albums` | Shared albums — EVT-12 | bearer |
| POST | `/v1/events/{eventId}/albums/{albumId}/items` | Add a photo — EVT-12 | bearer |
| GET · POST | `/v1/events/{eventId}/feedback` | Feedback summary / participant feedback — EVT-12 | bearer |
| GET | `/v1/events/{eventId}/changes` | Change history for participants — EVT-05 | bearer |
| POST | `/v1/events/{eventId}/report` | Safety/reporting — SAF-02 | bearer |
| POST | `/v1/events/{eventId}/invitations` | Invite to invite-only event — EVT-03 | bearer |
| POST | `/v1/events/{eventId}/invitations/accept` · `/decline` | Event invitation response — EVT-03 | bearer |
| GET | `/v1/events/{eventId}/suggestions` | Related future activities — EVT-12 | bearer |

### 8.7 Messaging

| Method | Path | Purpose | Auth |
|---|---|---|---|
| GET | `/v1/conversations` | List with unread counts — MSG-04 | bearer |
| POST | `/v1/conversations` | Create DM/group (policy-checked) — MSG-01/05 | bearer |
| GET | `/v1/conversations/{id}/messages` | Cursor history — MSG-07 | bearer |
| POST | `/v1/conversations/{id}/messages` | Send (idempotent) — MSG-03/07 | bearer |
| PATCH | `/v1/messages/{id}` · `DELETE` | Edit window / delete own — MSG-03 | bearer |
| POST/DELETE | `/v1/messages/{id}/reactions` | React — MSG-03 | bearer |
| POST | `/v1/conversations/{id}/read` | Advance read state — MSG-04/17 | bearer |
| POST | `/v1/message-requests/{id}/accept` · `/decline` | Request handling — MSG-02 | bearer |
| POST | `/v1/conversations/{id}/mute` · `/leave` | Mute / leave — MSG-09/13 | bearer |

### 8.8 Media, posts and feed

| Method | Path | Purpose | Auth |
|---|---|---|---|
| POST | `/v1/media/uploads` | Issue presigned ticket — MED-01/02 | bearer |
| POST | `/v1/media/{id}/complete` | Begin processing — MED-03/04 | bearer |
| GET | `/v1/media/{id}` | Status + delivery URLs — MED-05 | bearer |
| DELETE | `/v1/media/{id}` | Delete — MED-07 | bearer |
| POST | `/v1/posts` | Create with tags (idempotent) — FED-01 | bearer |
| GET | `/v1/feed/home` · `/following` · `/club/{id}` · `/venue/{id}` · `/profile/{handle}` | Contextual feeds — FED-02/08 | bearer/optional |
| GET | `/v1/posts/{id}` | Detail with visibility — FED-05 | optional |
| DELETE | `/v1/posts/{id}` | Delete own — FED-06 | bearer |
| POST/DELETE | `/v1/posts/{id}/reactions` · `/saves` | Reactions and saves — FED-04 | bearer |
| POST | `/v1/posts/{id}/comments` | Comment/reply — FED-04 | bearer |
| GET | `/v1/hashtags/{slug}` | Hashtag page — FED-11 | optional |

### 8.9 Check-ins, status and Moments

| Method | Path | Purpose | Auth |
|---|---|---|---|
| POST | `/v1/checkins` | Create with visibility — CHK-01/02/04 | bearer |
| DELETE | `/v1/checkins/{id}` | Cancel — CHK-03 | bearer |
| GET | `/v1/checkins/me` | Own history — CHK-13 | bearer |
| GET | `/v1/checkins/venue/{id}` | Who is here (visibility filtered) — CHK-04 | bearer |
| PUT | `/v1/me/active-status` | Training now / open to session — CHK-06 | bearer |
| GET/DELETE | `/v1/me/routine` | View or reset derived routine — CHK-05 | bearer |
| POST | `/v1/moments` | Publish a Moment — CHK-07/09 | bearer |
| GET | `/v1/moments` · `/v1/clubs/{id}/moments` | Discovery / club Moments — CHK-09 | bearer |
| GET | `/v1/moments/prompt` | Current prompt — CHK-08 | bearer |

### 8.10 Trainers and bookings

| Method | Path | Purpose | Auth |
|---|---|---|---|
| POST | `/v1/professional/apply` | Application — TRN-01 | bearer |
| GET | `/v1/professional/me` · `PATCH` | Manage own professional profile — TRN-01 | bearer |
| GET | `/v1/trainers` | Discovery with filters — TRN-03 | optional |
| GET | `/v1/trainers/{handle}` | Public profile — TRN-04 | optional |
| CRUD | `/v1/professional/services` | Service catalogue — TRN-05 | bearer |
| GET/PUT | `/v1/professional/availability` | Availability and exceptions — TRN-07 | bearer |
| POST | `/v1/bookings` | Request booking (idempotent) — TRN-07/08 | bearer |
| POST | `/v1/bookings/{id}/accept` · `/decline` · `/cancel` · `/reschedule` | Booking lifecycle — TRN-07 | bearer |
| POST | `/v1/bookings/{id}/review` | Review after completion — TRN-10 | bearer |

### 8.11 Payments

| Method | Path | Purpose | Auth |
|---|---|---|---|
| GET | `/v1/products/{id}` | Server-authoritative price; rail resolved from classification — PAY-02/13 | bearer |
| POST | `/v1/orders` | Create order (idempotent) — PAY-03 | bearer |
| GET | `/v1/payments/{id}` | Payment state and provider reference — PAY-03 | bearer |
| POST | `/v1/payments/{id}/refund` | Full or partial refund — PAY-06 | bearer |
| POST | `/v1/store/verify` | Verify StoreKit/Play purchase — PAY-04 | bearer |
| GET | `/v1/subscriptions/me` | Entitlement and renewal state — PAY-07/08 | bearer |
| GET | `/v1/payouts` | Payout history — PAY-09/11 | bearer |
| GET/POST | `/v1/professional/me/connect` | Stripe Connect onboarding and KYC — PAY-09 | bearer |
| POST | `/v1/professional/qualifications` | Qualification evidence for review — TRN-02 | bearer |
| POST | `/v1/webhooks/{provider}` | Provider callbacks (signed) — PAY-04/12 | signature |

### 8.12 Notifications, search, safety and admin

| Method | Path | Purpose | Auth |
|---|---|---|---|
| POST | `/v1/devices` | Register push token — NTF-01 | bearer |
| GET | `/v1/notifications` · `POST /{id}/read` | Inbox — NTF-02 | bearer |
| GET/PUT | `/v1/notifications/preferences` | Categories, quiet hours — NTF-03 | bearer |
| GET | `/v1/search` | Federated search with type filters — NTF-07 | optional |
| GET | `/v1/discover` | Personalised discovery — NTF-09 | bearer |
| POST | `/v1/events/batch` | First-party product events, batched, no PII — ADR-054 | bearer |
| POST | `/v1/reports` | Report any object — SAF-01 | bearer |
| GET | `/v1/reports/{id}` | Own report status — SAF-04 | bearer |
| GET | `/v1/admin/reports` | Report queue — SAF-01 | staff |
| GET | `/v1/admin/cases/{id}` | Case detail and evidence — SAF-04 | staff |
| POST | `/v1/admin/cases/{id}/decision` | Moderation decision — SAF-04 | staff |
| POST | `/v1/admin/cases/{id}/enforcement` | Apply enforcement — SAF-05 | staff |
| POST | `/v1/admin/enforcements/{id}/revoke` | Revoke enforcement — SAF-05 | staff |
| POST | `/v1/admin/appeals/{id}/resolve` | Appeal — SAF-05 | staff |
| GET | `/v1/admin/audit` | Immutable audit trail — ADM-04 | staff |
| GET/POST | `/v1/admin/staff` | Staff accounts and roles — ADM-01/02 | staff |

---

## 9. Limits

| Resource | Limit |
|---|---|
| Request body | 1 MB JSON |
| Image upload | 15 MB source; min 200 px shortest side |
| Video upload | 150 MB, max 180 s for Moments, 600 s for posts |
| Message body | 4,000 characters |
| Post body | 2,200 characters |
| Comment | 1,000 characters |
| Bio | 500 characters |
| Post media | 10 images or 1 video |
| Event capacity | 1–500 |
| Group conversation members | 250 |
| Page size | 50 feeds, 100 reference lists |
| Search query | 120 characters |
| Concurrent uploads per user | 5 |

Limits are enforced server-side and mirrored in client validation so users get immediate feedback — never client-only.

---

## 10. WebSocket protocol

**Endpoint**: local `ws://localhost:3001/v1/socket`; closed-test `wss://<realtime-tunnel-host>/v1/socket`; production `wss://realtime.<primary-domain>/v1/socket` only after 18B. Authentication is `Authorization: Bearer <access>` on the upgrade request. Header authentication only — no query-string tokens, because they are recorded in proxy and access logs, which `SECURITY.md` §6 forbids. Both clients are native and can set upgrade headers, so there is no browser client to justify the fallback.

### 10.1 Lifecycle

1. Connect with an access token. The server validates the token and resolves the principal.
2. Client sends `hello` with `{device_id, app_version, resume: {conversation_id: last_seq}}`.
3. Server replies `ready` with `{server_time, heartbeat_interval_s}` and replays any missed events for subscribed conversations.
4. Client subscribes to topics it needs (`conversation:{id}`, `user:{id}` for notifications, `community:{id}` for announcements). Each subscription is authorised at subscribe time.
5. Heartbeat: ping/pong every 25 s; a missed pong closes the socket with `4408`.
6. Token expiry: server sends `token_expiring`; client refreshes over HTTP and sends `reauth`. Failure closes with `4401`.

### 10.2 Envelope

```json
{
  "id": "evt_01J…",
  "type": "message.created",
  "v": 1,
  "ts": "2026-12-06T18:04:11.212Z",
  "topic": "conversation:0f0b…",
  "seq": 1841,
  "data": { }
}
```

### 10.3 Event catalogue

| Type | Topic | Payload |
|---|---|---|
| `message.created` | `conversation:{id}` | message with `seq` |
| `message.updated` | `conversation:{id}` | message id, edited body |
| `message.deleted` | `conversation:{id}` | message id |
| `message.read` | `conversation:{id}` | user id, `last_read_seq` |
| `typing.started` / `typing.stopped` | `conversation:{id}` | user id, ttl |
| `presence.changed` | `user:{id}` | online flag, coarse last-seen |
| `conversation.added` / `removed` | `user:{id}` | conversation summary |
| `notification.created` | `user:{id}` | notification record |
| `event.updated` / `event.cancelled` | `event:{id}` | change summary |
| `attendance.changed` | `event:{id}` | counts and viewer state |
| `rsvp.waitlist_promoted` | `user:{id}` | event id, offer expiry |
| `club.announcement` | `community:{id}` | announcement |
| `community.member_changed` | `community:{id}` | user id, role, state |
| `moderation.enforced` | `user:{id}` | enforcement kind, scope |
| `media.ready` | `user:{id}` | media id, status |
| `token.expiring` | `user:{id}` | token expiry; client refreshes over HTTP then sends `reauth` |
| `error` | `user:{id}` | code, message, retryable |
| `server.shutdown` | `user:{id}` | retry delay before reconnect |

A single account may hold at most **5 concurrent sockets** (one per device plus a reconnect grace). A sixth connection closes the oldest with `4429`. The socket carries no writes except ephemeral `typing.*`, `subscribe`/`unsubscribe` and `ack`; every persisted mutation is HTTP (`ADR-006`).

Ephemeral events (`typing.*`, `presence.*`) are never persisted. Every persisted event carries a `seq` scoped to its topic so clients can resume without gaps.

### 10.4 Close codes

| Code | Meaning | Client behaviour |
|---|---|---|
| 1000 | Normal | Reconnect on next foreground |
| 4401 | Unauthenticated | Refresh, then reconnect |
| 4403 | Forbidden subscription | Do not retry that topic |
| 4408 | Heartbeat timeout | Reconnect with backoff |
| 4429 | Rate limited | Back off per `Retry-After` |
| 4500 | Server error | Backoff, then reconnect |

Reconnect uses exponential backoff with jitter (1 s → 30 s cap), resets on success, and pauses in the background.

---

## 11. Upload protocol

1. `POST /v1/media/uploads` with `purpose`, `content_type`, `byte_size`, `checksum_sha256`. Server validates quota and type, creates a `pending` asset, returns a single-use presigned URL plus required fields and an expiry.
2. Client uploads directly to the storage adapter. Locally this is the API's signed `/_local/storage/{token}` route; in production it is S3. The client follows the returned URL and does not assume a provider.

> The local storage route is a development adapter detail, not part of the public contract. It is registered only when `STORAGE_DRIVER=local`, requires a signed single-use ticket and is absent in production.
3. `POST /v1/media/{id}/complete` triggers processing.
4. Client polls `GET /v1/media/{id}` or waits for the `media.ready` realtime event.
5. Statuses: `pending` → `uploaded` → `processing` → `ready` | `rejected`. `rejected` includes a `code` the client can explain.

An upload ticket is bound to the owner; a ticket cannot be reused after `complete`, and an uncompleted ticket expires. Uploading to a foreign key is impossible because the storage key is derived server-side.

---

## 12. Versioning and deprecation

- Additive changes (new fields, new enum values, new endpoints, new optional parameters) ship in `v1`.
- Breaking changes require `v2` and an ADR.
- Deprecations are announced in the contract (`deprecated: true`), return `Deprecation` and `Sunset` headers, and are tracked in `KNOWN_ISSUES.md` until removal.
- Clients declare `X-Client-Version` and `X-Platform`; the server may return `426 upgrade_required` with a store link when a client is below the supported floor (PLT-09).

---

## 13. Contract workflow

1. Change `contracts/openapi/swolo.v1.yaml` (and `contracts/websocket/events.schema.json` if the socket changed). See [`../contracts/README.md`](../contracts/README.md) for the validation commands.
2. CI: OpenAPI lint, breaking-change diff against the last released tag, and generation of Swift and Kotlin models.
3. Both clients build against the regenerated models.
4. This document's tables and limits are updated if they changed.
5. The contract version is tagged in the release notes.

A PR that changes behaviour without changing the contract (or vice versa) is rejected by review.
