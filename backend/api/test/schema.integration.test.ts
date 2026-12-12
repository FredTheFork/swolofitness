import { randomUUID } from 'node:crypto';
import { Test, type TestingModule } from '@nestjs/testing';
import type { PoolClient } from 'pg';
import { Database, loadConfig, uuidv7 } from '@swolo/platform';
import { buildCoreModule } from '../src/core/core.module.js';

const describeIntegration =
  process.env.RUN_INTEGRATION === '1' ? describe : describe.skip;

describeIntegration('Phase 3 schema, constraints and PostGIS', () => {
  let module: TestingModule;
  let database: Database;

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [buildCoreModule(loadConfig({ loadEnvFile: false }))],
    }).compile();
    database = module.get(Database);
  });

  afterAll(async () => {
    await module.close();
  });

  async function users(client: PoolClient): Promise<[string, string]> {
    const a = randomUUID();
    const b = randomUUID();
    for (const [id, label] of [
      [a, 'a'],
      [b, 'b'],
    ] as const) {
      await client.query(
        `INSERT INTO app_user (id, email, status, locale, timezone)
         VALUES ($1, $2, 'active', 'en', 'UTC')`,
        [id, `schema.${label}.${id}@example.com`],
      );
    }
    return [a, b];
  }

  async function rejects(work: (client: PoolClient) => Promise<void>, code: string) {
    await expect(database.transaction(work)).rejects.toMatchObject({ code });
  }

  it('has every application table from the migration set', async () => {
    const result = await database.query<{ count: number }>(
      `SELECT count(*)::int AS count
         FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
          AND table_name NOT IN ('schema_migrations', 'spatial_ref_sys')`,
    );
    // 150 application tables plus staff_recovery_code (0027), store_notification
    // and order_receipt (0028), member_invite and member_invite_acceptance (0029).
    // Update this count only with a migration that adds or drops a table.
    expect(result.rows[0]?.count).toBe(156);
  });

  it('has PostGIS installed, a geography column and a spatial index', async () => {
    const postgis = await database.query<{ version: string }>('SELECT postgis_version() AS version');
    expect(postgis.rows[0]?.version).toMatch(/^3\./);

    const column = await database.query<{ udt_name: string }>(
      `SELECT udt_name FROM information_schema.columns
        WHERE table_name = 'venue' AND column_name = 'location'`,
    );
    expect(column.rows[0]?.udt_name).toBe('geography');

    const index = await database.query<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes
        WHERE tablename = 'venue' AND indexname = 'idx_venue_location'`,
    );
    expect(index.rows[0]?.indexdef).toContain('gist');
  });

  it('computes spatial distance and stores a venue point', async () => {
    const within = await database.query<{ near: boolean }>(
      `SELECT ST_DWithin(
         ST_SetSRID(ST_MakePoint(-0.1276, 51.5072), 4326)::geography,
         ST_SetSRID(ST_MakePoint(-0.1260, 51.5079), 4326)::geography,
         1000
       ) AS near`,
    );
    expect(within.rows[0]?.near).toBe(true);

    await database.transaction(async (client) => {
      const userId = uuidv7();
      await client.query(
        `INSERT INTO app_user (id, email, status, locale, timezone)
         VALUES ($1, $2, 'active', 'en', 'Europe/London')`,
        [userId, `venue.${userId}@example.com`],
      );
      const venueId = uuidv7();
      await client.query(
        `INSERT INTO venue
           (id, slug, name, city, country_code, timezone, location, venue_type, created_by)
         VALUES ($1, $2, 'Spatial Test Gym', 'London', 'GB', 'Europe/London',
                 ST_SetSRID(ST_MakePoint(-0.1276, 51.5072), 4326)::geography, 'gym', $3)`,
        [venueId, `spatial-${venueId}`, userId],
      );
      const row = await client.query<{ distance: number }>(
        `SELECT round(ST_Distance(location,
           ST_SetSRID(ST_MakePoint(-0.1200, 51.5100), 4326)::geography)::numeric, 1)::float8 AS distance
           FROM venue WHERE id = $1`,
        [venueId],
      );
      expect(row.rows[0]?.distance).toBeGreaterThan(0);
      throw new Error('rollback');
    }).catch((error: unknown) => {
      if (!(error instanceof Error) || error.message !== 'rollback') throw error;
    });
  });

  it('prevents duplicate follows and self-follows', async () => {
    await rejects(async (client) => {
      const [a, b] = await users(client);
      await client.query('INSERT INTO follow (follower_id, followee_id) VALUES ($1, $2)', [a, b]);
      await client.query('INSERT INTO follow (follower_id, followee_id) VALUES ($1, $2)', [a, b]);
    }, '23505');

    await rejects(async (client) => {
      const [a] = await users(client);
      await client.query('INSERT INTO follow (follower_id, followee_id) VALUES ($1, $1)', [a]);
    }, '23514');
  });

  it('keeps connections ordered and unique', async () => {
    await rejects(async (client) => {
      const [a, b] = await users(client);
      const [low, high] = [a, b].sort();
      await client.query('INSERT INTO connection (user_a_id, user_b_id) VALUES ($1, $2)', [
        low,
        high,
      ]);
      await client.query('INSERT INTO connection (user_a_id, user_b_id) VALUES ($1, $2)', [
        high,
        low,
      ]);
    }, '23514');
  });

  it('rejects invalid privacy, availability and email values', async () => {
    await rejects(async (client) => {
      const [a] = await users(client);
      await client.query(
        `INSERT INTO profile_privacy (user_id, profile_visibility)
         VALUES ($1, 'everyone')`,
        [a],
      );
    }, '23514');

    await rejects(async (client) => {
      const [a] = await users(client);
      await client.query(
        `INSERT INTO availability_window
           (user_id, weekday, start_local_time, end_local_time, timezone)
         VALUES ($1, 1, '20:00', '19:00', 'UTC')`,
        [a],
      );
    }, '23514');

    await rejects(async (client) => {
      await client.query(
        `INSERT INTO app_user (id, email, status, locale, timezone)
         VALUES ($1, 'not-an-email', 'active', 'en', 'UTC')`,
        [uuidv7()],
      );
    }, '23514');
  });

  it('rejects an invalid media purpose and enforces checksums', async () => {
    await rejects(async (client) => {
      const [a] = await users(client);
      await client.query(
        `INSERT INTO media_asset
           (id, owner_id, purpose, status, content_type, byte_size, checksum_sha256, storage_key)
         VALUES ($1, $2, 'not_a_purpose', 'pending', 'image/jpeg', 10, $3, $4)`,
        [uuidv7(), a, 'a'.repeat(64), `media-${uuidv7()}`],
      );
    }, '23514');

    await rejects(async (client) => {
      const [a] = await users(client);
      await client.query(
        `INSERT INTO media_asset
           (id, owner_id, purpose, status, content_type, byte_size, checksum_sha256, storage_key)
         VALUES ($1, $2, 'avatar', 'pending', 'image/jpeg', 10, 'short', $3)`,
        [uuidv7(), a, `media-${uuidv7()}`],
      );
    }, '23514');
  });
});
