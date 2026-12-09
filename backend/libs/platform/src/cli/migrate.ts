import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { Client } from 'pg';
import { loadConfig } from '../config/env.js';

const MIGRATION_LOCK = 'swolo:migrations';
const MIGRATION_PATTERN = /^\d{4}_[a-z0-9_]+\.sql$/;

function output(message: string): void {
  process.stdout.write(`${message}\n`);
}

async function run(): Promise<void> {
  const config = loadConfig();
  const migrationsDirectory =
    process.env.MIGRATIONS_DIR ??
    path.join(config.repositoryRoot, 'backend', 'db', 'migrations');

  const entries = await readdir(migrationsDirectory, { withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && MIGRATION_PATTERN.test(entry.name))
    .map((entry) => entry.name)
    .sort();

  if (files.length === 0) {
    throw new Error(`No migrations found in ${migrationsDirectory}`);
  }

  const client = new Client({
    connectionString: config.databaseUrl,
    application_name: 'swolo-migrate',
  });
  await client.connect();

  try {
    await client.query('SELECT pg_advisory_lock(hashtext($1))', [MIGRATION_LOCK]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version text PRIMARY KEY,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const appliedResult = await client.query<{
      version: string;
      checksum: string;
    }>('SELECT version, checksum FROM schema_migrations ORDER BY version');
    const applied = new Map<string, string>(
      appliedResult.rows.map((row) => [row.version, row.checksum]),
    );

    for (const file of files) {
      const sql = await readFile(path.join(migrationsDirectory, file), 'utf8');
      const checksum = createHash('sha256').update(sql).digest('hex');
      const knownChecksum = applied.get(file);

      if (knownChecksum) {
        if (knownChecksum !== checksum) {
          throw new Error(`Applied migration ${file} has changed`);
        }
        output(`skip ${file}`);
        continue;
      }

      output(`apply ${file}`);
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          'INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)',
          [file, checksum],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }

    output(`migrations complete (${files.length} file${files.length === 1 ? '' : 's'})`);
  } finally {
    await client.query('SELECT pg_advisory_unlock(hashtext($1))', [MIGRATION_LOCK]).catch(
      () => undefined,
    );
    await client.end();
  }
}

run().catch((error: unknown) => {
  process.stderr.write(
    `migration failed: ${error instanceof Error ? error.message : 'unknown error'}\n`,
  );
  process.exitCode = 1;
});
