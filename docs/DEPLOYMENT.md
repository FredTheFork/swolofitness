# SWOLO — Deployment and Operations

| | |
|---|---|
| Status | Phase 1.5 amendment. Local/closed-test run now; AWS production is a future target activated only at Phase 18C |
| Last reviewed | 2026-12-09 |
| Authority | Environment classes, infrastructure, CI/CD, migrations, releases, rollback, backup and disaster recovery, monitoring |
| Assumption | AWS is the **future production** provider (A-04); it is not provisioned before 18C. Nothing in the domain layer may depend on AWS-specific APIs — provider ports only (ADR-058) |
| Companions | [`SYSTEM_ARCHITECTURE.md`](SYSTEM_ARCHITECTURE.md), [`TESTING.md`](TESTING.md), [`EXTERNAL_SERVICES.md`](EXTERNAL_SERVICES.md) |

---

## 1. Environment classes

There are three classes (ADR-057); CI is a disposable execution of A, not a fourth environment.

| | local (A) | closed-test (B) | production (C) | CI |
|---|---|---|---|---|
| Purpose | Full development and testing | Remote authorised testers | Live, after 18C approval | Automated verification |
| Where | Developer computer | Same computer, tunneled | AWS | Linux runners; iOS on a Mac |
| Data | Synthetic seeds | Synthetic/test accounts only | Real | Ephemeral per run |
| Database | PostGIS container | Same container | RDS PostgreSQL/PostGIS | Container per job |
| External services | Local adapters/fake/fixtures | Same, plus optional FCM | Live providers | Local adapters/fixtures |
| Access | Developer | Test credentials + tunnel URL | Least privilege + break-glass | CI only |
| Cost | £0 | £0 | Metered, authorised | Free quota |
| Deploy | `./scripts/dev-up` | `./scripts/dev-tunnel` | Terraform + ECS, manual approval | No deploy before 18C |

**Rules:**

- No credential, database, bucket or encryption key is shared between classes.
- `closed-test` is the local stack, not a deployment. It uses test accounts only and never receives real member data.
- `staging` is retired as a standing environment. An optional production-shaped validation can run inside 18C after spend approval.
- A configuration that points local or closed-test at production is a security defect and is refused at boot (ADR-063).

---

## 2. Infrastructure

### 2.1 Now: local stack

The current runtime is defined in [`LOCAL_DEV_INFRASTRUCTURE.md`](LOCAL_DEV_INFRASTRUCTURE.md): PostgreSQL/PostGIS, Redis, Mailpit, filesystem media, BullMQ, Node processes, Android map fixtures, MapKit and local adapters. It is free and is the default for every phase before 18C.

### 2.2 Future: production target

**The table below is the Phase 18C target and is not provisioned now.**

| Concern | Service | Notes |
|---|---|---|
| Compute | ECS Fargate services: `api`, `realtime`, `worker` | Separate task definitions and autoscaling policies |
| Images | ECR | Immutable tags; scanning on push |
| Database | RDS PostgreSQL with PostGIS, Multi-AZ | Read replicas added on measurement |
| Cache / presence | ElastiCache for Redis | Never a system of record |
| Object storage | S3 with separate buckets per environment | Versioning, lifecycle rules, block public access except the CDN origin path |
| CDN | CloudFront in front of media and static assets | Signed URLs for restricted media |
| Queues | SQS (+ dead-letter queues) | Visibility timeouts tuned per job type |
| Secrets | Secrets Manager, injected at task start | Rotation procedure documented per secret |
| DNS / TLS | Route 53 + ACM | Auto-renewal; HSTS |
| Edge protection | WAF + rate limiting rules | Auth and write paths most restrictive |
| Observability | CloudWatch + OpenTelemetry collector → metrics/logs/traces backend | Correlation ids end to end |
| Web surfaces | Static hosting for legal/support pages, separate from the API origin | No cookies beyond consent storage |
| IaC | Terraform, one state per production-shaped environment, remote backend in S3 with locking | No manual console changes. Module layout: [`architecture/INFRASTRUCTURE.md`](architecture/INFRASTRUCTURE.md) §7; apply only at 18C |
| CI identity | GitHub Actions → AWS via **OIDC** short-lived role | No long-lived AWS access keys in the repository or CI secrets (ADR-048) |
| Region | `eu-west-2` (London) for every environment initially | UK-first launch and UK GDPR baseline (`A-03`, `A-15`); multi-region deferred |

