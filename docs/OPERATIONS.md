# SWOLO — Operations

| | |
|---|---|
| Status | Phase 19 model prepared ahead of activation. **No production environment, monitoring, alerting, backups or on-call rotation is active.** |
| Last reviewed | 2026-12-08 |
| Authority | Monitoring, alerting, incidents, flags, backup/restore, rollback, capacity and improvement rules |
| Companions | [`DEPLOYMENT.md`](DEPLOYMENT.md), [`RELEASE_READINESS.md`](RELEASE_READINESS.md), [`TESTING.md`](TESTING.md), [`SECURITY.md`](SECURITY.md), [`KNOWN_ISSUES.md`](KNOWN_ISSUES.md) |

## 1. Scope and current state

This is the model SWOLO must operate once 18C provisions production. It is not evidence production exists. Today there is no production database/API/realtime/worker/object store/CDN/queue/secret manager/monitoring backend; no APNs, FCM, Stripe, store-billing, email, map, moderation or observability credentials; no alert route, backup, restore drill, crash-reporting proof, on-call rotation, status page or staffed support queue. Local load results describe one development machine.

The owner must authorise 18C before anything below is called active ([`RELEASE_GATES.md`](RELEASE_GATES.md) §5). Roles are functional: **Owner**, **Backend**, **iOS**, **Android**, **Operations**. One person may hold several early on, but responsibility must be explicit.

## 2. Activation gates

| Capability | Required before public rollout | Current |
|---|---|---|
| Production API/DB/Redis/workers | Provisioned, migrated, smoke-tested | Not active |
| Central logs with correlation ids | Searchable, access-controlled, retained | Not active |
| Metrics/dashboards | API, realtime, queues, DB, Redis, media, payments, clients | Not active |
| Alert routing | Named destination and acknowledgement per severity | Not active |
| Crash reporting | Symbols/mapping uploaded; crash-free rate measurable | Not active |
| Backup/PITR | Enabled and restore drill passed | Not active |
| Rollback | Previous image deployable; rollout halt tested | Not active |
| Flag consumer | Runtime check implemented and verified per critical flag | Search, discovery and push enforced and tested; moderation/payments stored only (§7) |
| On-call/escalation | Named rotation and backup | Not staffed |
| Support/status route | Monitored inbox and communication plan | Not active |
| Data-breach process | Legal/security escalation and notification decision | Documented; not exercised |

No launch communication may claim these controls until evidence exists.

## 3. Monitoring architecture

Collect metrics (OpenTelemetry/CloudWatch or equivalent) for requests, latency, errors, saturation, queue depth, WebSocket connections and provider outcomes. Structured JSON logs carry request/trace id, route, status, duration and actor type; never passwords, tokens, message bodies, precise coordinates, payment secrets or full bodies. Trace API → DB/Redis/queue/provider with sampled retention. Client telemetry covers crash-free sessions, startup failures, ANRs, network error classes, app version and consent, with no advertising id. Business signals cover registrations, events completed, messages, bookings, deletions, reports and moderation backlog.

Every alert names an owner, threshold, runbook and mitigation. An alert with no action is removed or downgraded to a dashboard.

## 4. Signals and suggested thresholds

Starting points for 18C tuning, not measured production promises. The owner confirms paging thresholds before rollout.

