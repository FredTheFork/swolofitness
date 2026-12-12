# SWOLO — Pre-Publish Audit

| | |
|---|---|
| Status | **Audit closed with a fix log in §17.** Much of the code is implemented; the app is still not publishable because the verification and owner inputs in §17.2 are missing |
| Date | 2026-12-10 |
| Scope | Backend, database, contracts, iOS, Android, infrastructure, store compliance and design, measured against the owner's 19-phase master plan |
| Method | Read the code, then run every check that works here. Claims and evidence are separated from things not proven |
| Companions | [`KNOWN_ISSUES.md`](KNOWN_ISSUES.md), [`RELEASE_READINESS.md`](RELEASE_READINESS.md), [`RELEASE_GATES.md`](RELEASE_GATES.md), [`STORE_COMPLIANCE.md`](STORE_COMPLIANCE.md) |

This is a register of what is broken or missing. It does not repeat every open `KI-`; it records what stops publication, what the plan requires but the product does not have, and what has never been proven. Fix order is in §14.

---

## 1. Verdict

The codebase is real and large. It is **not one configuration step away from publishing**. A 2026-12-10 implementation pass closed most of the code-shaped blockers; §17 records exactly what changed and what remains unproven. The original findings below are kept as the baseline for that comparison.

"Connect Stripe and ship" fails on four hard gates:

1. **Money cannot move.** Neither app has a purchase screen, StoreKit or Play Billing. Store receipts always fail verification. A priced trainer booking can never be paid.
2. **Production cannot run.** `STORAGE_DRIVER=s3` throws at boot. SQS, SES, secret loading, crash reporting, attestation and licensed moderation are settings with no implementation. There is no container image, no infrastructure code and no deploy pipeline.
3. **Humans cannot moderate.** Staff MFA returns 503 in production, and there is no moderation console. Apple and Google require timely handling of reports for user content.
4. **Nothing has been seen running.** No iOS build or test ran here. Neither app has a device or emulator pass. The integration suite did not run here.

The honest summary: **feature-rich, locally sound, not operable and not sellable.** The work to close this is in §14. It is weeks of engineering, not an afternoon of keys.

---

## 2. What this audit ran

| Check | Result | What it proves |
|---|---|---|
| `pnpm typecheck` | **Pass** | All TypeScript packages type-check |
| `pnpm test` | **Pass** — 29 API unit tests pass, 68 integration tests skipped | Unit logic only; no database |
| `pnpm lint` | **Pass** | ESLint clean |
| `node scripts/check-contracts.mjs` | **Pass** — 163 paths, 207 operations, 103 schemas | The contract file is well formed, not that it is complete |
| `node scripts/check-architecture.mjs` | **Pass** | Module boundaries hold |
| `node scripts/check-docs.mjs` | **Pass** — 628 links across 62 files | Documentation links resolve |
| Android `:app:assembleDebug :app:testDebugUnitTest` | **Pass** — BUILD SUCCESSFUL | Debug APK and JVM tests build |
| Route-to-contract comparison | **119 of 271 controller routes are absent from OpenAPI** | The contract is not the API (§6) |
| Integration suite (PostgreSQL/PostGIS + Redis) | **Not run** | No database or Redis here |
| iOS compile, XCTest, archive | **Not run** | No macOS or Xcode here |
| Emulator, simulator, physical device | **Not run** | No runtime observation of either app |
| Push, live payments, load at scale | **Not run** | No credentials, no devices |

`pnpm test` also prints *"Jest did not exit one second after the test run"*. A handle stays open after the API suite. Minor, but CI cannot fail fast on a hang until it is fixed.

---

## 3. Publish blockers (P0)

These stop a store submission. Each one is a build task, not a key.

