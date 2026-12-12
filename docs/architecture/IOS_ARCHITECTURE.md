# SWOLO — iOS Application Architecture

| | |
|---|---|
| Status | Phase 1 architecture — accepted 2026-12-06; Phase 2 scaffold implements the structure |
| Last reviewed | 2026-12-06 |
| Authority | The iOS application's structure, layering, navigation, networking, persistence, platform services and test strategy |
| Companions | [`ANDROID_ARCHITECTURE.md`](ANDROID_ARCHITECTURE.md), [`BACKEND_ARCHITECTURE.md`](BACKEND_ARCHITECTURE.md), [`../API_SPECIFICATION.md`](../API_SPECIFICATION.md), [`../CONVENTIONS.md`](../CONVENTIONS.md) |
| Builds | Phase 2 (project skeleton), then every feature phase |

This is the specification Phase 2 turns into an Xcode project. It defines **structure and contracts**, not screens: the functional UI is built in the feature phases, and appearance comes from the shared `SwoloUI` token layer approved in ADR-069 (amended `EXC-08`).

---

## 1. Scope and non-negotiables

- Native Swift and SwiftUI only. No React Native, Flutter, Expo, Ionic, Capacitor, Cordova, Kotlin Multiplatform UI, PWA or WebView-hosted product surface (`EXC-03`, `EXC-04`, `PLT-00`).
- The backend is the source of truth. The app never decides permissions, ownership, prices, capacity, membership or payment success (`AGENTS.md` R2).
- One contract serves both platforms: `contracts/openapi/swolo.v1.yaml` and `contracts/websocket/events.schema.json` (`AGENTS.md` R3–R4).
- Visual design comes from the shared `SwoloUI` token and component layer (ADR-069). Screens do not invent colours, radii or type sizes; the functional exclusions in `EXC-01`/`EXC-05` still apply.
- Every network call, permission and mutation is real. No mock data or decorative controls in a shipping path (`AGENTS.md` R1).
- Accessibility and localisation are structural, not a later pass (`PLT-01`, `PLT-05`).

---

## 2. Platform baseline

| Concern | Decision | Rationale |
|---|---|---|
| Language | Swift 6 language mode, strict concurrency | Data-race safety is enforced by the compiler, not review |
| UI | SwiftUI, `@Observable` view models, `@MainActor` presentation | Native lifecycle, accessibility and Dynamic Type for free |
| Minimum OS | iOS 17.0 | `@Observable`, `NavigationStack`, modern Swift concurrency; accepted coverage (`A-07`, `ADR-028`) |
| Build toolchain | Xcode 26 or later, built against the iOS 26 SDK | App Store Connect rejects uploads built with older toolchains (verified 2026-12-06) |
| Project | One Xcode workspace: app target + local Swift packages | Module boundaries are compiler-enforced without a second build system |
| Dependency manager | Swift Package Manager, versions pinned | No CocoaPods, no binary blobs without review |
| Concurrency | `async/await`, actors, `AsyncStream`; structured tasks only | No unmanaged `Task { }` in views; cancellation is explicit |
| Persistence | GRDB (SQLite) for cached read models, drafts, outbox; Keychain for secrets | See §9 and ADR-032 |
| Networking | `URLSession` + a hand-written `APIClient` over generated DTOs | Generated code owns shapes; policy stays ours (ADR-009) |
| Camera | AVFoundation, multi-camera capability probe, sequential fallback | Required by `CHK-07` |
| Location | Core Location, `whenInUse`, single-shot fixes only | `VEN-11`, `CHK-02`, `ADR-027` |
| Push | APNs via `UserNotifications` | `NTF-01` |
| Maps | MapKit with backend-fed venue, event and club annotations | `VEN-04`, ADR-068; no map key or Google Maps billing dependency |
| Sign in | `AuthenticationServices` (Apple), Google Sign-In SDK | `IDN-02`, `IDN-03` |
| Analytics | First-party event batch + crash reporting SDK with privacy manifest | No advertising identifier, no cross-app tracking |

**Deliberately not used**: UIKit app lifecycle, Storyboards, SwiftData, Core Data, Combine-first architecture, third-party DI containers, third-party networking abstractions, any SDK that collects data not declared in `PRIVACY.md`.

---

## 3. Module structure

