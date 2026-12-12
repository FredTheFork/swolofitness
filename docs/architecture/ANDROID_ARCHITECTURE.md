# SWOLO — Android Application Architecture

| | |
|---|---|
| Status | Phase 1 architecture — accepted 2026-12-06; Phase 2 scaffold implements the structure |
| Last reviewed | 2026-12-06 |
| Authority | The Android application's module graph, layering, navigation, networking, persistence, platform services and test strategy |
| Companions | [`IOS_ARCHITECTURE.md`](IOS_ARCHITECTURE.md), [`BACKEND_ARCHITECTURE.md`](BACKEND_ARCHITECTURE.md), [`../API_SPECIFICATION.md`](../API_SPECIFICATION.md), [`../CONVENTIONS.md`](../CONVENTIONS.md) |
| Builds | Phase 2 (project skeleton), then every feature phase |

This specification defines the Android application's structure and contracts. It deliberately mirrors the **behaviour** of the iOS architecture while using the correct native mechanism on each platform. Divergence in request/response shape is a defect; divergence in implementation is expected (`ADR-001`).

---

## 1. Scope and non-negotiables

- Kotlin and Jetpack Compose only. No React Native, Flutter, Expo, Ionic, Capacitor, Cordova, Kotlin Multiplatform UI, PWA or WebView-hosted product surface (`EXC-03`, `EXC-04`, `PLT-00`).
- The backend is the source of truth. No client-side authorisation, price, capacity or entitlement decision (`AGENTS.md` R2).
- One contract: `contracts/openapi/swolo.v1.yaml` and `contracts/websocket/events.schema.json` (`AGENTS.md` R3–R4).
- Visual design comes from the shared `:core:ui` token and component layer (ADR-069): a forced dark scheme, the SWOLO type scale, 28 dp cards and the shared components. Feature modules do not invent colours, radii or type sizes.
- Every interaction performs a real, authorised, persisted operation (`AGENTS.md` R1).
- Accessibility, localisation and lifecycle correctness are structural (`PLT-01`, `PLT-05`, `PLT-06`).

---

## 2. Platform baseline

| Concern | Decision | Rationale |
|---|---|---|
| Language | Kotlin 2.x, explicit API mode in library modules | Stable coroutines/Compose toolchain |
| UI | Jetpack Compose + Material 3 with the SWOLO theme and shared components | Native, accessible, no XML layouts to maintain |
| `minSdk` | 26 (Android 8.0) | Broad coverage; `java.time` available without desugaring (`ADR-028`) |
| `compileSdk` / `targetSdk` | **36** (Android 16) | Play requires API 36 for new apps and updates since 2026-08-31 (verified 2026-12-06) |
| Build | Gradle with Kotlin DSL, version catalog, convention plugins in `build-logic` | One place to change compile settings for 30 modules |
| JDK | 17 toolchain | Required by the Android Gradle Plugin |
| DI | Hilt (KSP) | Standard, testable, no service locator |
| Async | Coroutines + Flow; `StateFlow` for UI state | Structured concurrency |
| Networking | Retrofit + OkHttp + kotlinx.serialization | Native, predictable, generated DTOs from the contract |
| Persistence | Room for cached read models; DataStore for preferences; Keystore-backed store for tokens | See §9–§10 |
| Pagination | Paging 3 with `RemoteMediator` for feeds and message history | Bounded pages, database-backed |
| Camera | CameraX, concurrent-camera probe, sequential fallback | Required by `CHK-07` |
| Location | Fused Location Provider, single current-location request only | `VEN-11`, `CHK-02`, `ADR-027` |
| Maps | MapLibre Native (Compose) with a configurable style/tile source | `VEN-04`, ADR-068; no Google Maps billing dependency |
| Push | Firebase Cloud Messaging | `NTF-01` |
| Background work | WorkManager for uploads and outbox drain | Survives process death; no polling service |
| Images | Coil (Compose) with a bounded memory/disk cache | Standard, no custom decoder |
| Analytics | First-party event batch + crash reporting SDK; no advertising identifier | Privacy declaration must stay true |

**Deliberately not used**: XML layouts, Fragments for new screens, Navigation XML graphs, LiveData-first architecture, `AsyncTask`, RxJava, EventBus, `EncryptedSharedPreferences` (the Jetpack Security crypto library is deprecated), any WebView product surface, any advertising or attribution SDK.

---

## 3. Gradle module structure