| ID | Blocker | Evidence | Done when |
|---|---|---|---|
| **B-01** | **Production cannot boot.** `APP_ENV=production` forbids local storage, and the S3 adapter does not exist, so the API throws at startup | `backend/api/src/core/core.module.ts:52-62`; `backend/libs/platform/src/config/env.ts:300-322` | An object-storage adapter (signed PUT/GET, lifecycle, delete, CDN URLs) is selected by `STORAGE_DRIVER=s3` and tested |
| **B-02** | **The queue driver is a label.** `QUEUE_DRIVER=sqs` is accepted, then ignored; the API always uses BullMQ over Redis, which production config forbids | `backend/api/src/common/jobs/job-queue.ts`; `env.ts:151` | An SQS `JobQueue` adapter exists and passes the adapter contract suite, or an ADR approves BullMQ in production |
| **B-03** | **Store purchases can never verify.** `STORE_BILLING_DRIVER=store` returns `UnavailableStoreBillingProvider`, which always rejects. `fake` is forbidden in production | `backend/api/src/payments/payment-provider.ts:350-361`; `payments.service.ts:565-568` | App Store Server API (signed JWS) and Google Play Developer API verification, with renewal, expiry and refund notifications |
| **B-04** | **No app can buy anything.** No StoreKit, no Play Billing, no call to `/v1/products`, `/v1/orders`, `/v1/store/verify`. The trainer screen only says purchases are unavailable | `grep StoreKit\|BillingClient` over `apps/` returns nothing; `TrainersView.swift:943-958`; `TrainersScreen.kt:1200` | Purchase sheets, product mapping, restore, entitlement refresh and cancel, wired to the server |
| **B-05** | **A priced booking locks the trainer's slot forever.** `createBooking` sets `pending_payment`, the overlap check counts it as occupied, and no job expires it | `backend/api/src/professional/professional.service.ts:1679, 1746`; no sweep in `backend/workers` | A scheduled expiry releases unpaid holds and notifies the member |
| **B-06** | **No staff can sign in in production.** MFA is unimplemented: any production staff login returns 503 | `backend/api/src/staff/staff-auth.service.ts:67-82` | Real TOTP or WebAuthn enrolment and verification |
| **B-07** | **No moderation console exists.** Reports, appeals, trainer verification and venue claims are JSON endpoints only. ADR-052 and A-35 promise a server-rendered console | No HTML/template files in `backend/`; `apps/` has only `android`, `ios`, `support-web` | A staff console, or a documented decision to use an external tool, staffed before launch |
| **B-08** | **The only transit email is Mailpit.** Defaults are `127.0.0.1:1025` and `no-reply@swolo.example`; `EMAIL_DRIVER=ses` is never read | `backend/libs/platform/src/config/env.ts:140-156`; `backend/workers/src/adapters/smtp-email.adapter.ts` | A verified sender domain and provider, tested against registration, reset and deletion mail |
| **B-09** | **No deployable artifact.** No `Dockerfile` anywhere. Terraform is a README. No workflow builds images, runs migrations or deploys. No backup or restore drill | `infrastructure/terraform/README.md`; `.github/workflows` | Images for api, realtime, worker; reproducible infrastructure; migration job; backups; rollback |
| **B-10** | **Store inputs do not exist.** No Apple or Google account, signing, upload key, production hosts (`.invalid`), reviewer account or metadata. Compliance detail is in §9 | `docs/RELEASE_READINESS.md` §4–§6 | Signed archive and AAB, reviewer script, metadata |

---

## 4. Missing product features

These are absent as capabilities, not merely untested. Each is required by the master plan.

| ID | Missing | Plan | Evidence | Done when |
|---|---|---|---|---|
| **F-01** | **No other-member profile screen.** A member cannot open the person they just found. The profile endpoint is called only for the signed-in user | Phase 4D, 6 | `grep v1/profiles` finds only self lookups (`ProfileViewModel.kt:179`; `AccountAPIClient.swift:410`) | A member route with privacy-gated sections, from every avatar and name |
| **F-02** | **Reporting a person means typing a raw UUID.** The only user-report form asks for "Target ID (UUID)" | Phase 15A | `SettingsView.swift:1043`; `SafetyScreen.kt:183` | Report and block on every profile, post, comment and community surface, with the target prefilled |
| **F-03** | **Club and crew content cannot be reported or blocked.** No report control in the communities modules | Phase 15A/B | `grep -i "report\|block"` over `feature/communities` and `CommunitiesView.swift` returns no feature code | Report and block on club posts, channels, crew chat and member rows |
| **F-04** | **Saved posts cannot be listed.** Save and unsave exist; there is no saved feed endpoint or screen | Phase 10C | Only `viewer_saved` in `content.service.ts:141`; no `GET` over `save` | A saved-posts list on both clients |
| **F-05** | **Typing indicators and presence do not exist.** The WebSocket server handles only `hello`, `subscribe`, `unsubscribe`, `ack`. `presence_visibility` is stored and read by nothing | Phase 9D, 11B | `backend/realtime/src/server.ts:252-330`; `presence_visibility` in `0002_identity_profiles_social.sql:381` | Typing events with expiry, presence honouring the privacy setting, client rendering |
| **F-06** | **Sign in with Apple and Google are not implemented natively.** The backend route exists; the apps offer email and password only | Phase 4A | No `ASAuthorization` or Credential Manager code in `apps/`; `KI-24` | Native flows, nonce checks, credential state on launch |
| **F-07** | **A trainer can apply but cannot submit qualifications.** No client calls `POST /v1/professional/qualifications`, so staff have nothing to verify | Phase 12B | Trainer screens display qualifications only | Evidence upload and status in both apps |
| **F-08** | **No invite or profile-share action.** A member cannot invite a friend or share a profile | Phase 4.3 | No invite link endpoint; no share action in profile screens | Invite link, share sheet, attribution on sign-up |
| **F-09** | **Notification taps land on a tab, not the item.** The subject id is discarded | Phase 14D | `SignedInView.swift:288-299`; `SwoloApp.kt:148-159` | Router carries the id into conversation, event, club, post and profile |
| **F-10** | **Paid events are free to join.** Price is displayed; RSVP creates no order | Phase 13 | `EventsScreen.kt:659`; `events.service.ts:409` | Payment gates attendance, or the price is hidden |
| **F-11** | **Account deletion needs a password.** A social-login account has none, so Apple's deletion rule fails | Phase 4F | `SettingsView.swift:163-166`; `SettingsScreen.kt:295-351` | Re-authentication by password **or** fresh provider token |
| **F-12** | **No Terms, Privacy or support link inside either app.** The register form says "I agree to the Terms and Privacy Policy" with no link | Phase 15I; store rules | `AuthFlowView.swift:303`; `AuthScreen.kt:267`; no legal row in settings | In-app legal and support entries with live URLs |
| **F-13** | **No offline cache, drafts or outbox.** The persistence packages are empty; no Room, DataStore or GRDB dependency exists, although ADRs 032/035/037 are "Accepted" | Phase 9D, 16D | `SwoloPersistence/.../Persistence.swift` holds two strings; `apps/android/core/database` has no Kotlin files | A real cache and pending-write outbox, or corrected ADRs |
| **F-14** | **No localisation.** Four iOS keys, one Android string; every screen text is a literal | Phase 16A | `Localizable.xcstrings`; `res/values/strings.xml` | Strings in native resources; locale-aware dates, numbers and money |
| **F-15** | **Money and dates are hardcoded.** Currency is forced to GBP, money is formatted with `String.format`, dates are ISO string slices | Phase 16A/B | `payments.service.ts:1240-1250, 1477`; `EventsViewModel.kt:435`; `SettingsScreen.kt:98` | Locale-aware formatting; currency from the product, not the code |
| **F-16** | **Venue editing is API-only.** | Phase 5D | `KI-30` | Edit screen for managers |
| **F-17** | **Recurrence is daily or weekly only; series edit is not one transaction; archived clubs cannot return** | Phase 8G | `KI-33`, `KI-34`, `KI-35` | Monthly rule, atomic series edit, restore |
| **F-18** | **No receipts, invoices, tax fields or dispute handling.** Ledger and payouts exist; documents do not | Phase 13C/H | `payments.service.ts`; `KI-41` | Receipts, tax data, dispute mapping |
| **F-19** | **Feature flags with no consumer.** `moderation.auto_screen` and `payments.marketplace` are stored and read by nothing | Phase 19C | `KI-44` | Flags actually gate behaviour |
| **F-20** | **No crash reporting or analytics.** No Crashlytics or Sentry in either app (backend metrics are **I-05**) | Phase 18H | `grep Crashlytics\|Sentry` over `apps/` returns nothing | Crash and startup metrics, or replaced release gates |
| **F-21** | **No adaptive layout.** One column everywhere; no window size class | Phase 16D | No `WindowSizeClass`; no tablet layout | Tablet and landscape layouts |
| **F-22** | **Moderation screening is four regular expressions and a MIME check.** Media is auto-approved | Phase 10F | `moderation.service.ts:16-35`; `media-processing.service.ts:178` | Image and video screening before publication, with a human queue |