```
apps/ios/
  Swolo.xcworkspace
  SwoloApp/                     # app target: entry point + composition root
  Packages/
    SwoloCore/                  # primitives, Result, AppError, clock, IDs, logging protocol
    SwoloAPI/                   # GENERATED request/response models from OpenAPI
    SwoloContracts/             # GENERATED WebSocket event models
    SwoloNetworking/            # transport, auth interceptor, retry, decoding, ETag, upload
    SwoloPersistence/           # GRDB database, migrations, cache DAOs, outbox
    SwoloPlatform/              # Keychain, location, camera, push, photos, reachability
    SwoloSession/               # principal, session manager, capability snapshot
    SwoloUI/                    # functional shared components, error/empty/loading states
    SwoloTestSupport/           # fakes, fixtures, in-memory database, URLProtocol stub
    FeatureAuth/                # register, verify, login, recovery, social sign-in
    FeatureOnboarding/          # profile setup, interests, availability, privacy defaults
    FeatureFeed/                # home/following/club/venue/profile feeds, post detail
    FeatureDiscover/            # people, recommendations, partner search, search results
    FeatureVenues/              # map, venue search, venue detail, claim/report
    FeatureCommunities/         # clubs, crews, roles, members, discovery
    FeatureEvents/              # create, discover, detail, RSVP, waitlist, attendance
    FeatureMessages/            # conversation list, thread, requests, attachments
    FeatureCheckIns/            # check-in, active status, routine controls
    FeatureMoments/             # capture, preview, publish, club Moments
    FeatureProfile/             # own/other profile, connections, settings, privacy
    FeatureTrainers/            # professional profile, services, booking
    FeatureSafety/              # report flows, blocked list, appeals, support
    FeatureSettings/            # account, sessions, notifications, deletion, export
```

### 3.1 Dependency rules (enforced at Phase 2)

1. A **feature package may import core packages only** — never another feature package.
2. `SwoloApp` is the only place that knows every feature; it composes navigation and dependencies.
3. `SwoloAPI` and `SwoloContracts` import nothing but Foundation. Generated code is never hand-edited.
4. `SwoloPersistence` does not import `SwoloNetworking`; repositories live in features (or `SwoloSession` for shared state) and combine the two.
5. `SwoloPlatform` exposes protocols, never concrete singletons, so tests can substitute a fake.
6. `SwoloUI` contains no feature-specific view, no networking and no persistence.
7. Cross-feature navigation is expressed as route values in `SwoloCore`/`SwoloApp`, not by importing the destination feature.

A feature imported by two others is a signal that the shared part belongs in a core package, not that features should depend on each other.

---

## 4. Layering inside a feature

Every feature package has the same shape:

```
FeatureEvents/
  Presentation/
    EventListView.swift          # SwiftUI, stateless rendering
    EventListViewModel.swift     # @MainActor @Observable, UI state + intents
    EventDetailView.swift
    EventDetailViewModel.swift
    EventRoute.swift             # Route values owned by this feature
  Domain/
    EventRepository.swift        # protocol (port)
    JoinEvent.swift              # use case; rules that are genuinely client-side (UX only)
    EventModels.swift            # view-facing models, not DTOs
  Data/
    RemoteEventRepository.swift  # APIClient + DTO → domain mapping
    CachedEventStore.swift       # GRDB reads/writes for this feature
    EventMapper.swift
  DI/
    EventsAssembly.swift         # builds the feature graph from core dependencies
```

**Rules**

- A view never calls a repository, a network client or a platform service directly.
- A view model never touches `URLSession`, GRDB or Keychain; it calls use cases or repositories.
- DTOs never leak into views: transport models are mapped to domain models at the repository boundary.
- Client-side validation improves feedback only. The same rule is enforced by the backend (`AGENTS.md` R2).
- A repository owns both network and cache; nothing else knows that two sources exist.
- Feature state that must survive process death is written to the cache or `SceneStorage`, never held only in memory.
- No `Task { }` created in a view body. Intents are `async` methods on the view model; the view binds with `Button { Task { await vm.join() } }` exactly once per action.

### 4.1 Presentation state

```swift
enum Loadable<Value> {
    case idle
    case loading(cached: Value?)
    case loaded(Value)
    case failed(AppError, cached: Value?)
}
```

Every list renders four states from `PRODUCT_SPECIFICATION.md` §24: loading, loaded, empty, error — plus a `cached` variant showing stale data with a refresh affordance. A spinner that cannot resolve is a defect.

---

## 5. Navigation and deep linking

### 5.1 Shape

- One `TabView` with five tabs: **Home**, **Discover**, **Communities**, **Messages**, **Profile**. Events are reached from Home/Discover/Communities and have no separate tab.
- Each tab owns its own `NavigationStack` and `NavigationPath`.
- Routes are typed values conforming to `Hashable`:

```swift
enum AppRoute: Hashable {
    case profile(handle: String)
    case venue(id: UUID)
    case event(id: UUID)
    case club(id: UUID)
    case crew(id: UUID)
    case conversation(id: UUID)
    case post(id: UUID)
    case trainer(handle: String)
    case settings(SettingsRoute)
    case report(target: ReportTarget)
}
```

- A `Router` (`@MainActor @Observable`) owns the selected tab and one path per tab. Views call `router.push(_:)`; they never construct destination views for another feature.
- Modals are a separate `SheetRoute` enum on the router, because a sheet and a push have different back behaviour and different restoration semantics.
- The auth gate is a root-level state machine, not a modal over the app:

```swift
enum AppPhase { case launching, unauthenticated, onboarding(OnboardingStep), authenticated }
```