```
apps/android/
  settings.gradle.kts
  build.gradle.kts
  gradle/libs.versions.toml
  build-logic/                       # convention plugins: android-app, android-library, compose, hilt, feature
  app/                               # application id, MainActivity, root NavHost, Hilt app
  core/
    model/                           # domain types shared across features (IDs, money, geo band)
    common/                          # Result, AppError, dispatchers, clock
    network/                         # Retrofit, OkHttp, auth interceptor, error mapping, DTO mappers
    database/                        # Room databases, DAOs, migrations
    datastore/                       # preferences, session metadata, config cache
    crypto/                          # Keystore-backed token cipher
    platform/                        # location, camera, push, permission, connectivity
    navigation/                      # route contracts, Navigator interface, deep-link parsing
    ui/                              # SWOLO theme tokens and shared components (ADR-069)
    analytics/                       # first-party event batching
    testing/                         # fakes, fixtures, test dispatchers, MockWebServer helpers
  feature/
    auth/ onboarding/ profile/ settings/ safety/
    venues/ discover/ communities/ events/ messages/ feed/ checkins/ moments/ trainers/
```

### 3.1 Dependency rules (enforced at Phase 2)

1. `:app` depends on every feature; **features never depend on other features**.
2. A feature depends on `:core:*` only.
3. `:core:*` modules never depend on `:feature:*` or `:app`.
4. `:core:ui` has no networking, database or business logic.
5. Navigation destinations are **route contracts** in `:core:navigation`; features expose an entry composable that `:app` registers. A feature never imports another feature's screen.
6. `:core:network` contains no screen-specific repository; repositories live in features or in the core module that owns the shared state (`session`, `config`).
7. Convention plugins enforce Compose/Hilt/KSP configuration so modules cannot drift.

A cycle or feature-to-feature import fails the build (Gradle dependency rules + a `checkArchitecture` task).

---

## 4. Layering inside a feature

```
feature/events/
  src/main/kotlin/app/swolo/feature/events/
    api/            EventsEntry.kt, EventsDestination.kt      # registered by :app
    presentation/   EventListScreen.kt, EventListViewModel.kt, EventDetailScreen.kt
    domain/         EventRepository.kt (interface), JoinEventUseCase.kt, Event.kt
    data/           RemoteEventRepository.kt, EventDao.kt, EventEntity.kt, EventMapper.kt
    di/             EventsModule.kt
```

**Rules**

- Composables are stateless and receive `UiState` + lambdas; no repository or network access.
- A `@HiltViewModel` exposes a single `StateFlow<UiState>` and a `Flow<UiEvent>` (or `Channel`) for one-shot effects (navigation, snackbar).
- UI state is immutable; updates happen in the view model on `viewModelScope`.
- Repositories return domain models, never DTOs or Room entities.
- Client validation is UX only; the server re-validates (`AGENTS.md` R2).
- No business logic in `NavHost`, `Application`, `Activity` or a composable.
- State that must survive process death goes through `SavedStateHandle` or a persisted draft, not a global singleton.

### 4.1 UI state model

```kotlin
sealed interface UiState<out T> {
    data object Loading : UiState<Nothing>
    data class Content<T>(val data: T, val stale: Boolean = false) : UiState<T>
    data class Empty(val reason: EmptyReason) : UiState<Nothing>
    data class Error(val error: AppError, val cached: T? = null) : UiState<Nothing>
}
```

Every screen renders loading, content, empty and error states, plus a stale-content state (`PRODUCT_SPECIFICATION.md` §24). A spinner that cannot resolve is a defect.

---

## 5. Navigation and deep linking

### 5.1 Shape

- Single `MainActivity` with `enableEdgeToEdge()`; one `NavHost`.
- Five bottom destinations: **Home**, **Discover**, **Communities**, **Messages**, **Profile**. Events open inside the Home/Discover/Communities graphs.
- Type-safe routes with kotlinx.serialization:

```kotlin
@Serializable data object HomeRoute
@Serializable data class ProfileRoute(val handle: String)
@Serializable data class EventRoute(val id: String)
@Serializable data class ConversationRoute(val id: String)
@Serializable data class ReportRoute(val targetType: String, val targetId: String)
```

- `NavHost(startDestination = HomeRoute)`; each tab is a nested graph with its own back stack. Tapping a tab restores its stack; re-tapping the selected tab pops to its root.
- `Navigator` is an interface in `:core:navigation`, implemented by `AppNavigator` in `:app`. Features call the interface; they do not know the graph.
- Modals are separate destinations (`dialog`/`bottomSheet` routes) rather than state flags, so back handling is uniform.
- Predictive back is enabled (`android:enableOnBackInvokedCallback="true"`); custom back handling must not break the system animation.
- The auth gate is a root-level state, not a modal over the app:

```kotlin
sealed interface AppPhase {
    data object Launching : AppPhase
    data object Unauthenticated : AppPhase
    data class Onboarding(val step: OnboardingStep) : AppPhase
    data object Authenticated : AppPhase
}
```

### 5.2 Deep links