---

## 5. Defects found by reading the code

| ID | Severity | Defect | Evidence |
|---|---|---|---|
| **D-01** | **High** | **Android feed and Moment photos never display.** Both decode a URL inside `produceState` on the main dispatcher, so `NetworkOnMainThreadException` is thrown and swallowed by `runCatching`. The other screens correctly use `Dispatchers.IO` | `FeedScreen.kt:404-408`; `MomentsScreen.kt:303-307`. Compare `ProfileScreen.kt:615` |
| **D-02** | **High** | **Android status-bar icons are invisible in light mode.** The theme is `Theme.Material.Light` with `windowLightStatusBar=true`, while the app always paints a near-black canvas | `apps/android/app/src/main/res/values/themes.xml` |
| **D-03** | **High** | **Android has no navigation back stack.** The shell switches tabs with `when (tab)`; `NavHost` is never used. Back exits the app from a detail panel | `SwoloApp.kt:203-216`; only Messages handles Back |
| **D-04** | **Medium** | **21 force-unwraps guard detail panels.** One state change during recomposition crashes the screen | e.g. `EventsScreen.kt:297-340`; `CommunitiesScreen.kt:412-466` |
| **D-05** | **Medium** | **iOS has no Dynamic Type.** Every type style uses a fixed point size; no `relativeTo:` or scaled metric | `SwoloDesignSystem.swift:50-59`; 33 `.font(.system(size:))` sites |
| **D-06** | **Medium** | **Release ships a local-network ATS exception.** One `Info.plist` serves every configuration | `Info.plist:38-42` |
| **D-07** | **Medium** | **`SwoloMapStyleURL` is mandatory but unused.** Configuration throws without it; MapKit is used to draw the map | `AppConfiguration.swift:64-79`; `VenuesView.swift:125` |
| **D-08** | **Medium** | **A 150 MB raw body parser is registered globally,** before guards and rate limits | `backend/api/src/bootstrap.ts:33-45` |
| **D-09** | **Medium** | **Rate limiting fails open when Redis is unavailable.** Every counter error is swallowed | `common/http/rate-limit.guard.ts:56-70` |
| **D-10** | **Medium** | **Schedulers run in the API process, not the worker.** A stalled API delays deletions, check-in expiry and reminders | `checkins.scheduler.ts`; `account/deletion.scheduler.ts`; `engagement.scheduler.ts` |
| **D-11** | **Medium** | **Report reasons are missing or hardcoded.** Messages report "inappropriate"; Moments send no reason | `MessagesViewModel.kt:382`; `MomentViewModel.kt:150-152`; `MomentStore.swift:124-127` |
| **D-12** | **Low** | **Dead UI strings and empty modules.** Five iOS feature packages contain only a name constant; four Android core modules are empty; `navigation-compose` is unused | `FeatureAuth/…Module.swift`; `core/analytics`, `core/database` |
| **D-13** | **Low** | **Jest leaves an open handle after the API suite** | `pnpm test` output |
| **D-14** | **Low** | **`swolo://member/{id}` links are unrouted.** Follow, connection, matching and member-search links fall through to the Discover tab. Other hosts (`conversation`, `event`, `club`, …) do match. The dropped item id is **F-09** | `notifications.service.ts:98,126`; `search.service.ts:427`; `SignedInView.swift:288-299`; `SwoloApp.kt:148-159` |