A deep link received while `unauthenticated` is stored as a pending route and replayed after login **only if** the destination is still authorised; otherwise the user lands on Home with an explanation.

### 5.2 Deep links

| Source | Payload | Resolution |
|---|---|---|
| Universal link | `https://<links-host>/e/{id}`, `/u/{handle}`, `/c/{id}`, `/v/{id}`, `/p/{id}` | `DeepLinkParser` → `AppRoute` → router |
| Push notification | `{ "type": "message.created", "conversation_id": "…" }` | `PushRouteMapper` → `AppRoute` |
| In-app share | `ShareLink` with the universal link | OS handles; app receives the same link |
| Store review | none | — |

Rules:

- The parser accepts only known hosts and paths; anything else opens Home. An unknown or malformed link must never crash or open an empty screen.
- Routes carry identifiers, never preloaded content. The destination fetches through the normal authorisation path, so a link cannot leak a private object.
- Cold start: `onOpenURL`/`onContinueUserActivity` may fire before the session is restored. The router queues the URL until `AppPhase` leaves `launching`.
- Universal links require the associated-domains entitlement and an `apple-app-site-association` file served by the links host (18B, blocked on the domain decision `Q-09`). 18A tests deep links through the custom scheme and a local/test host.

### 5.3 State restoration

- The selected tab and each path are persisted as an array of codable route descriptors in `SceneStorage`/the local database.
- On relaunch, routes are restored **lazily**: the visible screen is rebuilt from its identifier, and any route whose resource is now missing (deleted, blocked, no longer visible) is dropped with a non-blocking notice.
- Restoration never restores a modal that performed a destructive action; those are one-shot.

---

## 6. Session and authentication

### 6.1 Token model

- Access token: 15-minute JWT, **memory only**, never written to disk.
- Refresh token: opaque, 30 days, Keychain only, rotated on every refresh (`ADR-008`).
- Device id: generated once, Keychain, sent with refresh and device registration.
- A `SessionManager` actor serialises refresh: concurrent 401s trigger exactly one refresh request; the others await its result. On failure it emits `.signedOut(reason:)` and the app returns to `unauthenticated`.

```swift
actor SessionManager {
    private var accessToken: String?
    private var refreshTask: Task<AuthTokens, Error>?

    func validAccessToken() async throws -> String
    func refreshIfNeeded() async throws
    func signOut(everywhere: Bool) async
}
```

### 6.2 Flows

| Flow | Endpoint | Native requirement |
|---|---|---|
| Register | `POST /v1/auth/register` | Email, password, DOB, locale, timezone; DOB never displayed back (`IDN-09`) |
| Verify email | `POST /v1/auth/verify-email` | Token from the email link; resend with cooldown |
| Login | `POST /v1/auth/login` | Enumeration-safe error copy; no "account not found" |
| Apple | `ASAuthorizationAppleIDProvider` → identity token → `POST /v1/auth/apple` | Nonce generated per attempt; full name/email only on first authorisation |
| Google | `GIDSignIn` → ID token → `POST /v1/auth/google` | No browser redirect; SDK kept minimal |
| Refresh | `POST /v1/auth/refresh` | Single-flight; reuse detection handled server-side |
| Logout | `POST /v1/auth/logout` | Clear Keychain, memory token, caches, pending uploads; unregister push token |
| Logout all | `POST /v1/auth/logout-all` | Requires re-authentication in the UI if the session is old |
| Password reset | `POST /v1/auth/password/forgot` / `reset` | Universal link into the app; token consumed once |
| Account deletion | `POST /v1/me/delete` | Re-authentication, explicit consequences, 30-day grace with immediate option; clears local data on completion (`IDN-11`) |

- The app never stores a password, never logs a token, and never puts a token in a URL.
- `KeychainTokenStore` uses `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`, no iCloud synchronisation, and a service name scoped to the bundle id.
- Biometric confirmation is required before viewing the active-session list and before account deletion, not for every request.

### 6.3 Account state

`GET /v1/me` returns `account_status` and entitlements. The client reacts:

| Status | Behaviour |
|---|---|
| `active` | Normal |
| `restricted` | Banner explaining the restriction; blocked actions show the server's error |
| `suspended` / `banned` | Read-only shell with the reason category and appeal entry; no silent failures |
| `deactivated` | Sign-in explains reactivation |
| `deleted` | Local wipe; no cached personally identifiable content remains |

The client never decides that a ban has ended; it re-reads `/v1/me` on foreground.

---

## 7. Networking layer

### 7.1 Composition

```
Feature repository
   ↓
APIClient (policy)
   ├── Endpoint<Response>        # method, path, query, body, headers
   ├── HTTPTransport (protocol)  # URLSessionTransport in the app, StubTransport in tests
   ├── AuthProvider              # SessionManager
   ├── ResponseDecoder           # snake_case, RFC 3339, unknown-enum tolerance
   ├── ErrorMapper               # problem+json → AppError
   └── RetryPolicy               # idempotent reads only, jittered
```

