# SWOLO — Infrastructure Architecture

| | |
|---|---|
| Status | Phase 1.5 amendment — **AWS production topology is a future target; it is not provisioned before Phase 18C** |
| Last reviewed | 2026-12-07 |
| Authority | The future production topology and the local-first environment model: network, compute, data services, IaC, secrets, observability, backup and disaster recovery |
| Companions | [`../DEPLOYMENT.md`](../DEPLOYMENT.md), [`../LOCAL_DEV_INFRASTRUCTURE.md`](../LOCAL_DEV_INFRASTRUCTURE.md), [`../PROVIDER_ADAPTERS.md`](../PROVIDER_ADAPTERS.md), [`../RELEASE_GATES.md`](../RELEASE_GATES.md) |
| Cloud | AWS (`ADR-020`) as the **production target**, single region when activated (`A-15`), portable through ports (ADR-058) |
| Built in | Phase 2 (local stack + free CI), Phase 3 (local data services), **Phase 18C (AWS production, after spend approval)** |

> **Read this first.** Sections 2–12 describe the production target. They are a design, not a running environment. The current development environment is the free local stack in [`../LOCAL_DEV_INFRASTRUCTURE.md`](../LOCAL_DEV_INFRASTRUCTURE.md); no AWS resource, domain or paid account exists. Phase 18C activates the production target only after explicit owner approval (ADR-062).

`DEPLOYMENT.md` owns **how a change reaches an environment**. This document owns **what the environment is**. Where the two overlap, this document is authoritative for topology and `DEPLOYMENT.md` for process.

---

## 1. Design principles

1. **Managed over self-run.** RDS, ElastiCache, S3, CloudFront, SQS, Secrets Manager. The only self-run software is our own three processes, a worker-side media toolchain and an OpenTelemetry collector.
2. **No public data plane.** The database and cache have no public endpoint. Only the load balancer and CloudFront are internet-facing.
3. **Least privilege by construction.** One IAM role per service, scoped to the exact resources it uses; no shared admin role in a task.
4. **Everything is code.** Console changes in any production-shaped environment are a defect; Terraform is the only writer.
5. **Environments do not share state.** Separate VPC, database, buckets, queues, keys, secrets and Terraform state per environment.
6. **Cost is a design constraint.** Autoscaling caps, lifecycle rules, budgets and alarms exist from the first deployment, not after the first invoice.
7. **Exit ramps are designed in.** S3, CDN, queue, push and payment access sit behind ports, so a provider change is an adapter plus configuration.
8. **Local-first.** The same code runs locally with free adapters; production is a configuration and provider change, not a rewrite. No domain code imports an AWS SDK (ADR-058).

---

## 2. Environment accounts and isolation

| Class | Where | AWS account | Purpose |
|---|---|---|---|
| `local` (A) | Developer computer / CI runner | none | Full product development and tests |
| `closed-test` (B) | Same computer, tunneled | none | Authorised remote testers; test data only |
| `production` (C) | AWS, 18C only | production account | Live |

- **No AWS account exists before 18C.** The local stack uses containers and no cloud credentials.
- **At 18C**: separate production and non-production accounts under AWS Organizations where practical, SCPs denying public S3 buckets, root access keys and unapproved regions; separate VPCs, state, KMS keys and IAM boundaries. A single-account fallback must be recorded and closed before public launch.
- Region `eu-west-2` (London) is the production default for a UK-first launch and UK GDPR baseline (`A-03`). Multi-region is deferred (`A-15`); the schema carries `country_code`.
- `staging` is retired as a standing environment. Any production-shaped validation runs inside 18C and must not reference production ARNs.

---

## 3. Topology