---

## 6. Contract, record and documentation drift

| ID | Problem | Evidence |
|---|---|---|
| **C-01** | **The OpenAPI contract covers 163 paths; the API exposes 271 routes. 119 are absent,** including `GET /v1/feed/following`, club member management, all crew routes, post save/hide/share, event albums, feedback, changes, invitations, Partnerships and message requests. No operation states the role or permission it needs; all 207 carry only a global bearer requirement | Route scan vs `contracts/openapi/swolo.v1.yaml`. `scripts/check-contracts.mjs` asserts counts, not parity |
| **C-02** | **The WebSocket contract and runtime disagree both ways.** Types such as `typing.*`, `presence.changed`, `message.read` and `media.ready` are documented and never emitted; other emitted types are missing from the schema enum | `contracts/websocket/events.schema.json` vs `backend/realtime/src/server.ts:252-330` |
| **C-03** | **The transactional outbox is written and never dispatched.** No relay in API, workers or realtime, so `user.registered`, `user.deleted` and the rest are dead records | `common/outbox/outbox.service.ts` inserts only; `DATABASE_SCHEMA.md:743` claims a consumer |
| **C-04** | **`PHASE_PROGRESS.md` says a staff web console is "not by design", while ADR-052 decides that one will exist and A-35 assumes it.** The two records disagree, and neither matches the missing console (B-07) | `docs/PHASE_PROGRESS.md` §15; `docs/DECISIONS.md` ADR-052; `docs/ASSUMPTIONS.md` A-35 |
| **C-05** | **The i18n claim is overstated.** "Strings are migrated through native resource mechanisms where used" reads as progress; there is no migration | `PHASE_PROGRESS.md:637`; 4 iOS keys, 1 Android string |
| **C-06** | **`search_document` is dead schema.** Created and constrained, then only deleted from; search runs live SQL | `0025_phase14_18_completion.sql:103-108` |

---

## 7. iOS and Android parity

| Capability | iOS | Android | Note |
|---|---|---|---|
| Register, login, verify, reset | Yes | Yes | Backend tested locally |
| Sign in with Apple / Google | No | No | **F-06** |
| Own profile and privacy | Yes | Yes | |
| Other member profile | No | No | **F-01** |
| Search all entity types | Yes | Yes | Backend covers people, clubs, crews, events, activities, venues, trainers, posts, hashtags |
| Venue map and search | Yes | Yes | Production basemap missing |
| Matching and rationale | Yes | Yes | |
| Clubs, crews, roles | Yes | Yes | Report/block missing (**F-03**) |
| Events, RSVP, waitlist, recurrence | Yes | Yes | Paid events unguarded (**F-10**) |
| Messaging, groups, attachments | Yes | Yes | No typing or presence (**F-05**) |
| Feed, comments, reactions, saves | Yes | Yes | Android images broken (**D-01**); saved list missing (**F-04**) |
| Moments and dual camera | Yes | Yes | Support check and sequential fallback present on both |
| Check-ins, active status | Yes | Yes | |
| Trainers, services, bookings | Yes | Yes | Qualification upload missing (**F-07**) |
| Payments and subscriptions | No | No | **B-04** |
| Notifications inbox and preferences | Yes | Yes | Tap routing is tab-level (**F-09**) |
| Safety, blocks, appeals | Yes | Yes | Reporting is incomplete (**F-02**, **F-03**) |
| Account export, deactivate, delete | Yes | Yes | Password-only deletion (**F-11**) |
| Legal and support links | No | No | **F-12** |
| Offline cache and outbox | No | No | **F-13** |
| Localisation and Dynamic Type | No | No | **F-14**, **D-05** |

Both apps expose the full 12–13 destination shell. Feature surfaces are otherwise close.

---

## 8. Design and accessibility

