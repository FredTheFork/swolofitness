# SWOLO — Release Readiness

| | |
|---|---|
| Status | Pre-submission audit. **Release is blocked externally.** Nothing here is a claim of store approval, production deployment or live operations |
| Last reviewed | 2026-12-08 |
| Authority | What is ready, unverified, or required before either store submission |
| Companions | [`RELEASE_GATES.md`](RELEASE_GATES.md), [`STORE_COMPLIANCE.md`](STORE_COMPLIANCE.md), [`DATA_SAFETY.md`](DATA_SAFETY.md), [`DEPLOYMENT.md`](DEPLOYMENT.md), [`TESTING.md`](TESTING.md), [`KNOWN_ISSUES.md`](KNOWN_ISSUES.md) |

## 1. Release decision

**Not releasable today.** The codebase is substantially implemented and locally verified, but there is no production environment, published support/privacy URL, Apple or Google developer account, signing material, APNs/FCM credential, Stripe credential or S3/CDN adapter. There is no compiled iOS build and no physical iOS/Android device run.

No reviewer credentials are created or implied here. No store submission has occurred. Approval remains entirely with Apple and Google. The current state is **18A local validation**, then **18B paid distribution activation** only after owner authorisation ([`RELEASE_GATES.md`](RELEASE_GATES.md) §3–§4).

## 2. Status legend

| Label | Meaning |
|---|---|
| **Verified locally** | Exercised against local PostgreSQL/PostGIS/Redis and local adapters, with named evidence |
| **Code complete — unverified** | Code exists; a compile, device, provider or end-to-end check has not run |
| **Requires device** | Needs simulator/emulator or physical-device observation |
| **Requires external credentials** | Blocked on Apple, Google, Firebase, Stripe, domain or similar account/key |
| **Requires paid infrastructure** | Blocked on metered hosting, storage, CDN, monitoring or database services |
| **Deferred** | Intentionally not activated; not a pass |
| **Blocked** | A concrete defect or missing control prevents sign-off |

Owners are roles: **Owner**, **Backend**, **iOS**, **Android**, **Operations**.

## 3. Verified local baseline

| Check | Result | Scope |
|---|---|---|
| Backend integration | **68/68 pass**, 8 suites | Real local PostgreSQL/PostGIS and Redis |
| Backend unit/process | **29/29 pass** | 96 API tests; 68 integration skipped without `RUN_INTEGRATION=1` |
| Lint, API typecheck, builds | **Pass** | ESLint, TypeScript, platform/API/realtime/worker builds |
| Contracts | **Pass** — 163 paths, 207 operations, 103 schemas | OpenAPI plus WebSocket protocol v1 |
| Architecture/docs checks | **Pass** — 184 backend, 135 Swift, 122 Kotlin; 597 links | Structural checks only |
| Android debug APK | **Pass** in this workspace | Not release-signed, not device-run |
| Android release AAB | **Built — unsigned, not a submission artifact** | `:app:bundleRelease` passed; `jarsigner` reports the 21 MB AAB is unsigned, and it was compiled with placeholder `api.invalid` hosts until the owner supplies production URLs |
| iOS compile/package/launch | **Pass in hosted CI** (run 48305517948) | Simulator `.app` artifact; XCTest, archive, signing and TestFlight not run |
| Local load | **Zero errors at 10/50/100 clients** | Rate limits disabled; one local API and synthetic account. See [`OPERATIONS.md`](OPERATIONS.md) §10 |
| Push, live payments, physical QA | **Not verified** | No credentials/devices |

This does not close any Phase 18 criterion requiring an external account, signed release, store upload or production environment.

## 4. External blockers and owner actions