| Source | Mechanism |
|---|---|
| App link | `intent-filter` with `android:autoVerify="true"` for `https://<links-host>/...`; `navDeepLink<EventRoute>(basePath = "/e")` |
| Push | `PendingIntent` carrying the same URI; `NotificationRouter` maps payload → route |
| In-app share | `ShareCompat.IntentBuilder` with the universal link |
| Cold start | `MainActivity` receives the intent; `AppNavigator` queues it until `AppPhase.Authenticated` |

- The parser accepts only the known host and known path prefixes; anything else opens Home.
- Routes carry identifiers only; the destination fetches through the normal authorisation path.
- A link to a private or deleted object resolves to a concealed state, never to an empty screen or a crash.
- App Links verification depends on the domain (blocked on `Q-09`); until then, debug builds use a custom scheme **only in debug**, never in release.

### 5.3 State restoration

- `SavedStateHandle` holds screen arguments and transient form state; `rememberSaveable` holds scroll/selection state.
- Drafts (post, comment, message) are written to the state database so process death does not lose user input.
- The selected tab and back stack are saved by Navigation; a restored route whose resource is gone is replaced by the parent with a notice.

---

## 6. Session and authentication

### 6.1 Token model

- Access token: 15-minute JWT, **memory only**.
- Refresh token: opaque, 30 days, encrypted with an Android Keystore key, persisted in DataStore, rotated on every refresh (`ADR-008`).
- Device id: generated once, Keystore-encrypted, sent with refresh and device registration.
- A `SessionManager` singleton serialises refresh with a `Mutex`; concurrent 401s wait for one refresh. On failure it emits `SessionEvent.SignedOut(reason)` and the root gate returns to `Unauthenticated`.

```kotlin
@Singleton
class SessionManager @Inject constructor(
    private val tokenStore: TokenStore,
    private val authApi: AuthApi,
    private val clock: Clock,
) {
    private val mutex = Mutex()
    @Volatile private var accessToken: String? = null
    suspend fun validAccessToken(): String
    suspend fun refreshIfNeeded()
    suspend fun signOut(everywhere: Boolean)
}
```

### 6.2 Flows

| Flow | Endpoint | Native requirement |
|---|---|---|
| Register | `POST /v1/auth/register` | Email, password, DOB, locale, timezone; DOB never returned (`IDN-09`) |
| Verify email | `POST /v1/auth/verify-email` | App Link into the app; resend cooldown |
| Login | `POST /v1/auth/login` | Enumeration-safe copy |
| Google | Credential Manager / Google Identity → ID token → `POST /v1/auth/google` | No WebView; no browser redirect |
| Apple | `POST /v1/auth/apple` | Apple sign-in on Android is offered only if the flow is native and complete; otherwise it is not shown on Android (parity is of capability, not of identity provider) |
| Refresh | `POST /v1/auth/refresh` | Single-flight via `Mutex`; 401 on refresh is terminal |
| Logout | `POST /v1/auth/logout` | Clear token store, database, image cache, WorkManager jobs; unregister push token |
| Password reset | `POST /v1/auth/password/forgot` / `reset` | App Link; single-use token |
| Account deletion | `POST /v1/me/delete` | Re-authentication; explicit consequences; 30-day grace with immediate option; wipe local data on completion (`IDN-11`) |

- Google sign-in is required on Android; Apple sign-in is an iOS store obligation, not an Android one. The backend supports both identities on either platform, so a user who registered with Apple on iOS can sign in on Android **only** through a flow Apple permits; if that flow is not available natively, the account remains usable on iOS and the Android UI explains the limitation rather than offering a broken button.
- The app never stores a password, never logs a token, and never puts a token in a URI.
- `BiometricPrompt` is required before viewing the session list and before account deletion, not for ordinary requests.

### 6.3 Account state

`GET /v1/me` returns `account_status` and entitlements. The shell reacts exactly as specified for iOS: restricted shows a banner; suspended/banned shows a read-only shell with appeal entry; deactivated explains reactivation; deleted wipes local data. The client re-reads `/v1/me` on every foreground and never assumes a restriction has expired.

---

## 7. Networking layer

### 7.1 Composition

```
Feature repository
   ↓
Retrofit service (generated DTOs)
   ↓
OkHttp
   ├── HeaderInterceptor          # platform, client version, language, request id
   ├── AuthInterceptor            # bearer token from SessionManager
   ├── TokenAuthenticator         # 401 → single-flight refresh → retry once
   ├── RetryInterceptor           # idempotent reads: 429/5xx with backoff
   ├── RedactingLogger            # debug only; never bodies/headers with tokens
   └── CallTimeout / ConnectionPool
```