| ID | Finding | Evidence |
|---|---|---|
| **DS-01** | **No redesigned screen has been rendered on a device, simulator or emulator.** iOS is syntax-checked only; the HTML preview is composition evidence, not a rendering | `KI-51` |
| **DS-02** | **Token leakage continues.** 33 raw `.font(.system(size:))`, 65 raw `cornerRadius:` on iOS; 17 raw `Color(0xFF…)` plus 3 other colour literals on Android. ADR-069 forbids these | Counts over `apps/ios`, `apps/android` |
| **DS-03** | **The iOS tab bar's trailing fade always covers 26 pt of content** at the end of the scroll | `SwoloComponents.swift` scroll-fade logic |
| **DS-04** | **Chip styling is duplicated** (`HeaderTag`, `ReasonChip`), so a colour change needs two edits | iOS and Android Discover/Profile |
| **DS-05** | **Contrast, focus order, VoiceOver reading order and AX5 layouts are unmeasured.** 13 labels on iOS, 23 descriptions on Android | No test or capture |
| **DS-06** | **No empty, loaded or error screenshots exist,** so the four reference designs cannot be compared and no store listing exists | No image, PDF or capture script in the repository |
| **DS-07** | **Brand and store assets are missing.** No app icon set review, no launch screen review, no marketing images | No icon, launch-screen or store-asset review exists |

The redesign itself is in place: one token layer per platform, full-bleed profile, gradient social action, glass capsule tab bar and 13 designed empty states. Its quality is unproven, not disproven.

---

## 9. Store compliance and legal

| ID | Gap | Consequence |
|---|---|---|
| **S-01** | Privacy policy, terms and community guidelines are unpublished, with `[OPERATOR LEGAL NAME]` and `api.swolo.invalid` placeholders | Both stores reject an app with no reachable policy |
| **S-02** | The external account-deletion page is unpublished and has never submitted a live request | Google Play requires a working external deletion resource |
| **S-03** | The iOS privacy manifest is in the app target (`Resources/PrivacyInfo.xcprivacy`, referenced four times in the project file), but Xcode and App Store Connect have never validated it; Android Data Safety is a draft | Declarations may not match the binary |
| **S-04** | No reviewer account, review notes or synthetic review data | Reviewers cannot evaluate the app |
| **S-05** | Age assurance is self-declared date of birth only | `KI-25`; legal review needed for launch markets |
| **S-06** | Store products, subscription groups and the payment policy matrix are unconfigured | Billing cannot be reviewed |
| **S-07** | No metadata, screenshots, keywords, age rating, export-compliance answers | No listing can be created |
| **S-08** | Moderation staffing and response times are unresolved | `KI-10`; Apple 1.2 requires timely action |
| **S-09** | Map tiles and places data are unlicensed; production style is `.invalid` | The map is blank or non-compliant |
| **S-10** | 16 KB page-size compatibility is unchecked. Play requires it for an app targeting API 36, and SWOLO targets 36 | The release AAB can be rejected, or crash on newer devices |

---

## 10. Infrastructure and operations

| ID | Gap | Evidence |
|---|---|---|
| **I-01** | No `Dockerfile` for api, realtime or worker | Repository scan |
| **I-02** | Terraform is a README; no network, database, ECS, S3, queue, DNS or monitoring modules. ADR-067 removes a standing staging environment by decision, so the 18B smoke tests have no home | `infrastructure/terraform/README.md`; `docs/DECISIONS.md` ADR-067 |
| **I-03** | No image publish, migration job, staging or production deploy workflow | `.github/workflows` |
| **I-04** | No backup, point-in-time restore or restore drill | No scripts or evidence |
| **I-05** | No metrics, traces or alert rules. `OTEL_EXPORTER_OTLP_ENDPOINT` is stored and unused | `env.ts:408`; `logging.ts` |
| **I-06** | Secrets come from process environment only; `SECRETS_DRIVER` has no implementation | `env.ts` |
| **I-07** | No CDN, S3 lifecycle or signed production media URLs | `core.module.ts` |
| **I-08** | No load test at realistic scale, no soak, no failure injection, no penetration test | Last recorded load: 100 local clients, rate limits off |
| **I-09** | Platform attestation has no implementation. `ATTESTATION_DRIVER=platform` is accepted and no Play Integrity or App Attest check exists | `env.ts:398`; no verifier code in `backend/` |

---

## 11. Verification debt

These are not known broken. They are unknown, and a store submission cannot rest on them.

| ID | Not proven | Why it matters |
|---|---|---|
| **V-01** | The 68-test integration suite has not run in this environment | The domain-logic claims rest on an earlier session's run |
| **V-02** | iOS has never been built, opened, tested or archived here; XCTest has never run | 56 tests in 30 files are unexecuted |
| **V-03** | Neither app has run on a device or emulator | Permissions, camera, lifecycle, keyboard, layout are unobserved |
| **V-04** | Push has never been delivered (no APNs/FCM credentials) | `KI-37` |
| **V-05** | Stripe has never run outside the fake driver | `KI-40` |
| **V-06** | Dual-camera fallback has not been tried on hardware without concurrent cameras | Phase 11D is a hardware risk |
| **V-07** | Accessibility and large text are untested | Store accessibility claims are unsupported |
| **V-08** | No end-to-end cross-platform run (create on iOS, see on Android) | R3 consistency is unproven |

`testing/` contains seeds and fixtures only; there is no end-to-end suite.

---

## 12. Phase acceptance against the master plan