| ID | Blocker | Blocks | Owner action | Status |
|---|---|---|---|---|
| RR-01 | No Apple Developer Program/App Store Connect record | iOS signing, APNs, TestFlight, submission | Enrol, accept agreements, create app record | Requires external credentials |
| RR-02 | No distribution certificate/profile | Archive, TestFlight | Create and store in approved secret manager | Requires external credentials |
| RR-03 | APNs key missing; entitlement only uses `$(APS_ENVIRONMENT)` | iOS push | Enable capability, create key, configure provider, test device | Requires external credentials |
| RR-04 | No Play Console/upload key | AAB upload, tracks | Enrol, register app, create upload key, enable Play App Signing | Requires external credentials |
| RR-05 | No Firebase values | Android FCM | Create Firebase app for `com.swolo.app`, supply non-secret config/server credentials | Requires external credentials |
| RR-06 | No production domain/TLS/API hosts | Release URLs, support/privacy, deletion, links | Register domains/DNS/TLS; replace every `.invalid` host | Requires external credentials + Owner |
| RR-07 | No production infrastructure | API, DB, Redis, storage, CDN, queues, monitoring, backups | Authorise 18C, provision, verify parity | Requires paid infrastructure |
| RR-08 | No S3/CloudFront storage adapter | Production media/avatars | Implement and test storage port | Backend + Operations |
| RR-09 | No Stripe/store products/live billing | Paid trainer services/classes/subscriptions | Legal/payout decision, sandbox products, webhook/receipt verification | Requires external credentials + Owner |
| RR-10 | No legal review/operator identity/final policies | Privacy, terms, guidelines, Data Safety/labels | Supply entity, address, jurisdiction, contacts, counsel review | Owner |
| RR-11 | Support site unpublished; placeholders remain | Support/privacy/deletion URLs | Complete config, publish HTTPS, verify forms/links | Owner + Operations |
| RR-12 | Support deletion form/API config | Google external deletion requirement | `config.js` now defines `apiBaseUrl`; `support.js` trims it, guards status elements and sets emails/operator placeholders. Still undeployed and untested against a live API | Code fixed; deployment pending |
| RR-13 | iOS privacy manifest | Apple privacy declaration | `PrivacyInfo.xcprivacy` now declares 15 collected-data categories and UserDefaults `CA92.1`. Parsed as a plist here, but not validated by Xcode/App Store Connect | Code fixed; Xcode validation pending |
| RR-14 | No Xcode/simulator/physical iOS pass | iOS archive | Build on macOS Xcode 26+, fix tests, run 18A, archive | **Blocked — environment** |
| RR-15 | No Android device/emulator pass | Runtime/camera/permissions/push | Run device matrix including non-concurrent-camera device | Requires device |
| RR-16 | Play Integrity not activated | Abuse-sensitive Android actions | Create Google Cloud/Play integration and server check | Requires external credentials |
| RR-17 | No reviewer account/review data | App review | Create after production-shaped environment; seed consented demo data | Requires external credentials + Owner |
| RR-18 | No production monitoring/alerts/restore drill | Release monitoring/DR | Complete 18C and verify before rollout | Requires paid infrastructure + Operations |

## 5. iOS release checklist

`Config/Release.xcconfig` sets `com.swolo.app`, `APS_ENVIRONMENT = production`, and placeholder `API_BASE_URL = https://api.swolo.invalid`. Debug and ClosedTest configs are not production builds.

| Item | Required | Current | Owner | Status |
|---|---|---|---|---|
| Xcode/SDK | Current supported Xcode/iOS SDK | Not installed here; re-check store requirement at submission | iOS | Blocked |
| Production config | Release uses production API/realtime/map hosts | Still `.invalid` | iOS + Owner | Blocked |
| Bundle id | Final `com.swolo.app` matching App Store Connect | Present in Release config | iOS | Code complete — unverified |
| Certificate/profile | Distribution certificate and App Store profile | Not created | Owner + iOS | Requires external credentials |
| Push entitlement | `aps-environment` production plus enabled capability/key | Entitlement exists; key/capability absent | iOS + Owner | Requires external credentials |
| Associated domains | Only if universal links enabled | Current notifications use `swolo://`; no proven requirement | iOS | Not required today |
| Privacy manifest | Collected-data and required-reason arrays complete; tracking false | Both arrays empty | iOS | **Blocked** |
| Permission strings | Camera/mic/photos/location/local network truthful and specific | Present in `Info.plist`; review against shipped build | iOS | Code complete — unverified |
| ATS | No development exception widening production policy | `NSAllowsLocalNetworking` present; review | iOS | Needs review |
| Release smoke | Auth/search/events/messaging/media on production hosts | Not run | iOS | Blocked |
| Simulator build | Clean resolve and build | **Pass in hosted CI** | iOS | Verified |
| Simulator launch | Install and launch the packaged app | **Pass in hosted CI** | iOS | Verified |
| iOS tests | XCTest targets pass | Not run | iOS | Blocked |
| Physical device | Permissions, camera, dual-camera fallback, push, lifecycle | Not run | iOS + Owner | Requires device |
| Archive/TestFlight | Signed archive validates, uploads, installs, passes review script | Not created | iOS + Owner | Requires external credentials |
| Privacy answers | Nutrition label matches manifest/SDKs/actual collection | Draft only | Owner + iOS | Requires legal review |

