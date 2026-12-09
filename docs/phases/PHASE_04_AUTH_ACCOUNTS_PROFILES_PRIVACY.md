# Phase 4 — Authentication, Account Management, Profiles and Privacy

| | |
|---|---|
| Status | Backend and both native apps implemented; Android compiles/tests, iOS build unavailable on this host |
| Started / completed | 2026-12-07 |
| Brief | Owner Phase 4 prompt: identity, onboarding data, profiles, privacy, account management and native integration |
| Supersedes | None |

## 1. Delivered

### Backend

- Email registration with Argon2id, 18+ date-of-birth gate, consents and device registration.
- Single-use, hashed email verification and password-reset tokens; reset revokes sessions.
- Login, access-token JWT, rotating opaque refresh tokens with HMAC storage and reuse detection.
- Logout, logout-all, session listing/revocation and account recovery by sign-in after deactivation.
- Apple/Google native token verification with issuer, audience, expiry and nonce checks; endpoints return `503 provider_not_configured` until client IDs are supplied.
- Profile read/update, username history, activity interests, training preferences, availability, favourite venues, privacy settings and profile sections.
- Account export, notification preferences, consent GET/PUT, deactivation, scheduled/immediate deletion and the Google Play external deletion page/endpoint.
- Deletion erases dependent product data, media objects, sessions/devices, provider links and DOB; retains only the pseudonymous tombstone and legal/safety/financial records.

### Native

- **iOS:** `SwoloSession` package with Keychain storage, API client, actor-based session manager, refresh rotation, deep links and state stream. The app target now has real SwiftUI login, registration, a verification gate with resend/check actions, recovery, onboarding, profile/privacy and account-settings screens over the same API. The app compiles and launches in hosted CI; the tests are written but not run in CI.
- **Android:** `feature:auth` with Keystore AES-GCM storage, OkHttp API client, mutex-guarded `SessionManager`, deep links, Hilt bindings and six unit tests. Compose screens now implement login, registration, recovery, onboarding, profile/privacy and account settings; `:app:compileDebugKotlin` and the auth test task pass.

## 2. Verification

| Check | Result |
|---|---|
| Auth/account/profile/deletion integration suite | 26/26 pass against PostgreSQL/PostGIS and Redis |
| Android auth unit tests | 6/6 pass |
| Android debug build | Pass |
| iOS simulator build/launch | **Pass in hosted CI** (run 48305517948); XCTest not run |
| Native login/onboarding/profile screens | **Implemented; compile-checked on Android only** |

## 3. Known gaps

- Apple/Google live sign-in requires owner-provided native client IDs and provider configuration.
- iOS has not been compiled or run; no simulator/device acceptance pass exists for either platform.
- Onboarding collects display name, username, bio, location, timezone, optional activity interests, a searched preferred facility and training/community/social preferences. Availability-window editing remains outside onboarding and lives in Discover.
- The profile screen supports avatar upload/display through the signed media pipeline, and training preferences and privacy settings are editable; profile section detail pages are still minimal.
- No device/instrumentation run, push delivery, email deliverability or store submission.
- Legal review of age assurance, retention and privacy copy remains an 18B gate.