Status values: **Done**; **Done with known gaps**; **Implemented with gaps** (a named plan deliverable is missing); **Backend only**; **Incomplete**; **Blocked**; **Documents only**.

| Phase | Status | What is still missing |
|---|---|---|
| 0 Audit and requirements | Done | — |
| 1 Architecture | Done with known gaps | ADRs are accurate except the console, outbox and persistence claims |
| 2 Repository, environments, CI | Mostly done | Real Codespace/tunnel proof; deploy pipeline |
| 3 Backend foundation | Done locally | Production adapters (B-01, B-02, I-05, I-06) |
| 4 Auth, accounts, profiles, privacy | Implemented with gaps | Social sign-in (F-06), other-member profile (F-01), password-free deletion (F-11), legal links (F-12) |
| 5 Venues, location, map | Implemented with gaps | Venue editing (F-16), licensed tiles (S-09) |
| 6 Social graph and matching | Implemented with gaps | Invite/share (F-08), device pass |
| 7 Clubs and crews | Implemented with gaps | Report/block (F-03), archive restore (F-17) |
| 8 Events and attendance | Implemented | Paid-event gating (F-10), monthly recurrence and atomic series edit (F-17) |
| 9 Messaging and realtime | Mostly | Typing and presence (F-05), offline outbox (F-13), push proof |
| 10 Feed and media | Mostly | Saved list (F-04), screening (F-22), Android images (D-01) |
| 11 Check-ins and Moments | Implemented with gaps | Hardware camera matrix (V-06) |
| 12 Trainers and bookings | Mostly | Qualification upload (F-07), booking expiry (B-05) |
| 13 Payments | **Backend only** | Purchase UI (B-04), store verification (B-03), receipts and tax (F-18) |
| 14 Notifications, search, discovery | Mostly | Exact deep links (F-09), push delivery |
| 15 Safety and moderation | Backend plus in-app safety | Console (B-07), staff MFA (B-06), media screening (F-22), staffing (S-08) |
| 16 Internationalisation, accessibility | **Incomplete** | Localisation (F-14), Dynamic Type (D-05), adaptive layout (F-21) |
| 17 QA, security, performance | **Incomplete** | Device matrix, load, penetration test, restore drill (I-08, §11) |
| 18 Production and stores | **Blocked** | B-09, B-10, S-01…S-09 |
| 19 Operations | Documents only | Monitoring, alerts, on-call, feature-flag consumers |

---

## 13. What is genuinely complete

This is not a shell. These exist and are locally exercised:

- 26 migrations over PostgreSQL/PostGIS with constraints, audit records, append-only ledger and rate limits.
- Auth with Argon2, refresh-token reuse detection, device sessions, consent, export and 30-day deletion with re-authentication.
- A real Stripe adapter with signed webhook verification, idempotency, refunds, payouts and entitlements.
- Media processing with signed upload tickets, `sharp` variants, EXIF-free output, `ffmpeg` transcode and posters.
- Real-time messaging with cursors, acknowledgements, reconnect and backfill; block enforcement.
- Explainable matching, time-zone-safe availability and opt-out routine learning.
- Clubs, roles, channels, crews, events with row-locked capacity, waitlists, recurring instances and attendance.
- Search across all nine entity types, with privacy and block filters.
- Dual-camera detection and sequential fallback on both platforms.
- A consistent redesigned shell on both platforms, with 13 empty states, full-bleed profile and one gradient action.

The engineering base is credible. The release layer is not built.

---

## 14. Fix order (next steps — none of this is applied)

Work in this order. Each milestone has an exit test. Do not start the next one while the exit test fails.

| Milestone | Work | Exit test |
|---|---|---|
| **M0 — Protect the work** | Commit the redesign (`SwoloUI`, components, hero asset, 44 modified files and 8 untracked entries). Move the local scratch files (`swolo-debug-local.apk`, `swolo-source.zip`, `dump.rdb`) out of the repository tree. Fix the false doc claims (C-03, C-04, C-05) | Clean tree; docs true; `main` builds |
| **M1 — Make it operable** | S3 and CDN adapter, SQS or an approved BullMQ decision, SES/SMTP provider, secret loader, OTel metrics and traces, crash reporting, Dockerfiles, minimal Terraform, migration job, backup and restore drill | `APP_ENV=production` boots against real services; a restore drill passes; a deployed smoke test passes |
| **M2 — Make money work** | App Store Server API and Play Developer API verification; StoreKit and Play Billing screens; Stripe checkout for real-world services; webhook coverage for renewal, refund and dispute; booking expiry; receipts | A test purchase completes and grants entitlement on both stores' sandboxes; an unpaid booking releases its slot |
| **M3 — Make it safe to publish** | Member profile screen; report and block on every UGC surface; media screening provider; staff MFA and moderation console; appeal notifications | A reviewer can report and block from any content; staff can triage a report; no auto-approved media |
| **M4 — Close the plan gaps** | Saved list, typing and presence, qualification upload, invite/share, exact deep links, legal links, localisation pass, Dynamic Type, offline cache and outbox, paid-event gating, password-free deletion, Android image and theme fixes | The master acceptance checklist passes feature by feature |
| **M5 — Prove it** | iOS build, XCTest and archive on Xcode; Android emulator and device matrix; cross-platform E2E; load, soak and failure tests; penetration test; accessibility audit | A recorded run of every flow on both platforms; no open critical or high finding |
| **M6 — Submit** | Accounts, signing, domains, legal review, support and deletion pages, Data Safety, privacy manifest validation, reviewer account, metadata, screenshots, staged rollout | Signed artifacts install from store tracks; every release gate in [`RELEASE_READINESS.md`](RELEASE_READINESS.md) §12 is ticked |

