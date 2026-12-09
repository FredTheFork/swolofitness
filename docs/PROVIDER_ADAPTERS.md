# SWOLO — Provider Adapters

| | |
|---|---|
| Status | Phase 1.5 design; places, map-style, storage, email and auth adapters implemented through Phase 6 |
| Last reviewed | 2026-12-07 |
| Authority | The ports that isolate external infrastructure, their local and production adapters, configuration and contract tests |
| Companions | [`COST_ZERO_DEVELOPMENT_PLAN.md`](COST_ZERO_DEVELOPMENT_PLAN.md), [`LOCAL_DEV_INFRASTRUCTURE.md`](LOCAL_DEV_INFRASTRUCTURE.md), [`architecture/BACKEND_ARCHITECTURE.md`](architecture/BACKEND_ARCHITECTURE.md), [`EXTERNAL_SERVICES.md`](EXTERNAL_SERVICES.md) |
| ADRs | ADR-058, ADR-060, ADR-063, ADR-066 |

---

## 1. Rule

Business logic depends on **ports**, never on a provider SDK. A module may import `ObjectStoragePort`; it may not import `@aws-sdk/client-s3`, `stripe`, `nodemailer`, `firebase-admin` or a filesystem API. Adapters live in `backend/libs/platform/providers/<port>/<adapter>` and are selected by configuration at composition time.

Every adapter must pass the same contract test suite as its siblings. A local adapter that behaves differently in a way the domain can observe is a defect, not a local convenience.

```
domain/application → Port interface → Adapter (local | production)
                              ↑
                    selected at boot from APP_ENV + *_DRIVER
```

The ports are TypeScript interfaces in `backend/libs/platform`; they contain no Nest decorators, no SDK types and no environment branching.

---

## 2. Port catalogue

| Port | Responsibility | Local adapter | Production adapter | Config |
|---|---|---|---|---|
| `Database` | Transactions, migrations, health, read/write | PostgreSQL/PostGIS container | RDS PostgreSQL/PostGIS | `DATABASE_URL` |
| `Cache` | Get/set/expire/incr, pub/sub, presence | Redis container | ElastiCache Redis | `REDIS_URL`, `CACHE_DRIVER` |
| `ObjectStorage` | Upload tickets, put/get, signed URLs, delete, metadata | `LocalStorageAdapter` (filesystem + HMAC) | S3 + CloudFront signer — **not implemented; `STORAGE_DRIVER=s3` fails startup (KI-31)** | `STORAGE_DRIVER`, `LOCAL_MEDIA_ROOT`, `S3_*`, `CDN_*` |
| `JobQueue` | Enqueue, delayed/scheduled, retry, dead-letter, idempotency | BullMQ on Redis | SQS + scheduler | `QUEUE_DRIVER`, `SQS_*` |
| `Email` | Transactional send, templates, bounce/complaint hooks | Mailpit SMTP | SES or configured provider | `EMAIL_DRIVER`, `SMTP_*`, `EMAIL_API_KEY` |
| `SocialIdentityProvider` | Verify Apple/Google identity tokens | Real verifier + local test issuer for tests | Apple/Google JWKS | `APPLE_*`, `GOOGLE_*` |
| `PaymentProvider` | Intents, capture, refund, subscription, payout, webhook verification | `FakePaymentProvider` | Stripe + Connect | `PAYMENT_DRIVER`, `STRIPE_*` |
| `StoreBillingProvider` | Verify StoreKit 2 / Play Billing receipts and restore | `FakeStoreBillingAdapter` (test receipts only) | Apple/Google server APIs | `STORE_BILLING_DRIVER`, `APPLE_IAP_*`, `GOOGLE_PLAY_*` |
| `PushProvider` | Deliver APNs/FCM notification, invalidate tokens | `LogPushProvider` + local notification | APNs / FCM | `PUSH_DRIVER`, `APNS_*`, `FCM_*` |
| `PlacesProvider` | Autocomplete, geocode, reverse geocode | Seeded fixture adapter | Licensed provider | `PLACES_DRIVER`, `PLACES_API_KEY` |
| `ModerationProvider` | Text/image/video screening | Deterministic local classifier | Licensed provider | `MODERATION_DRIVER`, `MODERATION_API_KEY` |
| `MapStyleProvider` | Serve style/config to native MapLibre clients | Local style + tile fixture | Licensed style/tile origin | `MAP_STYLE_URL` |
| `SecretsProvider` | Read named secrets at boot | `.env.local` | Secrets Manager | `SECRETS_DRIVER` |
| `TelemetryExporter` | Logs, metrics, traces | Console/OTLP collector | CloudWatch/OTel backend | `OTEL_*` |
| `CrashReportingProvider` | Initialise native/server crash reporting, capture events, redact PII | `NoopCrashReportingAdapter` | Sentry or configured provider | `CRASH_REPORTING_DRIVER`, `SENTRY_DSN` |
| `AppAttestationProvider` | Verify Play Integrity (Android) / App Attest (iOS) for sensitive actions; `platform` dispatches by client platform | `TestAttestationAdapter` (test tokens only) | Play Integrity / App Attest, both configured | `ATTESTATION_DRIVER`, `PLAY_INTEGRITY_*`, `APP_ATTEST_*` |
| `FeatureFlags` | Server-side capability state | PostgreSQL table | PostgreSQL table | — |