Run on macOS and record verbatim:

```bash
xcodebuild -resolvePackageDependencies -project apps/ios/SwoloApp/SwoloApp.xcodeproj
xcodebuild build -project apps/ios/SwoloApp/SwoloApp.xcodeproj -scheme SwoloApp -configuration Debug -destination 'generic/platform=iOS Simulator'
xcodebuild test -project apps/ios/SwoloApp/SwoloApp.xcodeproj -scheme SwoloApp -destination 'platform=iOS Simulator,name=<available simulator>'
xcodebuild archive -project apps/ios/SwoloApp/SwoloApp.xcodeproj -scheme SwoloApp -configuration Release -archivePath build/SWOLO.xcarchive
```

A compile is not readiness. The archive must be validated, uploaded, installed and exercised.

## 6. Android release checklist

Application id `com.swolo.app`; `versionCode = 1`; `versionName = "0.1.0"`. Release signing reads `swolo.releaseStoreFile`, `swolo.releaseStorePassword`, `swolo.releaseKeyAlias`, `swolo.releaseKeyPassword`; absent values leave the release unsigned. No key is committed.

| Item | Required | Current | Owner | Status |
|---|---|---|---|---|
| Application id | Final `com.swolo.app` | Present | Android | Code complete — unverified |
| Version | Deliberate version name, incremented code | `0.1.0` / `1`; change consistently if needed | Owner + Android | Needs decision |
| Upload key | Keystore outside VCS, backed up | Absent | Owner + Android | Requires external credentials |
| Play App Signing | Enrolled, upload certificate registered | Not configured | Owner + Android | Requires external credentials |
| Release AAB | `:app:bundleRelease` completes and is signed | Confirm from latest build; never upload unsigned | Android | Needs verification |
| Mapping file | R8 mapping retained for deobfuscation | Generated per build; archive with release | Android + Operations | Needs process |
| Hosts | Production API/realtime properties supplied | Defaults `api.invalid`/`wss://api.invalid` | Android + Owner | Blocked |
| FCM | Firebase app configured; token/delivery verified | Code path exists; no values | Android + Owner | Requires external credentials |
| Play Integrity | Server-verified for abuse-sensitive actions | Not integrated | Android + Backend | Requires external credentials |
| Permissions | Camera, foreground location, notifications accurate | Declared; disclosure copy to finalise | Android + Owner | Needs review |
| Data Safety | Matches inventory/encryption/deletion/sharing | Draft only | Owner + Android | Requires legal review |
| Internal/closed testing | Signed AAB uploaded, installed, testers/feedback live | Not uploaded | Android + Owner | Requires external credentials |
| Device matrix | API levels, low RAM, camera concurrency, denial paths | Not run | Android | Requires device |
| 16 KB pages | All native dependencies compatible | Re-check final dependency set | Android | Needs verification |
| Deletion URL | Play Console points to published page | Locally exists, unpublished | Owner + Android | Blocked |

```bash
cd apps/android
./gradlew :app:bundleRelease --console=plain
# Inspect app/build/outputs/bundle/release/app-release.aab; verify signing before upload.
```

The closed-test variant uses debug signing for local testing only; it is not a production artifact.

## 7. Store policy matrix

Re-verify every row against current policy immediately before submission.

