# SWOLO — Local Development Infrastructure

| | |
|---|---|
| Status | Phase 2 implementation. Component services and the Compose stack are verified; the hosted `backend.yml` local-stack job ran `dev-up`, health checks and the integration suite (run 48338632440). GitHub Codespaces is supported through `.devcontainer/` and `./scripts/dev-codespace` |
| Last reviewed | 2026-12-09 |
| Authority | The local stack, ports, data, commands, device networking, tunnel runbook and local security rules |
| Companions | [`COST_ZERO_DEVELOPMENT_PLAN.md`](COST_ZERO_DEVELOPMENT_PLAN.md), [`PROVIDER_ADAPTERS.md`](PROVIDER_ADAPTERS.md), [`DEPLOYMENT.md`](DEPLOYMENT.md), [`architecture/INFRASTRUCTURE.md`](architecture/INFRASTRUCTURE.md) |
| Runtime | Docker Compose (or a compatible free runtime) + native Node processes + Xcode + Android Studio |

---

## 1. What runs locally

```
Developer computer
├── Xcode → iOS simulator / personal device
├── Android Studio → emulator / USB device
├── Node.js 24
│   ├── backend/api        :3000  HTTP (member API); :3002 loopback admin listener
│   ├── backend/realtime   :3001  WebSocket
│   └── backend/workers    (no public port)
├── Docker Compose
│   ├── postgres + postgis :5432
│   ├── redis              :6379
│   └── mailpit            :1025 SMTP, :8025 UI
└── .local/                gitignored runtime data
    ├── map-fixtures/      licence-clean style/tiles, served by the API
    ├── media/             originals, variants, posters
    ├── exports/           account export archives
    ├── backups/           local dumps
    └── logs/              process logs
```

There is no local MinIO, ElasticMQ, LocalStack, Cognito emulator or Stripe CLI dependency. Media is filesystem-backed behind the storage port; queues are BullMQ on Redis; email is Mailpit; identity is the real self-hosted implementation; payments are the fake provider; maps are MapKit (iOS) and MapLibre (Android) with local fixtures for Android.

The production topology is unchanged and remains documented in [`architecture/INFRASTRUCTURE.md`](architecture/INFRASTRUCTURE.md).

---

## 2. Prerequisites

| Tool | Version | Notes |
|---|---|---|
| Node.js | 24 LTS | Pinned in `.nvmrc`; `corepack` enables pnpm |
| pnpm | Version pinned in `package.json` | `corepack prepare pnpm@<version> --activate` |
| Container runtime | Docker Engine 24+ or compatible | Colima, Podman or Rancher Desktop are acceptable; Docker Desktop only where its licence permits |
| PostgreSQL client | Current | `psql` for inspection; the server runs in the container |
| Xcode | 26+ | iOS 26 SDK; macOS only |
| Android Studio | Current stable | JDK 17 toolchain; API 36 SDK |
| ffmpeg | Current | Video transcode worker; installed locally or in the worker image |
| cloudflared | Current | Optional; only for Environment B |
| Git | Current | Bash scripts on every OS (Git Bash/WSL on Windows) |

No paid account, key or subscription is required for any prerequisite.

---

## 3. Services and ports

| Service | Image / process | Port | Exposed beyond localhost? |
|---|---|---|---|
| PostgreSQL + PostGIS | `postgis/postgis:<pinned>` | 5432 | **No** |
| Redis | `redis:<pinned>` | 6379 | **No** |
| Mailpit SMTP | `axllent/mailpit:<pinned>` | 1025 | **No** |
| Mailpit UI | same container | 8025 | **No** |
| Map fixtures | API static route `/v1/map/*` | 3000 | Through API only; no separate tile host |
| API | `backend/api` | 3000 | LAN/tunnel only when intentionally enabled |
| Realtime | `backend/realtime` | 3001 | LAN/tunnel only when intentionally enabled |
| Worker | `backend/workers` | — | **No** |
| Admin console/API | `backend/api` admin listener (separate Nest app in the same process) | 3002 | **No** — bound to `127.0.0.1`, never tunneled |
| Metrics (optional) | OTel/Prometheus | 9464 | **No** |

Images are pinned by tag and digest in `docker-compose.yml`; floating `latest` tags are forbidden.

---

## 4. Configuration

Configuration is environment variables loaded from an untracked `.env.local`, with a committed `.env.example` containing names and safe defaults only. The full variable register is in [`EXTERNAL_SERVICES.md`](EXTERNAL_SERVICES.md) §2.

Local defaults:

