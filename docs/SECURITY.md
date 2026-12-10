# SWOLO — Security

| | |
|---|---|
| Status | Phase 3–6 authentication, session, profile, venue/discovery and matching controls implemented and locally verified; later-phase controls remain specified, not built |
| Last reviewed | 2026-12-07 |
| Authority | Threat model, authentication and authorisation rules, data protection, mobile hardening, supply chain, incident response |
| Standards | OWASP ASVS L2 (backend), OWASP API Security Top 10, OWASP MASVS L2 (mobile) |
| Companions | [`PRIVACY.md`](PRIVACY.md), [`API_SPECIFICATION.md`](API_SPECIFICATION.md), [`STORE_COMPLIANCE.md`](STORE_COMPLIANCE.md) |

---

## 1. Why this document exists

SWOLO holds identity data, private conversations, photographs, approximate location, social relationships and — through check-ins and events — information about **when and where a real person will physically be**. A serious failure is not an embarrassment; it is a safety incident. Security is therefore a launch gate, not a hardening phase.

---

## 2. Assets, in order of sensitivity

| Asset | Why it matters | Primary protection |
|---|---|---|
| Precise location and check-in history | Physical safety; stalking risk | Never exposed precisely; short retention; consent |
| Private messages and media | Intimate personal content | Authorisation at read time; signed media URLs |
| Account credentials and sessions | Account takeover → full impersonation | Argon2id, rotating refresh families, reuse detection |
| Date of birth | Identity/age assurance, PII | Never leaves the server; age band only |
| Contacts, connections, blocks | Social graph inference | Visibility rules; no bulk export |
| Financial records and entitlements | Fraud, chargebacks, disputes | Server-side verification; fake provider locally, live provider only when activated |
| Moderation and audit records | Legal defensibility | Append-only, access-controlled, retained |
| Staff access | Highest blast radius | Separate realm, MFA, least privilege, audit |

---

## 3. Threat model

**Adversaries**: opportunistic scrapers; a harassing or stalking ex-partner or stranger; a banned user returning; an organised spam/scam operator; a payment fraudster; a malicious or compromised insider; an automated botnet; a supply-chain attacker via a dependency or SDK.