```swift
struct Endpoint<Response: Decodable & Sendable>: Sendable {
    let method: HTTPMethod
    let path: String
    let query: [URLQueryItem]
    let body: (any Encodable & Sendable)?
    let requiresAuth: Bool
    let idempotencyKey: UUID?
    let cachePolicy: CachePolicy
}
```

### 7.2 Behaviour

| Concern | Rule |
|---|---|
| Base URL | Per build configuration; `https` only outside `DEBUG`; no runtime switching by user input |
| Headers | `Authorization`, `X-Platform: ios`, `X-Client-Version`, `Accept-Language`, `Idempotency-Key` where required |
| Timeouts | 15 s request, 60 s resource for JSON; uploads use a background session |
| Retry | GET and idempotent requests: up to 2 retries on connection loss, 5xx and 429 (honouring `Retry-After`) with exponential backoff and jitter. Never retry a non-idempotent write without an idempotency key |
| 401 | One refresh attempt, then sign-out. A 401 on refresh itself is terminal |
| 403/404 | Mapped distinctly; 404 may mean "concealed", and the UI must not say "does not exist" when it may be private |
| 409 | Domain conflict surfaced with the server's `code` (event full, booking conflict, idempotency conflict) |
| 422 | Content rejection with the moderation reason; never silently discard the user's draft |
| 426 | Upgrade-required screen with a store link (`PLT-09`) |
| 429 | Backoff with visible retry time; no hammering |
| Decoding | Unknown enum values decode to `.unknown(raw:)`; one bad field must not fail a whole feed page |
| ETag | Stored per collection; `If-None-Match` on refresh; 304 keeps the cache and updates the freshness timestamp |
| Logging | Method, path template, status, duration, trace id. Never bodies, tokens, emails, coordinates or message text |

### 7.3 Configuration endpoint

`GET /v1/config` (authenticated or anonymous) returns: minimum supported version, feature capability flags, upload limits, message edit window, supported locales, the realtime URL and the resolved map style URL used by the Android client. It is cached for 15 minutes and re-fetched on foreground if stale. Flags gate UI, never authorisation.

---

## 8. Repositories and cache policy

| Data | Cache | Freshness | Notes |
|---|---|---|---|
| Taxonomy | Disk, long-lived | 24 h + ETag | Rendered from the server tree; no activity enum in code (`ACT-06`) |
| Own profile / privacy | Disk + memory | On mutation, and on foreground | Authoritative copy replaced on every successful write |
| Other profiles | Disk | 5 min | Never persisted across sign-out |
| Feed pages | Disk | 2 min, cursor-keyed | Cached page is shown with a stale marker if offline |
| Venue detail | Disk | 24 h | Map tiles are never cached by us |
| Event detail | Disk | 60 s | Capacity must be re-read before showing a join button as enabled |
| Conversations / messages | Disk | Live via socket + fetch | Message bodies are cached for offline reading only while the account is signed in |
| Notifications | Disk | 60 s | Read state reconciled from the server |
| Search results | Memory only | Session | Never persisted |
| Entitlements | Memory + disk | On foreground and after purchase | Access decisions are still server-side |

**Rules**

1. The repository API is the only way to read cached data; no view queries GRDB.
2. A cached object is never treated as proof of permission or capacity. Mutations always go to the server; the UI disables speculative actions that depend on availability.
3. On sign-out, account switch, or deletion: delete the database file, the Keychain items, the image cache and any pending uploads. A shared device must not leak the previous account.
4. A cache write and the UI update happen in one database transaction so a list cannot show half an update.
5. Cache schema changes use numbered GRDB migrations; a failed migration recreates the cache (it is derived data), never the outbox (it contains user intent).

---

## 9. Local persistence

**GRDB/SQLite**, not SwiftData. Reasons: explicit SQL and indexes for feed/message pagination, deterministic migrations, `ValueObservation` for reactive reads, and testability against a real SQLite file. SwiftData's model-container migration story is not yet strong enough for a schema this size (`ADR-032`).

### 9.1 Tables (client-side only)

| Table | Purpose |
|---|---|
| `cache_profile`, `cache_venue`, `cache_event`, `cache_club`, `cache_crew`, `cache_post`, `cache_conversation`, `cache_message`, `cache_notification` | Decoded read models, with `fetched_at`, `etag`, `cursor_scope` |
| `cache_taxonomy` | Tree snapshot with version |
| `outbox` | Pending mutation: `id`, `kind`, `payload`, `idempotency_key`, `created_at`, `attempts`, `last_error`, `state` |
| `upload_job` | `media_id`, `file_path`, `purpose`, `state`, `attempts`, `checksum` |
| `draft` | Post/comment/message drafts, scoped by account and target |
| `sync_state` | Per-scope cursor, last sync, last ETag |
| `route_state` | Restoration descriptors (or `SceneStorage` for small values) |

