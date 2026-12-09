# SWOLO — Store Compliance

| | |
|---|---|
| Status | Phase 1.5 amendment. Build requirements verified 2026-12-06; **store accounts and submission are deferred to 18B**, with 18A free validation first. Policies change, so re-verify every row before submission |
| Last reviewed | 2026-12-06 |
| Authority | Apple and Google obligations mapped to SWOLO features, permissions, metadata and billing |
| Companions | [`PRIVACY.md`](PRIVACY.md), [`SECURITY.md`](SECURITY.md), [`PRODUCT_SPECIFICATION.md`](PRODUCT_SPECIFICATION.md) |

Platform build requirements verified on 2026-12-06: Apple uploads must be built with **Xcode 26 or later against the iOS 26 SDK** since 2026-04-28, and iOS/iPadOS apps must target iOS 13+ since 2026-09-09; Google Play requires **API 36** for new apps and updates since 2026-08-31. **16 KB page-size support** is required for new apps and updates targeting Android 15+ since 2025-11-01, and for all apps targeting Android 14+ from 2027-02-01; SWOLO targets API 36, so it must be 16 KB-compatible at first submission. These are re-checked at every submission.

Policy sources verified on 2026-12-06:

- Apple App Review Guidelines — <https://developer.apple.com/app-store/review/guidelines/>
- Apple 5.1.1(v) account deletion — <https://developer.apple.com/support/offering-account-deletion-in-your-app>
- Google Play account deletion — <https://support.google.com/googleplay/android-developer/answer/13327111>
- Google Play Developer Program Policy (account deletion requirement) — <https://support.google.com/googleplay/android-developer/answer/18265346>
- Google Play Payments policy — <https://support.google.com/googleplay/android-developer/answer/10281818>

Policies are enforced by review teams interpreting documents; this file records the requirement **and** the code that satisfies it, so a reviewer can be shown evidence.

---

## 1. Apple — obligations that shape the build

| Guideline | Requirement | SWOLO implementation | Req IDs | Phase |
|---|---|---|---|---|
| **1.2 UGC** | A method for filtering objectionable material **before posting** | Pre-publication text classification and media screening; fail-closed for public visibility | FED-07, SAF-03 | 10, 15 |
| **1.2 UGC** | A mechanism to report offensive content **and timely responses** | Report on every content surface; moderation queue with an SLA (acknowledge ≤ 24 h, action ≤ 24 h for severe categories) | SAF-01, SAF-04 | 15 |
| **1.2 UGC** | The ability to **block abusive users** | Bidirectional block enforced across every module | SOC-05, SAF-02 | 6, 15 |
| **1.2 UGC** | **Published contact information** so users can reach you | Support page + in-app support entry, linked from App Store metadata | LEG-02 | 15 |
| **1.2 UGC** | Apps used primarily for pornography, random/anonymous chat, "hot-or-not" objectification, threats or bullying are removed | No anonymous chat (message requests are identity-bound); no attractiveness rating (EXC-02); moderation policy prohibits the rest | EXC-02, MSG-02 | — |
| **1.4.1 Physical harm** | No false or unverified health/medical claims | SWOLO makes no medical or health-outcome claims; professional verification is qualification review, not medical endorsement | TRN-02 | 12 |
| **2.1 App completeness** | No placeholder content, no broken features, no "coming soon" | Functional-first mandate; review account seeded with real flows. 18A proves it locally; 18B repeats it on the store build | AGENTS R1, IDN-17 | 18A/18B |
| **3.1.1 IAP** | Digital goods and features must use In-App Purchase | Purchase classification matrix (§5) enforced server-side; store adapter built in Phase 13, verified against the store at 18B | PAY-02, PAY-14 | 13, 18B |
| **3.1.3 Other purchase methods** | Physical goods/services and person-to-person real-world services may use other payment methods | In-person trainer sessions and physical class bookings use the external processor | PAY-02 | 13 |
| **4.2 Minimum functionality** | App must be more than a repackaged website | Native applications with native camera, maps, location, push and realtime | PLT-00 | 2 |
| **4.8 Login services** | If third-party login is offered, an equivalent privacy-preserving option is required (Sign in with Apple satisfies this) | Sign in with Apple offered alongside Google; email hidden option respected; no tracking from login | IDN-02/03 | 4 |
| **5.1.1(ii) Purpose strings** | Every permission needs a clear, specific purpose string | Camera, photo library, location, notifications each have purpose strings written by Phase 16 and reviewed at 18A | PLT-06, LEG-06 | 16, 18A |
| **5.1.1(v) Account deletion** | Apps supporting account creation must let people **initiate deletion in the app**; deactivation-only is insufficient; a website link may be offered to *finish* the process | In-app deletion flow with immediate-action option and 30-day grace; external page also exists | IDN-10/11, LEG-03 | 4 |
| **5.1.2 Data use and sharing** | Declare data collection and sharing accurately; no use for undisclosed purposes | Privacy manifest + nutrition label derived from the data inventory | LEG-06 | 18A/18B |
| **5.1.5 Location** | Location only when relevant, with purpose strings; background location needs justification | Foreground-only, single-fix, just-in-time prompts; denial supported | VEN-11, CHK-02 | 5, 11 |
| **Privacy manifest** | `PrivacyInfo.xcprivacy` with required-reason APIs and third-party SDK declarations | Authored in Phase 16/18A; no tracking domains (no ad SDKs) | LEG-06 | 16, 18A |
| **Subscription disclosure** | Price, period, renewal terms, cancellation route disclosed; restore purchases available | Subscription screen with required disclosures and a manage link | PAY-07/14 | 13 |