```mermaid
flowchart TB
  subgraph Internet
    IOS[iOS app]
    AND[Android app]
    WEB[Legal / support pages]
    STAFF[Staff browser]
  end

  subgraph Edge["Future production edge — 18C only"]
    R53[Route 53]
    CF[CloudFront + WAF]
    ALB[Application Load Balancer + WAF]
  end

  subgraph VPC["VPC 10.20.0.0/16 — 3 AZs"]
    subgraph Public["Public subnets"]
      NAT[NAT gateways]
    end
    subgraph Private["Private subnets"]
      API[ECS service: api<br/>2–10 tasks]
      RT[ECS service: realtime<br/>2–6 tasks]
      WK[ECS service: worker<br/>2–8 tasks]
      OTC[OTel collector]
    end
    subgraph Data["Data subnets — no route to internet"]
      RDS[(RDS PostgreSQL + PostGIS<br/>Multi-AZ)]
      REDIS[(ElastiCache Redis<br/>Multi-AZ)]
      VPE[VPC endpoints]
    end
  end

  subgraph Storage["Storage and messaging"]
    S3O[(S3 media origin)]
    S3D[(S3 media delivery)]
    S3X[(S3 exports)]
    SNS[[SNS events topic]]
    SQS[[SQS queues + DLQs]]
    SM[Secrets Manager]
    KMS[KMS keys]
  end

  subgraph Observability
    CW[CloudWatch logs/metrics/alarms]
    TRACE[Tracing backend TBD]
  end

  IOS --> R53 --> ALB
  AND --> R53
  IOS -. WSS .-> ALB
  AND -. WSS .-> ALB
  WEB --> CF
  STAFF --> CF --> ALB
  ALB --> API
  ALB --> RT
  API --> RDS
  API --> REDIS
  RT --> REDIS
  WK --> RDS
  WK --> REDIS
  API --> SNS
  WK --> SNS
  SNS --> SQS
  SQS --> WK
  API --> S3O
  WK --> S3O
  WK --> S3D
  CF --> S3D
  API --> SM
  WK --> SM
  API --> KMS
  API --> OTC
  RT --> OTC
  WK --> OTC
  OTC --> CW
  OTC --> TRACE
  API --> NAT
  WK --> NAT
  NAT --> Internet
```

### 3.1 Network

| Component | Design |
|---|---|
| VPC | `10.20.0.0/16` per environment, three AZs |
| Public subnets | `/24` per AZ: ALB, NAT gateways only |
| Private subnets | `/20` per AZ: ECS tasks, OTel collector |
| Data subnets | `/24` per AZ: RDS, ElastiCache; no route to the internet |
| NAT | One gateway per AZ in production; a single gateway is acceptable in a pre-production validation account for cost |
| VPC endpoints | S3 (gateway), SQS, SNS, Secrets Manager, ECR, CloudWatch Logs, KMS, STS (interface) — reduces NAT cost and exposure |
| Security groups | `alb → api` on 3000 (member) and 3002 (admin; task binds `0.0.0.0:3002`, SG admits only the ALB), `alb → realtime` on 3001; `api/worker → rds` 5432; `api/realtime/worker → redis` 6379; no inbound from `0.0.0.0/0` except ALB |
| DNS | Route 53 hosted zone per environment once the domain exists (`Q-09`); private zone for internal names |
| TLS | ACM certificates on ALB and CloudFront; TLS 1.2+ only; HSTS with preload after the domain is stable |

No bastion host. Administrative database access is through RDS IAM authentication from a time-bound CI task, or through a session-managed ECS Exec session that is audited and disabled by default in production.

### 3.2 Edge

- **WAF** on the ALB and CloudFront: AWS managed rule groups (common, known bad inputs, IP reputation), plus rate-based rules per IP for `/v1/auth/*`, `/v1/media/uploads`, `/v1/search`, `/v1/reports`, and a global ceiling. WAF is the coarse layer; per-principal limits live in Redis (`API_SPECIFICATION.md` §7).
- **ALB**: HTTP/2 to the member API, a separate admin target group on port 3002 (health check `/health/live`) reached only via the admin host/WAF, and WebSocket upgrade to the realtime target group. The member listener never forwards `/v1/admin/*`. Idle timeout 3,600 s for sockets, 60 s for HTTP. **No sticky sessions**: every realtime connection is independent, subscriptions are re-established after reconnect, and fan-out uses Redis pub/sub. Cross-zone load balancing on.
- **CloudFront**: media delivery distribution with Origin Access Control to the private delivery bucket; signed URLs/cookies for restricted media. Separate distribution for legal/support static pages. API traffic does **not** go through CloudFront in v1 (the ALB is the origin); this avoids cache mistakes on authenticated routes and keeps WebSocket support simple.
- **Shield Standard** is automatic; no Shield Advanced in v1.

---

## 4. Compute