- Retrofit services use `suspend` functions and return `Response<T>` where the error body is needed; otherwise a typed `ApiResult<T>` wrapper.
- kotlinx.serialization is configured with `ignoreUnknownKeys = true`, `explicitNulls = false`, and a custom `JsonContentPolymorphicSerializer` for event envelopes.
- Problem responses (`application/problem+json`) are parsed into `ProblemDetails` and mapped by `ErrorMapper`.
- All requests send `X-Platform: android`, `X-Client-Version`, `Accept-Language`; writes required by the contract send `Idempotency-Key`.
- Retry policy matches iOS: GET/idempotent only, maximum two retries, honour `Retry-After`, jittered exponential backoff. A non-idempotent write is retried only with an idempotency key.
- `TokenAuthenticator` runs on an OkHttp thread; it uses `runBlocking` around the `Mutex`-guarded refresh. This is the one sanctioned blocking bridge, documented in code.
- Response caching: OkHttp's HTTP cache is **not** the source of truth; Room is. Conditional requests are driven by stored ETags in the repository.
- Timeouts: 15 s connect/read for JSON, 60 s for media metadata; uploads run in WorkManager, not through the API client's default timeouts.

### 7.2 Configuration endpoint

`GET /v1/config` returns minimum supported version, capability flags, upload limits, message edit window, supported locales, the realtime URL and the resolved MapLibre `map_style_url`. Cached in DataStore for 15 minutes; re-fetched on foreground when stale. Flags gate UI only.

---

## 8. Repositories and cache policy

| Data | Store | Freshness | Notes |
|---|---|---|---|
| Taxonomy | Room | 24 h + ETag | Rendered from the server tree; no activity enum (`ACT-06`) |
| Own profile / privacy | Room + memory | On mutation, on foreground | Replaced on every successful write |
| Other profiles | Room | 5 min | Purged on sign-out |
| Feed pages | Room + Paging 3 | 2 min per page | `RemoteMediator` appends; no full-history fetch |
| Venue detail | Room | 24 h | Map tiles are the map SDK's concern |
| Event detail | Room | 60 s | Capacity re-read before enabling join |
| Conversations / messages | Room | Live + fetch | Offline reading while signed in only |
| Notifications | Room | 60 s | Read state reconciled with the server |
| Search results | Memory | Session | Never persisted |
| Entitlements | Memory + DataStore | Foreground and post-purchase | Access still server-side |

**Rules**

1. Repositories are the only components that know both Room and Retrofit.
2. Cached data never authorises an action; every mutation is server-validated.
3. On sign-out/account switch/deletion: clear the cache database, token store, image cache, WorkManager queue and DataStore user keys. A shared device must not leak the previous account.
4. Room writes that back a screen happen in a transaction, and the UI observes the database (single source of truth for display).
5. Paging uses `RemoteMediator` with a server cursor stored per feed scope; a refresh replaces the first page and reconciles deleted rows.

---

## 9. Local persistence

Two Room databases, deliberately separated:

| Database | Contents | Migration policy |
|---|---|---|
| `swolo-cache.db` | Read models: profiles, venues, events, clubs, crews, posts, conversations, messages, notifications, taxonomy | Destructive recreation allowed on schema change — it is derived data |
| `swolo-state.db` | `outbox`, `upload_job`, `draft`, `sync_state` | Explicit, tested Room migrations; never destructive |

- Room entities are cache-shaped (denormalised for display), not a mirror of the server schema. Server-side normalisation is the backend's concern.
- `swolo-cache.db` is excluded from backup (`android:allowBackup="false"` for the cache, or a backup rule that excludes it); message content must not end up in a cloud backup the user did not choose.
- `swolo-state.db` is included in the outbox's own consistency guarantees; drafts are excluded from backup unless the user opts in.
- Room schema JSON is exported and committed; `fallbackToDestructiveMigration` is forbidden for `swolo-state.db` and allowed only for `swolo-cache.db`.
- Database work runs on `Dispatchers.IO`; the main thread never touches Room.
- A maximum cache size is enforced by periodic eviction (oldest read models first, never the outbox).

### 9.1 Outbox and WorkManager

- A mutation is written to `outbox` **before** the network call, with a UUIDv4 idempotency key and a serialised request body.
- `OutboxWorker` (unique work, `ExistingWorkPolicy.KEEP`, network constraint) drains in creation order per aggregate.
- Retry uses WorkManager backoff with jitter; permanent 4xx failures move to `failed` and surface in the UI with the server's reason.
- Uploads are separate `UploadWorker` jobs with foreground notification for long transfers (`dataSync` foreground service type declared in the manifest). Progress is written to `upload_job` so the UI can observe it after process death.
- WorkManager is not a scheduler for product features; it exists for delivery of user intent, not for polling the server.

---

## 10. Secure storage (Android Keystore)

| Item | Mechanism |
|---|---|
| Refresh token | AES-256-GCM ciphertext in DataStore, key in Android Keystore (`KeyGenParameterSpec`, `setUserAuthenticationRequired(false)`, `setRandomizedEncryptionRequired(true)`) |
| Device id | Same cipher, separate DataStore key |
| Session metadata | DataStore (non-secret: platform, app version, last refresh) |