Rough size, once accounts and keys exist: M1 ≈ 8–12 days, M2 ≈ 10–15, M3 ≈ 8–12, M4 ≈ 10–15, M5 ≈ 10–20 depending on devices, M6 ≈ 5–10 plus review time. M0 is under a day.

A free, unpaid build could be submitted after M1, M3, M5 and M6 with every price hidden, plus two M4 items that review requires: legal and support links (F-12) and password-free deletion (F-11). That is a valid launch strategy. It still needs a production backend, moderation and a device pass.

---

## 15. Words used in this document

| Word | Meaning |
|---|---|
| Adapter | Code that connects SWOLO to one outside service, for example S3 for files |
| Driver | A setting that selects an adapter, for example `STORAGE_DRIVER=s3` |
| Outbox | A table of events saved in the same database transaction as the change, for a worker to deliver later |
| Attestation | A signed statement from Apple or Google that a request comes from the real app on a real device |
| JWS | A signed JSON document from Apple that proves a store purchase is genuine |
| OTel | OpenTelemetry: the standard way to collect metrics and traces for monitoring |

---

## 16. Limits of this audit

- I did not run the integration suite, build iOS, or open either app. Runtime claims are unproven, not disproven.
- I did not re-read Apple or Google policy pages today. Re-check every store rule at submission.
- Design quality cannot be judged from code. DS-01 stands until someone renders every screen.
- The counts in this document come from the code on 2026-12-10. Re-run them after large changes.

---

## 17. Fix log — 2026-12-10 production-readiness pass

Status after this pass: **implementation much wider, verification still incomplete.** No store submission is possible yet, because no iOS build, no device run, no database run, no live store purchase and no owner accounts exist. The items below record what changed, not what was proven.

### 17.1 Closed in code

