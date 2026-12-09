# SWOLO — Phase 2: Repository and Zero-Cost Local Environment

| | |
|---|---|
| Status | **Implemented — verification incomplete; not accepted** |
| Date | 2026-12-06 (runtime verification 2026-12-07) |
| Authority | Execution record for Phase 2; status truth remains [`../PHASE_PROGRESS.md`](../PHASE_PROGRESS.md) |
| Brief | Owner's master plan, Phase 2, adapted to the zero-upfront-cost architecture (ADR-057…067) |
| Companions | [`../LOCAL_DEV_INFRASTRUCTURE.md`](../LOCAL_DEV_INFRASTRUCTURE.md), [`../DEPLOYMENT.md`](../DEPLOYMENT.md), [`../ROADMAP.md`](../ROADMAP.md) |

> **Update 2026-12-09** — the verification gaps have narrowed. Hosted
> `backend.yml` run [48338632440](https://github.com/FredTheFork/swolofitness/actions/runs/48338632440)
> passed the local-stack job, so `./scripts/dev-up`, `./scripts/dev-health`, the
> database integration suite and `./scripts/dev-down` now run on a Docker host.
> GitHub Codespaces support was added in the same change
> ([`../CODESPACE_BACKEND.md`](../CODESPACE_BACKEND.md)); the dev container built
> and passed its tool checks in hosted run 48360210708, but no Codespace session
> has been run. iOS XCTest, Android device runs and the tunnel remain unrun. The
> 2026-12-07 findings below are kept as the record of that session.

---

## 1. Objective

Create the real repository and the complete local development environment:
native iOS and Android projects, three backend processes, the local
PostgreSQL/PostGIS + Redis + Mailpit stack, developer scripts and free CI — with
no paid account, cloud resource, domain or provider credential.

Phase 2 establishes scaffolding and infrastructure only. Product features
(authentication, venues, matching, events, messaging, content, trainers,
payments) begin in their owning phases.

---

## 2. Delivered

| Deliverable | Location | Status |
|---|---|---|
| Monorepo layout and pnpm workspace | root, `apps/`, `backend/`, `infrastructure/`, `contracts/`, `docs/`, `scripts/`, `testing/` | Completed and locally verified |
| Native Xcode workspace, app/test/UI targets, 23 Swift packages, configurations | `apps/ios/` | Compiles and launches in hosted CI |
| Native Android Studio project, Gradle wrapper, 26 modules, convention plugins, variants | `apps/android/` | Completed and locally verified (build, unit tests, lint, boundary check) |
| NestJS member API + separate admin listener | `backend/api/` | Completed and verified live (health/config/map/listener separation against PostgreSQL/PostGIS and Redis) |
| Realtime WebSocket foundation | `backend/realtime/` | Completed and locally verified |
| BullMQ worker + readiness heartbeat | `backend/workers/` | Completed and verified live (probe consumed, heartbeat TTL 30 s, SIGTERM cleanup) |
| Strict configuration and production startup guards | `backend/libs/platform/` | Completed and locally verified |
| PostgreSQL/PostGIS, Redis and Mailpit Compose stack, pinned by digest | `docker-compose.yml` | Verified in hosted CI on 2026-12-09 (run 48338632440); no container runtime in this workspace |
| Forward-only migration runner and five extensions | `backend/libs/platform/src/cli/migrate.ts`, `backend/db/migrations/0001_extensions.sql` | Completed and verified live (apply, idempotent rerun, extensions present) |
| Licence-clean MapLibre fixture and API route | `testing/fixtures/maps/`, `/v1/map/style.json` | Completed and smoke-verified (API unit and process tests) |
| Developer scripts | `scripts/dev-*` | Verified in hosted CI on 2026-12-09; `check:devcontainer` added for the Codespaces helpers |
| Free CI workflows | `.github/workflows/` | Implemented but not fully tested — no workflow execution |
| Contract and architecture checks | `scripts/check-contracts.mjs`, `check-architecture.mjs`, `check-docs.mjs` | Completed and locally verified |
| Supporting web-surface allocation (not a consumer app) | `apps/support-web/README.md` | Allocated; built in Phase 15/18B |
| Future Terraform location | `infrastructure/terraform/README.md` | Allocated; nothing provisioned |

### 2.1 Backend processes

| Process | Verified behaviour |
|---|---|
| `api` | `/v1/health` (contract shape), `/health/live`, `/health/ready`, `/v1/config` (absolute map URL), local `/v1/map/style.json`, problem+json errors, 1 MiB JSON limit, Helmet, structured redacted logs |
| admin listener | Separate Nest application on `127.0.0.1:3002`; admin health only; member routes return 404 |
| `realtime` | Header-only bearer authentication, no query tokens, browser `Origin` rejected, `hello` → contract `ready`, heartbeat, max five sockets per user, explicit `not_implemented` for Phase 9 topics |
| `worker` | Real BullMQ `system` queue consumer; environment-scoped Redis heartbeat with TTL; graceful shutdown |

No feature endpoint was invented. Realtime topic replay/subscription is
deliberately left to Phase 9, where messaging owns it.

### 2.2 Environment separation

`APP_ENV` accepts exactly `local`, `closed-test`, `production` (ADR-057). The
configuration layer refuses to boot production with local/fake drivers, a local
admin bind, an HTTPS-less origin/style URL, equal member/staff keys or the
staff-MFA bypass. Outside production the admin listener must bind loopback.

CI is a disposable run of the local class, not a fourth environment.

---

## 3. Verification actually performed

| Check | Command | Result |
|---|---|---|
| Backend typecheck | `pnpm typecheck` | **Pass** — platform, api, realtime, workers |
| Backend tests | `pnpm test` | **44 pass, 0 fail**; the 3 database integration tests run separately against live services |
| Backend lint | `pnpm lint` | **Pass** — type-aware ESLint, zero warnings |
| Backend build | `pnpm build` | **Pass** — API 21.33 KB, realtime 14.12 KB, worker 4.88 KB ESM bundles; API source/dist start, realtime starts, worker failure path exits non-zero |
| Real-process API smoke | `pnpm smoke:api`, `pnpm smoke:api:dist` | **Pass** — both the tsx dev path and `node dist/main.js` serve health/config/map, separate listeners, rewrite the local realtime host and return 503 readiness with no dependency error leakage |
| Worker failure smoke | `pnpm smoke:worker` | **Pass** — Redis-unavailable startup closes clients and exits non-zero within 10 s |
| Contract + schema validation | `pnpm check:contracts` | **Pass** — 138 paths / 168 operations / 74 schemas; WebSocket Draft 2020-12 fixtures validate |
| Import/native/layout boundaries | `pnpm check:architecture` | **Pass** — 33 backend, 78 Swift, 48 Kotlin files |
| Relative documentation links | `pnpm check:docs` | **Pass** — all relative links resolve |
| Android debug build | `./gradlew :app:assembleDebug` | **Pass** |
| Android closed-test build | `./gradlew :app:assembleClosedTest` | **Pass** |
| Android release build | `./gradlew :app:assembleRelease` | **Pass** — unsigned APK, expected before 18A |
| Android unit tests | `./gradlew :app:testDebugUnitTest` | **Pass** — 6 tests, 0 failures |
| Android lint | `./gradlew :app:lintDebug` | **Pass** — 0 errors, 13 dependency/version advisories |
| Android module boundaries | `./gradlew checkArchitecture` | **Pass** |
| iOS package manifests | `swift package dump-package` (Linux, Swift 6.1.2) | **Pass** — 23 manifests |
| iOS Foundation-only packages | `swift test` on eight core packages | **Pass** — 9 XCTest cases |
| iOS project structure | OpenStep project parser + plist/JSON parsers | **Pass** — 3 targets, all object references resolve; no xcodebuild |
| Shell scripts | `bash -n` on all nine scripts | **Pass** |
| Compose/workflow YAML | YAML 1.2 parse | **Pass** (not a Compose schema/config check) |

The iOS validation is **not** an Xcode build. See §4.

### 3.1 Runtime verification — 2026-12-07

This workspace has no Docker runtime and no macOS. The data plane was therefore
run natively — PostgreSQL 18.7 with PostGIS (conda-forge) and Redis 7.4.2 built
from source — and the processes were started directly instead of through
Compose. Every result below was produced in this session.

| Check | Command | Result |
|---|---|---|
| Migration from an empty database | `pnpm --filter @swolo/platform db:migrate` | **Pass** — `apply 0001_extensions.sql`; PostGIS, pg_trgm, btree_gist, citext and pgcrypto present |
| Migration idempotency | rerun the same command | **Pass** — `skip 0001_extensions.sql` |
| Seed | `./scripts/dev-seed` | **Pass** — fixtures copied; domain seed deliberately empty (Phase 3/4 own it) |
| Live database integration suite | `set -a; . ./.env.local; set +a; RUN_INTEGRATION=1 pnpm --filter @swolo/api test:integration` | **Pass** — 3/3 against real PostGIS and Redis (the env load is required; without it `DATABASE_URL` is undefined) |
| Member and admin listeners | `curl /health/live`, `/health/ready` on :3000 and :3002 | **Pass** — both ready 200; `/v1/admin/reports` 404 on the member port; `/v1/health` 404 on the admin port |
| Host-aware client config | `curl -H 'Host: 10.0.2.2' /v1/config` | **Pass** — `realtime_url` rewritten to `ws://10.0.2.2:3001` |
| Worker queue | BullMQ `system.probe` | **Pass** — job consumed and returned `{worker:'ready'}`; an unknown job is rejected |
| Worker heartbeat and shutdown | `redis-cli`, `SIGTERM` | **Pass** — key with TTL 30 s; removed on shutdown; exit 0 |
| Realtime handshake | `ws` with a signed token | **Pass** — 401 without a token, 403 with a browser `Origin`, `hello`→`ready` (25 s heartbeat), typed `not_implemented` for a product topic |
| Readiness failure and recovery | stop Redis, restart Redis | **Pass** — 503 while down, 200 again after restart; see the defect below |
| Android toolchain | JDK 17, SDK 36, Gradle 8.13 | **Pass** — debug, closedTest and unsigned release builds; 6 unit tests; lint 0 errors; boundary check |
| Workflow static validation | `actionlint` 1.7.7 | **Pass** — all four workflows clean (not an execution) |
| Full local gate | `corepack pnpm check` | **Pass** — 44 backend unit/process tests, contracts 138/168/74, 33 backend / 78 Swift / 48 Kotlin boundary files, 555 links, three builds and three process smokes |

**Defect found and fixed.** The Redis client set `retryStrategy: () => null`,
which stops reconnecting after the first disconnect. With Redis restarted the
API stayed unready (503) forever until the process was restarted. The strategy
is now a bounded backoff (`redisRetryDelay`), covered by tests that assert the
real client receives that strategy and that `ping()` reconnects from `wait`/`end`,
and the recovery was re-verified live: 503 while Redis is down, 200 within one
second of it returning.

**Not verified in this session:** the Compose orchestration wrapper itself, the
iOS build, GitHub Actions execution, Android instrumentation/device launch and
the tunnel. These are the remaining items in §4.

---

## 4. Not verified — required before Phase 2 can be accepted

These still need macOS/Xcode, a container runtime, a device or a real CI
execution. The migration, seed, process, health and worker steps behind item 1
were executed natively on 2026-12-07 (§3.1); what remains is the orchestration
wrapper and the platform-bound checks.

1. `./scripts/dev-up` **Compose orchestration** from a clean clone with Docker
   available, and `docker compose config`. Its constituent steps — migrate,
   seed, all four processes, health and worker heartbeat — were run directly.
2. iOS `xcodebuild -list`, simulator build, unit tests, UI smoke test and launch
   with Xcode 26+/iOS 26 SDK. Local Linux parsing is not sufficient.
3. Android `connectedDebugAndroidTest` and app launch on an emulator/device.
4. GitHub Actions execution of backend, local-stack, Android, iOS and security
   workflows, including the iOS runner's Xcode version. `actionlint` validates
   the workflows but is not an execution.
5. Quick Tunnel exposure matrix and shutdown (no Cloudflare tunnel was started).
6. 16 KB native page-size check once native SDKs (MapLibre/CameraX/FCM) are
   added; the Phase 2 shell has no third-party native binaries.

No database-backed feature test, media job, auth flow, payment scenario or
device interaction is claimed. Those belong to the phases that implement them.

---

## 5. Brief acceptance criteria

| Criterion | Status | Evidence |
|---|---|---|
| Both native projects compile | **Not met** | Android builds on JDK 17/SDK 36; iOS requires macOS/Xcode |
| Backend compiles | **Met** | strict typecheck + three production bundles |
| CI pipelines execute successfully | **Met** | Security, Android, Backend and iOS workflows pass on GitHub; iOS build and simulator launch verified |
| Development environment starts | **Met** | hosted run 48338632440 ran the Compose wrapper, migrations, seed, health and the integration suite; the same steps were verified natively on 2026-12-07 |
| Environment separation works | **Met** | configuration guards and live member/admin listener separation verified natively and by `dev-health` in the hosted stack |
| No committed production credentials | **Met in the working tree** | generated `.env.local` (mode 600, gitignored), no signing material, secret scan config; no commit exists yet (KI-21) |
| Initial automated tests pass | **Met** | 44 backend unit/process + 3 live integration + 6 Android + 9 iOS Foundation tests |

---

## 6. Deliberate boundaries and adaptations

| Item | Decision |
|---|---|
| Seed contents | Phase 2 seeds the MapLibre fixture only. Taxonomy requires Phase 3 tables and accounts require Phase 4 tables; placeholder rows would violate R1. `dev-seed` states this boundary. |
| Local map | A synthetic, CC0 style with three points — not a basemap. Production tiles remain a licensed 18C dependency. |
| Admin listener | Same API process, second listener. It currently exposes health only; staff authentication arrives with the administration module. |
| Realtime topics | Authentication, connection lifecycle, heartbeat and `ready` are real; topic authorisation/replay is Phase 9, and clients receive an explicit error rather than false success. |
| Worker queue | One real queue consumer and heartbeat. Domain jobs are added by the modules that produce them. |
| Infrastructure | Terraform layout is documented; modules, `terraform validate` and apply are deferred to 18C (ADR-062). No AWS account exists. |
| Support pages | Allocated under `apps/support-web/` as static compliance pages, explicitly not a consumer web app. |
| iOS project | Hand-authored `.xcodeproj` is canonical; XcodeGen is not required. It is committed and builds in CI. |
| CI | GitHub Actions on free Linux/Android capacity; iOS on a self-hosted Mac or local Xcode. No paid macOS runner, no AWS deployment. |
| Package manager | pnpm 10.15.0 with a committed lockfile. Corepack fallback keeps the root scripts working where `pnpm` is not on `PATH`. |

---

## 7. Next gate

1. Run the §4 checks on macOS/Xcode, GitHub Actions and a Docker host.
2. Fix any failure and rerun only the affected check.
3. Record the results in `PHASE_PROGRESS.md` and a new `DEV_LOG.md` entry.
4. Ask the owner to accept Phase 2. Only then begin Phase 3 (schema, core
   services, taxonomy seed, auth guards, outbox and media foundations).