```dotenv
APP_ENV=local
APP_ORIGIN=http://localhost:3000
ADMIN_BIND=127.0.0.1
ADMIN_PORT=3002
# DATABASE_URL, JWT_SIGNING_KEY, STAFF_JWT_SIGNING_KEY and REFRESH_TOKEN_PEPPER
# are generated into .env.local by ./scripts/dev-up. Never commit or copy a real value.
DATABASE_URL=<generated-local-dsn>
REDIS_URL=redis://localhost:6379
JWT_SIGNING_KEY=<generated-local-key>
STAFF_JWT_SIGNING_KEY=<generated-local-key>
REFRESH_TOKEN_PEPPER=<generated-local-pepper>
STORAGE_DRIVER=local
LOCAL_MEDIA_ROOT=.local/media
QUEUE_DRIVER=bullmq
EMAIL_DRIVER=mailpit
SMTP_HOST=localhost
SMTP_PORT=1025
PAYMENT_DRIVER=fake
PUSH_DRIVER=log
MAP_STYLE_URL=/v1/map/style.json
PLACES_DRIVER=fixture
MODERATION_DRIVER=local
```

Rules:

- `.env.local` is never committed; `.env.example` is.
- Local secrets are throwaway values, not reused in closed testing or production.
- The app refuses to start if a required variable is missing or a production configuration selects a development driver (see [`PROVIDER_ADAPTERS.md`](PROVIDER_ADAPTERS.md) §7).
- No secret is embedded in an Xcode project, Gradle file, Docker image or test fixture.

---

## 5. Commands

Phase 2 implements these as executable scripts at the repository root. They are the supported entry points; ad-hoc commands are for debugging only. Their shell syntax has been checked. The full sequence runs in the hosted `backend.yml` local-stack job on Ubuntu 24.04 with Docker (run 48338632440, 2026-12-09): `./scripts/dev-up`, `./scripts/dev-health`, the database integration suite and `./scripts/dev-down`. This workspace still has no container runtime, so a local Compose run needs a Docker host.

| Command | Effect |
|---|---|
| `./scripts/dev-up` | Generate `.env.local` if missing, start containers, wait for readiness, start api (member + admin listeners), realtime and worker, print URLs and the Mailpit link. A failed health wait stops only app processes started by this invocation; containers are left for inspection, so run `./scripts/dev-down` |
| `./scripts/dev-down` | Stop application processes, any Quick Tunnel and containers without deleting data |
| `./scripts/dev-reset` | Stop, delete local volumes and `.local/media`, recreate, migrate and seed |
| `./scripts/dev-migrate` | Run forward migrations against the local database |
| `./scripts/dev-seed` | Copy the licence-clean map fixtures and report the seed boundary. Domain seed data (taxonomy, venues, accounts) starts in Phases 3–4, when its tables exist |
| `./scripts/dev-test` | Run backend unit, contract, architecture and build checks; if `dev-up` is already running, also run the database-backed API integration tests |
| `./scripts/dev-health` | Probe API, realtime, Postgres, Redis, Mailpit and worker readiness; non-zero on failure |
| `./scripts/dev-logs` | Tail application and container logs with correlation ids |
| `./scripts/dev-tunnel` | Start Environment B tunnels and print the temporary URLs, or stop them |
| `./scripts/dev-codespace` | In GitHub Codespaces: set the forwarded API and realtime origins, run `dev-up`, make ports 3000 and 3001 public and print the Appetize inputs. `./scripts/dev-codespace private` sets them back |

`dev-up` must be idempotent: running it twice does not duplicate data or start a second process. `dev-down` must not delete data. `dev-reset` is the only destructive command and must ask for confirmation unless `--yes` is passed.

On Windows, the canonical scripts run under Git Bash or WSL; optional PowerShell wrappers call the same underlying commands and are not a separate implementation.

### 5.1 GitHub Codespaces

A Codespace gets the same stack from `.devcontainer/`. Create the codespace,
then run `./scripts/dev-codespace` once. The command starts the backend, sets
the public API and realtime origins from `CODESPACE_NAME` and
`GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN`, and makes only ports 3000 and 3001
public. The admin listener and the data plane stay private. Full steps, limits
and troubleshooting: [`CODESPACE_BACKEND.md`](CODESPACE_BACKEND.md).

---

## 6. Local provider behaviour

This section describes the target behaviour of the local environment. Phase 2
implements the real database/Redis/Mailpit containers, configuration, health and
process foundations; storage processing, email templates, identity, fake-payment
scenarios and push records arrive with their owning phases. A provider that is
not implemented yet must return a typed "not implemented" response, never a
simulated success.

