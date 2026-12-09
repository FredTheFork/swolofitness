# SWOLO — External Services and Configuration

| | |
|---|---|
| Status | Phase 1.5 register. Nothing paid is configured; local equivalents are the default |
| Last reviewed | 2026-12-06 |
| Authority | Which external accounts and credentials exist, what they are for, what runs locally instead, and when activation is allowed |
| Companions | [`COST_ZERO_DEVELOPMENT_PLAN.md`](COST_ZERO_DEVELOPMENT_PLAN.md), [`PROVIDER_ADAPTERS.md`](PROVIDER_ADAPTERS.md), [`RELEASE_GATES.md`](RELEASE_GATES.md), [`DEPLOYMENT.md`](DEPLOYMENT.md) |

**Rules**

1. Credentials are never pasted into chat, committed, screenshotted, logged or written into documentation. They live in the secret manager (or, locally, an untracked `.env.local`).
2. This file records the **name** of each variable and its purpose, never the value.
3. A service with no account is **deferred**, not a blocker for local development.
4. No paid service is activated before Phase 18B/18C and explicit owner approval (ADR-062).
5. Every external dependency has a port and a local adapter (ADR-058) or a documented "not configured" response.

---

## 1. Activation register

| ID | Service | Purpose | Local / free equivalent | Needed at | Status |
|---|---|---|---|---|---|
| DEP-01 | **AWS account** (org, billing, IAM) | ECS, RDS, ElastiCache, S3, CloudFront, SQS, Secrets Manager, CloudWatch, Route 53, ACM, WAF | Local containers + Node processes | 18C | **Deferred** — not provisioned |
| DEP-02 | **Domain names** | API/realtime/links hosts, universal links, App Links, deletion URL | `.example` placeholders; `localhost`/tunnel | 18B | **Not purchased** — Q-09 |
| DEP-03 | **Apple Developer Program** | App Store Connect, TestFlight, APNs, distribution signing | Xcode simulator; free Personal Team for personal devices (7-day profile) | 18B | **Deferred** |
| DEP-04 | **Google Play Console** | Play tracks, Play Billing, Data safety, deletion URL declaration | Debug/release APK signed with a local keystore; direct install | 18B | **Deferred** |
| DEP-05 | **Firebase project** (FCM) | Android push | In-app notifications + log adapter; optional free FCM | 14 (optional) | **Optional, free** |
| DEP-06 | **Places / geocoding provider** | Address autocomplete and geocoding | `PlacesFixtureAdapter` + manual coordinate entry; PostGIS venue search | 18C | **Deferred** — Q-10 |
| DEP-07 | **Android MapLibre style/tile provider** | Production Android map tiles/style; iOS uses MapKit | Local licence-clean style/tile fixtures for seeded cities | 18C | **Deferred** — terms review required |
| DEP-08 | **Transactional email provider** | Verification, reset, security notices, receipts | Mailpit SMTP + UI | 18C | **Deferred** — Q-12 |
| DEP-09 | **Content moderation provider** | Text/image/video screening | Deterministic local classifier; fail-closed for public | 18C | **Deferred** — Q-05 |
| DEP-10 | **Stripe / Connect** | Real-world payments, KYC, payouts | `FakePaymentProvider` with full scenarios | 18B test / 18C live | **Deferred** |
| DEP-11 | **Store products** (StoreKit/Play) | Digital purchases and subscriptions | Fake store receipts in tests | 18B | **Deferred** |
| DEP-12 | **Error/performance monitoring** | Crash reporting, traces, alerts | Local structured logs + OTel console/collector | 18C | **Deferred** |
| DEP-13 | **CI/CD platform** | Free Linux CI; optional self-hosted Mac | GitHub Actions free minutes; local scripts | 2 | **Free tiers only** |
| DEP-14 | **Legal review** | Policies, terms, retention, payouts | Documented assumptions; policy text marked draft | 18B | **Deferred** — Q-06 |
| DEP-15 | **Penetration test** | Pre-launch security assessment | Local ASVS/MASVS checklist in Phase 17; paid engagement at 18B | 18B | **Deferred** |
| DEP-16 | **Moderation staffing** | Human review at public launch | One local moderator account for build/beta | 18B | **Deferred** — Q-19 |
| DEP-17 | **Video transcoding** | Post/Moment video processing | `ffmpeg` in the local worker | **Now** | **Free/local** |
| DEP-18 | **Company/legal entity** | Store accounts, Stripe, payouts, regulator correspondence | None | 18B | **Deferred** — Q-20 |
| DEP-19 | **Cloudflare Quick Tunnel** | Remote closed testing | LAN access | **Now (B)** | **Free, temporary** — terms check per use |
| DEP-20 | **Map data licence** | Legal use of production map data | Local fixtures only | 18C | **Deferred** |
| DEP-21 | **Platform attestation** (Play Integrity / App Attest) | Abuse resistance for payments and professional actions | `TestAttestationAdapter`, test tokens only | 18B | **Deferred** — requires app registration; no separate fee |

