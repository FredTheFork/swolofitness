#!/usr/bin/env bash
# Logical backup of the SWOLO database. RDS automated backups and
# point-in-time recovery are the primary mechanism; this script is the
# portable copy used for drills, migrations between environments and an
# independent off-site copy.
#
#   DATABASE_URL=postgresql://... ./scripts/db-backup.sh
#   BACKUP_S3_URI=s3://bucket/prefix ./scripts/db-backup.sh
set -euo pipefail

DATABASE_URL="${DATABASE_URL:?DATABASE_URL is required}"
OUT_DIR="${BACKUP_DIR:-./.local/backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
FILE="$OUT_DIR/swolo-$STAMP.dump"

command -v pg_dump >/dev/null || { echo "pg_dump is required" >&2; exit 1; }
mkdir -p "$OUT_DIR"
umask 077

echo "backup: dumping to $FILE"
pg_dump \
  --dbname "$DATABASE_URL" \
  --format=custom \
  --compress=9 \
  --no-owner \
  --no-privileges \
  --file "$FILE"

echo "backup: verifying archive"
pg_restore --list "$FILE" >/dev/null

# The checksum file records the basename so verification works after the dump
# is moved or downloaded elsewhere.
(cd "$OUT_DIR" && sha256sum "$(basename "$FILE")" > "$(basename "$FILE").sha256")
echo "backup: checksum $(cut -d' ' -f1 "$FILE.sha256")"

if [[ -n "${BACKUP_S3_URI:-}" ]]; then
  command -v aws >/dev/null || { echo "aws CLI is required for BACKUP_S3_URI" >&2; exit 1; }
  aws s3 cp --only-show-errors "$FILE" "${BACKUP_S3_URI%/}/$(basename "$FILE")"
  aws s3 cp --only-show-errors "$FILE.sha256" "${BACKUP_S3_URI%/}/$(basename "$FILE").sha256"
  echo "backup: uploaded to ${BACKUP_S3_URI%/}"
fi

if [[ "$RETENTION_DAYS" =~ ^[0-9]+$ ]] && (( RETENTION_DAYS > 0 )); then
  find "$OUT_DIR" -name 'swolo-*.dump*' -type f -mtime "+$RETENTION_DAYS" -print -delete
fi

echo "backup: done"
