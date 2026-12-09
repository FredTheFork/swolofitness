# SWOLO — Release Gates

| | |
|---|---|
| Status | Phase 1.5 amendment — accepted 2026-12-06 |
| Last reviewed | 2026-12-06 |
| Authority | What must be true before spending money, before store distribution and before production activation; the status vocabulary for every phase |
| Companions | [`COST_ZERO_DEVELOPMENT_PLAN.md`](COST_ZERO_DEVELOPMENT_PLAN.md), [`EXTERNAL_SERVICES.md`](EXTERNAL_SERVICES.md), [`TESTING.md`](TESTING.md), [`STORE_COMPLIANCE.md`](STORE_COMPLIANCE.md) |
| ADRs | ADR-057, ADR-062, ADR-063 |

---

## 1. Status vocabulary

Every phase report and every row in [`PHASE_PROGRESS.md`](PHASE_PROGRESS.md) uses exactly these distinctions. They are not interchangeable.

| # | Status | Meaning |
|---|---|---|
| 1 | **Completed and locally verified** | Implemented, exercised against local PostgreSQL/PostGIS/Redis/filesystem, and the named evidence exists |
| 2 | **Implemented but not fully tested** | Code exists; at least one required layer or platform has not been exercised |
| 3 | **Requires physical-device verification** | Simulator/emulator passes, but camera, push, permissions or performance needs real hardware |
| 4 | **Requires external provider credentials** | Blocked on Apple/Google/Stripe/places/moderation/email/monitoring account or key |
| 5 | **Requires paid infrastructure** | Blocked on AWS or another metered service |
| 6 | **Deferred until explicit approval** | Ready to activate, but spending has not been authorised |
| 7 | **Blocked by a technical issue** | A defect or unknown prevents progress; linked to a `KI-` |

A phase may contain several statuses per deliverable. It may not use "complete" to mean "code written". It may not use "works" for a provider that was only faked.

---

## 2. Gate map

```
Phases 2–17  →  build and verify locally (Environment A), test remotely (Environment B)
Phase 17     →  QA, security, performance, local load evidence
Phase 18A    →  free pre-release validation (no store account, no AWS)
Phase 18B    →  paid distribution activation (owner authorises Apple/Google/domain/Stripe)
Phase 18C    →  production infrastructure activation (owner authorises AWS/live providers)
Phase 19     →  operations, only after 18C; documentation prepared earlier
```

18B and 18C are **independent spend decisions**. Authorising one does not authorise the other.

---

## 3. Phase 18A — free pre-release validation

**Cost: £0.** This gate proves the product is complete enough to spend money on distribution.

### 3.1 iOS

- [ ] Xcode project opens and resolves packages from a clean checkout.
- [ ] Debug and Release configurations compile for the iOS simulator.
- [ ] Full simulator E2E: register → verify (Mailpit) → log in → profile → venue/map → event → message → post/media → check-in/Moment → trainer booking → fake payment → notification → moderation report → delete account.
- [ ] Unit and UI tests pass on the simulator.
- [ ] Physical-device pass where a Mac + iPhone are available: free Apple ID Personal Team, 7-day provisioning profile, camera/location/notification behaviour.
- [ ] The 7-day expiry is documented; re-install is expected.
- [ ] Capabilities requiring the paid programme (APNs, associated domains, TestFlight) are recorded as deferred, not worked around.
- [ ] Production signing/export configuration is prepared but not executed.
- [ ] No App Store submission, TestFlight upload or paid membership is attempted.

### 3.2 Android

- [ ] Debug and release APKs build from a clean checkout.
- [ ] Release APK is signed with a locally held keystore; the keystore and passwords are not committed.
- [ ] Direct install on a physical device; upgrade over the previous build preserves data.
- [ ] Permissions: camera, location, notifications; denial paths work.
- [ ] Notifications: in-app inbox and log/FCM adapter behave; no production push dependency.
- [ ] Core flows match the iOS scenario list.
- [ ] 16 KB page-size compatibility of native dependencies is checked.
- [ ] A production AAB can be generated, but Play Console upload is deferred.
- [ ] No Play Console account or full-distribution fee is required.

### 3.3 Backend and data

- [ ] Clean database install from empty migrations.
- [ ] Forward migration from the previous schema; rollback story documented.
- [ ] All 27 modules boot with local drivers.
- [ ] Adapter contract suites pass: storage, queue, email, payment fake, push log, places fixture, moderation local.
- [ ] Production configuration validation rejects every local/fake driver and seed/debug flag.
- [ ] Account export produces a complete archive; deletion completes after the grace period.
- [ ] Local backup and restore are exercised; the production DR plan is documented but not claimed as tested.
- [ ] Release build cannot accidentally use local services: no localhost defaults, no fake provider, no dev seed, no debug admin.
- [ ] Tunnel exposure proof: member API/realtime work; `GET <tunnel>/v1/admin/reports` returns 404/403; PostgreSQL, Redis, Mailpit, metrics and the admin port are unreachable.

### 3.4 Release documentation

- [ ] iOS release checklist.
- [ ] Android release checklist.
- [ ] Backend deployment checklist (future 18C).
- [ ] Outstanding provider credentials and accounts.
- [ ] Security review and open findings.
- [ ] Known limitations and final release blockers.
- [ ] A clear statement of what was tested locally, what needs a device, and what needs a paid service.

**18A exit**: the product is functionally complete and locally verified; the only remaining work is paid activation and production verification.

---

## 4. Phase 18B — paid distribution activation (deferred)