The old Google Maps SDK key (formerly DEP-07) is **withdrawn**: ADR-068 uses MapKit on iOS and MapLibre on Android, removing the mandatory Google Maps billing dependency.

---

## 2. Environment variables

### 2.1 Backend — runtime and adapters

| Variable | Purpose | Local default | Production requirement |
|---|---|---|---|
| `APP_ENV` | Environment class | `local` | `production` |
| `APP_ORIGIN` | Canonical API origin for links/CORS | `http://localhost:3000` | HTTPS production origin |
| `DATABASE_URL` | PostgreSQL connection | local container | RDS, TLS required |
| `REDIS_URL` | Cache/queue/presence | local Redis | ElastiCache, TLS/auth |
| `CACHE_DRIVER` | Cache adapter | `redis` | `elasticache` |
| `STORAGE_DRIVER` | Object storage adapter | `local` | `s3` |
| `LOCAL_MEDIA_ROOT` | Local media directory | `.local/media` | absent |
| `QUEUE_DRIVER` | Job queue adapter | `bullmq` | `sqs` |
| `EMAIL_DRIVER` | Email adapter | `mailpit` | `ses` or provider |
| `SMTP_HOST` / `SMTP_PORT` | Local SMTP | `localhost` / `1025` | absent/real provider |
| `PAYMENT_DRIVER` | Payment adapter | `fake` | `stripe` (+ store billing) |
| `STORE_BILLING_DRIVER` | Store receipt adapter | `fake` | `store` |
| `ATTESTATION_DRIVER` | Platform attestation | `test` | `platform` (dispatches Play Integrity/App Attest) |
| `CRASH_REPORTING_DRIVER` | Crash reporting | `noop` | `sentry`/configured provider |
| `ADMIN_BIND` / `ADMIN_PORT` | Staff listener | `127.0.0.1` / `3002` | `0.0.0.0` inside the task / `3002`; security group permits only the ALB |
| `PUSH_DRIVER` | Push adapter | `log` | `apns`/`fcm` |
| `PLACES_DRIVER` | Places adapter | `fixture` | licensed |
| `MODERATION_DRIVER` | Screening adapter | `local` | licensed |
| `MAP_STYLE_URL` | MapLibre style URL | `/v1/map/style.json` (API-resolved) | licensed HTTPS origin |
| `SECRETS_DRIVER` | Secret loader | `env` | `aws-secrets-manager` |
| `JWT_SIGNING_KEY` | Member access-token signing | local value | managed secret, rotating `kid` |
| `STAFF_JWT_SIGNING_KEY` | Staff realm signing | local value | distinct managed secret |
| `REFRESH_TOKEN_PEPPER` | Refresh-token hashing | local value | managed secret |
| `SEED_MODERATOR_PASSWORD` | Local/test seed only | generated/printed once | **forbidden** |
| `AUTH_ALLOW_STAFF_MFA_BYPASS` | Local MFA bypass | `false` | **must be false** |
| `S3_REGION` / `S3_BUCKET_MEDIA` | Production media | absent | required when `STORAGE_DRIVER=s3` |
| `CDN_MEDIA_HOST` / `CDN_SIGNING_KEY` | Signed delivery | absent | required |
| `SQS_QUEUE_PREFIX` | Queue naming | absent | required |
| `PLACES_API_KEY` | Licensed places | absent (fixture) | required when licensed |
| `MODERATION_API_KEY` | Licensed screening | absent (local) | required when licensed |
| `EMAIL_API_KEY` / `EMAIL_FROM` | Production email | absent | required when provider |
| `APNS_KEY_ID` / `APNS_TEAM_ID` / `APNS_PRIVATE_KEY` / `APNS_BUNDLE_ID` | iOS push | absent | 18B/18C |
| `FCM_PROJECT_ID` / `FCM_CLIENT_EMAIL` / `FCM_PRIVATE_KEY` | Android push | absent | optional/18C |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | Payments | absent (fake) | 18B/18C |
| `SENTRY_DSN` | Crash reporting | absent (no-op) | 18C |
| `PLAY_INTEGRITY_*` / `APP_ATTEST_*` | Platform attestation | absent (test adapter) | 18B |
| `APPLE_IAP_SHARED_SECRET` / `APPLE_IAP_KEY_ID` / `APPLE_IAP_ISSUER_ID` / `APPLE_IAP_PRIVATE_KEY` | StoreKit verification | absent (fake tests) | 18B |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` / `GOOGLE_PLAY_PACKAGE_NAME` | Play verification | absent | 18B |
| `OTEL_EXPORTER_OTLP_ENDPOINT` / `OTEL_SERVICE_NAME` | Telemetry | local collector/console | production collector |
| `FEATURE_FLAG_DEFAULTS` | Bootstrap defaults only | local defaults | database state |

### 2.2 iOS

| Variable | Purpose | Secret |
|---|---|---|
| `API_BASE_URL` | Per-configuration API host | No |
| `REALTIME_URL` | WebSocket host | No |
| `GOOGLE_IOS_CLIENT_ID` | Google sign-in (optional until credentials) | No (public client id) |
| `MAP_STYLE_URL` | MapLibre style URL (served via `/v1/config` where possible) | No |
| `SENTRY_DSN` (or equivalent) | Crash/error reporting | No (public DSN) |

No Google Maps key. Signing certificates/provisioning profiles live in the Apple account/CI secret store, never the repository.

### 2.3 Android

| Variable | Purpose | Secret |
|---|---|---|
| `API_BASE_URL` | Per-build-type API host | No |
| `REALTIME_URL` | WebSocket host | No |
| `GOOGLE_WEB_CLIENT_ID` | Google sign-in audience | No |
| `MAP_STYLE_URL` | MapLibre style URL | No |
| `FCM_PROJECT_ID` / `google-services.json` | Optional FCM | Config, not a server secret |
| `SENTRY_DSN` (or equivalent) | Crash reporting | No |

No Google Maps key. The upload keystore and passwords live outside the repository; for local release-APK testing a local keystore is used and backed up securely.

---

## 3. What the owner must do

### Now (Phase 2 onward)

**Nothing paid.** No AWS, domain, Apple, Google, Stripe or billing information is required. Phase 1.5 is accepted; the owner approves each phase. Phase 2 uses only local containers, no credentials.

### At Phase 18B (after explicit approval)

1. Confirm the legal entity and billing owner (DEP-18, Q-20).
2. Enrol in the Apple Developer Program and create the App Store Connect record (DEP-03).
3. Create the Google Play Console account and app record (DEP-04).
4. Register the domain(s) and configure DNS/TLS (DEP-02, Q-09).
5. Create Stripe and Connect in test mode; begin KYC/onboarding (DEP-10, Q-21).
6. Create StoreKit/Play Billing products and map them to `purchase_classification` (DEP-11).
7. Select and contract production email/places/moderation providers if not already chosen (DEP-06/08/09, Q-05/Q-10/Q-12).
8. Engage legal review (DEP-14, Q-06).
9. Decide launch moderation coverage (DEP-16, Q-19).

### At Phase 18C (separate approval)

1. Create the AWS account, budget and Terraform bootstrap (DEP-01).
2. Activate RDS/ElastiCache/S3/CloudFront/SQS/Secrets/CloudWatch and the ECS services.
3. Switch Stripe to live, configure APNs/FCM, licensed places/tiles/moderation/email/monitoring.
4. Run parity, restore, load, security and store-submission checks.

Until then, local containers, local adapters and test accounts are the supported environment. **Never ask the owner for billing details to unblock ordinary development.**