**Not applicable but worth stating in review notes**: no gambling, no crypto, no medical devices, no child-directed content.

---

## 2. Google Play — obligations that shape the build

| Policy | Requirement | SWOLO implementation | Req IDs | Phase |
|---|---|---|---|---|
| **User Data — Account Deletion** | Apps that allow account creation must offer an **in-app path** and an **external web resource**; the web URL is declared in Play Console; deactivation/freezing does not qualify; retention must be disclosed | In-app deletion + published deletion page + console declaration | IDN-11, LEG-03 | 4, 18B |
| **Data safety** | Declare collected/shared data, purposes, encryption, deletion route; keep it accurate | Derived from the privacy data inventory | LEG-06 | 18A/18B |
| **Payments** | Digital goods, app functionality, subscriptions (explicitly including fitness subscriptions) and cloud services require **Google Play Billing**; physical goods and real-world services may use another rail | Classification matrix (§5); StoreKit/Play Billing adapters with server verification | PAY-02/04/14 | 13 |
| **User-generated content** | Terms accepted before posting, in-app reporting, moderation, and — for social apps — child-safety safeguards | Terms acceptance at registration, reporting everywhere, moderation queue, 18+ gate, escalation process | IDN-13, SAF-01/03/13, LEG-01 | 15 |
| **Location permissions** | Foreground location must be tied to a user-facing feature; background location requires a declaration and justification | No background location anywhere in the product | VEN-11, CHK-02 | 5, 11 |
| **Target API level** | New apps and updates must target **Android 16 (API 36)** since 2026-08-31; existing apps need API 35 to stay available to new users on newer devices. **16 KB page-size support** is required for new apps and updates targeting Android 15+ since 2025-11-01, and for all apps targeting Android 14+ from 2027-02-01 | `compileSdk`/`targetSdk` 36 from Phase 2; CI reports compiled levels; native dependencies checked for 16 KB support at 18A and first submission | PLT-09 | 2, 18A, 18B |
| **Play Integrity** | Recommended for abuse-sensitive actions | `AppAttestationProvider` for payment and professional actions; local test adapter in Phase 13, Play Integrity at 18B | SECURITY §8 | 13, 18B |
| **Deceptive behaviour** | Metadata and screenshots must reflect the shipped app | Screenshots and copy produced after 18A functional completion, not before | AGENTS R7 | 18B |
| **Broken functionality** | Crashes, non-functional features and blocked access are grounds for rejection | Review account with seeded data; 18A local crash/flow pass, then store-build verification at 18B | IDN-17, NFR §23 | 18A/18B |