| Area | Signal | Warning | Page | Owner | First action |
|---|---|---|---|---|---|
| Client | Crash-free sessions | <99.5% / 1 h | <99.0% / 30 min | iOS/Android | Halt rollout for new build; inspect top crash |
| Client | Startup failure | >1% / 15 min | >3% / 15 min | iOS/Android | Check config/API reachability; roll back |
| Client | Android ANR | >0.5% sessions | >1% sessions | Android | Inspect main-thread block; halt rollout |
| API | 5xx rate | >1% / 5 min | >5% / 5 min | Backend | Check deploy, DB/Redis, recent change; roll back |
| API | p95 read latency | >300 ms / 10 min | >750 ms / 10 min | Backend | Check pool/query/cache; shed load |
| API | p95 write latency | >500 ms / 10 min | >1 s / 10 min | Backend | Check locks, queue, provider timeouts |
| API | 429 rate | 5× baseline | >20% traffic | Backend | Check abuse/config; don't disable limits blindly |
| Auth | Login/refresh failures | 3× baseline / 15 min | 5× or widespread lockout | Backend | Check identity/provider, clock, secrets, DB |
| Auth | 401/403 spike | 3× baseline | 5× baseline | Backend | Check signing/rotation and permission deploy |
| Sessions | Refresh-token reuse cluster | Unusual | Confirmed compromise | Backend/Security | Revoke family; investigate; notify if required |
| WebSocket | Disconnect rate | >5% / 5 min | >15% / 5 min | Backend | Check instances, LB, presence, auth |
| WebSocket | Delivery lag p95 | >2 s / 10 min | >5 s / 10 min | Backend | Check fan-out, queue, saturation |
| Queue | Oldest job / DLQ | >5 min | >15 min or DLQ >0 | Backend/Ops | Scale workers; fix poison job; then replay |
| Database | Connections | >80% / 10 min | >90% or exhausted | Backend/Ops | Check leaks/pool/slow queries; scale |
| Database | CPU/storage | >80% / 15 min | >90% or <10% storage | Operations | Scale/cleanup; verify backups |
| Database | Replica lag | >30 s | >2 min | Operations | Route reads to primary; investigate |
| Redis | Errors/availability | Error burst | Down >1 min | Backend/Ops | Degrade safely; never lose writes |
| Media | Upload failure | >2% / 15 min | >5% / 15 min | Backend/Ops | Check credentials/capacity/CDN |
| Media | Processing failure | >2% / 15 min | >5% / 15 min | Backend | Check worker, validation, queue/DLQ |
| Push | Provider acceptance failure | >5% / 15 min | >10% / 15 min | Backend | Check APNs/FCM credentials/token invalidation |
| Payments | Webhook signature/verification failure | Any | Sustained/repeated | Backend/Security | Reject; inspect source; never grant entitlement |
| Payments | Payment failure | >2% / 15 min | >5% / 15 min | Backend/Owner | Check provider/products/receipts |
| Payments | Unreconciled payment/refund | >1 h old | >24 h old | Backend/Ops | Reconcile ledger; escalate provider |
| Deletion | Overdue scheduled deletion | >24 h | >72 h or worker failure | Backend/Privacy | Inspect worker; preserve completion evidence |
| Safety | Report/moderation backlog | Oldest >24 h | Severe >4 h or backlog >SLA | Trust & Safety | Escalate; restrict content if needed |
| Backup | Missed snapshot/PITR gap | Any | Failed restore check | Operations | Alert, retry, verify recovery point |

Suggested SLOs, owner-confirmed: 99.9% monthly API availability; p95 read <300 ms and write <500 ms excluding providers; no unbounded list query; no public media outside CDN/authorised path. Provider calls are measured separately with timeouts, bounded retries and failure isolation.

## 5. Dashboards and log hygiene

Dashboards: request health (volume, 2xx/4xx/5xx, p50/p95/p99, top routes, limits); realtime (connections, auth failures, fan-out lag, disconnects); data (DB connections/CPU/storage/replica lag, slow queries, Redis); queues (depth, oldest, retries, DLQ, worker heartbeat); media (uploads, processing failures, storage growth, CDN errors); commerce (orders, verified payments, refunds, webhooks, disputes); trust and safety (reports, backlog age, enforcement, appeals); client (crash-free, startup, version adoption).

Logs redact authorization/cookies/tokens/passwords/message bodies/precise coordinates/payment secrets. Correlate API, worker, realtime and providers. Retention matches privacy policy and legal advice; no indefinite debug personal data. Access is least-privilege and audited; production logs never enter development/test.

## 6. Incident response

| Severity | Definition | Examples | Ack | Updates |
|---|---|---|---|---|
| **SEV1** | Immediate safety/security/data/money risk or major outage | Auth bypass/IDOR, confirmed breach, double charges, destructive loss, platform down | 15 min, 24/7 | Every 30 min |
| **SEV2** | Major feature degraded for many; limited workaround | Messaging fan-out down, broad push failure, uploads failing, 5xx 5–20%, payments unavailable | 30 min | Hourly |
| **SEV3** | Limited or single-tenant degradation | One club channel broken, provider slow with fallback, wrong non-critical filter | 1 business day | Daily |
| **SEV4** | Cosmetic/minor/no customer impact | Copy error, rare UI glitch, internal tool annoyance | Backlog | Scheduled |

Process: **detect/declare** (any responder; state severity, surface, start, impact); **assign** incident commander, communications, technical lead and scribe; **contain** with the smallest safe action (verified flag, image rollback, rollout halt, session revocation, fail-closed payments) without deleting evidence; **preserve** logs, ids, version, snapshot refs and timeline, with no secrets/personal data in chat; **communicate** internally, with user/legal communication requiring Owner approval and prompt breach assessment; **recover** and verify with smoke checks plus a stabilisation window; **close/review** with cause, impact, duration, data/security implications and owners. SEV1/2 postmortems within five business days, SEV3 within ten; follow-ups become tracked issues.