---

## 3. CI/CD

### 3.1 Free development pipeline (now)

CI runs on GitHub-hosted capacity (free for public repositories; included quota for private ones) and never deploys to AWS. The workflows run on every matching change; current evidence and run links are recorded in [`PHASE_PROGRESS.md`](PHASE_PROGRESS.md).

**`backend.yml` — quality:** frozen-lockfile install; typecheck; 29 unit tests;
lint; contract, architecture and documentation checks; three production builds,
then the API source/built and worker failure-path process smokes.

**`backend.yml` — local stack:** starts the real Compose stack, applies
migrations and the fixture seed, proves health and listener separation, then runs
the database-backed API integration tests. The sequence was executed natively on
2026-12-07 (`PHASE_02_REPOSITORY_AND_LOCAL_ENV.md` §3.1) and in hosted CI on
2026-12-09 (run 48338632440, Ubuntu 24.04 with Docker). GitHub Codespaces uses
the same stack; see [`CODESPACE_BACKEND.md`](CODESPACE_BACKEND.md).

**`devcontainer.yml`:** builds the GitHub Codespaces dev container with the Dev
Container CLI, runs its post-create install, then checks Node 24, pnpm,
Docker-in-Docker, Compose and `pnpm check:devcontainer` inside the container. It
runs only when `.devcontainer/` changes, or on manual dispatch; first run
48360210708 passed. It does not open a Codespace.

**`android.yml`:** JDK 17 and API 36; debug, closed-test and unsigned release
builds; six unit tests; lint; module-boundary check.

**`ios.yml`:** free GitHub-hosted `macos-26-intel` runner with Xcode 26; a generic
simulator build with code signing disabled, `.app` packaging and artifact upload,
then a Simulator install, launch and screenshot. It runs on iOS changes and manual
dispatch. The XCTest targets are not part of this workflow. Run 48305517948 passed
on 2026-12-09.

**`appetize.yml`:** builds the iOS Simulator `.app` zip and the Android debug APK
in one run, verifies both binaries, and publishes them to the rolling
`appetize-latest` release. Optional `api_base_url`/`realtime_url` inputs point the
build at a public tunnel, because Appetize cannot reach a developer machine. A
check job normalizes those inputs first (`scripts/appetize-origins.sh`), so an
`https://` URL, a bare host, a trailing slash or uppercase cannot fail the build.
When
the `APPETIZE_TOKEN` secret exists, the workflow also creates or updates the two
Appetize apps and writes their links into the release. It runs on manual dispatch
and on changes to its own file. Guide: [`APPETIZE_TESTING.md`](APPETIZE_TESTING.md).

**`security.yml`:** Gitleaks secret scan plus `pnpm audit --prod --audit-level high`.
The Gitleaks action needs its own licence for organisations; if absent, that job is
replaced with the free CLI in the repository before it can be considered passing.

**Not yet in CI:** generated-client compilation, adapter contract suites, the
permission matrix and 16 KB native-library verification. Those arrive with the
features and dependencies they test (Phases 3, 10, 13 and 18A).

**Documentation:** relative links, required architecture files and contract counts
run in the backend quality job; broader count, ADR and entity-ownership assertions
are added in Phase 3.

### 3.2 Production pipeline (Phase 18C, deferred)

1. Build and scan the same image; push to ECR with the commit SHA tag.
2. Run migrations as a one-off task.
3. Deploy with health checks and post-deploy smoke tests.
4. Manual approval and error-rate watch window.

**iOS distribution** and **Android Play upload** are Phase 18B activities, not part of local CI. TestFlight/closed-track uploads require the paid accounts.

**Never** automatically deploy to production before 18C. Production changes require an approval and a recorded release note.

---

## 4. Migrations

- Forward-only, numbered, run as a dedicated job **before** new application code serves traffic.
- **Expand → backfill → contract**: add nullable columns and new tables first; backfill in batches; switch reads; stop writing the old shape; drop in a later release. Old and new code must both run during a rolling deploy.
- Every migration has a documented rollback story. If it is destructive, it needs an ADR and a verified backup taken minutes before.
- Migrations are tested from empty and from a production-shaped snapshot.
- Long index builds use `CREATE INDEX CONCURRENTLY` and are not wrapped in a transaction that would block.
- A migration that locks a hot table for more than a second is rejected in review.

---

## 5. Rollback