| ID | Threat | Mitigation | Residual |
|---|---|---|---|
| T-01 | **Location triangulation.** An attacker infers a victim's home or routine from check-ins, distances or event history. | No precise coordinates ever returned; distance banding with a floor; differential rounding; check-in expiry; routine signals private and consent-gated; event meeting points not the organiser's home; no "nearby users" realtime map | Reduced but not eliminated by user disclosure; documented in the safety guidance |
| T-02 | **Harassment via messaging.** A blocked or unknown user keeps reaching the victim. | Messaging policy per recipient; message requests; block enforced bidirectionally at read; no anonymous chat; report from every surface | Sockpuppet accounts; mitigated by device/velocity signals and moderation |
| T-03 | **Account takeover.** Credential stuffing, token theft, device compromise. | Argon2id, strict auth rate limits, refresh rotation + reuse detection, device session list, short access-token life, revocation on password change. A breached-password blocklist and progressive account/IP lockout are Phase 15/17 hardening, not yet built | Malware on the device is out of scope; users can revoke sessions |
| T-04 | **IDOR / broken object-level authorisation.** Changing an ID in a request returns someone else's data. | Single authorisation resolver per resource; ownership derived from the session, never from the body; 404 for concealed objects; permission-matrix tests per module | Review discipline; mitigated by an automated object-level test suite |
| T-05 | **Mass assignment / privilege escalation.** Client sends `role: "owner"` or `status: "verified"`. | Explicit DTO allow-lists; `forbidNonWhitelisted` validation; role changes only through dedicated, permission-checked endpoints; audit log | — |
| T-06 | **Media abuse.** Unauthorised access to private media, or upload of malicious files. | Presigned single-use tickets bound to the owner; magic-byte validation; re-encode images; transcode video; no executable types; signed delivery URLs minted after authorisation | CDN URL sharing within TTL; mitigated by short expiry |
| T-07 | **Scraping and enumeration.** Bulk extraction of profiles to build a stalking or spam database. | Auth required for search/list endpoints; strict pagination; rate limits; no sequential IDs; enumeration-safe auth; block/deleted filters; anomaly detection | A determined authenticated actor can still sample; acceptable with monitoring |
| T-08 | **Spam and scams.** Fake trainers, fraudulent events, phishing links. | Verification for professionals; report paths; link policy; new-account velocity limits; moderation queue; payment held in a proper rail | Ongoing moderation workload |
| T-09 | **Payment tampering.** Client claims a purchase succeeded or alters a price. | Prices server-authoritative; receipts verified with Apple/Google; webhooks signature-verified; idempotent ledgers; entitlements derived server-side. The fake provider is server-driven and refused in production | A misconfigured production boot; prevented by ADR-063 and smoke tests |
| T-10 | **Illegal or harmful content.** | Pre-publication screening, report paths, takedown, escalation procedure, evidence preservation, staff tooling | Detection is imperfect; documented in moderation policy |
| T-11 | **Insider access.** Staff reads a private conversation without cause. | Separate staff realm, MFA, least privilege, purpose-bound access, full audit of every read of sensitive records, periodic access review | Deterrent + detection, not prevention |
| T-12 | **Supply chain.** A malicious npm package, SDK or CI action. | Lockfiles, pinned versions, audit in CI, no post-install scripts for new deps, SBOM, dependency review, licence checks | Residual risk accepted and monitored |
| T-13 | **Realtime abuse.** Socket flooding, unauthorised topic subscription, message injection. | Socket auth with the same token; per-subscription authorisation; message writes only via HTTP; per-user rate limits; payload size caps | — |
| T-14 | **Denial of service.** Expensive geospatial or search queries. | Query cost limits, statement timeouts, cached taxonomy, edge rate limits, pagination caps, WAF | Infrastructure-level mitigation documented in `DEPLOYMENT.md` |

---

## 4. Authentication

- **Passwords**: Argon2id with the OWASP baseline used by the code (**19,456 KiB memory, 2 iterations, 1 lane**), per-user salt, no maximum length cap below 128. The breached-password blocklist is **not yet implemented** (Phase 15/17); do not claim it. Never logged, never emailed, never stored reversibly.
- **Verification**: email verification token, single use, 24-hour expiry, hashed at rest. A public resend endpoint always answers `202`, whether or not the address exists.
- **Reset**: single-use token, 30-minute expiry, invalidates all sessions on success, notifies the account owner at the previous address.
- **Lockout**: auth endpoints are rate-limited per route and principal/IP. Progressive account lockout and a breached-password check are **not yet implemented**; the Redis rate limiter is the current control.
- **Social sign-in**: Apple/Google identity tokens verified server-side against the provider's keys (issuer, audience, expiry, nonce). A verified email from the provider is treated as verified. Linking by email is refused unless both the provider asserts the address is verified and the existing local account is itself verified, preventing pre-hijack of an unverified registration. Before client credentials exist, the endpoint returns `503 provider_not_configured`; email/password remains fully functional and is not weakened.
- **Sessions**: server-side records; access tokens are short-lived and carry no authorisation claims; refresh tokens rotate and are hashed; reuse revokes the family and raises an alert.
- **MFA**: required for all staff accounts; optional (TOTP) for members from Phase 15 onward.
- **Password change / deletion**: require the current password (or a verified provider token for social-only accounts). Email change re-verifies the new address before it becomes active.
- **Not yet implemented**: breached-password blocklist, progressive lockout, MFA for members, and OAuth token revocation at Apple/Google on deletion (the provider link is removed locally; provider-side revocation requires the native provider session and remains a Phase 15/18B task).

### 4.1 Phase 3/4 implementation status

