# SWOLO — Zero-Upfront-Cost Development Plan

| | |
|---|---|
| Status | Phase 1.5 amendment — accepted 2026-12-06; Phase 2 implements the local environment |
| Last reviewed | 2026-12-06 |
| Authority | The zero-cost development strategy, environment classes, spend rules and what is deferred |
| Companions | [`LOCAL_DEV_INFRASTRUCTURE.md`](LOCAL_DEV_INFRASTRUCTURE.md), [`PROVIDER_ADAPTERS.md`](PROVIDER_ADAPTERS.md), [`RELEASE_GATES.md`](RELEASE_GATES.md), [`PHASE_01_5_COST_AMENDMENT.md`](phases/PHASE_01_5_COST_AMENDMENT.md) |
| Amends | Phase 0/1 infrastructure timing only. Product scope, module boundaries, schema, contracts and production architecture are unchanged |

---

## 1. Objective

Build the complete, real SWOLO product — both native applications, the shared backend, the full database, realtime messaging, media, communities, events, matching, maps, the trainer marketplace, payments logic, moderation and operations tooling — **without spending money before public release**.

This is a change of **development and deployment timing**, not a change of product scope or engineering standard:

- No feature is removed, mocked in a production path, or replaced with a web app.
- The production architecture remains the documented AWS + managed-service target.
- Paid providers are activated through configuration and adapters only when the product is complete, verified locally, and the owner has explicitly authorised spending.

The finished local system includes the actual iOS app, Android app, backend, permanent PostgreSQL/PostGIS database, realtime server, media pipeline, social platform, communities, events, matching, native maps, marketplace, payment domain and moderation. Only external service *activation* is deferred.

---

## 2. Environment classes

There are **three** environment classes. CI is a disposable execution mode of Environment A, not a fourth deployed environment.

| Class | Name | Runs where | Cost | Purpose |
|---|---|---|---|---|
| **A** | `local` | The developer's own computer; optional LAN access | £0 | Full product development, automated tests, manual verification |
| **B** | `closed-test` | The same local stack, exposed to authorised testers through a temporary Cloudflare Quick Tunnel | £0 | Remote closed testing before paid distribution exists |
| **C** | `production` | AWS and live providers, only after explicit spend approval | Metered | Public release and operations |

### 2.1 Environment A — local development

Everything runs on the developer's machine:

- Native iOS app in Xcode (simulator; personal device with a free Personal Team where available).
- Native Android app in Android Studio (emulator or USB device; debug-signed APK).
- NestJS `api`, `realtime` and `worker` processes.
- PostgreSQL with PostGIS, Redis, Mailpit, local filesystem media storage and BullMQ queues, all via Docker Compose or a compatible free container runtime.
- Self-hosted identity from ADR-007: Argon2id credentials, sessions, email verification and password recovery through Mailpit.
- Fake development payment provider, log/test push adapter, local MapLibre style and tile fixtures.
- Real database persistence. No mock arrays, no fake authentication, no placeholder API responses.

### 2.2 Environment B — free closed testing

Environment B is **not a deployment**. It is Environment A with two narrowly exposed ports:

- Testers on the same LAN connect directly to the development computer.
- Remote testers connect through a temporary Cloudflare Quick Tunnel.
- Only the API and realtime gateway are exposed. PostgreSQL, Redis, Mailpit, the admin console, metrics and the filesystem are never exposed.
- Application authentication, test-only accounts, rate limits and tunnel scoping apply.
- The development computer must remain running and connected for testers to use it.
- The tunnel is temporary development infrastructure; it is never production hosting and has no availability guarantee.

### 2.3 Environment C — future production

The existing AWS topology remains the production target: ECS Fargate, RDS PostgreSQL/PostGIS, ElastiCache Redis, S3/CloudFront, SQS/SNS, Secrets Manager, CloudWatch, Route 53, ACM and WAF, with Terraform.

It is **not provisioned** before Phase 18C and only after the owner authorises spend. No local code path may depend on AWS-specific APIs; the provider ports in [`PROVIDER_ADAPTERS.md`](PROVIDER_ADAPTERS.md) isolate them.

### 2.4 CI

CI is a disposable run of Environment A on free capacity:

- Linux runners for backend, contract, database, Android and documentation checks.
- iOS builds on a local Mac or an optional self-hosted Mac runner.
- No paid macOS runner is a dependency of development. If no Mac is available, iOS verification is recorded as not run, never claimed.

---

## 3. Zero-cost rules

These rules apply to every phase, every commit and every agent session.

1. Do not create or provision AWS resources.
2. Do not enable AWS billing.
3. Do not subscribe to paid hosting.
4. Do not purchase domains.
5. Do not subscribe to paid database, cache, storage, queue or observability services.
6. Do not activate Stripe or initiate real payments.
7. Do not create a paid Apple Developer Program membership.
8. Do not create a paid Google Play full-distribution account.
9. Do not introduce a dependency that requires a paid API key for ordinary local development.
10. Do not treat a free trial as a permanent free service.
11. Do not enable a service that can incur charges without explicit owner approval.
12. Do not assume a provider's free tier will remain free indefinitely.
13. Do not make the application depend on a temporary third-party service.
14. Do not sacrifice production-grade security to avoid cost.
15. Do not ask the owner for billing details merely to continue development.

