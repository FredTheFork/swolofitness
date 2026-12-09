# Phase 12 — Personal trainer marketplace and professional community

| | |
|---|---|
| Status | Implemented — backend locally verified; Android compiled; iOS simulator build/launch verified; device unrun |
| Date | 2026-12-08 |
| Migrations | `0019_professional_payments.sql`, `0023_qualification_reviewer_staff.sql`, `0024_professional_business_details.sql` |
| Contract | Trainer and booking paths in `contracts/openapi/swolo.v1.yaml` |

## 1. Brief as received

Implement the complete professional fitness-services system for personal trainers, group trainers, instructors and coaches. Users apply for professional status with professional name, biography, qualifications, specialities, experience, categories, locations, operating areas, service modes, availability, prices, contact/business data and insurance. Administrators review qualification evidence, approve, reject, expire, renew, suspend and revoke; entered qualifications must never imply verification, and verified/unverified information must be distinguishable.

Provide trainer discovery by location, activity, speciality, service type, price, availability, experience, group/individual mode, beginner suitability and environment; profiles with description, photographs, qualifications, verification, services, prices, locations, upcoming sessions, reviews, clubs, booking availability and social content; services for one-to-one, group, boxing, Muay Thai, running, yoga, Pilates, sports, beginner introductions and workshops; trainer-led communities; availability and bookings with durations, requests, acceptance, cancellation, rescheduling, participant limits, confirmation, reminders, attendance and refunds without double bookings; group classes with capacity, recurrence, waitlists, descriptions, participants and payment links; and reviews only after eligible completed interactions, with duplicate/fake prevention and moderation.

## 2. Scope decisions

- Reused the Phase 5 `professional_profile`, `professional_qualification`, `professional_service`, availability, booking, product/order and community tables instead of duplicating domains.
- Profiling is private by default and discovery requires `status = 'verified'` with either no expiry or a future `verified_until`. A submitted qualification remains `pending`; only a staff decision changes it.
- Booking a service requires a currently verified trainer and a paid product when the service is priced. Status `pending_payment` gates a paid booking until the server settles its order.
- One-to-one overlap is protected by a database exclusion constraint over active trainer time; group capacity is locked in the service transaction and overflow becomes a waitlisted booking.
- Group classes use a materialised `professional_session`; recurring sessions may be created weekly. Trainer-led communities reuse the Phase 7 club/crew, channel, announcement and activity surfaces, which already enforce roles and membership.
- Public trainers expose `GET /v1/trainers/{handle}/availability?service_id=…`, computed from recurring windows, date validity, exceptions, existing bookings and scheduled sessions. The server returns unique future slots; the client cannot invent a bookable time.
- Reviews are one per completed booking, written by the client, unique by booking, and reportable through the safety module as `booking_review`.
- Native clients implement the same API on SwiftUI and Compose. Neither claims to confirm attendance, payment or verification locally.

## 3. Execution record

- `ProfessionalService` implements application, profile updates, photographs, qualifications, staff decisions and qualification review, service CRUD with product linkage, availability windows/exceptions, sessions with weekly recurrence, discovery filters, bookings, accept/decline/cancel/reschedule, attendance, waitlist promotion, reviews, review reports, payouts facing members and public availability slots.
- `ProfessionalController` exposes member and public trainer/booking routes. `StaffMarketplaceController` exposes applications, qualification decisions and the finance/payout administration surface.
- `0019` adds professional status reasons, expiry/suspension/revocation metadata, service kinds/environment/photos, session tables, booking statuses and constraints, one-to-one exclusion, payment metadata and seeded rail classifications. `0023` corrects qualification reviewers to reference `staff_user`; `0024` adds private business email/phone and public business name/operating areas.
- Native `FeatureTrainers` (iOS) and `feature:trainers` (Android) provide discovery, profile/services/qualifications, computed slots, session booking, application, service publishing, availability publishing, session scheduling, bookings, attendance, reschedules, reviews, subscription state and payouts.
- Tests: the Phase 12/13 integration suite covers unverified discovery, staff approval, services and availability, unique slots, overlap rejection, review eligibility/duplicates, class waitlist promotion and review moderation.

## 4. Acceptance

| Criterion | Result |
|---|---|
| Professional applications work | Met on backend and integration-tested; native forms written, unrun |
| Verification workflows work | Met on backend with staff authority, expiry and status transitions |
| Trainer profiles work | Met on backend; verification distinguishes self-reported qualifications |
| Services can be advertised | Met on backend with prices, kinds, capacity and server rail |
| Availability is accurate | Met on backend and integration-tested, including a public slot endpoint |
| Bookings work | Met on backend and integration-tested; native clients written, unrun |
| Overbooking is prevented | Met with a one-to-one exclusion constraint and transactional group capacity |
| Trainer-led groups work | Met through Phase 7 community roles/channels plus professional sessions |
| Reviews are restricted to eligible interactions | Met with completed-booking eligibility, uniqueness and moderation |

**Limitations:** no iOS compile/run; no Android emulator/device; no Stripe/APNs credentials. Trainer-led community creation uses the existing club tools rather than a separate professional community UI. No commit or push was made.