- Database file: Application Support, `NSFileProtectionCompleteUntilFirstUserAuthentication`, excluded from iCloud backup.
- WAL mode; one `DatabasePool` owned by `SwoloPersistence`; no database access from the main thread.
- No tokens, passwords, precise coordinates or raw message encryption keys in SQLite.
- Maximum cache size is bounded (e.g. 250 MB); eviction removes oldest read models first, never the outbox.

### 9.2 Outbox semantics

- Every retryable mutation is written to `outbox` **before** the network call, with a client-generated idempotency key.
- The sender drains the outbox on foreground, on reconnect and after a successful refresh.
- Success removes the row and reconciles the cache with the server's response; a permanent failure (4xx that is not auth/rate-limit) moves to `failed` and is surfaced to the user with the server's reason.
- Ordering: mutations for the same aggregate are sent in creation order; independent aggregates may proceed in parallel.
- The outbox is **not** a replacement for server-side idempotency; it is a client convenience. The server must still deduplicate (`API_SPECIFICATION.md` §6).

---

## 10. Secure storage (Keychain)

| Item | Class | Accessibility | Notes |
|---|---|---|---|
| Refresh token | Generic password | `AfterFirstUnlockThisDeviceOnly` | Rotated on every refresh; delete on logout |
| Device id | Generic password | `AfterFirstUnlockThisDeviceOnly` | Stable across launches; regenerated on full wipe |
| Session family hint | Generic password | `AfterFirstUnlockThisDeviceOnly` | Used to detect a revoked family without a network call |
| Apple user identifier | Generic password | `AfterFirstUnlockThisDeviceOnly` | Only if needed for revocation on deletion |

- Access group is the app's own; no shared group, no iCloud keychain.
- Writes use `SecItemUpdate` and fall back to `SecItemAdd` when no item exists, so a duplicate-item race cannot fail the write.
- A Keychain read failure is treated as "signed out", not as a crash. A refused write keeps `AfterFirstUnlockThisDeviceOnly`; the class is never weakened, because the fallback below already covers the refusal.
- A Keychain **write** can be impossible: an unsigned Simulator build has no `application-identifier` entitlement, so `SecItemAdd` answers `errSecMissingEntitlement (-34018)`. `ResilientSessionStore` then writes the same payload to a file in Application Support with `completeFileProtectionUntilFirstUserAuthentication`, excluded from backups. The Keychain is always tried first; a later successful read moves the file copy back into the Keychain and deletes the file. The failure is named in the message (`keychain -34018`) so it is never silent.
- Tokens never appear in `UserDefaults`, logs, crash reports, analytics events or screenshots. The fallback file is the only file copy, it is protected and backup-excluded, and it is deleted on logout. The app sets a privacy overlay when backgrounded.

---

## 11. Permission services

One `PermissionService` actor with per-capability status and a just-in-time request API:

```swift
enum Permission { case locationWhenInUse, camera, photoLibraryAdd, notifications }
enum PermissionStatus { case notDetermined, granted, limited, denied, restricted }

actor PermissionService {
    func status(_ permission: Permission) -> PermissionStatus
    func request(_ permission: Permission, reason: PermissionReason) async -> PermissionStatus
}
```

| Permission | Requested when | Denial path |
|---|---|---|
| Location when in use | The user taps "near me", "check in" or "use my location" | Manual city/postcode/venue search remains fully functional (`VEN-05`) |
| Camera | The user taps capture in Moments, post composer or verification upload | Photo-library picker remains available; the feature explains what is missing |
| Photo library (add) | The user saves a capture | Share sheet remains available |
| Notifications | After a user action that implies notifications (e.g. joining an event, sending a first message) | In-app inbox and badge still work; settings deep link offered |

Rules:

- No permission is requested during onboarding (`PRF-12`).
- A pre-prompt explains the benefit in one sentence before the system prompt; the copy is localised.
- `CLLocationManager.authorizationStatus` is re-read on foreground, because the user can revoke in Settings while the app is suspended.
- The app never asks for "always" location, contacts, tracking or the advertising identifier.

---

## 12. Camera and Moments capture

### 12.1 Capability model

```swift
enum CaptureMode { case dual, sequential }

protocol CameraCapabilityProbing {
    func supportedModes() -> Set<CaptureMode>
}
```

- `AVCaptureMultiCamSession.isMultiCamSupported` is the first gate.
- Device discovery must find a front and a back camera that can run together; support is not assumed from device model (`CHK-07`).
- The probe runs before presenting the capture UI, so the UI never offers a mode the device cannot perform.
- Unsupported or interrupted dual capture degrades to **sequential**: front capture, then rear capture, within one Moment session, with a visible "front / back" step indicator and a bounded retake window. This is a first-class path, not an error.

### 12.2 Session management