- The Keystore key is generated on first use and never leaves the keystore; the app stores only IV + ciphertext.
- StrongBox is used when `KeyStore` reports it available, with a graceful fallback to the TEE-backed keystore.
- The app does **not** use `androidx.security:security-crypto` (`EncryptedSharedPreferences`/`EncryptedFile`); the library is deprecated and its replacement is a small, auditable cipher wrapper.
- `android:allowBackup="false"` for the app's secret-bearing data; `android:fullBackupContent` explicitly excludes the token store.
- Tokens never appear in logs, crash reports, analytics, intents, notifications or screenshots. `FLAG_SECURE` is applied to screens showing account security details, not to the whole app.
- Sign-out deletes the Keystore alias and the ciphertext; a reinstall generates a new key.

---

## 11. Permission services

```kotlin
enum class SwoloPermission { LocationWhenInUse, Camera, Notifications, PhotoPicker }

@Singleton
class PermissionService @Inject constructor(@ApplicationContext private val context: Context) {
    fun status(permission: SwoloPermission): PermissionStatus
    suspend fun request(permission: SwoloPermission): PermissionStatus
}
```

| Permission | Manifest | Requested when | Denial path |
|---|---|---|---|
| `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION` | Yes, foreground only | "Near me", check-in, distance filter | Manual city/postcode/venue search remains (`VEN-05`) |
| `CAMERA` | Yes | Moments capture, post capture, verification upload | System photo picker remains |
| `POST_NOTIFICATIONS` (API 33+) | Yes | After a user action that implies notifications | In-app inbox still works |
| Photo library | **No permission** | — | Use the Android photo picker (`PickVisualMedia`), which needs no storage permission |
| `READ_MEDIA_IMAGES` / `READ_EXTERNAL_STORAGE` | **Not requested** | — | Photo picker only |
| `ACCESS_BACKGROUND_LOCATION` | **Never declared** | — | — |
| `AD_ID` | **Never declared** | — | No advertising SDK |

- Requesting a permission uses the Activity Result API from a composable-scoped launcher; a denied request shows rationale and a Settings route when `shouldShowRequestPermissionRationale` is true.
- A permanently denied permission (`Don't ask again`) routes to app settings with an explanation; it never loops the system dialog.
- Location permission is requested with a pre-prompt that names the feature; the app works fully without it.
- The manifest contains no background-location, contacts, SMS, call-log or advertising-ID permissions. A CI check diffs the merged manifest against an allow-list at Phase 2.

---

## 12. Camera and Moments capture

### 12.1 Capability model

```kotlin
sealed interface CaptureMode {
    data object Dual : CaptureMode
    data object Sequential : CaptureMode
}

interface CameraCapabilityProbe {
    fun supportedModes(): Set<CaptureMode>
}
```

- Concurrent capture uses CameraX `CameraProvider.availableConcurrentCameraInfos`, which returns the supported front/back combinations. Support is derived from that list, never from a device-model allow-list.
- A combination must contain one `LENS_FACING_FRONT` and one `LENS_FACING_BACK`; otherwise dual capture is unavailable.
- When dual is unsupported, disconnected, or fails to bind, the flow falls back to **sequential**: capture one lens, then the other, in one Moment session with a visible step indicator and a bounded window. This is a first-class path (`CHK-07`), never an error dialog.
- The probe result is cached per process but re-checked if camera availability changes (another app holding the camera, thermal shutdown).

### 12.2 Session management

- CameraX with `ProcessCameraProvider`, `PreviewView` (one per lens for dual), `ImageCapture` per lens, bound to the `LifecycleOwner`.
- Bind on `ON_START`, unbind on `ON_STOP`; never keep the camera open in the background.
- Handle `CameraUnavailableException`, `ImageCaptureException`, `IllegalArgumentException` from binding, and initialization failures with a retry and the sequential fallback.
- Capture writes to app-private storage; EXIF orientation is respected by the image loader and stripped server-side.
- Flash/torch default off; front-camera mirroring follows the preview.
- Rotation is handled by CameraX target rotation; the activity is not locked to portrait.
- No audio in Moments v1; video posts use the system picker or a recording mode added in Phase 10.

### 12.3 Moment session rules

1. Camera opens only after an explicit tap (`CHK-08`).
2. A `MomentDraft` (files, lens labels, prompt id, timestamps) is persisted in `swolo-state.db` so process death does not lose the capture.
3. Retake replaces the affected lens; "retake both" resets the session.
4. Publishing uploads through the media pipeline and sends `capture_mode` = `dual` or `sequential` so the backend can label it truthfully.
5. The camera is released when the sheet closes or the app backgrounds.

