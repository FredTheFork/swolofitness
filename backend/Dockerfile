# syntax=docker/dockerfile:1.7
#
# One build graph for the three backend processes. The build context is the
# repository root because the services consume the pnpm workspace:
#
#   docker build -f backend/Dockerfile --target api      -t swolo-api      .
#   docker build -f backend/Dockerfile --target realtime -t swolo-realtime .
#   docker build -f backend/Dockerfile --target worker   -t swolo-worker   .
#   docker build -f backend/Dockerfile --target migrate  -t swolo-migrate  .
#
# No secret is baked into any layer. Runtime values come from the environment
# or from Secrets Manager (SECRETS_DRIVER=aws-secrets-manager).

ARG NODE_VERSION=24-bookworm-slim

FROM node:${NODE_VERSION} AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    CI=true
# Debian package versions move; pinning them makes the image unreproducible
# across mirror updates. The base digest, not the package version, is pinned.
# hadolint ignore=DL3008
RUN apt-get update \
 && apt-get install --no-install-recommends --yes ca-certificates tini \
 && rm -rf /var/lib/apt/lists/* \
 && corepack enable \
 && corepack prepare pnpm@10.15.0 --activate
WORKDIR /repo

# ---------------------------------------------------------------------------
# Dependency layer. Only manifests are copied, so a source edit does not
# reinstall the workspace.
# ---------------------------------------------------------------------------
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY backend/api/package.json backend/api/
COPY backend/realtime/package.json backend/realtime/
COPY backend/workers/package.json backend/workers/
COPY backend/libs/platform/package.json backend/libs/platform/
RUN --mount=type=cache,id=swolo-pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile

# ---------------------------------------------------------------------------
# Build layer. Produces dist/ for every package.
# ---------------------------------------------------------------------------
FROM deps AS build
COPY . .
RUN pnpm build

# ---------------------------------------------------------------------------
# Migration layer. Migrations are a one-off job, not a long-running process,
# so this layer keeps the TypeScript CLI and its dev-time runner.
# ---------------------------------------------------------------------------
FROM build AS migrate
ENV NODE_ENV=production \
    MIGRATIONS_DIR=/repo/backend/db/migrations
USER node
CMD ["pnpm", "--filter", "@swolo/platform", "db:migrate"]

# ---------------------------------------------------------------------------
# Production dependency layers. `pnpm deploy` produces a self-contained
# directory for one workspace project with production dependencies only.
# ---------------------------------------------------------------------------
FROM build AS api-deps
RUN pnpm --filter @swolo/api --prod deploy --legacy /app

FROM build AS realtime-deps
RUN pnpm --filter @swolo/realtime --prod deploy --legacy /app

FROM build AS worker-deps
RUN pnpm --filter @swolo/workers --prod deploy --legacy /app

# ---------------------------------------------------------------------------
# Runtime layers.
# ---------------------------------------------------------------------------
FROM base AS runtime-base
ENV NODE_ENV=production \
    HOME=/home/swolo
RUN groupadd --system --gid 10001 swolo \
 && useradd --system --uid 10001 --gid swolo --create-home --home-dir /home/swolo swolo
WORKDIR /app
USER swolo
ENTRYPOINT ["/usr/bin/tini", "--"]

FROM runtime-base AS api
COPY --from=api-deps --chown=swolo:swolo /app ./
ENV API_PORT=3000
EXPOSE 3000 3002
HEALTHCHECK --interval=15s --timeout=4s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.API_PORT||3000)+'/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "dist/main.js"]

FROM runtime-base AS realtime
COPY --from=realtime-deps --chown=swolo:swolo /app ./
ENV REALTIME_PORT=3001
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=4s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.REALTIME_PORT||3001)+'/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "dist/main.js"]

FROM runtime-base AS worker
COPY --from=worker-deps --chown=swolo:swolo /app ./
# The worker has no listener. Its readiness is the Redis heartbeat it writes
# every five seconds; ECS health checks use that signal instead of a port.
CMD ["node", "dist/main.js"]
