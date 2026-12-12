#!/usr/bin/env bash
# Restore a logical backup into an EMPTY or disposable database.
#
#   DATABASE_URL=postgresql://... ./scripts/db-restore.sh ./.local/backups/swolo-...dump
#
# This script deletes and recreates every object in the target database. It
# refuses to run against APP_ENV=production unless ALLOW_PRODUCTION_RESTORE=true
# is set deliberately for an approved incident.
set -euo pipefail

FILE="${1:-}"
DATABASE_URL="${DATABASE_URL:?DATABASE_URL is required}"

[[ -n "$FILE" && -f "$FILE" ]] || { echo "usage: db-restore.sh <backup.dump>" >&2; exit 1; }
command -v pg_restore >/dev/null || { echo "pg_restore is required" >&2; exit 1; }
command -v psql >/dev/null || { echo "psql is required" >&2; exit 1; }

if [[ "${APP_ENV:-local}" == "production" && "${ALLOW_PRODUCTION_RESTORE:-false}" != "true" ]]; then
  echo "refusing to restore into production without ALLOW_PRODUCTION_RESTORE=true" >&2
  exit 1
fi

if [[ -f "$FILE.sha256" ]]; then
  echo "restore: verifying checksum"
  (cd "$(dirname "$FILE")" && sha256sum --check --quiet "$(basename "$FILE").sha256")
fi

pg_restore --list "$FILE" >/dev/null

echo "restore: replacing objects in the target database"
pg_restore \
  --dbname "$DATABASE_URL" \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges \
  --exit-on-error \
  "$FILE"

echo "restore: verifying"
psql --dbname "$DATABASE_URL" --no-psqlrc --tuples-only --command \
  "SELECT count(*) AS application_tables FROM information_schema.tables WHERE table_schema = 'public';"
psql --dbname "$DATABASE_URL" --no-psqlrc --tuples-only --command \
  "SELECT version, applied_at FROM schema_migrations ORDER BY version DESC LIMIT 1;"
psql --dbname "$DATABASE_URL" --no-psqlrc --command \
  "SELECT PostGIS_Version() AS postgis;"

echo "restore: done. Run the released API's smoke check before serving traffic."