### 6.1 Database

- Real PostgreSQL with PostGIS, `pg_trgm`, `btree_gist`, `citext`, `pgcrypto`.
- The **same migrations** as production. No simplified schema, no SQLite, no in-memory database.
- `dev-reset` proves migrations from empty; `dev-migrate` proves forward migration.
- Seed data is deterministic and test-only; it is never loaded in production. Phase 2 has no domain tables to seed, so `dev-seed` only installs the map fixtures and prints that fact. It does not invent users, venues or taxonomy rows.

### 6.2 Cache and queues

- Redis holds cache, rate limits, presence, idempotency hints and BullMQ jobs.
- BullMQ supports immediate, delayed and scheduled jobs, retries with exponential backoff, failed-job retention and a dead-letter queue.
- Job payloads are versioned; handlers are idempotent and record `(consumer, event_id)` in `processed_event`.
- The queue port and production SQS adapter are defined in [`PROVIDER_ADAPTERS.md`](PROVIDER_ADAPTERS.md).

### 6.3 Media

- `LocalStorageAdapter` writes under `.local/media/{bucket}/{key}` with path traversal protection, opaque server-generated keys and per-object ownership metadata.
- Upload tickets are HMAC-signed, single-use, owner-bound and expire. The local adapter serves `/_local/storage/{token}` from the API process; this route exists only when `STORAGE_DRIVER=local` and is not part of the public OpenAPI contract.
- Image variants use `sharp`; video uses `ffmpeg` with duration/size limits. Originals with EXIF/GPS are never served.
- A quota and a disk-space guard stop local development from exhausting the machine. Default caps: image 15 MB, video 150 MB, 180 s for Moments, 600 s for posts; per-user local quota configurable.
- Deletion removes originals and every derived variant.

### 6.4 Email

- All outbound mail goes to Mailpit via SMTP. Nothing leaves the machine.
- Verification and reset links point at `APP_ORIGIN` (or the tunnel origin in Environment B) and are visible in the Mailpit UI.
- Templates are the production templates; only the transport changes.

### 6.5 Identity

- The real self-hosted flow: Argon2id, email verification, login, rotating refresh sessions, recovery and deletion.
- Social sign-in adapters are real but require Apple/Google client credentials. Until supplied, they return a typed `provider_not_configured` response and the UI explains that the method is unavailable; email/password remains fully testable.
- Tests may use a local OIDC test issuer or a signed test token against the adapter interface. That is test code, not a production authentication bypass.
- Staff MFA may be disabled only in `APP_ENV=local` with an explicit flag; production and closed-test refuse the bypass.

### 6.6 Payments

- `FakePaymentProvider` implements the same port as Stripe: create order intent, capture, fail, cancel, refund, dispute, subscribe, payout and webhook verification.
- A local CLI/test harness drives scenarios: `success`, `decline`, `cancel`, `refund`, `partial_refund`, `dispute`, `duplicate_webhook`.
- The native apps never choose the outcome and never mark a payment successful locally. They create an order, then poll/fetch its server state.
- A debug-only developer action may trigger a scenario in a local build, clearly labelled and compiled out of release; it is not a simulated payment screen in a shipped product.
- The fake provider is refused when `APP_ENV=production`.

### 6.7 Push and notifications

- Every notification is persisted first.
- `LogPushProvider` records a delivery attempt and writes a redacted line to the local log; it never contacts APNs/FCM.
- iOS simulator can display a local notification for deep-link testing; APNs production delivery is an external activation.
- Android may use a free Firebase project for FCM where available; without it, the log adapter is used and the in-app inbox still works.
- Preferences, quiet hours, unread counts, deep links and delivery state are fully testable without a push provider.

### 6.8 Maps and places

- MapKit on iOS (no key) and MapLibre on Android with a configurable style URL and tile source.
- In local/closed-test, the API serves the fixture style and tiles under `/v1/map/*` (a non-contract development route, absent in production). `/v1/config` resolves `MAP_STYLE_URL` against the request host and rewrites a loopback `REALTIME_URL` to that host for simulator and emulator clients; an Android emulator reaches the host at `10.0.2.2`, which maps to host loopback. A physical LAN device needs the explicit LAN bind and origins in §7; the default loopback stack is not reachable from it. An explicit non-loopback `REALTIME_URL` is returned unchanged; a tunnel still needs its separately configured realtime URL.
- Development uses a small, licence-clean local style/tile fixture covering the seeded cities, copied from `testing/fixtures/maps` into `.local/map-fixtures` by `dev-seed`. It is not a worldwide basemap and is not presented as one. Phase 2 records the fixture source, licence text and required attribution in `testing/fixtures/maps/LICENSE` and renders attribution in the map UI.
- PostGIS is the source of truth for venue/search/distance; map tiles only render.
- `PlacesFixtureAdapter` serves seeded place search/geocoding for tests and manual development. External place/tile providers are configured only after their current terms are checked; no unlicensed public tile server is used.
- No Google Maps SDK key is required on either platform.