| Control | Implemented state |
|---|---|
| Password hashing | `@node-rs/argon2` Argon2id (19,456 KiB, 2 iterations) for every password credential; no plaintext or reversible storage. |
| Access tokens | HS256 JWT with `sub`, `sid`, `typ`, issued/expiry claims; 15-minute lifetime configured through `ACCESS_TOKEN_TTL_SECONDS`. |
| Refresh tokens | 32-byte opaque random values, stored only as HMAC-SHA-256 hashes with `REFRESH_TOKEN_PEPPER`; rotation on every refresh; reuse revokes the family and emits a security event. |
| Enumeration resistance | Login and forgot-password return indistinguishable failures/`202` responses. Registration does reveal an existing address, accepted as a usability trade-off for this phase. |
| Verification and recovery tokens | Random, hashed at rest, single-use, expiring; reset revokes all sessions. |
| Request validation | Global `ValidationPipe` with `whitelist`, `forbidNonWhitelisted`, `transform`; UUID fields use an explicit shape because UUIDv7 is rejected by the default class-validator UUID predicate. |
| Authorisation | Global `AuthGuard`, `@Public()`/`@OptionalAuth()` decorators, `@AllowUnverified()` for account settings; ownership comes from the principal, never a body identifier. Profiles and account resources resolve the owner server-side. |
| Rate limiting | Redis-backed global and per-route limits; auth endpoints use stricter buckets. |
| Transport and headers | Helmet, HSTS/proxy trust only when configured; HTTPS is mandatory in production configuration; no cleartext in release clients. |
| SQL injection | Parameterised `pg` queries throughout; dynamic SQL is limited to fixed column/order allow-lists. |
| Mass assignment | DTO classes plus whitelist validation; no entity is passed directly from a request body. |
| Audit | `audit_log` writes for privileged/account actions; token reuse and deletion outcomes are logged without secrets. |
| Token/client storage | iOS Keychain (`AfterFirstUnlockThisDeviceOnly`), with a protected, backup-excluded Application Support file only when the Keychain refuses a write (unsigned Simulator build); Android AES-GCM with a non-exportable Keystore key; logout clears the stored session and the fallback file. |

**Not yet implemented:** breached-password list checks, account/IP progressive lockout beyond rate limits, staff MFA and the staff console, cookie-based CSRF controls, database row-level security, production TLS termination and secret-manager activation. These remain Phase 15/18B/18C gates and must not be claimed as working.

**Verified locally:** 40 integration tests exercise registration, verification, login, refresh reuse, logout, recovery, session revocation, profile/privacy edits, avatar media upload, export, deletion, venue discovery and Phase 5/6 matching/social rules. Security tests for IDOR matrices across later resources, load, and penetration testing are not run.

---

## 5. Authorisation

**Rule:** every request resolves a principal, then evaluates capability, then filters fields. The order is not negotiable.

| Layer | Implementation |
|---|---|
| Principal | Session → user; account status must be `active` for mutations |
| Capability | Named permission evaluated against the resource's scope (club role, event organiser, professional owner, staff role) |
| Visibility | One resolver per resource type, shared by all endpoints, so a new endpoint cannot invent its own rules |

**Block semantics** (SOC-05, SAF-02) apply to *every* read and write path, including shared clubs, shared events and group conversations:

- Neither party appears in the other's search, recommendations, feeds or lists.
- Direct messaging is impossible in either direction.
- In a shared conversation or community, the blocked party's content is hidden from the blocker and their interactions are prevented, while the shared space remains usable.
- Blocking a club organiser does not remove the member from the club; the organiser's moderation powers are unaffected and the platform provides separate reporting.

**Object-level rules**: ownership comes from the session, never the body; nested resources are validated against their parent (`/clubs/{id}/members/{userId}` verifies both membership and role); a resource the viewer may not know exists returns `404`, not `403`.

### 5.1 Staff realm

The moderation console is the highest-blast-radius surface in the product, so it does not share member identity:

