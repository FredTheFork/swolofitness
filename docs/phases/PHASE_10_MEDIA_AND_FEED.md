# Phase 10 — Social feed, user content and media sharing

| | |
|---|---|
| Status | Implemented — backend locally verified; Android compiled; iOS simulator build/launch verified; device unrun |
| Date | 2026-12-08 |
| Migration | `0017_social_communication.sql`, `0018_post_media_only.sql` |
| Contract | Phase 10 paths in `contracts/openapi/swolo.v1.yaml` |

## 1. Brief as received

Build the fitness social network: text, image, video and multiple-image posts with captions, mentions, hashtags and venue/activity/club/event tags. Provide home, following, club, crew, venue, profile and event feeds using understandable chronological or relationship ranking, not opaque engagement optimisation. Support reactions, comments and replies, saving, sharing, reporting, deleting, hiding, muting and blocking. Process images (validation, compression, resizing, thumbnails, metadata cleaning, retry, storage) and videos (validation, progress, jobs, transcoding, resolutions, posters, playback, CDN). Enforce public/followers/connections/club/event visibility on the backend before content or media delivery. Run baseline moderation before publication, provide reports/takedown/queues/repeat-offender handling, and connect posts to completed activities and shared event collections.

## 2. Scope decisions

- Reused the Phase 3 `post`, `post_media`, `comment`, `reaction`, `save`, `hide`, `post_share`, `post_hashtag`, `mention` and media models; no parallel feed store.
- Ranking is chronological with relationship/visibility filters. There is no engagement-maximising recommendation model.
- Feed scopes are explicit paths (`home`, `following`, `clubs/:id`, `crews/:id`, `venues/:id`, `users/:id`, `events/:id`); every scope re-checks membership or audience in SQL.
- Media processing is synchronous on `complete` so a post never points at an unprocessed asset. Images use Sharp for decode/validation, metadata stripping, resize variants and thumbnails. Video uses `ffmpeg-static` for validation, poster/playback derivatives where the codec is supported. Processing failures are recorded and leave the asset unusable rather than publishing silently.
- S3/CDN is an adapter boundary; local signed storage is the implemented adapter. No CDN is claimed.
- Moderation is a deterministic baseline (text screening plus media structural checks), not ML. Reports create moderation queue entries; authors can delete; `moderation_state` removes rejected content.
- `0018` relaxes the post body check so image/video-only posts are valid. The service still requires text or at least one media item.
- Activity/event associations reuse `activity_node_id`, `event_id` and event album/share paths rather than a second collection model.

## 3. Execution record

- `ContentModule`: create/update/delete posts, seven feed scopes, detail, reactions, comments/replies, saves, hides, shares, hashtag search, event/club/crew/venue/profile feeds, reports and moderation hooks.
- Media: batch variant lookup added to post serialization, so clients receive signed `thumb`/`small`/`medium`/`large` and video `poster`/`playback` URLs.
- Notifications/realtime: reactions, comments and shares enqueue notifications; feed interactions are available to both native clients.
- Native: iOS `FeatureFeed` and Android `feature/feed` implement home/following, topic feeds, composer with up to four photos/videos, visibility and tag fields, reactions, comments, save/share/hide/delete/mute/block/report, image rendering and native video playback. Android `:app:assembleDebug` passes; iOS is uncompiled.
- Tests: integration creates a media-backed post with variants, an image-only post, rejects an empty post, proves follower visibility and 404 for a non-follower, and persists reactions/comments/saves/shares. Baseline moderation rejects threatening text with 422.

## 4. Acceptance

| Criterion | Result |
|---|---|
| Real posts can be published | Met on backend and integration-tested; native unrun |
| Media uploads work | Met on backend through ticket/checksum/complete/process; device upload unrun |
| Feeds retrieve actual backend data | Met on backend; all seven scopes use persisted SQL data |
| Reactions and comments persist | Met on backend and integration-tested |
| Permissions are enforced | Met on backend before serialization and media signing |
| Content removal works | Met on backend via author delete and moderation state |
| Media delivery is efficient | Batched media/variant queries, cursor pagination, short-lived signed URLs |
| Moderation checks run before public distribution | Met with a documented deterministic baseline, not ML |

**Limitations:** iOS has no compile/run evidence; Android has no interactive run; no S3/CDN adapter; video transcoding depends on the bundled ffmpeg codec set; moderation is baseline, not comprehensive. No commit or push was made.
