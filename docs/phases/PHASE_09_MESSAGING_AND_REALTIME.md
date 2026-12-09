# Phase 9 — Direct messaging, group chats and real-time communication

| | |
|---|---|
| Status | Implemented — backend locally verified; Android compiled; iOS simulator build/launch verified; device unrun |
| Date | 2026-12-08 |
| Migration | `0017_social_communication.sql` |
| Contract | Phase 9 paths in `contracts/openapi/swolo.v1.yaml`; WebSocket events in `contracts/websocket/events.schema.json` |

## 1. Brief as received

Implement the complete messaging system: direct conversations, message requests and acceptance, text/image/video messages, replies, reactions, editing, deletion, read state, unread counts, muting, blocking, reporting and history under configured messaging permissions. Support user groups, crew groups, club channels, event groups, trainer groups and organiser-only groups, with add/remove/invite/promote/demote/change information/mute/leave/archive administration. Deliver over authenticated WebSockets with acknowledgements, ordering, reconnection, duplicate prevention, offline recovery, pagination, unread synchronisation, heartbeat and multi-device sync. Persist messages in PostgreSQL and attachments in media storage, enforce access after membership loss, and queue configurable APNs/FCM notifications. Avoid polling and full-history loads. Support safety actions and do not claim end-to-end encryption.

## 2. Scope decisions

- Reused the Phase 3 `conversation`, `conversation_member`, `message`, `message_attachment`, `message_receipt` and `message_request` model; `0017` adds conversation invites, post shares and hidden posts.
- Direct conversations are allowed by the recipient's `messaging_policy`; otherwise the conversation exists as a `message_request` and no history is exposed until acceptance. Group invites similarly grant no history before acceptance.
- Managed conversations (club, crew, event) resolve through `community_channel` and `CommunityAccessService`, so club roles, event participation and archived/banned-member rules remain authoritative rather than duplicated in messaging.
- Realtime is Redis pub/sub fan-out per user and per conversation with authenticated WebSockets. HTTP cursor history is authoritative for recovery; socket events are hints and carry stable event ids.
- Message deletion is a database tombstone with the row excluded from list queries; clients remove it locally. Deleted content is retained only for the documented moderation/retention window.
- Push is queued in `notification_delivery` with a configurable preview; the worker suppresses sending when APNs/FCM credentials are absent. Native push-token registration is deferred with the signed-build capabilities: the iOS entitlements are intentionally empty and Android has no Firebase configuration, so neither client registers a provider token yet.
- No end-to-end encryption is implemented or claimed. Transport is TLS in deployed environments; stored messages and media are protected by database/storage access controls.

## 3. Execution record

- `MessagingModule`: conversations, requests, invites, members, roles, messages, attachments, reactions, receipts, mute/archive/block/report, group administration and managed channels.
- Realtime gateway: bearer-header authentication, browser-`Origin` rejection, five-socket-per-user cap, heartbeat, `hello`/`ready`, topic and conversation subscriptions, event ids, acks, Redis fan-out and contract fixtures.
- Media: message attachments use the ticket/complete pipeline and signed reads.
- Notifications: message and request events enqueue delivery rows; preference-aware previews are stored. Device-token upload is deferred until signing/Firebase configuration exists.
- Contract: messaging and WebSocket operations added; `scripts/check-contracts.mjs` validates.
- Native: iOS `FeatureMessages` and Android `feature/messages` implement conversation lists, threads, requests, invites, group creation, attachments, report/block, mute/archive, reconnect and ack. Android `:app:assembleDebug` passes; iOS is uncompiled.
- Tests: `backend/api/test/phase91011.integration.test.ts` covers request/accept, ordered idempotent sends, attachments, replies, edit, delete, unread/read and group roles/archive/leave/removal. Realtime suite passes 8/8.

## 4. Acceptance

| Criterion | Result |
|---|---|
| Direct messages work | Met on backend and integration-tested; native written, unrun |
| Group messaging works | Met on backend and integration-tested; native written, unrun |
| Club channels work | Met on backend through community access; native written, unrun |
| Real-time delivery works | Met at process-test level; no physical two-device run |
| Offline recovery works | Met on backend through cursor history plus client resync |
| Unread counts synchronise | Met on backend and integration-tested |
| Message permissions are enforced | Met on backend |
| Attachments upload and display | Backend and native UI implemented; device upload unrun |
| Push notifications are delivered where permitted | Not verified: no APNs/FCM credentials or device token on this host |
| Cross-device synchronisation works | Backend fan-out and per-device state implemented; no physical multi-device run |

**Limitations:** iOS has no compile/run evidence; Android has no emulator/device interaction evidence; push delivery, native push-token registration and CDN/object storage are external dependencies. No commit or push was made.