| ID | Change | Evidence |
|---|---|---|
| B-01 | S3 object store with SigV4 presigned PUT/GET, ECS/IMDS credentials, CDN base URL; API and exports return real presigned URLs | `backend/libs/platform/src/aws/`, `s3-store.ts`; platform tests pass |
| B-02 | SQS job-queue adapter and worker consumer selected by `QUEUE_DRIVER=sqs`; BullMQ remains local | `backend/api/src/common/jobs/sqs-job-queue.ts`; adapter tests pass |
| B-03 | Apple StoreKit 2 JWS verification pinned to Apple Root CA G3, App Store Server Notifications V2, Google Play `subscriptionsv2`/`products` verification and RTDN | `backend/api/src/payments/store-billing.ts`; 17 unit tests pass; no live sandbox purchase |
| B-04 | Store purchase clients: Play Billing and StoreKit 2, catalogue (`GET /v1/products`), verify, restore, entitlement refresh, purchase screens. Verification now settles the `order_id` the client already holds instead of creating a detached order | Android build succeeds; iOS syntax-checked only; no live purchase, so end-to-end settlement is unproven |
| B-05 | Unpaid booking holds expire after 30 minutes and release the slot | `booking-expiry.scheduler.ts`; decision unit tests pass |
| B-06 | TOTP staff MFA with recovery codes, replay protection, enrolment and activation; production no longer returns an unconditional 503 | `staff/totp.ts`, `mfa.service.ts`; RFC 6238 vector tests pass |
| B-07 | Server-rendered staff moderation console: report and case queues, decisions, appeals, qualifications, venue claims, CSRF and CSP | `moderation-admin/console/`; unit tests pass; never rendered here |
| B-08 | SES email adapter selected by `EMAIL_DRIVER=ses` | `backend/workers/src/adapters/ses-email.adapter.ts` |
| B-09 | Multi-target Dockerfile, production-like Compose profile, Terraform stack, image/deploy workflows, migration, backup and restore scripts | `terraform validate` and `terraform fmt -check` pass; no Docker build or restore drill here |
| C-01 | OpenAPI route parity enforced by a script; 361 implemented routes, 361 documented operations | `node scripts/check-contracts.mjs` passes |
| C-02 | WebSocket schema matches the accepted and emitted types | contract check passes |
| C-03 | Outbox relay claims rows with `FOR UPDATE SKIP LOCKED`, retries with backoff, dead-letters | API unit tests pass; SQL not run |
| C-06 | Not fixed; the unused `search_document` table remains | Recorded as deferred, low impact |
| D-08 | Large raw-body parser scoped to `/_local/storage/*`; JSON limit is 1 MB | typecheck and config tests pass |
| D-09 | Rate limiting fails closed in production; health endpoints bypass it | code inspected; no Redis failure test |
| D-11 | Canonical report reasons endpoint; clients use prefilled targets and server reasons | contract parity includes `GET /v1/reports/reasons` |
| D-01 | Android feed and Moment images decode on `Dispatchers.IO` | Android build passes |
| D-02 | Android dark window theme and system-bar icons | Android build passes; not rendered |
| D-03 | Android `NavHost` back stack with tab history and detail back | build and routing unit tests pass; not rendered |
| D-04 | Android screen force-unwraps removed | build passes |
| D-05 | iOS type styles scale with Dynamic Type | syntax parse only |
| D-06 | Release ATS exception removed; Debug/ClosedTest keep a local plist | plists parse; Xcode not run |
| D-07 | Map style URL optional | syntax parse only |
| D-13 | Not fixed; Jest still reports an open handle | recorded |
| D-14 / F-09 | Known deep-link hosts routed with ids; `GET /v1/profiles/id/{userId}` exists. ID-only member links still fall back to Discover because neither client resolves the id yet | Android routing tests pass; iOS syntax only; partial |
| F-01 | Other-member profile on both platforms and `GET /v1/profiles/id/{userId}` | endpoint contract-documented; Android build passes; the by-id lookup is not yet used by either client |
| F-02 | Raw UUID report form removed; reporting starts from content | Android build passes; iOS syntax only |
| F-04 | Saved posts endpoint and client lists | `GET /v1/content/saved` plus `/v1/feed/saved` alias |
| F-05 | Typing events and presence with privacy and block filtering | realtime typecheck passes; no socket run |
| F-08 | Invite create/list/accept/preview/revoke, client share | API unit tests pass |
| F-10 | Priced events create an order and wait for payment; marketplace flag enabled by migration `0030` | unit tests pass; SQL not run |
| F-11 | Password-free deletion by provider token or exact username confirmation | unit tests pass |
| F-12 | `GET /v1/legal` driven entirely by `TERMS_URL`, `PRIVACY_URL`, `COMMUNITY_GUIDELINES_URL`, `SUPPORT_URL`, `ACCOUNT_DELETION_URL`, `SUPPORT_EMAIL`; both apps show in-app entries | contract-documented; URLs still unset |
| F-18 | Immutable receipts and receipt email endpoint | unit tests pass |
| F-19 | `payments.marketplace` now gates paid events; `moderation.auto_screen` consumer still missing | partial |
| F-22 | Media screening provider port with local structural adapter and licensed HTTP adapter; provider failure leaves media unpublished | unit tests pass; no licensed provider |
| I-05 | Dependency-free `/metrics` endpoint with HTTP counters and dependency health | adapter tests pass |
| I-06 | AWS Secrets Manager loader before configuration in all three processes | platform tests pass; no AWS call |
| DS-03 | iOS tab-bar trailing fade removed | syntax parse only |

### 17.2 Partial or not done

| Item | State |
|---|---|
| B-10, S-01…S-10 | Blocked on owner accounts, domain, legal text, product configuration, screenshots and reviewer data. No store submission was attempted |
| I-09 | Platform attestation still has no verifier |
| D-10 | Some schedulers still run inside the API process |
| D-13 | Jest open handle remains |
| F-06 | Apple sign-in is gated and unimplemented for lack of a client id; Google sign-in is not implemented on either platform |
| F-09 | ID-only member deep links still open Discover; the by-id endpoint needs a client lookup |
| F-07 | iOS qualification upload implemented; Android still missing |
| F-13 | Offline cache and outbox still do not exist; ADRs 032/035/037 remain overstated |
| F-14 | Only new surfaces use resources; the existing screens are still literal strings |
| F-16 | Venue editing remains API-only |
| F-17 | Monthly recurrence, atomic series edit and club restore remain undone |
| F-20 | No crash reporting or analytics in either app |
| F-21 | Adaptive tablet/landscape layouts remain undone |
| C-06 | Dead `search_document` table remains |
| V-01…V-08 | Still unproven: integration suite, iOS build and XCTest, device runs, push delivery, live payments, camera hardware, accessibility, cross-platform E2E |

### 17.3 Checks run in this pass

| Check | Result |
|---|---|
| `corepack pnpm typecheck` | Pass |
| `corepack pnpm --filter @swolo/api test` | 77 unit tests pass, 68 integration skipped |
| `node scripts/check-contracts.mjs` | Pass — 293 paths, 361 operations, parity 361/361 |
| Android `:app:assembleDebug :app:testDebugUnitTest` | BUILD SUCCESSFUL |
| `terraform validate`, `terraform fmt -check` | Pass |
| iOS compile, XCTest, archive | Not run — no macOS or Xcode |
| Integration suite, migrations 0027–0030 | Not run — no PostgreSQL here |
| Docker image build | Not run — no Docker here |
| Live store purchase, APNs/FCM, S3/SQS/SES | Not run — no credentials |

The remaining launch gates are therefore not code-shaped: they need a macOS build, a database run, two devices, store sandboxes, legal pages and owner accounts. Section 14 still gives the order.