**Not applicable**: Families policy (18+ only), financial services licensing (no lending), health apps declarations (not a health app).

---

## 3. Feature → obligation map

The features most likely to trigger a review question, and the mitigation built in:

| Feature | Review risk | Mitigation |
|---|---|---|
| Public profiles and discovery | Privacy, UGC | Visibility controls, block, report, no precise location |
| Matching / recommendations | Could read as dating | Copy and mechanics are activity-first; no attractiveness signal (MAT-08) |
| Direct messaging | Random chat prohibition (Apple 1.2) | Message requests tied to real identities, recipient-controlled policy, no anonymous mode |
| Posts with images/video | UGC moderation | Pre-publication screening, reporting, takedown, appeals |
| SWOLO Moments | Camera use, UGC | Explicit capture action, prompt opt-out, same moderation as posts, dual-camera fallback |
| Check-ins and training status | Location privacy | Opt-in, coarsened, expiring, audience-controlled, never live coordinates |
| Trainer marketplace | Payments, verification | Rail matrix, qualification review, clear verified/unverified labels |
| Paid events | Payments | Physical-event tickets use the external rail; digital access uses store billing |
| Account deletion | Both stores | In-app + web, immediate option, disclosed retention |
| Push notifications | Permission prompt quality | Just-in-time, category controls, quiet hours |

---

## 4. Permission and disclosure register

| Permission | Platform | Why | Disclosure |
|---|---|---|---|
| Location (when in use) | iOS, Android | Nearby venues, check-in proximity, distance bands | Purpose string + in-app pre-prompt explanation + privacy policy section |
| Camera | iOS, Android | Moments capture, post media, verification documents | Purpose string + explicit capture action only |
| Photo library (read/write) | iOS, Android (scoped) | Choosing existing media, saving captures | Purpose string; Android photo picker to avoid broad access |
| Notifications | iOS, Android 13+ | Messages, events, community activity | Just-in-time after a user action; category controls |
| Contacts | **Not requested** | Invite-by-contact not in v1 scope | If ever added: explicit opt-in, hashed matching, policy update first |
| Background location | **Never** | Not required by any feature | — |
| Advertising identifier | **Never** | No advertising product | — |

---

## 5. Purchase classification matrix (billing rail)

This is the single most consequential compliance decision in the product. It is **server-enforced** (PAY-02) so the client cannot route a purchase incorrectly.

| Product | Nature | Required rail (recommended) | Rationale |
|---|---|---|---|
| In-person 1:1 trainer session | Real-world, person-to-person service consumed outside the app | **External processor** | Apple 3.1.3 person-to-person/physical service exception; Play permits non-billing for real-world services |
| In-person group class at a venue | Real-world service | **External processor** | Same |
| Paid real-world event ticket (run, match, meetup) | Physical event admission | **External processor** | Physical goods/services exception |
| Premium SWOLO subscription (digital features) | Digital functionality | **StoreKit / Play Billing** | Apple 3.1.1; Play explicitly lists fitness subscriptions |
| Digital content or archive access | Digital content | **StoreKit / Play Billing** | Same |
| Profile or post boost (visibility) | Digital feature | **StoreKit / Play Billing** | Same |
| Club membership that unlocks digital features | Mixed | **Store billing for the digital portion**, or structure the product so the purchase is for real-world participation only | Mixed products are the highest-risk category; requires review before enabling |
| Trainer commission on a real-world booking | Marketplace fee on a physical service | **External processor** | Fee follows the underlying service |
| Tips to a trainer | Person-to-person | **External processor** | Person-to-person exception |

**Rules that follow from the matrix:**

1. A product cannot be sold unless `purchase_classification` has a matching row for its kind and region (PAY-02). The rail is resolved at order time, never stored on the product.
2. The client requests an order; the server returns the rail and, for store rails, the store product id. The client never chooses the rail.
3. Receipts and purchases are verified server-side before an entitlement is granted (PAY-04).
4. Digital entitlements must be restorable on both platforms (PAY-14).
5. Re-verify this matrix against current policy immediately before submission — both stores have changed these rules repeatedly and regional variations exist.
6. **18A constraint:** the fake provider can exercise every rail and scenario locally, but store receipt verification and Stripe sandbox behaviour are only tested from 18B. Until then, store rails return a configured `provider_not_configured` error and paid features stay disabled; do not present that as a tested store purchase.