| Area | Apple / Google expectation | SWOLO implementation | Status |
|---|---|---|---|
| UGC moderation | Pre-posting filtering, report, block, contact; 18+ safeguards | Screening, reports, bidirectional blocks, moderation queue, 18+ gate | Backend local pass; staffing unresolved (`KI-10`); UI unrun |
| Reporting | In-app report and timely response | `/v1/reports`, safety UI, staff triage | Integration-tested; SLA staffing unresolved |
| Blocking | Consistent block controls | Applied to discovery/search/matching/messaging/communities/events | Integration-tested; device pass outstanding |
| Support contact | Published monitored route | Placeholder site, unpublished | **Blocked — RR-11** |
| Privacy policy | Accessible policy, accurate disclosures | Page exists; entity/contact placeholders | **Blocked — RR-10/11** |
| In-app deletion | Deletion initiated in app; not deactivation-only | Settings → Account → Delete; immediate or 30-day | Code present; not device-run |
| External deletion | Public web resource, Play Console field | Page posts public erasure request; config broken, unpublished | **Blocked — RR-12** |
| Retention | Disclose retained categories/period | 30-day grace; financial/moderation/audit/pseudonymous blocks retained per [`PRIVACY.md`](PRIVACY.md) §7 | Legal review needed |
| Location | Purpose string, foreground, relevant use | Foreground only; manual search fallback; no live precise location | String/implementation present; device pass outstanding |
| Camera | Purpose string, explicit capture | Camera/mic strings; capture only on action | Present; camera matrix outstanding |
| Age rating | Truthful questionnaire, 18+ safeguards | DOB gate; no child-directed features | Self-declared only; legal review pending (`KI-25`) |
| Payments | IAP/Play Billing for digital; real-world exceptions | Server classification matrix; store verification paths unconfigured | Fake-only evidence; sandbox unrun (`KI-40`) |
| Subscriptions | Price/period/renewal/cancel/restore disclosed | Domain exists; purchases disabled without products | Requires external credentials |
| Third-party SDKs | Privacy manifest/Data Safety disclosure | No ad SDK; Firebase messaging; final inventory needed | Needs review |
| Login services | Equivalent privacy-preserving option | Sign in with Apple/Google planned; unconfigured | Requires external credentials (`KI-24`) |
| Reviewer access | No private invitation/geography needed | Plan in §9; no account exists | Requires environment |
| Metadata | Screenshots/copy match shipped build | Visual production deferred | Blocked until screenshots exist |

## 8. Account deletion verification

| Check | Expected | Status |
|---|---|---|
| In-app entry | Settings → Account → Delete | Implemented; runtime unobserved |
| Re-auth | Password or verified provider token | Backend integration-tested |
| Immediate deletion | Access ends; irreversible deletion scheduled | Backend integration-tested |
| Grace | 30 days; sign-in cancels; access revoked now | Backend integration-tested; due-request worker run needed |
| Data coverage | Profile/content/media/messages per matrix; lawful retention | [`PRIVACY.md`](PRIVACY.md) §7; re-exercise worker |
| External request | Public form submits without sign-in | Form code fixed; **unpublished and never submitted against a live API** |
| Play Console field | Reachable, no sign-in | Not configured |
| Apple review | Deletion findable in app | Not device-tested |
| Completion evidence | Completion record and `user.deleted` event | Integration coverage; production monitoring absent |

**Retention caveat:** deletion does not remove every byte immediately. Financial/tax records, moderation and audit evidence, consent evidence and pseudonymised block rows may be retained for documented lawful periods. The policy must state this plainly and be reviewed by counsel. Do not call deletion "instant and total" in store copy.

The support site cannot satisfy Google's external-resource requirement while it remains unpublished. Its JavaScript/config mismatch is fixed, but the API URL, legal entity, jurisdiction and monitored mailboxes are still placeholders, and no live deletion request has been submitted.

## 9. Reviewer access plan

No reviewer credentials exist and none are invented here. Execute only after a production-shaped environment and clean review data exist.

1. Create a dedicated review account via real registration; verify email through the approved review mailbox/provider.
2. Seed consenting synthetic data only: completed profile, public club, upcoming public event, conversation with a second synthetic account, clean post/Moment.
3. Ensure no private invitation, unavailable city or paid dependency blocks core flows. Provide a discoverable public event and requestable club.
4. For two-person flows (message request, connection, matching), supply a second synthetic account in store review notes only — never in the repository or a public page.
5. For payments, enable sandbox products with test instructions or document disabled paid surfaces. Never require a live charge to review.
6. Provide a safe reportable item so moderation can be evaluated without real abuse.
7. Verify privacy, support, guidelines and deletion links open in-app and from store metadata.
8. Re-run the script on the exact uploaded build from a clean install, with notifications/location denied then granted.

| Surface | Evaluable without external services? | Note |
|---|---|---|
| Registration/login/recovery | Yes | Email needs provider or review mailbox |
| Profiles/privacy/discovery | Yes | Needs seeded data |
| Venues/map | Partly | Map provider/location config; manual search must work |
| Matching/connections | Yes with second account | Explainability/privacy reviewable |
| Clubs/crews/events/RSVP | Yes | Seed public examples |
| Messaging/realtime | Yes with second account | Production WebSocket host required |
| Feed/media/Moments | Partly | Storage configured; camera needs device |
| Check-ins | Partly | Location/device/real venue data |
| Trainer booking | Partly | Payment sandbox or clear disabled state |
| Push | No | APNs/FCM + device |
| Payments/subscriptions | No live evaluation | Sandbox only |
| Moderation/admin | No consumer UI | API-only staff tooling |