`Database` is not swappable to a different engine: PostgreSQL + PostGIS is a product requirement (ADR-004). The port exists to keep connection/transaction handling out of domain code, not to support SQLite or a different database.

---

## 3. Configuration matrix

| Variable | `local` | `closed-test` | `production` |
|---|---|---|---|
| `APP_ENV` | `local` | `closed-test` | `production` |
| `DATABASE_URL` | local container | same local container | RDS, TLS required |
| `CACHE_DRIVER` | `redis` | `redis` | `elasticache` |
| `STORAGE_DRIVER` | `local` | `local` | `s3` |
| `QUEUE_DRIVER` | `bullmq` | `bullmq` | `sqs` |
| `EMAIL_DRIVER` | `mailpit` | `mailpit` | `ses` or provider |
| `PAYMENT_DRIVER` | `fake` | `fake` | `stripe` (real-world) + store billing |
| `STORE_BILLING_DRIVER` | `fake` | `fake` | `store` |
| `ATTESTATION_DRIVER` | `test` | `test` | `platform` (one port selects the platform verifier) |
| `CRASH_REPORTING_DRIVER` | `noop` | `noop` or `sentry` | `sentry` or configured provider |
| `PUSH_DRIVER` | `log` | `log` or `fcm` | `apns` + `fcm` |
| `PLACES_DRIVER` | `fixture` | `fixture` | `licensed` |
| `MODERATION_DRIVER` | `local` | `local` | `licensed` |
| `MAP_STYLE_URL` | `/v1/map/style.json` (API-resolved) | API/tunnel-resolved fixture | licensed HTTPS origin |
| `SECRETS_DRIVER` | `env` | `env` | `aws-secrets-manager` |
| `AUTH_ALLOW_STAFF_MFA_BYPASS` | `false` (may be true only in local with explicit flag) | `false` | `false` |
| `SEED_*` | allowed | allowed, test-only | **forbidden** |
| `DEBUG_*` | allowed | minimal | **forbidden** |

`closed-test` is the local stack exposed through a tunnel; its data and drivers are the same as local, but it must use test accounts and application authentication. It is not a production-like environment and must never receive real member data.

---

## 4. Local adapter details

### 4.1 ObjectStorage