| Service | Image | CPU / memory (start) | Min / max | Scaling signal | Health |
|---|---|---|---|---|---|
| `api` | `api` | 1 vCPU / 2 GB | 2 / 10 | ALB requests per target + CPU | Member `:3000` `/health/live`, `/health/ready`; admin target `:3002` `/health/live` |
| `realtime` | `realtime` | 0.5 vCPU / 1 GB | 2 / 6 | Active connections per task + CPU | TCP + `/health/ready` |
| `worker` | `worker` | 1 vCPU / 2 GB | 2 / 8 | SQS visible messages + CPU | `/health/ready` (queue connectivity) |
| `otel-collector` | collector | 0.25 vCPU / 512 MB | 1 / 2 | CPU | — |

- **ECS Fargate**, not EC2: no host patching, predictable capacity. The media worker is the exception if `ffmpeg` CPU cost makes Fargate uneconomical; a dedicated Fargate task size or an EC2-backed capacity provider is a measured decision, not a default (`ADR-011` revisit trigger).
- Deployment: rolling with `minimumHealthyPercent=100`, `maximumPercent=200`, circuit breaker with automatic rollback, two health checks before traffic.
- Each service has its own task role (least privilege) and execution role (pull image, read its secrets).
- Graceful shutdown: API stops accepting new requests and drains for 30 s; realtime sends `server_shutdown`, waits 10 s, then closes; worker finishes the in-flight job and returns the message if it cannot.
- **No SSH**, no ECS Exec in production except a break-glass session that is logged and reviewed.

### 4.1 Realtime hosting decision

**Chosen**: a dedicated ECS service behind the same ALB, WebSocket listener, fan-out through Redis pub/sub.

Rejected alternatives:

- **API Gateway WebSocket API**: connection management is external and opaque, authorisation on `$connect` only (subscriptions need custom routes), per-message pricing at chat volume, VPC integration complexity, and weak local emulation. It also splits the realtime code from the domain modules.
- **ALB + sticky sessions**: unnecessary when subscriptions can be rebuilt after reconnect; stickiness reduces balancing quality and complicates deploys.
- **A third-party realtime service**: another processor for private messages and presence, plus data-residency questions.

---

## 5. Data services

**Production only.** The local equivalents are PostgreSQL/PostGIS, Redis and filesystem/BullMQ in [`../LOCAL_DEV_INFRASTRUCTURE.md`](../LOCAL_DEV_INFRASTRUCTURE.md). The schema and application code are the same.

### 5.1 PostgreSQL

| Concern | Design |
|---|---|
| Engine | RDS PostgreSQL current supported major with PostGIS, `pg_trgm`, `btree_gist`, `citext`, `pgcrypto` |
| Sizing | `db.r6g.large` Multi-AZ to start; `db.r6g.xlarge` when CPU or connections justify |
| Storage | gp3, 200 GB, autoscaling to 1 TB, encrypted with a per-environment KMS key |
| Backups | Automated 35 days, PITR enabled, final snapshot on deletion |
| Replicas | None at launch; one read replica when reporting/search reads contend with writes |
| Connections | PgBouncer? Not initially. Each service pool sized explicitly; RDS Proxy introduced only if connection churn becomes a problem |
| Parameters | `statement_timeout=15s`, `idle_in_transaction_session_timeout=30s`, `lock_timeout=5s`, `log_min_duration_statement=500ms`, `pg_stat_statements` on |
| Extensions | Installed by a migration, not by a console click |
| Maintenance | Window in a low-traffic period; minor upgrades automated, major upgrades with a rehearsal |

PostGIS is required, not optional: geography columns, GiST indexes and `ST_DWithin` are part of the schema contract.

### 5.2 Redis

| Concern | Design |
|---|---|
| Engine | ElastiCache for Redis, Multi-AZ with automatic failover |
| Sizing | `cache.t4g.small` two-node to start; scale on evictions/CPU |
| Use | Session cache, rate limits, presence, idempotency hints, pub/sub, hot counters |
| Persistence | AOF off (cache only); losing Redis costs latency, not data (`ADR-005`) |
| Eviction | `allkeys-lru` with a memory ceiling; critical keys carry TTLs |
| Security | Encryption in transit and at rest; auth token in Secrets Manager; no public endpoint |

### 5.3 Object storage