- `AVCaptureSession` for single-lens capture; `AVCaptureMultiCamSession` only when dual is supported and selected.
- Session configuration and start/stop run on a dedicated serial queue; the UI observes state through an `AsyncStream`.
- Handle `AVCaptureSessionWasInterrupted`, `AVCaptureSessionInterruptionEnded` and `AVCaptureSessionRuntimeError`: pause preview, explain, resume without losing the draft.
- Photo capture uses `AVCapturePhotoOutput`; the delegate is retained for the session lifetime.
- Orientation is read from the window scene and applied to the photo output; the preview is never rotated by hand.
- Torch/flash default off; front-camera mirroring follows the system preview convention.
- No audio recording in Moments v1; video posts use the system photo picker or a dedicated recording mode added in Phase 10.

### 12.3 Moment session rules

1. Capture is only possible after an explicit user action (`CHK-08`).
2. A `MomentDraft` holds the captured files, lens labels, prompt id and timestamps; it is persisted so an interruption does not lose the capture.
3. Retake replaces only the affected lens; "retake both" resets the session.
4. Publishing uploads through the media pipeline, then creates the Moment with `capture_mode` = `dual` or `sequential` so the backend can label it truthfully.
5. The camera is released when the sheet closes or the app backgrounds; no background capture, ever.

---

## 13. Location

```swift
protocol LocationProviding {
    func currentFix(accuracy: LocationAccuracy, timeout: Duration) async throws -> Coordinate
}
```

- `CLLocationManager.requestLocation()` for a single fix; never `startUpdatingLocation`, never significant-change monitoring, never region monitoring for product features (`ADR-027`).
- Accuracy: `kCLLocationAccuracyHundredMeters` for venue discovery; `kCLLocationAccuracyNearestTenMeters` only for a check-in proximity check, then discarded.
- Timeout 10 s; a failure returns `AppError.locationUnavailable` and the feature falls back to manual selection.
- Coordinates are sent to the backend for distance and check-in validation. The app never displays another user's coordinates, and never stores a location history on disk.
- The check-in request sends one coordinate; the server coarsens and stores only what `PRIVACY.md` permits.
- Reverse geocoding goes through `GET /v1/places/reverse` so both platforms and the server share one provider and one attribution path.

---

## 14. Push notifications

- Register with APNs after notification permission is granted, not at launch.
- `didRegisterForRemoteNotificationsWithDeviceToken` → `POST /v1/devices` with platform, app version, locale, timezone and the token; `didFailToRegister` is logged without a retry storm.
- Token refresh re-registers idempotently; logout calls `DELETE /v1/devices/{id}` and clears the local token.
- Payloads are **routing data only**: `{ type, ids }`. The app fetches the object through the normal API so visibility and blocks apply at read time.
- Foreground presentation: banner + sound for messages and event changes, none for silent sync. Badge count comes from the server's unread summary, not from local counting.
- Notification actions are limited to safe, reversible actions (open, mark read). No destructive action from the lock screen.
- Deep links resolve through the same `PushRouteMapper` used by universal links; an unknown type opens the notification inbox.
- No notification content contains message text unless the user enabled previews; the server enforces the preference, and the client never re-enables it.

---

## 15. Media upload

- `POST /v1/media/uploads` → presigned ticket (single-use, short TTL, owner-bound).
- The client writes the file to a temporary app-owned location, computes SHA-256 while streaming, and enqueues an `upload_job`.
- Upload uses a **background** `URLSession` configuration so the OS can finish it after backgrounding; the job record survives relaunch.
- Progress is reported per job; the UI shows queued/uploading/processing/ready/rejected states.
- On success, `POST /v1/media/{id}/complete`; processing status is observed by polling `GET /v1/media/{id}` with backoff **or** the `media.ready` socket event when connected.
- Failure recovery: resumable where the storage provider supports it; otherwise restart from byte zero with a new ticket. The user is never told an upload succeeded before the server reports `ready`.
- Downscaling before upload is allowed for images (max 4096 px long edge) to save bandwidth, but the server remains the authority on validity and strips metadata.
- Video selection uses the system picker; the client checks duration/size against `/v1/config` before uploading.

---

## 16. Error management

```swift
enum AppError: Error, Sendable, Equatable {
    case offline
    case timeout
    case unauthenticated
    case forbidden(code: String?)
    case concealed                 // 404 that may mean "not allowed to know"
    case conflict(code: String, detail: String?)
    case validation([FieldError])
    case moderationRejected(reason: String?)
    case rateLimited(retryAfter: Duration)
    case upgradeRequired(minVersion: String)
    case dependencyUnavailable
    case server(traceId: String?)
    case decoding
    case cancelled
    case permissionDenied(Permission)
    case locationUnavailable
}
```

- Mapping lives in `ErrorMapper`; features never parse HTTP status codes themselves.
- Presentation:
  - inline validation under the field for `validation`;
  - a non-blocking banner for recoverable conflicts and rate limits;
  - a full-screen state for `upgradeRequired`, `unauthenticated` and terminal account states;
  - a retry action for `offline`, `timeout`, `dependencyUnavailable` and `server`.