If a step genuinely needs a paid service, stop that **external activation**, implement the adapter and local alternative, and record the requirement in [`EXTERNAL_SERVICES.md`](EXTERNAL_SERVICES.md) and [`RELEASE_GATES.md`](RELEASE_GATES.md).

---

## 4. What is free

| Capability | Free implementation | Limit |
|---|---|---|
| iOS IDE and simulator | Xcode, free Apple ID | App Store/TestFlight and APNs need the paid programme |
| iOS personal device | Free Personal Team provisioning | 7-day profile; limited capabilities; re-install weekly; no remote Ad Hoc/TestFlight distribution |
| Android IDE and builds | Android Studio, Gradle, debug/release APK signed with a local keystore | Play distribution needs the full developer account |
| Backend runtime | Node.js 24, NestJS, pnpm | — |
| Database | PostgreSQL + PostGIS container | Local disk and RAM |
| Cache/queues | Redis + BullMQ container | Local disk and RAM |
| Email capture | Mailpit SMTP + web UI | Local only; no real delivery |
| Media storage | Local filesystem through the storage port | Local disk; size caps apply |
| Payments | Fake provider with success/failure/cancel/refund/dispute scenarios | No real money; never accepted in production |
| Push | In-app notification records + log/test adapter; FCM on Android where a free Firebase project is available | APNs requires the paid Apple programme |
| Maps | MapLibre Native + local style/tile fixtures | Fixture coverage, not a worldwide production basemap |
| Places/geocoding | Local seeded places adapter + manual coordinate entry | No global address coverage until a licensed provider is activated |
| CI | GitHub Actions free minutes; local scripts | No paid macOS runner; quotas can queue jobs |
| Tunnel | Cloudflare Quick Tunnel | Random hostname, no SLA, Cloudflare sees traffic |
| Container runtime | Docker Engine / Colima / Podman / Rancher Desktop | Docker Desktop's licence may require payment in some organisations; use a free-compatible runtime |

---

## 5. What is deferred, and when it activates

| Deferred item | Gate | Why |
|---|---|---|
| Apple Developer Program, App Store Connect, TestFlight, APNs | 18B | Paid membership; required for distribution and production push |
| Google Play full-distribution account, Play signing/tracks | 18B | One-off registration fee; required for Play distribution |
| Stripe account, Connect onboarding, live keys | 18B/18C | Business verification, KYC, payouts, real money |
| AWS account and all billable resources | 18C | Metered infrastructure |
| Domain names | 18B | Store links, universal links/App Links, deletion URL |
| Production email, places, moderation, monitoring providers | 18C | Paid or contract-bound services |
| Penetration test and legal review | 18B | Professional services; 17 is a local self-assessment, not a paid pen test |

No item in this table is needed to start Phase 2, build any feature, or run the full local test suite.

---

## 6. Spend activation

Spending is a separate, explicit owner decision. It is not implied by approving a phase, merging code, or reaching a phase number.

Before any paid activation the owner must:

1. Authorise the specific service and the recurring/one-off cost.
2. Confirm the legal entity and billing owner.
3. Confirm the launch market and data region if the service processes personal data.
4. Record the decision in [`DECISIONS.md`](DECISIONS.md) (new ADR) and [`PHASE_PROGRESS.md`](PHASE_PROGRESS.md).

The activation sequence is defined in [`RELEASE_GATES.md`](RELEASE_GATES.md): **18A free validation → 18B paid distribution → 18C production infrastructure → 19 operations**. 18B and 18C are independently authorised; neither is automatic.

---

## 7. Definition of done under this plan

A feature is complete when:

- It runs against real local PostgreSQL/PostGIS, Redis and filesystem storage.
- It uses the real backend, real authorisation and real persistence.
- Its provider dependencies are behind ports, with a local adapter and an adapter contract test.
- It works on both native clients, or the missing platform is explicitly recorded.
- It is tested at the layers required by [`TESTING.md`](TESTING.md).
- It contains no development-only shortcut reachable in a production configuration.
- Its external activation requirements, if any, are recorded with what remains and what it will cost.

"The fake provider passed" is not "payments work in production". "It builds for the simulator" is not "it works on a device". "The tunnel is up" is not "the service is hosted". These distinctions are mandatory in every phase report.

---

## 8. Risks accepted by this strategy

| Risk | Mitigation |
|---|---|
| The development computer is a single point of failure for closed testing | Documented; local data is backed up; testers are told the window |
| Tunnel hostname changes and has no SLA | Re-issue per session; clients use a configurable base URL; no production dependency |
| Free CI minutes or runner images change | Local scripts are authoritative; paid runners are never required |
| A provider's free tier disappears | No production path depends on a free tier; adapters and activation gates isolate it |
| Local adapters diverge from production | Adapter contract tests and a production-parity gate in 18C |
| Fake payments hide a real integration defect | Stripe test mode is exercised only when activated in 18B; live verification is a 18C gate |
| No physical iOS device / Mac | Recorded as not verified; simulator and Android device coverage continue; 18A/18B gate requires the gap to be closed or accepted |

See [`RISK_REGISTER.md`](RISK_REGISTER.md) for the scored register.