| Bucket | Purpose | Public | Lifecycle |
|---|---|---|---|
| `swolo-media-origin-{env}` | Uploaded originals, upload prefix | No | Abort incomplete multipart after 1 day; delete rejected after 7 days |
| `swolo-media-delivery-{env}` | Processed variants, posters | No (CloudFront OAC only) | Delete when the owning media asset is deleted |
| `swolo-exports-{env}` | Account export archives | No | Delete after 7 days |
| `swolo-verification-{env}` | Identity/qualification evidence | No | Encrypted with a separate KMS key; 90-day retention after review |
| `swolo-static-{env}` | Legal/support pages | Via CloudFront | Versioned |

- Versioning on originals and verification buckets; MFA delete is not enabled in v1 (operational cost) but is recorded as a production hardening option.
- Block Public Access on every bucket. CloudFront reaches the delivery bucket through OAC, never a public website endpoint.
- Server-side encryption with KMS CMKs per environment; bucket policies deny non-TLS access.
- Presigned uploads are scoped to a per-upload prefix and a single object key derived server-side; the client cannot choose a key that overwrites someone else's object.

### 5.4 Queues and events

- One SNS topic per environment: `swolo-domain-events`. The outbox relay publishes here.
- One SQS queue per consumer group, with a filter policy on `event_type`, plus a DLQ per queue (`maxReceiveCount` 5).
- `payments.webhook` and `notifications.push` have their own queues for isolation and alerting.
- Queue policies restrict `SendMessage` to the outbox relay role and `ReceiveMessage` to the owning worker task role.
- Message retention 4 days; DLQ retention 14 days. A DLQ message raises an alarm immediately.

### 5.5 Identity and authentication

**There is no managed identity provider.** Identity is self-hosted inside the `api` process (`ADR-007`): Cognito, Auth0, Clerk and Supabase are deliberately not used, so there is no external identity tenant, no per-MAU identity fee and no second copy of member data.

| Component | Design |
|---|---|
| Credential store | `user.password_hash` (Argon2id) in PostgreSQL; parameters tuned to the task size and reviewed at each Node/runtime upgrade |
| Social sign-in | Apple and Google identity tokens verified inside `AuthModule` against the providers' JWKS; keys cached with a bounded TTL; issuer, audience, expiry and nonce checked |
| Sessions | Opaque refresh tokens hashed in PostgreSQL; access JWTs signed by the API; session status cached in Redis for fast revocation |
| Signing keys | `JWT_SIGNING_KEY` current + previous with `kid` overlap; `STAFF_JWT_SIGNING_KEY` distinct; both in Secrets Manager, rotated by runbook |
| Staff realm | Separate `staff_user`/`staff_session`, `swolo-admin` audience, mandatory TOTP, admin host with its own WAF rules (`ADR-051`, `ADR-052`) |
| Abuse controls | WAF rate limits at the edge plus per-account/IP limits in the service; breached-password check at registration/reset |
| Failure behaviour | Password login does not depend on Apple/Google; a JWKS outage fails **closed** for new social logins and does not affect existing sessions. Redis loss degrades to database session lookup, not logout |

No identity data is replicated to a third party. Apple/Google receive only the token-exchange request required for sign-in.

### 5.6 Push delivery

Push is a delivery channel, never a source of truth: the `notification` row is written first, then a `notifications.push` queue message is published by the outbox relay.

| Component | Design |
|---|---|
| APNs | Token-based authentication (`.p8` key, key id, team id), HTTP/2 provider API; sandbox and production endpoints selected by build environment |
| FCM | HTTP v1 API with a service-account credential; Android device tokens registered through `POST /v1/devices` |
| Worker | `workers` process consumes `notifications.push` with bounded concurrency, per-provider adapters, exponential backoff and a DLQ |
| Token lifecycle | A token is stored per device; `410 Unregistered` / `UNREGISTERED` invalidates it immediately; a token reassigned to another account is moved, not duplicated |
| Payload | Minimal by default: type, subject id and a generic body. Message text and media are not included unless the member enables previews; the client deep-links and fetches the real object |
| Idempotency | Delivery is keyed by notification id; a retry cannot produce a duplicate visible notification |
| Observability | Per-provider success rate, p95 latency, invalid-token rate, queue age and DLQ depth; alarms on each |
| Secrets | APNs key and FCM service account in Secrets Manager; never in the app bundle or repository |

APNs and FCM are processors under `PRIVACY.md` §9: they receive a device token and a minimised payload, not the member's content.

---

## 6. Secrets and keys