| Change | Rollback |
|---|---|
| Application code | Redeploy the previous immutable image tag; ECS service rollback |
| Feature behaviour | Disable the feature flag (OPS-05) |
| Bad migration | Forward fix in almost every case; restore from PITR only with a recorded decision |
| Store release | Halt staged rollout (Play), remove from sale (App Store); ship a fixed build |
| Config/secret | Rotate back through the secret store; never patch a live container by hand |

Every rollback is recorded with time, cause and follow-up issue.

---

## 6. Backup and disaster recovery

| Asset | Method | Frequency | Retention |
|---|---|---|---|
| PostgreSQL | Automated snapshots + point-in-time recovery | Continuous WAL, daily snapshot | 35 days (confirm with owner, A-12) |
| Cross-region copy | Snapshot copy to a second region | Daily | 7 days |
| S3 media | Versioning + cross-region replication for user content | Continuous | Per lifecycle policy |
| Secrets | Secret manager versioning | Per rotation | Per policy |
| IaC state | Remote backend with versioning | Every apply | Indefinite |
| Redis | Not backed up (cache only) | — | — |

**Targets**: RPO ≤ 15 minutes, RTO ≤ 4 hours for the primary database and API. Both are assumptions pending owner confirmation (A-14) and must be proven by a **restore drill**, not by a document.

Restore drill, Phase 18C: restore the latest snapshot into an isolated environment, run migrations, boot the API against it, execute a smoke suite, record the elapsed time, and file the result in the evidence pack.

---

## 7. Release management

- **Backend** versions follow `MAJOR.MINOR.PATCH`; the API path version is independent (`/v1`).
- **iOS** build number increments per build; marketing version per release train.
- **Android** `versionCode` increments per build; `versionName` per train.
- Feature flags gate unfinished or risky capability; a flag that has been at 100% for a full release cycle is deleted, not left to rot.
- **18A:** simulator/device build, signed APK, local E2E and adapter parity; no store upload.
- **18B:** internal → closed beta → TestFlight/open testing, with crash-rate and error-rate gates; requires paid accounts.
- **18C:** production rollout 5% → 25% → 100% after production verification.
- Release notes are written from the actual diff, never from intent.

---

## 8. Monitoring and alerting

| Signal | Alert |
|---|---|
| API 5xx rate | > 1% for 5 min |
| API p95 latency | > 300 ms read / > 500 ms write for 10 min |
| Auth failure spike | 3× baseline, or lockout rate anomaly |
| WebSocket delivery lag | p95 > 2 s |
| Queue depth / DLQ growth | Any DLQ message, or depth > threshold |
| Migration job failure | Immediate |
| Payment webhook lag or signature failures | Immediate |
| Push delivery failure rate | > 5% |
| Media processing failure rate | > 2% |
| Database connections / CPU / storage | 80% thresholds |
| Backup/restore check | Weekly verification job |
| Client crash-free rate | Below target during rollout |

Dashboards: request health, realtime health, queue health, payment health, media health, database health, client health. Alerts route to an on-call rotation defined in Phase 19 — the plan does not invent staff before then.

---

## 9. Local and closed-test development

Defined in [`LOCAL_DEV_INFRASTRUCTURE.md`](LOCAL_DEV_INFRASTRUCTURE.md). The scaffolding and scripts exist. The sequence runs in the hosted `backend.yml` local-stack job (run 48338632440); this workspace itself has no container runtime:

- One command starts PostgreSQL/PostGIS, Redis and Mailpit; map fixture assets are served by the API.
- One command migrates and seeds; one command runs api/realtime/worker.
- One command starts the scoped Quick Tunnel for Environment B.
- Both native projects build against `localhost`/`10.0.2.2`, with LAN/tunnel URLs configurable.
- Local developers and testers never need production credentials.

---

## 10. Deferred until owner approval

Tracked in [`EXTERNAL_SERVICES.md`](EXTERNAL_SERVICES.md). None of these blocks Phase 2 or any local feature:

| Activation | Gate |
|---|---|
| AWS account, Terraform apply, production resources | 18C |
| Domain names | 18B |
| Apple Developer Program, App Store Connect, APNs, TestFlight | 18B |
| Google Play Console, Play signing/tracks | 18B |
| Stripe/Connect live and store billing products | 18B/18C |
| Production email/places/moderation/monitoring | 18C |
| Legal review, penetration test | 18B |

A phase that needs one of these stops that activation, implements the adapter/local alternative, and records the requirement. It does not ask the owner for billing details to continue development.