- `cancelled` is never shown to the user.
- Every `AppError` carries a `traceId` when the server supplied one; the error screen offers "copy reference" for support, never a stack trace.
- No `try?` to silence a failure, no empty `catch`, no force unwrap in production code (`CONVENTIONS.md` §3).
- Crash reporting captures the error type and trace id, not user content.

---

## 17. Lifecycle, background and offline

| Transition | Behaviour |
|---|---|
| Launch | Restore session → fetch `/v1/config` and `/v1/me` in parallel → show cached shell → open socket if authenticated |
| Foreground | Re-read `/v1/me`, permission statuses and config if stale; drain outbox; reconnect socket; refresh visible screen |
| Background | Close socket after a short grace period; persist drafts; uploads continue only via background `URLSession` |
| Memory warning | Drop image memory cache and decoded media; keep the database and outbox |
| Low storage | Refuse new captures with a clear message; offer cache cleanup; never delete the outbox silently |
| Network loss | Socket enters backoff; repositories serve cache with a stale marker; writes queue in the outbox |
| Network return | Drain outbox, refresh visible screen, reconnect socket with resume cursors |
| Permission revoked | The next feature use explains and routes to Settings; no crash |
| Token revoked elsewhere | 401 → refresh fails → sign-out with "session ended on another device" |
| OS update / restore | Database migrations run; a failed cache migration rebuilds the cache |

The app is usable read-only offline for cached content. It never claims a write succeeded while the write is still queued; queued items show a pending state and can be discarded by the user.

---

## 18. Configuration and feature flags

- `AppConfiguration` is built from `.xcconfig` files per configuration (`Debug`, `ClosedTest`, `Release`); no secrets in the bundle.
- `API_BASE_URL`, `REALTIME_URL`, `GOOGLE_IOS_CLIENT_ID` and `SENTRY_DSN` are public configuration values. No map key is needed; iOS uses MapKit and Android reads its style/tile source from configuration.
- Crash reporting is initialised through a thin `CrashReporter` wrapper. With no `SENTRY_DSN` it is a no-op; production requires a configured provider and must redact tokens, email and message bodies. The provider is activated at 18C (DEP-12).
- Feature capabilities arrive from `/v1/config` as booleans/enums keyed by capability, never as a flag table. The client caches them with an expiry and defaults to **off** for anything that changes data visibility or payments.
- A capability flag can hide a UI entry point; it can never authorise an action. The server enforces the same flag on the endpoint.
- Minimum-version enforcement: if `app_version < min_supported_version`, the app shows a blocking upgrade screen with a store link; the server also returns `426` on every authenticated route.

---

## 19. Accessibility and localisation

- Every interactive element has an accessibility label; icons without text are labelled from the string catalogue.
- Dynamic Type is supported through system text styles; no fixed font sizes in functional UI.
- VoiceOver order follows visual order; custom gestures have button equivalents.
- State is never conveyed by colour alone (`PLT-05`).
- Touch targets ≥ 44×44 pt.
- Strings live in `.xcstrings` catalogs; no concatenated sentences; plurals use the catalog's plural rules.
- Dates, times, distances and currency use `FormatStyle` with the user's locale; the **server** supplies absolute instants and local wall-clock recurrence, and the client never computes recurrence (`ADR-023`, `ADR-024`).
- The app supports `en` at launch and is structurally ready for more locales; layout is tested with a long pseudo-locale and a non-Latin script (`PLT-01`).
- Reduce Motion and Reduce Transparency are respected; functional animation is minimal by design (`EXC-08`).

---

## 20. Observability

- Structured `Logger` (OSLog) with a subsystem per module; no PII, tokens, coordinates or message bodies.
- A first-party analytics client batches `product_event` payloads (screen viewed, action completed, error code) with no free text; it flushes on background and respects the user's analytics consent where required.
- Crash reporting SDK is declared in the privacy manifest and initialised after consent where required; it must not collect the advertising identifier.
- Network requests carry `X-Request-Id` when retried so the server can correlate duplicates.
- A debug-only network inspector is compiled out of Release builds.

---

## 21. Testing

| Layer | Tool | What it must prove |
|---|---|---|
| Unit | Swift Testing | View models, mappers, error mapping, outbox ordering, cache eviction, permission state machine |
| Persistence | Swift Testing + GRDB in-memory/temp file | Migrations from each prior version, transaction atomicity, account wipe |
| Networking | `URLProtocol` stub | Auth refresh single-flight, retry rules, 401/403/404/409/422/429/426 mapping, decoding tolerance |
| Contract | Generated models + fixtures from `contracts/` | Every documented response decodes; unknown enum values survive |
| UI | XCUITest | Onboarding, login, event join, message send, report, account deletion — critical paths only |
| Accessibility | XCUITest + Accessibility Inspector | Labels, Dynamic Type, focus order on core flows |
| Manual device | Physical iPhone | Dual-camera supported and unsupported, permission denial, background upload, push, low storage |

