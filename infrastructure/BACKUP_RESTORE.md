# Backup and restore

**Status:** scripts and procedure exist; no drill has run in this environment
(there is no PostgreSQL, Docker or AWS access here). Run the drill before the
first production deployment and record the result in `docs/DEV_LOG.md`.

## Targets

| Measure | Target | Mechanism |
|---|---|---|
| RPO (database) | 5 minutes | RDS automated backups with point-in-time recovery, 35-day retention (`rds.tf`) |
| RPO (media) | 24 hours | S3 versioning plus noncurrent-version retention; originals are also re-fetchable from members only while published |
| RTO (database) | 2 hours | PITR restore to a new instance, migration check, connection string switch |
| RTO (full stack) | 4 hours | `terraform apply` plus image tags from the last green `images` run |
| Backup verification | every restore | `pg_restore --list`, table count, `schema_migrations` head, PostGIS version |
| Off-site copy | daily | `scripts/db-backup.sh` with `BACKUP_S3_URI` |

## What is backed up

1. **Database** — RDS automated backups and PITR are primary. The logical dump
   from `scripts/db-backup.sh` is the portable, independently verifiable copy.
2. **Media** — S3 versioning, KMS encryption and lifecycle rules. Delete
   markers are recoverable for 30 days.
3. **Configuration** — non-secret configuration lives in Terraform. Runtime
   secrets live in AWS Secrets Manager; the secret has a recovery window of
   seven days. Provider keys must also exist in the provider's own console.
4. **Images** — ECR keeps the last 30 release images. Image tags are immutable.
5. **Contracts and migrations** — in git, not in a backup.

Not backed up by design: Redis (cache, rate-limit counters and job transport
are reconstructed), and local Mailpit mail.

## Daily backup

```bash
export DATABASE_URL='postgresql://...'
export BACKUP_S3_URI='s3://swolo-backups/production'
export BACKUP_RETENTION_DAYS=14
./scripts/db-backup.sh
```

The script writes a custom-format dump, a SHA-256 checksum, verifies the
archive with `pg_restore --list`, uploads both files, and deletes local copies
older than the retention window. It never prints the connection string.

Schedule it from the platform's scheduler (ECS scheduled task or a CI schedule)
with a role that can read the database secret and write the backup prefix.

## Restore drill (quarterly, and before launch)

Use a disposable database, never production.

```bash
# 1. Create an empty target.
createdb -h 127.0.0.1 -U swolo swolo_restore_drill

# 2. Restore.
export DATABASE_URL='postgresql://swolo:...@127.0.0.1:5432/swolo_restore_drill'
export APP_ENV=local
./scripts/db-restore.sh ./.local/backups/swolo-20261210T020000Z.dump

# 3. Prove the restored database serves the released code.
DATABASE_URL="$DATABASE_URL" pnpm --filter @swolo/platform db:migrate
DATABASE_URL="$DATABASE_URL" pnpm --filter @swolo/api test:integration

# 4. Record: wall-clock time, dump size, table count, PostGIS version,
#    migration head, and every query that failed.
```

The drill passes when step 2 exits 0, the migration runner reports no pending
files, and the integration suite passes against the restored database.

## Restore into production (approved incident only)

1. Declare the incident and freeze writes (scale API and worker to zero).
2. Restore RDS by point-in-time to a **new** instance. Do not overwrite the
   damaged instance until the new one is verified.
3. Verify with the queries above.
4. Point `DATABASE_URL` in the application secret at the new instance and roll
   the services.
5. Reconcile media: S3 versioning restores deleted objects; confirm the bucket
   policy and lifecycle are unchanged.
6. Re-open writes, watch error rate and queue depth for 30 minutes, then close
   the incident with a written timeline.

`scripts/db-restore.sh` refuses to run with `APP_ENV=production` unless
`ALLOW_PRODUCTION_RESTORE=true` is set for that approved action.

## Failure modes to test in the drill

- Dump file truncated: checksum verification must stop the restore.
- Migration checksum mismatch: the runner must refuse to continue.
- Redis unavailable: the API must fail closed on rate limits, not open.
- S3 unavailable: uploads fail; published media reads continue only if cached
  by the client.