- Keys are server-generated, opaque and scoped to a bucket/purpose; clients never choose a path.
- Upload tickets are HMAC-signed, single-use, owner-bound and expire after 15 minutes.
- Local URLs point at `/_local/storage/{token}` on the API origin. The route is registered only for `STORAGE_DRIVER=local` and is absent from the public OpenAPI contract.
- `get` enforces ownership and visibility at the application layer; a signed URL is minted only after authorisation.
- Delete removes the original and all variants; a missing object is idempotent.
- Path traversal, symlinks and absolute keys are rejected.
- A disk-space guard and per-user quota prevent exhaustion.

### 4.2 JobQueue

- `enqueue(name, payload, {delaySeconds, idempotencyKey, maxAttempts})`.
- BullMQ `jobId` is derived from the idempotency key; duplicate enqueues are no-ops.
- Retries use exponential backoff with jitter; exhausted jobs move to a failed set and a dead-letter queue.
- Delayed jobs up to the provider's limit; longer schedules are persisted by the owning module and swept by a scheduler (for example the account-deletion `scheduled_for` job).
- Worker handlers are idempotent and record `(consumer, event_id)` in `processed_event` inside the same transaction as the effect.
- The production SQS adapter maps the same semantics; SQS's 15-minute delay limit is handled by the scheduler for longer delays.

### 4.3 Email

- The same MJML/HTML/text templates as production.
- All links use `APP_ORIGIN`; in a tunnel session that is the tunnel origin.
- Mailpit captures every message; no outbound network call is made.

### 4.4 Payment

`FakePaymentProvider` supports:

| Scenario | Behaviour |
|---|---|
| `success` | Intent created, captured, payment row `succeeded`, entitlement granted, ledger entry written |
| `decline` | Payment `failed` with a provider-style decline code; no entitlement |
| `cancel` | Intent `cancelled`; order remains open or is closed per policy |
| `refund` | Full/partial refund row; entitlement revoked/adjusted per policy; ledger reversal |
| `dispute` | Dispute row with evidence deadline; entitlement held/revoked per policy |
| `duplicate_webhook` | Second delivery is a no-op via `(provider, provider_event_id)` |
| `out_of_order` | Events are reconciled by provider object version/state, not arrival order |

The fake provider never marks a payment successful because a client says so. The client creates an order and observes server state. A local CLI/test harness drives scenarios; debug builds may expose a clearly labelled developer action compiled out of release.

### 4.5 Push

- The notification row is written first; the push attempt is a delivery detail.
- The log adapter records provider, token fingerprint, payload class and outcome; it never logs the payload body.
- Invalid-token handling is tested by feeding a `410`/`UNREGISTERED` response.

### 4.6 Places and maps

- `PlacesFixtureAdapter` serves a small seeded dataset for the development cities; unknown queries return an empty result, not invented addresses.
- `MapboxPlacesAdapter` is selected by `PLACES_DRIVER=mapbox` and requires `PLACES_API_KEY`; without a key the licensed driver fails closed with `503 provider_not_configured` rather than falling back silently. It implements the same autocomplete/reverse contract as the fixture and must pass the shared contract tests before production use.
- MapLibre style/tile fixtures are licence-clean and committed under `testing/fixtures/maps`; no public tile server is scraped. The local `MapStyleProvider` serves them through the API `/v1/map/*` route, which is absent in production; `/v1/config` resolves the style URL against the caller's base host.
- Native maps are a presentation-layer provider choice, not a backend dependency: iOS uses MapKit (no extra SDK or key), Android uses MapLibre `11.8.0` with the style URL from `/v1/config`. Both consume the same venue records and return consistent venue IDs and distances from the API.
- Production MapLibre style/tile and places providers are configured after terms review; PostGIS remains authoritative for SWOLO venue search.

### 4.7 Moderation

- The local adapter is deterministic: a configured blocklist, MIME/type checks and a test hook for "allow"/"reject".
- Public visibility fails closed when screening is unavailable, exactly as production (ADR-026).
- The local adapter is never accepted in production.

---

## 5. Payment and store billing model