## 10. Metadata, versioning and release notes

| Item | Guidance | Status |
|---|---|---|
| Marketing version | Current source is `0.1.0` both platforms; if shipping as 1.0, update consistently | Not decided |
| Build/version code | Increment every uploaded build; never reuse | Process required |
| Name/subtitle | Describe actual activity/community product; no unverified superlatives | Not written |
| Description | Only implemented features: discovery, communities, events, messaging, media, safety, trainers, bookings | Draft required |
| Keywords | Activity/community terms; no dating/medical claims | Not written |
| Screenshots | Only after visual work; shipped UI with synthetic data | Blocked — visual deferred |
| Privacy/support/deletion URLs | Stable HTTPS; deletion submits a real request | Blocked — RR-10/11/12 |
| Review notes | Purpose, second-account flows, moderation, disabled paid surfaces, dependencies | Not written |
| Release notes | From actual diff; user-visible changes, limits, disabled features | Not written |
| Age rating | Truthful 18+ questionnaire | Not submitted |
| Export compliance | Accurate encryption answers for HTTPS/platform crypto | Not prepared |
| Content rights | Own/licence screenshots, fonts, map data, demo media | Not confirmed |

Do not upload a build merely because it compiles. Metadata/screenshots must match the exact binary.

## 11. Staged rollout and monitoring gates

| Stage | Audience | Entry gate | Exit/rollback gate |
|---|---|---|---|
| Internal | Team/internal tracks | Signed builds, production smoke, reviewer script | No SEV1/2 for 24 h; crash target met |
| Closed beta | Invited testers | Internal passed; support monitored; feedback live | Crash target 72 h; no high safety issue |
| TestFlight/open testing | Wider invited group | Beta stable; metadata ready; deletion/push verified | No release-blocking crash/auth/payment/deletion defect |
| Limited production | 5% Android staged; iOS phased | Monitoring, backups/restore drill, alert routing active | 5xx/crash/auth/payment gates hold 24–48 h |
| Broader regional | 25% then 50% launch region | Limited stable; headroom measured | No latency/crash/support regression |
| International | Additional markets/locales | Legal, rail, language, latency review per market | Market rollback/support ready |

Suggested gates, owner-confirmed before use: crash-free sessions ≥99.5% (consider rollback below 99.0%); startup failure <1%; API 5xx <1% over 5 min; p95 read <300 ms/write <500 ms; auth failures ≤3× baseline; payment/webhook failures <2% with zero unacknowledged signature failures; push failures <5%; upload failures <2%; no overdue deletion backlog; no critical/high security or store-policy blocker.

Monitoring detail is in [`OPERATIONS.md`](OPERATIONS.md) §4. Monitoring/alerting/backups are **not active** because production does not exist.

**Rollback triggers:** data loss/corruption, auth bypass, double charge, widespread crash/startup failure, messaging/push instability, or blocked-user interaction. Roll back the image or halt staged rollout first; do not wait for root cause.

## 12. Release sign-off

Release may be marked ready for store submission only when all are true and evidenced:

- [ ] Owner authorised 18B and supplied legal/operator details.
- [ ] 18A complete with iOS build and device passes.
- [ ] Both artifacts signed, versioned and installed from their store track.
- [ ] Production API/realtime/storage/CDN/email/push/payments configured and smoke-tested on release builds.
- [ ] Privacy, terms, guidelines, support and deletion URLs published and reachable without sign-in.
- [ ] Support deletion form fixed, submits successfully, produces a tracked request, and Play Console field populated.
- [ ] iOS privacy manifest and Android Data Safety complete and accurate.
- [ ] Reviewer account/script exercised on uploaded build.
- [ ] Metadata and screenshots match shipped build.
- [ ] Monitoring, alert routing, backups/restore and rollback active and tested.
- [ ] No critical/high security issue or unresolved release blocker.
- [ ] Actual Apple/Google approval received. Until then status is **submitted for review**, not released.

**Current sign-off: blocked.** Local engineering evidence is strong; external, device, legal and production evidence does not yet exist.
