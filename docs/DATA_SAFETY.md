# SWOLO — Store Privacy Declarations (Draft)

| | |
|---|---|
| Status | **Draft for owner/legal approval.** Not submitted to either store |
| Last reviewed | 2026-12-08 |
| Authority | Proposed Apple App Privacy and Google Play Data Safety answers derived from [`PRIVACY.md`](PRIVACY.md), the iOS privacy manifest and implemented data flows |
| Companions | [`PRIVACY.md`](PRIVACY.md), [`STORE_COMPLIANCE.md`](STORE_COMPLIANCE.md), [`RELEASE_READINESS.md`](RELEASE_READINESS.md) |

These answers must be re-checked against the actual production providers before submission. No analytics, advertising, crash-reporting or attribution SDK is present in the current source. If one is added, both declarations and the iOS manifest must be updated in the same change.

---

## 1. Apple App Privacy

### 1.1 Tracking

| Question | Draft answer | Basis |
|---|---|---|
| Does the app track users? | **No** | No advertising identifier, no cross-app tracking, no data broker, no ATT prompt |
| Tracking domains | **None** | `NSPrivacyTracking=false`, empty tracking domains |

### 1.2 Data linked to the user

All categories below are linked to the user's account and used for **App Functionality**. None is used for advertising, analytics or tracking in the current build.

| Apple category | Collected | Notes |
|---|---|---|
| Name | Yes | Display name/profile |
| Email Address | Yes | Account, verification, security and transactional mail |
| Phone Number | Yes (optional) | Trusted-contact phone; not required for registration |
| Other User Contact Info | Yes | Trusted-contact name/email/phone supplied by the member |
| Fitness | Yes | Declared activity interests and participation, not HealthKit/Motion data |
| Precise Location | Yes, transient | A single foreground fix for proximity/search; not stored as a track and never shown to others |
| Coarse Location | Yes | Deliberately rounded profile area / distance bands |
| Photos or Videos | Yes | Profile, post, message and Moment media chosen by the member |
| Emails or Text Messages | Yes | Direct/group messages |
| Other User Content | Yes | Posts, comments, captions, reports and profile content |
| Customer Support | Yes | In-app privacy/support request content |
| User ID | Yes | Account and profile identifiers |
| Device ID | Yes | Installation ID and push token; no advertising identifier |
| Purchase History | Yes | Orders, bookings, subscriptions and entitlements; card data is not stored by SWOLO |
| Other Data Types | Yes | Date of birth used server-side for the 18+ gate; never shown publicly |

The iOS manifest at `apps/ios/SwoloApp/SwoloApp/Resources/PrivacyInfo.xcprivacy` declares these 15 categories plus the UserDefaults required-reason API (`CA92.1`). It must be validated in Xcode/App Store Connect before upload.

### 1.3 Data not collected

- Health/medical records, HealthKit, Motion & Fitness sensor data.
- Contact-book uploads.
- Advertising data or advertising identifier.
- Browsing history.
- Continuous or background location.
- Payment card numbers or bank details (handled by the payment provider; SWOLO stores provider references only).

### 1.4 Retention and deletion

- In-app permanent deletion exists and is integration-tested.
- External deletion requests are supported by the public privacy endpoint and the `delete-account.html` page, but that page is **not yet deployed**.
- Financial/tax records, moderation/audit evidence and pseudonymised block rows may be retained for documented lawful periods. Store copy must not promise instant total erasure.

---

## 2. Google Play Data Safety

### 2.1 Collection and sharing

| Question | Draft answer |
|---|---|
| Does the app collect or share required user data types? | **Yes** |
| Is all collected data encrypted in transit? | **Yes** for production HTTPS/WSS. Local development uses HTTP on localhost only |
| Can users request deletion? | **Yes** — in-app deletion plus an external web resource once published |
| Is data shared with third parties? | **Processors only**, for app functionality: hosting/storage, push delivery and payment processing when configured. No advertising, data sale or broker sharing. The final provider list and contracts are owner/legal actions |
| Is data used for advertising or marketing? | **No** advertising. Transactional/security email only; marketing consent is separate and off by default |
| Independent security review? | **Not yet** — do not claim one |

### 2.2 Data types

| Play category | Collected | Shared | Purpose | Optional? |
|---|---|---|---|---|
| Name | Yes | Processor | Account/profile | Required for profile |
| Email address | Yes | Processor | Account, security | Required |
| Phone number | Yes (trusted contact) | Processor | Safety feature | Optional |
| Other contact info | Yes (trusted contact) | Processor | Safety feature | Optional |
| Fitness info | Yes | Processor | Matching/community | Optional |
| Precise location | Yes, single foreground fix | Processor | Nearby search/check-in validation | Optional permission; manual search works without it |
| Approximate location | Yes | Processor | Discovery/distance bands | Optional |
| Photos/videos | Yes | Processor | Profile, posts, messages, Moments | Optional |
| Messages | Yes | Processor | Communication | Optional |
| Other user-generated content | Yes | Processor | Community features | Optional |
| Other in-app messages/support | Yes | Processor | Privacy/support requests | Optional |
| User IDs | Yes | Processor | Account operation | Required |
| Device or other IDs | Yes | Processor | Push/session security | Required for push; app usable without notifications |
| Purchase history | Yes | Processor | Bookings/subscriptions | Optional |
| Other info (date of birth) | Yes | Processor | 18+ safety gate | Required |

### 2.3 Security and deletion details

- Encryption in transit: TLS for API, realtime and media in production.
- Deletion: in-app account deletion; external deletion request page; documented retention exceptions.
- Data access/export/correction: account export, privacy request endpoints and support route.
- No claim of encryption at rest by the app itself; rely on the production database/storage provider's documented controls and state that accurately.

---

## 3. Submission gate

Do not submit either store form until all are true:

- [ ] Operator legal name, jurisdiction, support/privacy/security addresses and public URLs are real.
- [ ] Production API, storage, push and payment providers are known, contracted and reflected in the sharing answer.
- [ ] The external deletion page is live and has accepted a real test request.
- [ ] In-app deletion has been observed on a device for both platforms.
- [ ] Legal counsel has reviewed the privacy policy, retention periods and age-assurance wording.
- [ ] The iOS privacy manifest has been validated by Xcode/App Store Connect.
- [ ] No new SDK has added collection or tracking without updating this document and the manifest.