The domain model is unchanged: `product`, `purchase_classification`, `order`, `payment`, `refund`, `subscription`, `entitlement`, `payout`, `payment_dispute`, `tax_record`, `ledger_entry`.

- The server resolves the rail from `purchase_classification`; the client never chooses it.
- **The fake provider is the test provider for Phase 13.** It supports the full scenario set and a separate `FakeStoreBillingAdapter` covers store receipt shapes. There is no second "test payment provider" adapter; Stripe test mode is a production-adapter validation at 18B, not a local requirement.
- Never report "payments work" without naming the adapter and mode (`fake`, `stripe-test`, `stripe-live`, `store-test`).
- The server snapshots amount, currency and rail on the order.
- Entitlements are the only access authority; a payment row alone grants nothing.
- Provider references are unique; webhook replay is a no-op; ledger entries are append-only.
- **Fake provider ≠ real payment.** Phase 13 tests the fake provider and the domain. Stripe test mode is tested only when activated in 18B; live mode only in 18C. A phase report must say which was exercised.

---

## 6. Adapter contract tests

Each port has a shared suite that every adapter must pass. The suite is the definition of parity; it is not optional for the local adapter.

| Port | Required cases |
|---|---|
| `ObjectStorage` | put/get/head/delete; missing object; expired ticket; wrong owner; path traversal; signed URL expiry; delete removes variants |
| `JobQueue` | immediate, delayed, retry, backoff, max attempts, dead-letter, duplicate idempotency key, worker crash/requeue |
| `Email` | send, template variables, link origin, header injection rejected, provider failure surfaced |
| `PaymentProvider` | success, decline, cancel, full/partial refund, duplicate webhook, out-of-order webhook, invalid signature, idempotent order, payout state |
| `StoreBillingProvider` | valid receipt, forged receipt, expired subscription, restore, sandbox/production separation |
| `AppAttestationProvider` | valid, invalid, replay, wrong device, provider timeout; local-only test token never accepted in production |
| `CrashReportingProvider` | init, capture, PII redaction, provider failure does not crash the request |
| `PushProvider` | accepted, invalid token, provider 5xx retry, payload minimisation |
| `PlacesProvider` | autocomplete, empty result, reverse geocode, provider timeout, no raw coordinate leak |
| `ModerationProvider` | allow, reject, timeout fails closed for public, reason code stored |
| `Cache` | get/set/TTL/delete, Redis loss degrades to database, no business record only in cache |
| `Database` | migrations from empty, forward migration, transaction rollback, constraint violation mapping |

The suites run in CI against the local adapters and, when credentials exist, against sandbox production adapters. A production adapter that has not passed the suite is not enabled.

---

## 7. Startup validation

`loadConfig()` runs before any listener binds and fails fast with a list of violations; it never starts in a degraded production mode. The Phase 2 schema currently enforces the environment, driver, bind, MFA-bypass, HTTPS map/origin and local-host checks. Provider key completeness, TLS on `DATABASE_URL` and the remaining activation checks below are **Phase 18C work**, not current behaviour; do not treat this section as a substitute for that gate.

Production rejects:

- `APP_ENV=production` with `PAYMENT_DRIVER=fake`, `STORE_BILLING_DRIVER=fake` or `ATTESTATION_DRIVER=test`, or any fake/test driver.
- `APP_ENV=production` with `ADMIN_BIND=127.0.0.1` or `localhost`; the task must bind `0.0.0.0:3002` with a security group that admits only the ALB. Local stays loopback.
- `ATTESTATION_DRIVER=platform` missing either `PLAY_INTEGRITY_*` or `APP_ATTEST_*`; both platform verifiers must be configured.
- `STORAGE_DRIVER=local`, `QUEUE_DRIVER=bullmq`, `EMAIL_DRIVER=mailpit`, `PUSH_DRIVER=log`, `PLACES_DRIVER=fixture`, `MODERATION_DRIVER=local`, `SECRETS_DRIVER=env`, `CRASH_REPORTING_DRIVER=noop`.
- `AUTH_ALLOW_STAFF_MFA_BYPASS=true`, `SEED_*`, `DEBUG_*`.
- `APP_ORIGIN` containing `localhost`, `127.0.0.1`, `.local`, `.test` or a Quick Tunnel hostname.
- Missing `STRIPE_*`, `APNS_*`, `FCM_*`, `S3_*`, `SQS_*`, `SENTRY_DSN`, `PLAY_INTEGRITY_*`, `APP_ATTEST_*`, `DATABASE_URL` TLS or other required production values.
- A feature flag that would enable a development-only capability.