---

## 6. Privacy declaration mapping

| Declared category | Source of truth | Notes |
|---|---|---|
| Contact info (email) | `PRIVACY.md` §2 Identity | Not shared with third parties for advertising |
| User content (photos, video, messages) | §2 Content, Messages | Collected for app functionality |
| Identifiers (user id, device id) | §2 Identity, Device | No advertising identifier |
| Location (coarse) | §2 Location, Check-ins | Not used for tracking; foreground only |
| Usage / diagnostics | §2 Analytics | Not linked to advertising; no PII in events |
| Purchases | §2 Payments | Financial info handled by providers |
| Sensitive info | None declared beyond location | Activity interests are not health data in our model; we make no health inference |

Tracking declaration: **no tracking across apps or websites owned by other companies.** This must remain true — adding an advertising or cross-app attribution SDK would require a policy rewrite and user consent flows.

---

## 7. Submission readiness checklist

Both platforms, **Phase 18B** (after the 18A free validation):

- [ ] Review account created, seeded with consented demo data, credentials supplied in review notes
- [ ] Every core flow reachable by a reviewer without private invitations or unavailable geography
- [ ] Paid features demonstrable, or documented with a sandbox/demo path
- [ ] Privacy policy, terms, community guidelines published at stable URLs (LEG-01)
- [ ] Support page with a monitored contact route (LEG-02)
- [ ] Account deletion: in-app verified, web page verified, console field populated (LEG-03)
- [ ] Permission purpose strings reviewed and specific
- [ ] Apple privacy manifest present and accurate
- [ ] Play Data safety form complete and matching behaviour
- [ ] Age rating questionnaired truthfully (18+/Mature)
- [ ] Subscription disclosures complete; restore purchases works
- [ ] Screenshots and copy match the shipped build
- [ ] Crash-free rate above target on the release build
- [ ] No debug menus, test endpoints or seeded fake users reachable in production
- [ ] Review notes explain: what SWOLO is, how to exercise matching without a second real user, how to see moderation, and where the deletion page is

---

## 8. Free validation versus paid submission

| Gate | What happens | Account needed |
|---|---|---|
| **18A** | Xcode simulator/device build; signed release APK and direct install; privacy manifest and Data safety draft; permission strings; policy checklist dry run; no upload | **None** (free Apple Personal Team for personal device; local Android keystore) |
| **18B** | App Store Connect record, TestFlight, APNs, Play Console tracks, store billing products, review submission | Apple Developer Program, Google Play Console, domain, Stripe/store setup |
| **18C** | Production services behind the submitted/released apps | AWS and live providers |

- A free Apple Personal Team profile expires after **7 days**; plan re-installs during 18A and do not treat it as distribution.
- Android direct APK installation is a valid 18A test; it is not a Play release.
- TestFlight, App Store review, Play tracks and store billing cannot be verified before 18B. Record them as **requires external provider credentials**, never as passed.
- Re-check current fees, policies, Xcode/SDK requirements and 16 KB rules before 18B; do not rely on historical figures.

---

## 9. Standing risks

| ID | Risk | Mitigation |
|---|---|---|
| SR-10 | Reviewer interprets matching as a dating feature | Copy, screenshots and review notes lead with activity and community; no attractiveness mechanics exist to find |
| SR-11 | Reviewer finds unmoderated content on first open | Seed the review account with clean content; ensure screening is enabled in the review environment; never ship an environment with screening off |
| SR-12 | A region changes its billing rules | Rail matrix is server-side and re-verifiable; regional variation recorded before enabling a product |
| SR-13 | UGC moderation capacity insufficient at launch | Moderation staffing plan and escalation SLA required before public launch (Q-04) |
| SR-14 | Policy documents drift from implementation | This file is updated in the same change as any feature that affects it (AGENTS §7) |