| Secret | Stored in | Rotated | Consumer |
|---|---|---|---|
| `DATABASE_URL` | Secrets Manager | On credential rotation (90 days) | api, worker |
| `REDIS_URL` / auth token | Secrets Manager | 90 days | api, realtime, worker |
| `JWT_SIGNING_KEY` (current/previous, `kid`) | Secrets Manager | 90 days with overlap | api, realtime |
| `STAFF_JWT_SIGNING_KEY` | Secrets Manager | 90 days | api |
| `REFRESH_TOKEN_PEPPER` | Secrets Manager | 180 days with re-hash migration | api |
| `S3_*`, `CDN_SIGNING_KEY` | Secrets Manager | 180 days | api, worker |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Secrets Manager | per provider | api, worker |
| `APPLE_IAP_*`, `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | Secrets Manager | per provider | worker |
| `APNS_*`, `FCM_*` | Secrets Manager | per provider | worker (push delivery) |
| `PLACES_API_KEY`, `MODERATION_API_KEY`, `EMAIL_API_KEY` | Secrets Manager | per provider | api, worker |

- Tasks read secrets at start through the execution role; secrets are injected as environment variables only for the lifetime of the task, or fetched by the app at boot. They are never baked into images.
- No secret is ever written to Terraform state: the IaC creates the secret *container* and permissions, and an operator or rotation Lambda writes the value.
- KMS CMKs per environment for RDS, S3, SQS/SNS, Secrets Manager and CloudWatch Logs. Key policies deny use to other environments' roles.
- GitHub Actions authenticates to AWS through **OIDC** with a short-lived role; no long-lived AWS access keys exist in GitHub.

---

## 7. Infrastructure as code

**Terraform**, one state per production-shaped environment, remote backend in S3 with DynamoDB (or S3 native) locking, versioned and encrypted. **No apply occurs before 18C.** Phase 2 records the module layout below and fixes the intended provider surface; module authoring and `terraform validate` execute at 18C with the rest of provisioning (ADR-062). Nothing is applied before then.

```
infrastructure/
  terraform/
    bootstrap/                 # state bucket, lock table, OIDC provider, budget (run once)
    modules/
      network/                 # VPC, subnets, NAT, endpoints, security groups
      ecs-service/             # task definition, service, autoscaling, logs, IAM roles
      rds/                     # instance, parameter group, subnet group, backups, alarms
      redis/                   # replication group, subnet group, auth token wiring
      storage/                 # buckets, policies, lifecycle, KMS
      cdn/                     # CloudFront distributions, OAC, WAF association
      messaging/               # SNS topic, SQS queues, DLQs, policies
      observability/           # alarms, dashboards, log groups, OTel collector
      dns/                     # hosted zone records, certificates (once the domain exists)
    environments/
      preproduction/
        main.tf
        backend.tf
        terraform.tfvars
      production/
        main.tf
        backend.tf
        terraform.tfvars
    policies/                  # IAM policy documents, SCPs, OPA-style checks
