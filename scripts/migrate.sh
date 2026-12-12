#!/usr/bin/env bash
# Apply backend/db/migrations exactly once, in lexicographic order.
#
# The runner itself (backend/libs/platform/src/cli/migrate.ts) takes a
# PostgreSQL advisory lock, records each file with its SHA-256 checksum in
# schema_migrations and refuses to continue if an applied file changed.
#
# Local / CI:   DATABASE_URL=... ./scripts/migrate.sh
# Container:    ./scripts/migrate.sh --container
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

mode="host"
if [[ "${1:-}" == "--container" ]]; then
  mode="container"
  shift
fi

if [[ "$mode" == "container" ]]; then
  exec docker compose --profile production-like run --rm migrate
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
  for candidate in .env.production-like .env.local .env; do
    if [[ -f "$candidate" ]]; then
      set -a
      # shellcheck disable=SC1090
      source "$candidate"
      set +a
      break
    fi
  done
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "migrate: DATABASE_URL is required" >&2
  exit 1
fi

export MIGRATIONS_DIR="${MIGRATIONS_DIR:-$ROOT/backend/db/migrations}"
echo "migrate: applying $MIGRATIONS_DIR"
corepack pnpm --filter @swolo/platform db:migrate