Playbooks: DB unavailable — stop unqueueable writes, keep safe reads, verify failover, no destructive recovery without commander and fresh backup. Redis unavailable — rate limiting/presence/cache degrade; durable writes stay in PostgreSQL. Worker failure — pause poison consumption, scale/redeploy, replay only after idempotency validation. Push failure — retain in-app rows, retry with backoff, keep delivery evidence. Payment webhook — reject bad signatures, deduplicate by event id, reconcile before entitlement. Deletion failure — pause uncertain retries, reconcile request state, complete overdue work with evidence. Safety incident — preserve report/content evidence, restrict access if needed, escalate to Trust & Safety, follow appeals policy.

## 7. Feature flags

Existing facility: `feature_flag` managed through the staff-only admin API on the separate staff listener. `GET /v1/admin/feature-flags` lists key, enabled, rollout percent, owner and update time. `PATCH /v1/admin/feature-flags/{key}` updates `enabled`, `rollout_percent` and `owner`. Changes require staff authentication and are audit-logged with before/after state. Seeded keys include `search.central`, `discovery.personalised`, `notifications.push`, `moderation.auto_screen` and `payments.marketplace` (disabled).

**Runtime consumers now implemented:** `search.central` gates search and activity suggestions, `discovery.personalised` gates personalised discovery, and `notifications.push` gates creation of push delivery rows. Each supports a deterministic per-user rollout percentage. The evaluator reads PostgreSQL through a Redis cache and admin updates invalidate the shared key, so a change propagates across API replicas (the integration test disables search, receives 503, restores it and receives 200; the admin action is audited).

**Remaining limitation:** `moderation.auto_screen` and `payments.marketplace` are stored and auditable but have no runtime consumer yet (`KI-44`). Do not promise that either flag disables those code paths. Payments are currently disabled by product/provider configuration, not by the flag alone. For incidents today, use only the three verified flags plus rollback, config change, access revocation or a fail-closed provider boundary. Before public rollout, every release-critical flag needs a named consumer, a tested off-path and a documented user-visible effect.

Safe procedure: define key/effect/owner/rollback; verify the consumer and disabled/0% behaviour in staging; start at small rollout; record reason and incident/release reference; watch the relevant dashboard for 30 minutes or a full business cycle; remove flags at 100% for a full cycle. If unverifiable, do not use it as mitigation.

## 8. Backup, restore and disaster recovery

| Asset | Control | Target |
|---|---|---|
| PostgreSQL | Snapshots + PITR | RPO ≤15 min, RTO ≤4 h (owner-confirmed) |
| DB retention | Daily snapshots | 35 days, legal review |
| Cross-region | Encrypted snapshot copy | Daily, 7 days |
| Media | Versioning, lifecycle, cross-region replication | Per policy |
| Secrets | Manager versioning/rotation | Per secret |
| IaC state | Remote, versioned, locked backend | Every apply |
| Redis | Cache/presence only; not a system of record | No restore guarantee |
| Queue | Durable queue + DLQ; replay from source where possible | No silent loss |

Backups are encrypted, access-controlled and separated from the primary account/region. Application instances cannot read backup credentials. A backup never restored is unverified. Drill at 18C and quarterly: restore latest snapshot/PITR into an isolated non-public environment; apply expected migrations; boot API/worker; run auth, privacy, discovery, event capacity, messaging, media access, payment read-only and deletion-state smoke checks; record elapsed time, recovery point, failed checks and integrity anomalies; delete the environment after evidence. Until then DR is **planned, not verified**.

## 9. Rollback

| Change | Rollback | Verify |
|---|---|---|
| API/worker/realtime image | Previous immutable image | Health, auth, search, messaging, event read/write smoke |
| Config/secret | Previous secret version; restart tasks | Provider connectivity and auth |
| Bad migration | Prefer forward fix; PITR only with commander and fresh backup | Schema/data integrity checks |
| Android release | Halt staged rollout; ship fixed versionCode | Prior version still usable |
| iOS release | Pause phased release/remove from sale; ship fixed build | App Store Connect state |
| Feature | Only with verified consumer; otherwise config/rollback | Disabled path and user-visible state |

Never patch a running container by hand; never restore over production without a decision record; never force-push or rewrite release history. Record time, version, cause, data impact and follow-up.

## 10. Capacity and scaling

Measured with `scripts/load-test.mjs` against one local API, local PostgreSQL/Redis, synthetic data and one authenticated account, with rate limiting disabled. **Not production capacity**, not multi-tenant data and not provider-inclusive.

| Clients | /v1/health p95 | /v1/me p95 | /v1/search p95 | /v1/notifications p95 | /v1/discover p95 |
|---|---|---|---|---|---|
| 10 | 13 ms | 29 ms | 53 ms | 25 ms | 74 ms |
| 50 | 45 ms | 109 ms | 130 ms | 49 ms | 240 ms |
| 100 | 50 ms | 133 ms | 221 ms | 150 ms | 699 ms |