---

## 13. Location

```kotlin
interface LocationProvider {
    suspend fun currentFix(accuracy: LocationAccuracy, timeout: Duration): Coordinate
}
```

- `FusedLocationProviderClient.getCurrentLocation(...)` with `Priority.PRIORITY_BALANCED_POWER_ACCURACY` for discovery and `PRIORITY_HIGH_ACCURACY` only for a check-in proximity check; a `CancellationToken` enforces the timeout.
- Never `requestLocationUpdates` for product features; never a foreground service for location; never `ACCESS_BACKGROUND_LOCATION` (`ADR-027`).
- Handle `LocationAvailability` and `SettingsClient` prompts: if location is off system-wide, offer to open settings and keep manual search working.
- A fix is used once and discarded; no location history is written to disk.
- Reverse geocoding goes through `GET /v1/places/reverse`, so both platforms share one provider and one attribution path.
- Distances shown to users come from the server as coarse bands (`VEN-12`); the client never computes or displays precise distance to another user.

---

## 14. Push notifications

- FCM token retrieved on first authenticated launch and on `onNewToken`; sent to `POST /v1/devices` with platform, app version, locale, timezone.
- `POST_NOTIFICATIONS` requested after a user action that implies notifications; denial leaves the in-app inbox intact.
- `SwoloMessagingService.onMessageReceived` maps the payload to a notification; payloads are routing data only (`type`, ids), never content that bypasses visibility checks.
- Notification channels (created at app start, stable ids):
  - `messages` (high),
  - `events` (default),
  - `communities` (default),
  - `social` (low),
  - `account_security` (high, not user-disableable),
  - `marketing` **does not exist in v1**.
- `PendingIntent` uses `FLAG_IMMUTABLE | FLAG_UPDATE_CURRENT` and a unique request code per notification.
- Deep link: the intent carries an App Link URI; `NotificationRouter` resolves it and the root gate queues it until authenticated.
- Foreground: no duplicate notification for the conversation currently open; the app suppresses the tray notification only for the active thread, while the server still records the notification.
- Logout unregisters the token (`DELETE /v1/devices/{id}`) and deletes local notification state.
- No silent-push polling loop; realtime delivery uses the WebSocket (`MSG-06`).

---

## 15. Media upload

- `POST /v1/media/uploads` → presigned ticket; the client validates type/size against `/v1/config` before requesting.
- File is copied to app-private storage, SHA-256 computed while streaming, then an `UploadWorker` is enqueued with a unique name per `media_id`.
- `UploadWorker` uses OkHttp directly against the presigned URL (not the API client), reports progress to `upload_job`, and retries with backoff on network/5xx failures.
- Long uploads run as a foreground worker with a `dataSync` notification; the manifest declares `FOREGROUND_SERVICE_DATA_SYNC` (API 34+ requirement).
- On success, `POST /v1/media/{id}/complete`; processing is observed by polling `GET /v1/media/{id}` with backoff or the `media.ready` socket event. The UI never reports "uploaded" before the API confirms.
- Failure recovery: the worker restarts with a fresh ticket if the original expires; the user sees a retry action, not a silent loss.
- Android 15+ 16 KB page-size compatibility must be verified for the app's native dependencies (Firebase, Google Sign-In) **before the first submission**, not only by the 2027-02-01 deadline: new apps targeting Android 15+ have required it since 2025-11-01, and all apps targeting Android 14+ from 2027-02-01 (verified 2026-12-06).

---

## 16. Error management

```kotlin
sealed interface AppError {
    data object Offline : AppError
    data object Timeout : AppError
    data object Unauthenticated : AppError
    data class Forbidden(val code: String?) : AppError
    data object Concealed : AppError
    data class Conflict(val code: String, val detail: String?) : AppError
    data class Validation(val fields: List<FieldError>) : AppError
    data class ModerationRejected(val reason: String?) : AppError
    data class RateLimited(val retryAfter: Duration) : AppError
    data class UpgradeRequired(val minVersion: String) : AppError
    data object DependencyUnavailable : AppError
    data class Server(val traceId: String?) : AppError
    data object Decoding : AppError
    data object Cancelled : AppError
    data class PermissionDenied(val permission: SwoloPermission) : AppError
    data object LocationUnavailable : AppError
}
```

- `ErrorMapper` is the only place that inspects HTTP status and problem codes.
- Presentation mirrors iOS: inline field errors, snackbar for recoverable conflicts, full-screen state for upgrade/auth/terminal account states, retry for transient failures.
- `Cancelled` is never surfaced.
- Every error carries a `traceId` when supplied; the error screen offers "copy reference".
- No swallowing exceptions, no empty `catch`, no `!!` in production code (`CONVENTIONS.md` §4).
- Crash reporting records the error type and trace id, not user content.