- Separate `staff_user` and `staff_session` tables; staff have no profile, social graph or member capabilities.
- Separate JWT audience (`swolo-admin`) and signing key (`STAFF_JWT_SIGNING_KEY`), 30-minute lifetime.
- TOTP MFA is mandatory in `closed-test` and production; enrolment completes before the account can act. Recovery codes are hashed and single-use. Local development may bypass it only with an explicit flag that production refuses.
- The console is served on a separate `admin` host, bound to loopback locally and **never tunneled**, behind WAF IP allow-listing in production where practical, with a strict CSP and no third-party scripts (ADR-052).
- Every staff mutation writes `audit_log` in the same transaction, with before/after state and a reason. The application role cannot `UPDATE` or `DELETE` audit rows.
- Reading private member content requires a case reference; bulk browsing without a case is not a feature.
- The first account is created by an operator CLI, never by a default credential in the repository. Local/test seeding uses `SEED_MODERATOR_PASSWORD` or a generated password printed once (ADR-051).
- A single moderator is a supported beta configuration. Appeals against the sole moderator's decisions are flagged as a conflict of interest and revisited before public launch (RISK-35).

---

## 6. Data protection

| Control | Requirement |
|---|---|
| In transit | TLS 1.2+ everywhere; HSTS in production; certificate managed and auto-renewed; no cleartext exception outside localhost |
| At rest | Encryption at rest on database, object storage, backups and queues; disk-level plus provider-managed keys |
| Field-level | `user.date_of_birth` is never serialised; only a derived `age_band` leaves the server |
| Secrets | Local: untracked `.env.local` with throwaway values. Production: managed secret store, injected at runtime; never in the repo, image, logs, crash reports or client binaries |
| Backups | Encrypted, access-restricted, restore-tested; treated as production data for access control |
| PII in logs | Structured logging with an explicit redaction list: tokens, passwords, emails, phone numbers, message bodies, coordinates, full URLs with query strings on auth routes |
| Analytics | Product events contain no PII and no free text; user identifiers are internal IDs |
| Client storage | Tokens in Keychain / Keystore only; caches are not encrypted-at-rest requirements but must not contain another user's private data beyond current session scope; logout clears them |

---

## 7. Application security controls