**Requires explicit owner authorisation and a funded legal entity.**

| Item | What it enables | Cost type | Verify current terms first |
|---|---|---|---|
| Apple Developer Program | App Store Connect, TestFlight, APNs, distribution signing | Annual membership | Yes |
| Google Play Console | Play distribution, testing tracks, Play Billing, Data safety | One-off registration | Yes |
| Domain registration | API/realtime/links hosts, universal links, App Links, deletion URL | Annual | Yes |
| Apple/Google store products | StoreKit/Play Billing product ids | Store commission on sales | Yes |
| Stripe account/Connect | Real-world payments, KYC, payouts | Per-transaction + payout fees | Yes |
| Legal review | Policies, terms, retention, payouts | Professional fee | Yes |

### 4.1 18B checklist

- [ ] Owner has authorised each line and recorded the decision.
- [ ] Legal entity and billing owner confirmed.
- [ ] Apple programme active; App Store Connect app record created with the final bundle id.
- [ ] Google Play account active; app record, signing and Data safety prepared.
- [ ] APNs key created and stored in the secret manager; push adapter switched and verified.
- [ ] StoreKit/Play Billing products created and mapped to `purchase_classification`.
- [ ] Stripe account and Connect platform configured in test mode; sandbox parity suite passes.
- [ ] Domains registered; DNS, TLS, universal links/App Links and deletion URL verified.
- [ ] Production email/places/moderation providers selected and contracted if required.
- [ ] Store metadata, screenshots, privacy manifest, Data safety and review account prepared.
- [ ] TestFlight/internal track distribution verified.
- [ ] No production AWS resources yet unless separately authorised under 18C.

**18B exit**: signed builds can be distributed to testers/reviewers and store billing/payment sandboxes are verified. This does **not** mean production infrastructure is live.

---

## 5. Phase 18C — production infrastructure activation (deferred)

**Requires a separate explicit owner authorisation.**

### 5.1 Activate

- AWS organization/account, budget alarms, Terraform bootstrap.
- VPC, subnets, NAT/endpoints, security groups, ALB/WAF, Route 53/ACM.
- ECS Fargate services `api`, `realtime`, `worker`; ECR; autoscaling.
- RDS PostgreSQL/PostGIS Multi-AZ; ElastiCache Redis; S3/CloudFront; SQS/SNS + DLQs; Secrets Manager; CloudWatch/OTel.
- Stripe live keys/Connect; production APNs/FCM; licensed places/tiles; production email/moderation/monitoring.
- Backups, PITR, cross-region copy, restore drill.
- Production secrets, OIDC CI role, no long-lived keys.

### 5.2 Parity and staged migration

- [ ] Run the adapter contract suites against production adapters in a sandbox/pre-production account.
- [ ] Deploy the same image built from the local-verified commit; no feature code changes.
- [ ] Run migrations from empty and from a production-shaped snapshot.
- [ ] Import/seed only approved production data; no test accounts or fake content.
- [ ] Smoke suite: auth, profile, venue/map, event capacity race, messaging, media, payment sandbox, notifications, moderation, deletion.
- [ ] Verify production rejects fake payments, local storage, log push, Mailpit, seed users and debug admin.
- [ ] Restore drill records RPO/RTO against the stated targets.
- [ ] Load test at the approved scale; publish results and limits.
- [ ] Security review/pen test with no open critical/high findings.
- [ ] Store review builds point at production and pass policy checks.
- [ ] Rollback plan and incident runbook verified.

**18C exit**: production is deployed and verified, not merely provisioned. Public launch still requires store approval and operational readiness.

---

## 6. Phase 19 — operations (deferred)

Phase 19 remains deferred until 18C. Documentation is prepared earlier:

- Monitoring, logging and alert specifications.
- Backup and disaster-recovery procedures.
- Deployment rollback and incident response.
- Scaling and migration procedures.
- Production configuration and secret rotation.
- On-call and moderation coverage.

No uptime, global availability or launch-readiness claim may be made before production has actually been deployed and tested.

---

## 7. Claim matrix

| Claim | Minimum evidence |
|---|---|
| "Works locally" | A recorded command/test against local PostgreSQL/PostGIS/Redis/filesystem, with output |
| "Works on a device" | Device model, OS version, date, observation, and the build identifier |
| "Payment works" | Named provider and mode (fake, Stripe test, live); fake alone never justifies "payment works" |
| "Push works" | Named provider (log/FCM/APNs), token type, delivery record |
| "Production-ready" | 18C complete, restore drill, load results, security review, store approval |
| "Published" | Store listing live and verified; not merely uploaded |
| "Secure" | Threat model, controls and tests; not a claim from a scanner alone |

---

## 8. External activation register

The detailed register is [`EXTERNAL_SERVICES.md`](EXTERNAL_SERVICES.md). Summary:

| Activation | Gate | Blocks local development? |
|---|---|---|
| AWS account/resources | 18C | No |
| Domain | 18B | No |
| Apple Developer Program / APNs / TestFlight | 18B | No; free Personal Team covers personal-device testing, not remote/TestFlight distribution |
| Google Play Console | 18B | No; APK/direct install works without it |
| Stripe/Connect | 18B (test), 18C (live) | No; fake provider covers domain testing |
| Production email/places/moderation/monitoring | 18C | No; local adapters cover development |
| Legal review / pen test | 18B | No; Phase 17 self-assessment and draft policy text are free |

**Never** ask the owner for billing details to unblock ordinary development.