- No test hits the real network. No test depends on wall-clock time; a `Clock` protocol is injected.
- Snapshot tests are not used for functional UI (they would encode styling that does not exist yet).
- A feature is not done on iOS until its repository, view model and error paths have tests at the layers above (`TESTING.md` §2).

---

## 22. Build configurations and dependencies

| Configuration | Bundle id | API | Signing | Use |
|---|---|---|---|---|
| Debug | `com.swolo.app.debug` | `http://localhost:3000` (simulator) or LAN IP | Development / free Personal Team | Local development and personal-device testing |
| Closed-test | `com.swolo.app.closedtest` | The API/realtime Quick Tunnel URLs | Development / free Personal Team for registered devices | Simulator, or a developer-owned device installed via Xcode; remote iOS testers wait for 18B/TestFlight |
| Release | `com.swolo.app` | `https://api.<primary-domain>` | Distribution (18B) | App Store, only after paid activation |

- `com.swolo.app` is a **provisional** identifier; it must be confirmed before the first App Store Connect record at 18B, because changing it after submission creates a second app (`Q-03`).
- The primary domain is not purchased (`Q-09`); every production host is a placeholder until 18B. Local/closed-test use localhost/LAN/tunnel URLs.
- **Free Personal Team** provisioning is sufficient for personal-device 18A testing; profiles expire after 7 days and APNs/associated domains/TestFlight require the paid programme at 18B (ADR-062, ADR-064).
- Environment B exposes the backend to remote testers but does **not** provide a free remote iOS install path: a free Personal Team cannot distribute an Ad Hoc build. Remote iOS testing is deferred to 18B; Android APKs and iOS simulator/registered-device runs cover 18A.
- No paid Apple Developer account is needed for Phase 2 or any local feature work.
- Swift packages are pinned by exact version in `Package.resolved` and updated in dedicated PRs.
- Approved dependency categories: Apple frameworks first; Google Sign-In; crash reporting; nothing else without an ADR-level reason and a privacy review (`CONVENTIONS.md` §7).
- SwiftLint and `swift-format` configurations are committed; warnings are errors in CI for the app targets.

---

## 23. Feature ownership by phase

| Phase | iOS work |
|---|---|
| 2 | Workspace, packages, configurations, CI build, `SwoloTestSupport`, skeleton composition root |
| 3 | Generated client integration, `/v1/config`, health, base error handling |
| 4 | `FeatureAuth`, `FeatureOnboarding`, `FeatureProfile` (own profile + privacy), `FeatureSettings` (sessions, deletion, export) |
| 5 | `FeatureVenues` map and search, manual location fallback |
| 6 | `FeatureDiscover` people search, recommendations, partner search |
| 7 | `FeatureCommunities` clubs and crews |
| 8 | `FeatureEvents` create, discover, RSVP, waitlist, attendance |
| 9 | `FeatureMessages` conversations, requests, attachments, realtime client |
| 10 | `FeatureFeed` posts, comments, reactions, media playback |
| 11 | `FeatureCheckIns`, `FeatureMoments` with dual/sequential capture |
| 12 | `FeatureTrainers` professional profile, services, booking |
| 13 | StoreKit 2 purchase flows, entitlement refresh, restore |
| 14 | Notification preferences, search UI, discovery home |
| 15 | `FeatureSafety` report/appeal/blocked lists; staff tooling is web-only and not in the app |
| 16 | Localisation, accessibility, lifecycle hardening, performance |
| 17 | Device matrix, UI tests, failure injection, performance measurement |
| 18A | Release configuration, privacy manifest, simulator/device E2E, signed archive preparation (no upload) |
| 18B | TestFlight/App Store Connect, APNs, review account and signed distribution |

---

## 24. Open items affecting iOS

| Item | Impact | Owner |
|---|---|---|
| Primary domain and links host (`Q-09`) | Universal links, API and realtime hosts — 18B | Owner |
| Final bundle identifier (`Q-03`) | App Store Connect record; changing later is expensive | Owner |
| Google iOS client id (DEP-06) | Google sign-in; email/password works without it | Owner |
| Apple Developer Program / APNs (DEP-03) | TestFlight and production push — 18B | Owner |
| Android map tile/style provider (DEP-07, DEP-20) | Production map coverage — 18C; local fixtures now. iOS uses MapKit | Owner |
| Crash reporting provider (DEP-12) | SDK choice and privacy manifest entry — 18C | Owner |
| Certificate pinning (`ADR-016`) | Only if rotation is rehearsed; otherwise no pinning | Engineering, 18C |
| Notification preview policy | Payload shape and privacy copy | Product, Phase 14 |

Nothing above blocks Phase 2: the project can be created with localhost/LAN hosts, local Android map fixtures and public client ids supplied later.