```

Rules:

- Modules have no environment conditionals beyond variables; environment differences live in `terraform.tfvars`.
- `terraform fmt`, `validate`, `tflint` and a plan run on every PR; `apply` only from CI with an approval, and **only at 18C** for pre-production/production.
- Plan output is attached to the PR; a plan that destroys a database, bucket or KMS key requires an explicit second approval.
- Drift detection runs daily and opens an issue; drift in production is an incident.
- No resource is created by hand, including the first database. The bootstrap module is the only manual apply, documented and run once per account.

### 7.1 Local equivalents (ADR-059)

| Production service | Local substitute | Fidelity limit |
|---|---|---|
| RDS PostgreSQL + PostGIS | `postgis/postgis` container | Same engine and extension |
| ElastiCache Redis | `redis:7` container | No failover behaviour |
| S3 + CloudFront | Filesystem storage + HMAC ticket route | No CDN; signed URL/ticket semantics tested by the storage contract suite |
| SQS + SNS | BullMQ on Redis + outbox relay | Retry/delay/DLQ semantics tested; no managed fan-out |
| Secrets Manager | `.env.local` (untracked) | No rotation |
| APNs / FCM | Log/test push adapter | No real delivery; payload minimisation still tested |
| Stripe / store billing | Fake payment provider | Domain scenarios only; real signatures at 18B |
| Moderation / places / email | Local deterministic adapter / seeded fixture / Mailpit | Not a substitute for the 18C provider parity suite |
| MapLibre tiles/style | Local licence-clean fixtures | Seeded cities only; licensed provider at 18C |

Local adapters are **only** allowed in `local`/`closed-test`. A production boot with one is refused (ADR-063), and the adapter contract suite (ADR-066) is the parity check.

---

## 8. Observability and logging

**Production target.** Locally, structured logs go to the terminal/`.local/logs`, traces to a local collector or console, and alerts are replaced by health checks. Production retention below applies only after 18C.

| Signal | Implementation | Retention |
|---|---|---|
| Logs | Structured JSON to CloudWatch Logs, one group per service | 30 days pre-production, 90 days production |
| Metrics | OpenTelemetry metrics → CloudWatch (request rate, latency, errors, queue depth, WS connections, job duration, provider failures) | 15 months (CloudWatch) |
| Traces | OTel traces → collector → tracing backend (provider TBD, DEP-12) | 7–30 days |
| Alarms | CloudWatch alarms → SNS → on-call (Phase 19); PagerDuty-class tooling TBD | — |
| Dashboards | API health, realtime health, queue health, payment health, media health, database health | — |

- Every log line carries `trace_id`, `request_id`, `service`, `env`, `route_template`. It never carries tokens, passwords, emails, precise coordinates, message bodies or media URLs with signatures.
- Log sampling: info logs at 100% for errors, 10% for successful reads in production; warn/error always.
- Health endpoints: `/health/live` (process up), `/health/ready` (DB + Redis reachable, migrations at expected version, outbox relay healthy). Readiness failure removes the task from the load balancer but does not restart it.
- Alarms (minimum): API 5xx > 1% for 5 min; p95 read > 300 ms for 10 min; p95 write > 500 ms; realtime delivery lag p95 > 2 s; any DLQ message; payment webhook failure; push failure > 5%; media failure > 2%; DB CPU > 80%; DB connections > 80%; Redis evictions; disk > 80%; certificate expiry < 30 days; budget > 80%.

---

## 9. Backup and disaster recovery

**Production target (18C).** Local backup/restore is documented in [`../LOCAL_DEV_INFRASTRUCTURE.md`](../LOCAL_DEV_INFRASTRUCTURE.md) and is not a substitute for the production drill.

| Asset | Method | Frequency | Retention | Restore test |
|---|---|---|---|---|
| RDS | Automated backups + PITR | Continuous WAL, daily snapshot | 35 days | Drill at 18C, then quarterly |
| RDS cross-region | Snapshot copy to `eu-west-1` | Daily | 7 days | Annually |
| S3 originals | Versioning + cross-region replication | Continuous | Lifecycle | Object-level restore test |
| S3 delivery | Rebuildable from originals | — | — | Derived, not backed up |
| Secrets | Secrets Manager versioning | Per rotation | Per policy | — |
| Terraform state | S3 versioning + lock table | Every apply | Indefinite | `terraform plan` after restore |
| Redis | Not backed up | — | — | Cache only |

**Targets**: RPO ≤ 15 minutes, RTO ≤ 4 hours (`A-14`). Targets are unproven until a restore drill records the elapsed time and a smoke suite passes against the restored environment (`DEPLOYMENT.md` §6).

Disaster scenarios and first response:

| Scenario | Response |
|---|---|
| AZ failure | RDS and ElastiCache Multi-AZ failover; ECS tasks reschedule across AZs; ALB drains |
| Region failure | Restore cross-region snapshot into the DR region; repoint DNS; reassociate WAF/CloudFront (documented runbook, RTO not yet proven) |
| Accidental data deletion | PITR to a point before the event, into a new instance; verify, then cut over |
| Ransomware / credential compromise | Rotate all secrets and KMS keys, revoke sessions, restore from a known-good snapshot, preserve logs for forensics |
| Queue loss | Outbox is the source of truth; replay unpublished events; DLQ inspection |

---

## 10. Cost and capacity guardrails

- AWS Budgets per environment with alerts at 50/80/100%; a monthly cost review in Phase 19.
- Autoscaling maximums are hard caps; a runaway loop cannot scale to an unbounded bill.
- S3 lifecycle rules delete incomplete uploads, rejected media and expired exports.
- CloudFront price class restricted to the regions actually served; expanded only with a launch decision.
- NAT gateways are the most common surprise cost; VPC endpoints are preferred for AWS service traffic.
- Non-production environments scale to zero outside working hours where practical (scheduled scaling), except during a store review window.
- Every resource carries `Environment`, `Service`, `Owner` and `CostCenter` tags; untagged resources fail the plan check.

---

## 11. Security controls in infrastructure

| Control | Implementation |
|---|---|
| Network isolation | Private data subnets, security groups, no public DB |
| Encryption | TLS 1.2+ everywhere; KMS at rest for RDS, S3, SQS, secrets, logs |
| IAM | One task role per service; no wildcard actions; `iam:PassRole` restricted |
| Secrets | Secrets Manager, rotation, no values in state or images |
| Image security | ECR scanning on push, minimal base image, non-root user, read-only root filesystem where possible |
| Supply chain | Lockfile, dependency audit, pinned base image digest, SBOM generated in CI |
| Edge | WAF managed rules + rate limits, Shield Standard, HSTS |
| Audit | CloudTrail organisation trail to a locked bucket; VPC flow logs; ECS Exec audited and disabled by default |
| Break-glass | A documented, time-bound role assumption that raises an alarm and requires a written reason |
| Patching | Fargate platform version pinned and updated deliberately; RDS minor upgrades automated; base image rebuilds weekly |

---

## 12. What is deliberately not in v1

| Not used | Why | Revisit trigger |
|---|---|---|
| Kubernetes | Operational overhead with no benefit at this scale | A measured need for custom scheduling or a multi-tenant platform team |
| Multi-region active-active | Cost and data-residency complexity before a second market | A launch market requiring in-region data, or latency SLO breach |
| Service mesh | Three services, one language; the mesh would add a control plane for no current gain | Many services with mutual TLS and traffic policy needs |
| Kafka | SQS/SNS cover queue and fan-out semantics; no event replay requirement yet | An event-sourcing or analytics pipeline requirement |
| Self-managed PostgreSQL | Managed backups, failover and patching are worth the cost | A provider limitation that blocks a required extension or scale |
| API Gateway | ALB covers HTTP and WebSocket with fewer moving parts | A need for per-key API monetisation or managed WebSocket authorisation |
| A separate search cluster | PostgreSQL FTS meets the initial need (`ADR-014`) | Measured p95 > 500 ms or relevance failure |
| A dedicated cache tier for every service | One Redis cluster is enough at launch | Noisy-neighbour eviction affecting a critical path |

---

## 13. Phase ownership

| Phase | Infrastructure work |
|---|---|
| 2 | Local compose stack (PostGIS/Redis/Mailpit), API-served map fixture assets, filesystem storage, BullMQ, dev scripts, free CI; Terraform module layout recorded, modules authored and validated at 18C, nothing applied |
| 3 | Local database/migrations, Redis, storage/queue adapters, worker wiring; no cloud resources |
| 4–11 | Local adapters and per-feature queues; no new topology |
| 12–13 | Fake payment provider, ledger, webhook queue; Stripe adapter code only, no account |
| 14 | In-app notifications, log/FCM adapter, local dashboards |
| 15 | Local admin host/CLI, audit verification |
| 16 | Local media variants/cache rules |
| 17 | Local load/failure/security testing; production claims deferred |
| 18A | Free builds and adapter parity; **no AWS** |
| 18B | Apple/Google/domain/Stripe test activation after approval |
| 18C | AWS apply, live providers, budget alarms, restore/load/parity proof |
| 19 | Drift detection, cost review, capacity reviews, runbooks (after 18C) |

---

## 14. Open items affecting infrastructure

| Item | Impact | Owner |
|---|---|---|
| AWS account(s) and billing (DEP-01) | Production activation at 18C only | Owner |
| Primary domain (`Q-09`) | Route 53, ACM, CloudFront aliases, App Links — 18B | Owner |
| Launch region confirmation (`Q-02`) | `eu-west-2` is the production default; another market changes residency | Owner |
| Tracing/alerting provider (DEP-12) | Production collector/on-call — 18C | Owner |
| Stripe account and live keys (DEP-10) | Fake provider now; Stripe test 18B, live 18C | Owner |
| Apple/Google/Firebase credentials (DEP-03/04/05) | 18B distribution/push | Owner |
| Legal/support page hosting | Static pages can run locally; production hosting at 18C | Owner + legal |

**None of these blocks Phase 2.** The local stack needs no account; Terraform modules can be written and validated without applying them.
