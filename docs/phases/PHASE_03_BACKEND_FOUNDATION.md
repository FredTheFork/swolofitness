# Phase 3 — Backend Foundation, Database and Core Services

| | |
|---|---|
| Status | Implemented — backend locally verified; iOS/native verification incomplete |
| Started / completed | 2026-12-07 |
| Brief | Owner Phase 3 prompt: PostgreSQL, core entities, service foundations, security and OpenAPI |
| Supersedes | None |

## 1. Delivered

- Forward-only migrations `0001_extensions.sql` … `0012_community_preference.sql` with a checksum ledger.
- PostgreSQL/PostGIS schema for identity, profiles, social graph, taxonomy, venues, communities, events, messaging, media, content, check-ins, trainers, payments, matching, notifications, moderation, audit and platform tables.
- NestJS modules for auth, account, profiles, media and system; global authentication/authorisation, validation, rate limiting, problem+json errors, structured logging, transactions, audit/outbox and health checks.
- Background worker with system and domain queues, `email.send` handling through an SMTP adapter, and graceful shutdown.
- OpenAPI contract extended with the external account-deletion page/endpoints and Phase 4 identity fields.

## 2. Verification

| Check | Result |
|---|---|
| Empty database → all migrations | 12 files applied; 127 application tables, `schema_migrations`, `spatial_ref_sys` |
| PostGIS | 3.7; six GiST indexes; `geography(Point,4326)` |
| Foreign keys | 218 |
| Backend typecheck/lint | Pass |
| Backend tests | 44 unit/process; 26 integration |
| Contract | 235 paths / 291 operations / 93 schemas (current, after Phase 11) |
| Architecture / docs | Pass |

## 3. Not verified

- iOS build and tests; Android instrumentation/device launch.
- Docker Compose orchestration, GitHub Actions, tunnel exposure, load/performance, backup/restore and production infrastructure.
- No production deployment exists.

## 4. Notes

- The physical `user` table is named `app_user`; `payment_order` is the order aggregate.
- `date_of_birth` is nullable in the database only to support the deletion tombstone; registration still requires it and the API enforces 18+.
- Phase 4 was requested by the owner before formal Phase 2 acceptance; that exception is recorded in `PHASE_PROGRESS.md`.