---

## 17. Lifecycle, background and offline

| Transition | Behaviour |
|---|---|
| Launch | `Application` creates Hilt graph; `MainActivity` restores session → fetch `/v1/config` and `/v1/me` → show cached shell → connect socket if authenticated |
| Foreground | Re-read `/v1/me`, permission statuses and stale config; drain outbox; reconnect socket; refresh visible screen |
| Background | Close socket after a grace period via `ProcessLifecycleOwner`; persist drafts; WorkManager continues uploads |
| Process death | Navigation restores from saved state; drafts and outbox survive; no in-memory-only screen state |
| Configuration change | ViewModels survive; composables recompose; camera rebinds; no duplicate network calls |
| Low memory | Image cache trimmed (`onTrimMemory`); database and outbox untouched |
| Low storage | Refuse new captures with a clear message; offer cache cleanup; never delete the outbox silently |
| Network loss | Socket backs off; repositories serve Room data as stale; writes queue |
| Network return | Outbox drains, visible screen refreshes, socket reconnects with resume cursors |
| Permission revoked | Next use explains and routes to Settings; no crash |
| Token revoked elsewhere | 401 → refresh fails → sign-out with "session ended on another device" |
| Battery saver / Doze | WorkManager respects constraints; realtime socket may be suspended by the OS and reconnects on foreground |

The app is usable read-only offline for cached content. A queued write is shown as pending and can be discarded; the app never claims it reached the server.

---

## 18. Configuration and feature flags

- `buildConfigField`s from Gradle properties: `API_BASE_URL`, `REALTIME_URL`, `GOOGLE_WEB_CLIENT_ID`, `MAP_STYLE_URL`, optional FCM config. No Google Maps key is required; MapLibre reads the style/tile source from configuration.
- Crash reporting is initialised through a thin `CrashReporter` wrapper. With no DSN it is a no-op; production requires a configured provider and redacts tokens, email and message bodies. The provider is activated at 18C (DEP-12).
- Build types: `debug` (`applicationIdSuffix = ".debug"`), `closedTest` (`applicationIdSuffix = ".closedtest"`), `release` (`applicationId = "com.swolo.app"` — provisional, `Q-03`).
- Release enables R8, resource shrinking and a baseline profile; mapping files are uploaded to Play.
- `/v1/config` capabilities are cached in DataStore and default to off for anything affecting visibility or payments. A flag hides UI; the server enforces the same state.
- Minimum-version enforcement: a blocking upgrade screen with a Play link; the server also returns `426`.
- Remote config must never be able to enable a capability that the shipped build does not implement.

---

## 19. Accessibility and localisation

- TalkBack labels on every interactive element; icons without text use `contentDescription` from `strings.xml`; purely decorative content is `null`.
- `fontScale` is respected; no fixed `sp` values that ignore the system setting; layouts reflow at 200% text size.
- Minimum touch target 48×48 dp; `Modifier.semantics` for custom components.
- State is not conveyed by colour alone (`PLT-05`); error/empty/loading states are announced.
- Strings in `strings.xml`, plurals in `<plurals>`, no concatenation; formatting uses `DateTimeFormatter`/`NumberFormat` with the user's locale.
- Per-app language via `AppCompatDelegate.setApplicationLocales` (Android 13+) and a locale picker in Settings; `en` at launch, infrastructure ready for more (`PLT-01`).
- RTL layouts use `start`/`end` padding and mirror correctly.
- Edge-to-edge is handled with `WindowInsets`; no content under the status/navigation bars.
- Predictive back, TalkBack focus order and keyboard navigation are checked on core flows.

---

## 20. Observability

- Timber-style facade over `Log` with a release tree that drops debug logs; no PII, tokens, coordinates or message bodies.
- First-party analytics batches `product_event` payloads (screen viewed, action completed, error code) with no free text; flushed on background and respecting consent.
- Crash reporting SDK is declared in the Play Data safety form; it must not collect the advertising identifier.
- Network failures log method, path template, status, duration and trace id only.
- `StrictMode` is enabled in debug for disk/network on the main thread; violation crashes are fixed, not suppressed.

---

## 21. Testing

| Layer | Tool | What it must prove |
|---|---|---|
| Unit | JUnit 5 + Turbine | View models, mappers, error mapping, outbox ordering, cache eviction |
| Persistence | Room in-memory/temp file + JUnit | Migrations for `swolo-state.db`, transaction atomicity, account wipe |
| Networking | MockWebServer | Auth refresh single-flight, retry rules, problem mapping, duplicate suppression |
| Contract | Generated DTOs + fixtures from `contracts/` | Every documented response decodes; unknown enum values survive |
| UI | Compose UI test | Onboarding, login, event join, message send, report, deletion — critical paths |
| Accessibility | Compose semantics + Accessibility Scanner | Labels, touch targets, font scale on core flows |
| Performance | Macrobenchmark + baseline profile | Cold start, list scroll, frame timing on a mid-tier device |
| Manual device | Physical Android device | Concurrent camera supported and unsupported, permission denial, Doze, low RAM, OEM camera quirks |

