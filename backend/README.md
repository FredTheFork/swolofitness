# SWOLO backend — Phase 2 foundation

One TypeScript/NestJS codebase with three independently deployable processes.
The architecture authority is
[`docs/architecture/BACKEND_ARCHITECTURE.md`](../docs/architecture/BACKEND_ARCHITECTURE.md);
this file is the operator's quick reference for the scaffold that exists today.

| Process | Package | Local port | Phase 2 behaviour |
|---|---|---|---|
| Member API | `@swolo/api` | `127.0.0.1:3000` | `/v1/health`, `/v1/config`, `/health/live`, `/health/ready`, local `/v1/map/style.json`, problem+json errors |
| Staff/admin API | same process, second listener | `127.0.0.1:3002` | admin health only; member routes are not registered |
| Realtime | `@swolo/realtime` | `127.0.0.1:3001` | authenticated `/v1/socket`, header-only bearer token, hello/ready, heartbeat, explicit Phase 9 error for topics |
| Worker | `@swolo/workers` | no public port | BullMQ queue `system`, Redis readiness heartbeat, graceful shutdown |

No product feature endpoint is implemented. Feature modules arrive in their
owning phases; the contract already defines them.

## Run

From the repository root:

```bash
./scripts/dev-up          # containers, migrations, fixtures, all three processes
./scripts/dev-health      # API, admin, realtime, Postgres, Redis, Mailpit, worker
./scripts/dev-logs
./scripts/dev-down
```

`dev-up` generates an untracked, mode-600 `.env.local` with throwaway secrets.
Nothing in this directory reads a secret from a committed file.

## Verify without containers

```bash
corepack pnpm typecheck
corepack pnpm test
corepack pnpm lint
corepack pnpm check:contracts
corepack pnpm check:architecture
corepack pnpm build
```

The API, realtime and worker tests run without PostgreSQL/Redis by substituting
their dependencies at the application boundary. With the local stack running:

```bash
set -a; source .env.local; set +a
RUN_INTEGRATION=1 corepack pnpm --filter @swolo/api test:integration
```

## Layout

```
backend/
  api/                 NestJS HTTP bootstrap + second admin listener
  realtime/            WebSocket gateway process
  workers/             BullMQ workers and schedulers
  libs/platform/       config, PostgreSQL, Redis, health, migrations, fixtures
  db/migrations/       forward-only SQL; Phase 3 adds the domain schema
```

`scripts/check-architecture.mjs` enforces the required artifacts, provider-SDK
imports, filesystem and `process.env` confinement, and feature/client boundary
patterns. Full module acyclicity and table ownership become mechanically
checkable when Phase 3 creates the modules and tables; until then they are review
rules, not claims of an executable check.

## Current limits

- Database schema is only the required extensions; 127 domain tables are Phase 3.
- Realtime topic subscription, replay and Redis connection registry are Phase 9.
- Auth endpoints and token issuance are Phase 4; the realtime gateway already
  verifies the access-token claims it will receive.
- No media, payment, email or push feature code exists yet.