| Control | Detail |
|---|---|
| Input validation | Schema validation on every request (types, ranges, lengths, enums, formats); unknown fields rejected; multipart uploads validated by magic bytes not extension |
| Output encoding | JSON serialisation only; client renders text as text; no server-side HTML rendering of user content |
| SQL injection | Parameterised queries or the ORM's query builder exclusively; raw SQL requires review and parameters |
| SSRF | Only allow-listed outbound hosts (places, moderation, payment, push); no user-supplied URLs fetched server-side; link unfurling deferred until it can be done safely |
| Mass assignment | Explicit DTOs with allow-listed fields; `forbidNonWhitelisted` enabled |
| CSRF | Bearer-token API is not cookie-authenticated, so CSRF does not apply; the staff console does use cookies and therefore requires SameSite=Strict, CSRF tokens and origin checks |
| Open redirect | Deep links and post-login redirects are validated against an allow-list of in-app routes |
| Rate limiting | Per §7 of the API spec, enforced at the edge and re-checked in the service |
| File uploads | Presigned, owner-bound, single-use, size- and type-capped, re-encoded/transcoded, stripped of metadata, served from a separate origin |
| Headers (web surfaces) | CSP (no inline script), `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, frame-ancestors none |
| Dependency risk | Lockfiles committed, CI audit, no new dependency without a recorded reason, licence check, and a preference for platform-native capability |
| Secrets scanning | Pre-commit and CI scanning; a detected secret is rotated, not just removed |

---

### 7.1 Zero-cost environment security

The local/closed-test model changes the exposure surface, not the security bar.

| Control | Rule |
|---|---|
| Data plane | PostgreSQL, Redis, Mailpit, metrics and `.local` bind to loopback and are never tunneled |
| Admin surface | A separate admin listener (`127.0.0.1:3002` locally) runs the staff controllers. The member API on `:3000` does not register `/v1/admin/*` or `/v1/staff/*`; host routing alone is not a boundary |
| Tunnel | Only member API (`:3000`) and realtime (`:3001`) are exposed. `dev-tunnel` refuses any other port, the admin listener is not on the tunneled API, and a probe asserts `GET <tunnel>/v1/admin/reports` returns 404/403; stop after the session (ADR-065) |
| Authentication | Closed-test uses real application auth and test-only accounts; no shared anonymous access |
| Test data | Synthetic only; no real member data, real payment details or production secrets |
| Fake payments | Selected only by `PAYMENT_DRIVER=fake` and `STORE_BILLING_DRIVER=fake` in local/closed-test; both refused in production; outcomes driven by the server/test harness, never the client |
| Attestation | `ATTESTATION_DRIVER=test` locally; production requires Play Integrity/App Attest and rejects test tokens |
| Crash reporting | `CRASH_REPORTING_DRIVER=noop` locally; production requires a configured provider and refuses unredacted payloads |
| Local storage | Signed, expiring, owner-bound tickets; path traversal/symlink rejection; no directory listing |
| Seeds | Test-only; `SEED_*` refused in production; moderator password generated/printed once, never committed |
| Startup guard | Production refuses local/fake/log/mailpit/fixture drivers, seed/debug flags, MFA bypass and localhost origins (ADR-063) |
| Logging | Tunnel URLs, tokens, signed URLs, emails and coordinates redacted |

A tunnel is not a security boundary. Application authentication and rate limits are always enforced.

### 7.2 Phase 5/6 controls

| Control | Rule |
|---|---|
| Venue management | Venue edits and announcements require a `venue_manager` row created only by an approved claim or staff action; verification and merges are staff-only and every decision writes `audit_log` |
| Claim evidence | Claim relationship/note is length-capped and reviewed server-side; a claim never grants management while pending |
| Duplicate merges | Only staff merge; source and target must differ, the source is retained inactive with `merged_into_id`, references move transactionally, and the trail is immutable |
| Venue search output | Public venue coordinates are returned because a venue is a public place; member coordinates never are. `profile_location` is server-only and APIs return distance bands |
| Map data licensing | Native clients use MapKit or MapLibre with a configured style/tile source and a licensed places adapter; no scraped or unlicensed provider is selected in production |
| Matching inputs | Server loads owner data through module services; clients cannot submit scores, weights or candidate IDs. Protected attributes are not read |
| Matching privacy | Candidates must be active, discoverable, not opted out, not blocked in either direction and meet profile-completeness/sample thresholds. Reasons expose only common factors, never a detailed schedule or exact distance |
| Invitations | Partner invitations require mutual discovery and no block; only the recipient can accept/decline and only the sender can withdraw |
| Routine data | Signals are derived from consented records, owner-visible, resettable and removable; reset disables routine matching so retained check-ins cannot silently rebuild a routine |

---

## 8. Mobile hardening

| Control | iOS | Android |
|---|---|---|
| Credential storage | Keychain with `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`. If the Keychain refuses the write (`errSecMissingEntitlement` in an unsigned Simulator build), a file in Application Support with `completeFileProtectionUntilFirstUserAuthentication`, excluded from backups, holds the session until a Keychain write succeeds | Android Keystore-backed encrypted storage |
| Transport | App Transport Security, no arbitrary loads | Network security config, no cleartext, no user-installed CA trust in release |
| Certificate pinning | **Accepted with a condition** (ADR-016): pin the API and realtime hosts with a primary and backup SPKI, plus a remotely-configurable kill switch, **only if** certificate rotation has been rehearsed against the 18C pre-production hosts. Closed-test uses platform TLS without pinning. Do **not** pin if rotation cannot be rehearsed — a broken pin is worse than no pin | Same |
| Screen capture on sensitive screens | Considered for verification documents, not for general content | `FLAG_SECURE` on verification/document screens |
| Clipboard | Do not copy tokens; paste allowed | Same |
| Background snapshots | Blur/hide on app-switcher for verification screens | Same |
| Debug builds | Never distributed; no verbose logging of PII | `debuggable false` in release; ProGuard/R8 rules reviewed |
| Root/jailbreak | Detect and warn for high-risk actions (payments, deletion) rather than block the whole app | `AppAttestationProvider`: Play Integrity (Android) / App Attest (iOS) for payments and professional actions; `TestAttestationAdapter` locally, refused in production |
| Deep links | Validate all inbound parameters; never auto-execute a destructive action from a link | App Links with `autoVerify` and asset links |
| Crash reporting | Redact request bodies and tokens; opt-out honoured | Same |

---

## 9. Security verification gates

| Phase | Gate |
|---|---|
| 2 | Secret scanning, dependency audit and SAST wired into free CI; no committed credentials; local adapter import boundaries enforced |
| 3 | Authorisation resolver unit-tested; object-level access tests per module; rate limits active |
| 4 | Auth abuse tests (enumeration, stuffing simulation, token reuse, session revocation); deletion verified end-to-end |
| 5–8 | Permission-matrix tests per resource (member/role/stranger/blocked); geo disclosure tests |
| 9–11 | Socket authorisation and revocation tests; media access tests (foreign owner, expired ticket, private media) |
| 13 | Payment tampering tests: forged receipts, replayed webhooks, altered prices, duplicate charges |
| 15 | Staff console: MFA enforced, role separation, audit completeness, purpose-bound access |
| 17 | OWASP ASVS L2 self-assessment, API Top 10 checklist, MASVS L2 checklist, dependency and container scan; local load/failure tests |
| 18A | Production-config refusal tests; tunnel exposure test; fake-payment refusal test; release build contains no debug admin/seed |
| 18B/18C | Penetration test before public launch; no open critical or high findings; store privacy declarations match behaviour |

Evidence for each gate is linked from [`PHASE_PROGRESS.md`](PHASE_PROGRESS.md). A gate without evidence is not passed.

---

## 10. Logging, monitoring and detection

Logged: authentication outcomes, authorisation denials, rate-limit trips, admin actions, moderation decisions, payment state transitions, webhook verification failures, permission changes, account deletion requests.

Never logged: passwords, tokens, full message bodies, precise coordinates, full email addresses in application logs (hash or mask), payment credentials.

Alerts: spikes in 401/403 per IP, credential-stuffing patterns, refresh-token reuse, mass deletion, unusual admin volume, upload rejection bursts, webhook signature failures, elevated 5xx.

---

## 11. Incident response

1. **Detect** via alert, report or external notice.
2. **Contain** — revoke sessions, disable the affected feature via flag, rotate credentials.
3. **Assess** — scope, data categories affected, number of people, jurisdiction.
4. **Notify** — where legally required (for example within 72 hours of awareness under UK/EU GDPR), with an internal decision record; notify affected users when appropriate and honest.
5. **Remediate** and verify the fix with a regression test.
6. **Review** — a written post-incident report in `KNOWN_ISSUES.md` and, where structural, an ADR.

Roles and contact routes are recorded in the operations runbook during 18C; the plan cannot invent them before then.

**Disclosure**: a `security@` route and a published responsible-disclosure statement are required before public launch (LEG-02).

---

## 12. Accepted risks and open items

| ID | Item | Status |
|---|---|---|
| SR-01 | No end-to-end encryption for messaging in v1. Documented and disclosed; never described as E2EE (MSG-15). | Accepted |
| SR-02 | Certificate pinning depends on rotation maturity; if not rehearsed by 18C, pinning is omitted rather than done badly. | Accepted (conditional), ADR-016 |
| SR-03 | Rooted/jailbroken devices are warned, not blocked, except for payment flows. | Accepted |
| SR-04 | Automated moderation has false positives/negatives; appeals exist to compensate. | Accepted |
| SR-05 | Penetration test vendor not yet selected; deferred to 18B. | `DEP-15` |
| SR-06 | Legal review of retention periods outstanding; deferred to 18B. | `Q-06` |
| SR-07 | The fake payment provider proves the domain, not Stripe/store integration. | Accepted locally; mandatory 18B/18C verification (`DEP-10`, `DEP-11`) |
| SR-08 | Cloudflare Quick Tunnel is a temporary processor with no SLA. | Accepted for test data only (ADR-065); never production |