- No test hits the real network; `MockWebServer` or a fake repository is used.
- Time is injected via a `Clock`; no test depends on the wall clock.
- A feature is not done on Android until its repository, view model and error paths have tests at the layers above (`TESTING.md` §2).

---

## 22. Build configurations and dependencies

| Build type | Application id | API | Signing | Use |
|---|---|---|---|---|
| `debug` | `com.swolo.app.debug` | `http://10.0.2.2:3000` (emulator) or LAN IP | Debug keystore | Local development |
| `closedTest` | `com.swolo.app.closedtest` | Quick Tunnel API/realtime URLs | Local release keystore | Signed APK for authorised testers |
| `release` | `com.swolo.app` | `https://api.<primary-domain>` | Play upload key (18B) | Play production only after 18B |

- `com.swolo.app` is a **provisional** application id, to be confirmed before the first Play Console record at 18B (`Q-03`).
- Domains are placeholders until `Q-09` is answered; local/closed-test use localhost/LAN/tunnel URLs.
- Versions are pinned in `gradle/libs.versions.toml`; upgrades are dedicated PRs with a changelog note.
- Approved dependency categories: AndroidX/Compose, Hilt, Retrofit/OkHttp/kotlinx.serialization, Room, Paging, Coil, CameraX, Play Services location, MapLibre, Firebase Messaging (optional), crash reporting. Anything else needs a recorded reason and a privacy review (`CONVENTIONS.md` §7).
- ktlint + detekt are committed and blocking; `-Werror` for the modules where warnings indicate real defects.
- `assembleRelease` is reproducible and minified. 18A signs a release APK with a locally held keystore for direct install; Play upload signing waits for 18B. No signing material is committed.
- No Play Console account or full-distribution fee is needed for Phase 2 or 18A.

---

## 23. Feature ownership by phase

| Phase | Android work |
|---|---|
| 2 | Gradle multi-module project, convention plugins, Hilt, CI `assembleDebug`, `core:testing` |
| 3 | Generated DTO integration, `/v1/config`, health, base error handling |
| 4 | `feature:auth`, `feature:onboarding`, `feature:profile` (own profile + privacy), `feature:settings` (sessions, deletion, export) |
| 5 | `feature:venues` map and search, manual fallback |
| 6 | `feature:discover` people search, recommendations, partner search |
| 7 | `feature:communities` clubs and crews |
| 8 | `feature:events` create, discover, RSVP, waitlist, attendance |
| 9 | `feature:messages` conversations, requests, attachments, realtime client |
| 10 | `feature:feed` posts, comments, reactions, media playback |
| 11 | `feature:checkins`, `feature:moments` with concurrent/sequential capture |
| 12 | `feature:trainers` professional profile, services, booking |
| 13 | Play Billing purchase flows, entitlement refresh, restore |
| 14 | Notification preferences, search UI, discovery home |
| 15 | `feature:safety` report/appeal/blocked lists; staff tooling is web-only |
| 16 | Localisation, accessibility, lifecycle hardening, performance |
| 17 | Device matrix, UI tests, failure injection, baseline profile |
| 18A | Signed release APK, direct install/upgrade, Data safety draft, review account dry run (no Play upload) |
| 18B | Play Console, upload key/AAB, testing tracks, review account and store billing |

---

## 24. Open items affecting Android

| Item | Impact | Owner |
|---|---|---|
| Primary domain and App Link host (`Q-09`) | App Links verification, API and realtime hosts | Owner |
| Final application id (`Q-03`) | Play Console record; changing later creates a second app | Owner |
| MapLibre tile/style provider (DEP-07, DEP-20) | Production map coverage — 18C; local fixtures now | Owner |
| Places provider (DEP-06) | Licensed place search — 18C; fixture now | Owner |
| Firebase project (DEP-05) | Optional FCM; in-app/log adapter works without it | Owner |
| Play Console account (DEP-04) | 18B testing tracks, billing products, Data safety | Owner |
| Crash reporting provider (DEP-12) | SDK and Data safety entry — 18C | Owner |
| 16 KB page-size verification | Required for new Android 15+ apps now; all Android 14+ apps from 2027-02-01 | Engineering, Phase 2 and 18 |
| Apple sign-in on Android | Only if a native, policy-compliant flow exists; otherwise not offered | Product/engineering, Phase 4 |

Nothing above blocks Phase 2: the project can be created with localhost/LAN hosts, MapLibre fixtures, a local keystore and no Firebase project until Phase 14.
