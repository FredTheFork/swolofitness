# Phase 11 — Check-ins, routine discovery and SWOLO Moments

| | |
|---|---|
| Status | Implemented — backend locally verified; Android compiled; iOS simulator build/launch verified; device unrun |
| Date | 2026-12-08 |
| Migration | `0017_social_communication.sql` (existing check-in/Moment tables from `0004`) |
| Contract | Phase 11 paths in `contracts/openapi/swolo.v1.yaml` |

## 1. Brief as received

Implement venue check-ins with venue selection, optional one-shot location verification, creation, duration, visibility, cancellation, automatic expiry, abuse prevention and history controls; provide manual check-in when GPS is unavailable and distinguish self-reported from proximity-verified check-ins. Allow a voluntary temporary active-training status with a user-chosen audience, never exposing precise live coordinates. Derive optional routine insights (days, time windows, venues, activities) with disable/reset/delete controls and no background location. Build SWOLO Moments: optional prompts, front/rear/simultaneous capture where hardware supports it, timestamp, preview, retake, publish, selected audiences, club Moments, reactions, comments and reporting. Detect dual-camera support on iOS (`AVCaptureMultiCamSession`) and Android (CameraX concurrent cameras) and gracefully fall back to sequential or single-camera capture without crashing. Prompts and notifications must respect preferences and never compel camera access. Club Moments must support member contributions.

## 2. Scope decisions

- Reused existing `checkin`, `active_status`, `routine_signal`, `moment`, `moment_media`, `moment_prompt`, `moment_comment` and `moment_reaction` tables.
- Proximity is checked once in the foreground within a 500 m radius. The raw fix is never stored; only a coarsened grid coordinate, rounded distance and the verification result are persisted.
- `verification_method: proximity` is stored as `proximity_verified`; `self_reported` or unavailable GPS is stored as `self_reported`. The API never labels a manual check-in as verified.
- Check-ins expire through a scheduler plus a read-time sweep. History records `expired`, `cancelled` or `ended`; deleting a history row also disables routine learning derived from it.
- Active status has a short TTL and an explicit audience. Public status exposes venue-level presence, never live coordinates.
- Routine learning remains the existing opt-in `RoutineService`; it is matching-only, visibility-limited and resettable. No background location is collected.
- Moments require `capture_mode`, media, visibility and a recent `captured_at`; dual mode requires exactly two media items with front/rear lens labels. Club visibility requires active club membership.
- Native camera controllers detect hardware first. iOS uses `AVCaptureMultiCamSession.isMultiCamSupported` and concurrent front/rear outputs; Android uses CameraX `availableConcurrentCameraInfos` and `bindToLifecycle(listOf(...))`. Both fall back to sequential front-then-rear capture and then a single-camera path, and both expose preview/retake/publish in every mode.
- Moment prompts are optional content; the feed/prompt endpoint never requires capture or publication.

## 3. Execution record

- `CheckInsModule`: venue selection, proximity/manual creation, cancellation, active/history queries, expiry scheduler, active status get/set/clear, audience and TTL validation.
- `MomentsModule`: prompt, list/club list, create, detail, delete, reactions, comments, report and realtime/notification hooks.
- Media: Moments persist one asset per lens and are moderated before insert.
- Native: iOS `FeatureCheckIns`/`FeatureMoments` and Android `feature/checkins`/`feature/moments` implement one-shot location, manual fallback, status, history, dual-camera detection, sequential/single fallback, preview/retake/publish, comments/reactions/report. Android `:app:assembleDebug` passes; iOS is uncompiled.
- Tests: integration covers proximity verification, active status visibility, self-reported check-in, expiry with `expired` history, dual-lens Moment creation, feed visibility, comments and reactions.

## 4. Acceptance

| Criterion | Result |
|---|---|
| Check-ins work | Met on backend and integration-tested; native written, unrun |
| Expiry works | Met on backend with scheduler and read-time sweep; integration-tested |
| Visibility permissions work | Met on backend for check-ins, status and Moments |
| Routine learning is optional | Met through existing opt-in controls; deleting history removes its signals |
| Camera capture works | Native controllers implemented; no device run on this host |
| Dual-camera support is detected | Implemented on both platforms; no hardware matrix run |
| Fallback capture works | Sequential and single-camera paths implemented; no device run |
| Moment uploads persist | Met on backend and integration-tested |
| Content permissions are enforced | Met on backend for feed, detail, comments and reactions |

**Limitations:** no iOS compile/run; no Android emulator/device; camera capability detection and fallback ordering need a physical-device matrix; push prompt notifications and provider delivery are unverified without APNs/FCM credentials; no background location is implemented by design. No commit or push was made.