All measured requests at 10/50/100 succeeded with zero errors. Discovery crosses the 300 ms read objective at 100 concurrent clients; other measured reads stay below it. A separate rate-limiting-enabled run returned expected HTTP 429s under sustained load. Discovery is the first observed saturation point. This is **not** evidence for thousands of simultaneous users; do not claim beyond the measured configuration.

At 18C use a production-shaped dataset ([`TESTING.md`](TESTING.md) §9) and gradual ramp: baseline one instance (CPU, memory, DB connections, percentiles); add reads, then writes/messaging/bookings/geo; add notification fan-out and media bursts separately; identify first bottleneck/safe headroom; test autoscaling and pool limits without retry storms; publish configuration, dataset, concurrency, errors and percentiles. Scale API and workers independently. Add replicas only after query/connection evidence. Cache only derived data with clear invalidation; never cache private data across users. Do not add a search engine until PostgreSQL FTS/trigram/PostGIS measurements justify it (ADR-014).

Database/index review: every list endpoint has bounded pages and stable cursors; no full-history downloads or unbounded scans. Run `EXPLAIN (ANALYZE, BUFFERS)` on discovery, search, feed, club members, events, messages and geo radius at realistic cardinality. Keep GIN/trigram/PostGIS indexes aligned with filters; remove unused indexes after measurement. Watch pool saturation, long transactions, lock waits and bloat. Migrations use expand/backfill/contract; large indexes use concurrent creation. Cache hit ratio is diagnostic, not a target; stale cache must never override privacy, blocks or moderation.

Media/CDN: signed upload/download URLs; server-side ownership and type checks; async variants/posters with bounded retries; CDN only approved public derivatives, restricted media stays authorised; no bucket listing/origin paths; review growth, orphans, failed processing and deletion propagation; rotate server-side credentials.

## 11. User feedback

| Channel | Purpose | Owner | Target |
|---|---|---|---|
| In-app report | Safety/policy violations | Trust & Safety | Severe 4 h; others 24 h |
| Support email/form | Account/privacy/bugs/billing | Support/Owner | Acknowledge 1 business day |
| Store reviews | Public product feedback | Owner/Support | Weekly triage; respond to actionable |
| Beta feedback | Closed-test defects/requests | Product/Engineering | Weekly |
| Privacy requests | Access/correction/erasure/complaint | Privacy owner | Within one month, sooner where possible |
| Security disclosure | Vulnerability reports | Security | Acknowledge 2 business days |
| Organiser/trainer feedback | Operational pain points | Product | Monthly review |

Triage into safety/security, privacy/legal, data loss, payment, availability, usability or feature request; link actionable items to tracked issues. Never disclose another person's data or an unresolved security detail in a public review response.

## 12. Future product extension rules

1. Write requirement and user-visible behaviour, plus safety/privacy impact, before code.
2. Extend OpenAPI/WebSocket contract and both clients consistently; no separate shapes.
3. Add forward-only migrations with expand/backfill/contract and rollback story.
4. Reuse activity taxonomy, venues, communities, events, media, notifications and moderation; no parallel concepts.
5. Add permission and privacy tests for every new resource/relationship.
6. Keep `/v1` compatible; use a new version for breaking changes.
7. Gate risky rollout behind a flag **with verified consumer**.
8. Add monitoring, alerts, retention and deletion with the feature, not after launch.
9. No consumer web app, WebView substitute, background location, ad id or unapproved payment rail without a new architecture/privacy decision.
10. No readiness claim without a test that can fail, device evidence and the applicable release gate.

## 13. Operational activation checklist

- [ ] Owner authorises 18C and names operational owners.
- [ ] Production infrastructure provisioned from reviewed IaC.
- [ ] Secrets in the secret manager; none in source or images.
- [ ] Logs/metrics/traces/dashboards live; redaction verified.
- [ ] Every alert from §4 routed, acknowledged and linked to a runbook.
- [ ] Crash reporting active with symbols/mapping for both apps.
- [ ] Backup/PITR enabled and restore drill passed with recorded RPO/RTO.
- [ ] Rollback tested for API image and each mobile store track.
- [ ] Release-critical flags have verified consumers and off-paths.
- [ ] On-call, escalation and status communication staffed.
- [ ] Support/privacy/security/moderation queues monitored.
- [ ] Deletion worker observed completing overdue requests.
- [ ] Production load test completed and limits published.
- [ ] Incident tabletop exercised, including breach decision path.
- [ ] No critical/high security finding or open release blocker.

Until complete, SWOLO is **pre-operational**. Monitoring, backups, alerting, restoration and production capacity remain unverified plans, not active capabilities.