`closed-test` rejects production secrets and real member data; it requires authentication and rate limits but may use local drivers.

A production boot failure is the correct outcome for an incomplete configuration. "It started, so it must be fine" is not a security control.

---

## 8. Migration path from local to production

1. Implement the domain against ports; pass the local adapter suite.
2. Add the production adapter; pass the same suite against a sandbox/test account.
3. Add startup validation and configuration documentation.
4. In 18B/18C, activate the account, set secrets in the managed store, switch the driver by environment variable, deploy the same image, and run the parity suite.
5. Migrate data with the documented export/import and migration process; verify counts, constraints and media checksums.
6. Keep the local stack working; production activation never deletes it.

No feature code changes between local and production. Only configuration and the adapter implementation change.

---

## 9. Forbidden patterns

- Importing an AWS, Stripe, Firebase, Google Maps, Sentry or mail SDK in a domain/application file.
- Calling `fs` outside `LocalStorageAdapter`.
- Calling `nodemailer` outside `EmailAdapter`.
- Branching on `NODE_ENV` inside business logic.
- A controller that trusts a client-provided price, rail, entitlement or payment status.
- A local route that remains registered in production.
- A "temporary" fake that becomes the production path because activation was deferred.
- Accepting a fake store receipt or a test attestation token in production.
- Logging a provider secret or a signed URL.

CI enforces the import boundaries; review enforces the rest.

---

## 10. Module → local dependency check

Every one of the 27 modules runs on local infrastructure. No module requires AWS or a paid service.

| Module | Local dependency | External adapter? |
|---|---|---|
| Auth | PostgreSQL, Redis, Mailpit | Social token verifier (optional) |
| Users | PostgreSQL | — |
| Profiles | PostgreSQL | — |
| SocialGraph | PostgreSQL | — |
| Taxonomy | PostgreSQL | — |
| Venues | PostgreSQL/PostGIS | Places fixture |
| Geolocation | PostgreSQL, Redis | Places fixture |
| Matching | PostgreSQL/PostGIS, Redis | — |
| Clubs | PostgreSQL | — |
| Crews | PostgreSQL | — |
| Events | PostgreSQL, Redis/BullMQ | — |
| Attendance | PostgreSQL | — |
| Messaging | PostgreSQL, Redis, realtime | — |
| Media | PostgreSQL, filesystem, BullMQ, ffmpeg | — |
| Posts | PostgreSQL, filesystem | — |
| Comments | PostgreSQL | — |
| Reactions | PostgreSQL | — |
| CheckIns | PostgreSQL/PostGIS | — |
| Moments | PostgreSQL, filesystem, BullMQ | — |
| Trainers | PostgreSQL | — |
| Bookings | PostgreSQL | — |
| Payments | PostgreSQL, BullMQ | Fake provider (Stripe later) |
| Notifications | PostgreSQL, BullMQ | Log push / Mailpit (APNs/FCM later) |
| Search | PostgreSQL | — |
| Moderation | PostgreSQL, BullMQ | Local classifier (provider later) |
| Administration | PostgreSQL, Redis | — |
| Analytics | PostgreSQL | — |

The module ownership of tables is unchanged; this table is a runtime check, not a new boundary.