---

## 7. Device and network connectivity

| Client | Host used |
|---|---|
| iOS simulator | `http://localhost:3000`, `ws://localhost:3001` |
| iOS personal device (free Personal Team) | `http://<developer-LAN-IP>:3000`, `ws://<developer-LAN-IP>:3001` — installed via Xcode on a registered device |
| Android emulator | `http://10.0.2.2:3000`, `ws://10.0.2.2:3001` |
| Physical device on LAN | `http://<developer-LAN-IP>:3000`, `ws://<developer-LAN-IP>:3001` |
| Remote tester | The two temporary tunnel URLs printed by `dev-tunnel` |

The API binds to loopback by default. LAN mode is an explicit edit, not a hidden default: set these values in `.env.local`, then restart `./scripts/dev-up` (the script does not overwrite an existing file):

```dotenv
API_BIND=0.0.0.0
REALTIME_BIND=0.0.0.0
REALTIME_URL=ws://<developer-LAN-IP>:3001
APP_ORIGIN=http://<developer-LAN-IP>:3000
```

Use this only on a trusted network; cleartext LAN traffic is development-only, never a closed-test or production origin. `/v1/config` returns the explicit `REALTIME_URL` unchanged and map fixtures use the request host, so this one edit covers both clients. With the default loopback realtime URL it rewrites only the host when the API is reached from the emulator (`10.0.2.2`) or from an explicitly exposed LAN address; a physical LAN device still needs the bind edits above. CORS and allowed origins are an explicit list, never `*`.

`/v1/config` returns the configured realtime URL and capability flags. For a tunnel it is not enough by itself: the realtime host is a second tunnel, so set `REALTIME_URL` in `.env.local` to the printed realtime URL and restart the API, or build the client with its documented endpoint override. A local simulator or emulator reaching the host at `localhost`/`10.0.2.2` keeps working with the default.

---

## 8. Environment B — tunnel runbook

1. Start the local stack with `./scripts/dev-up`.
2. Run `./scripts/dev-tunnel`. It starts one Cloudflare Quick Tunnel for the API (`:3000`) and one for realtime (`:3001`), then prints both URLs.
3. A remote client must be built with **both** printed origins. `/v1/config` returns the configured `REALTIME_URL` (`ws://localhost:3001` by default), not the separately tunneled realtime host; use the Android Gradle overrides or iOS xcconfig documented in each app's README. Do not infer the realtime host from the API host.
4. Create test accounts through the normal registration flow; verify email in Mailpit.
5. Give testers only the two URLs and test credentials. Never give them database, Redis, Mailpit, admin or filesystem access. The admin listener is on `127.0.0.1:3002` and is not exposed by the tunnel script.
6. Stop the tunnels and the stack when testing ends. The URLs are disposable.

Exposure matrix:

| Surface | Tunnel | Reason |
|---|---|---|
| API `/v1/*`, `/health/*`, `/v1/map/*` | Yes | The app needs it, including the Android MapLibre style/tiles |
| Realtime `/v1/socket` | Yes | The app needs it |
| Local storage ticket route | Only through API, only with a signed ticket | Media upload/download |
| Mailpit UI/API | **No** | Contains verification links and test email |
| PostgreSQL / Redis | **No** | Data plane |
| Admin console/API | **No** | Separate loopback listener on `:3002`; not on the tunneled API port |
| Metrics / debug endpoints | **No** | Operational leakage |
| Filesystem / `.local` | **No** | Host data |

Tunnel rules:

- Cloudflare Quick Tunnel is free, requires no account, has a random hostname and no SLA; it is temporary and may disappear.
- Check Cloudflare's current terms before use. It is a processor for traffic passing through it; never send real member data through the tunnel.
- Test accounts only, clearly marked; no production data, secrets or admin sessions.
- Application authentication and rate limits remain enforced; the tunnel is not a substitute for them.
- Rotate/stop the tunnel after each session. Do not hardcode a tunnel hostname in a committed build.
- The development computer must stay awake, online and connected; document this for testers.
- **iOS remote testers are not supported at zero cost.** A free Personal Team cannot distribute an Ad Hoc build; remote iOS testers need TestFlight at 18B. Environment B is fully usable for Android APK testers and for iOS simulator/developer-registered-device runs.

---

## 9. Security guardrails

- Data plane, mail UI, admin and debug ports bind to loopback and are never tunneled.
- The local storage route is disabled unless the local driver is selected and is protected by signed, expiring, owner-bound tickets.
- Local secrets are distinct from closed-test/production secrets.
- Test accounts are labelled and excluded from any real-user discovery.
- The API refuses to boot with `APP_ENV=production` and any local/fake driver, seed flag or MFA bypass.
- The tunnel script exposes only the configured API and realtime ports. It never starts a tunnel for the admin listener, Mailpit, PostgreSQL, Redis or the filesystem, and it prints the exposure matrix before starting.
- The public API process does not register `/v1/admin/*` or `/v1/staff/*`; those controllers exist only on the admin listener. A path allow-list on the tunnel is a second layer, not the boundary.
- Logs redact tokens, passwords, emails, precise coordinates, message bodies and signed URLs.

---

## 10. CI and reproducibility

- The Compose file pins image tags and digests; `docker compose config` is the first check on a Docker host.
- A fresh clone should be able to run `corepack install`, `pnpm install --frozen-lockfile`, `./scripts/dev-up`, `./scripts/dev-migrate`, `./scripts/dev-seed`, `./scripts/dev-health` and reach a working API. The hosted backend workflow executes this sequence on backend changes; run 48338632440 passed `dev-up`, health and the database integration suite.
- Linux CI defines backend quality, local-stack, Android and security jobs. The iOS job runs on the free GitHub-hosted `macos-26` image (public repositories use standard runners without charge), builds the simulator app with Xcode 26, launches it in a simulator, and uploads a zipped `.app`, a launch screenshot and the Xcode log as workflow artifacts. It does not produce a signed device, TestFlight or App Store build. Run the same `xcodebuild` commands locally when a Mac is available.
- CI never deploys to AWS. It may upload build artifacts and test reports.

---

## 11. Verification status at Phase 2

Phase 2 evidence is recorded in [`PHASE_PROGRESS.md`](PHASE_PROGRESS.md) §5 and
[`phases/PHASE_02_REPOSITORY_AND_LOCAL_ENV.md`](phases/PHASE_02_REPOSITORY_AND_LOCAL_ENV.md).
It is **not** complete.

| Check | Status |
|---|---|
| Start the stack on a clean Docker host | **Pass in hosted CI** — run 48338632440 ran the stack, health checks and integration suite on Ubuntu 24.04 with Docker; this workspace has no container runtime |
| Migrate from empty, seed, then forward-migrate | **Pass (native, 2026-12-07)** — applied to an empty database, rerun skipped, seed copied the fixtures |
| Boot API both listeners, config/map and worker failure path | **Pass (live, 2026-12-07)** — both listeners ready 200; admin route absent from the member listener; `/v1/config` rewrote the Android host; worker failure path exits non-zero |
| Full stack health, worker heartbeat success, admin live checks | **Pass (native, 2026-12-07)** — health 200, `system.probe` consumed, heartbeat TTL 30 s; the Compose wrapper itself is unrun |
| Readiness after Redis stops and restarts | **Pass (native, 2026-12-07)** — 503 while down, 200 again after restart; the reconnect defect this exposed is fixed |
| Build the Android debug, closed-test and release variants | **Pass** — plus six unit tests, lint and boundary check |
| Build the iOS simulator app and launch it | **Pass in hosted CI** — run 48305517948; XCTest targets not run |
| Redis job enqueue/retry/dead-letter | **Partial** — a real BullMQ probe was consumed and an unknown job rejected; retry/dead-letter arrive with domain queues |
| Tunnel exposure matrix | **Not run** — script syntax only; no tunnel started |
| GitHub Actions execution | **Pass** — Security, Android, Backend and iOS workflows executed; latest iOS run built and launched the app |

Feature-level checks that this document lists — image processing, email
registration, login/session refresh, fake-payment scenarios and push delivery —
are **not Phase 2 acceptance criteria**, because those features do not exist yet.
They are verified in the phases that implement them (4, 10, 13, 14).

If Docker, Xcode or a device is unavailable, record the exact command a human
must execute and mark it not run. Never claim it.
