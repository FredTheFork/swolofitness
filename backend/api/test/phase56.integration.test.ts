import { createHash, randomUUID } from 'node:crypto';
import { Test, type TestingModule } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Database, loadConfig } from '@swolo/platform';
import { Redis } from 'ioredis';
import request from 'supertest';
import { buildAppModule } from '../src/app.module.js';
import { configureApp } from '../src/bootstrap.js';
import { JOB_QUEUE, type JobQueue } from '../src/common/jobs/job-queue.js';
import { VenuesService } from '../src/venues/venues.service.js';

const describeIntegration =
  process.env.RUN_INTEGRATION === '1' ? describe : describe.skip;

class FakeJobQueue implements JobQueue {
  enqueue(): Promise<void> {
    return Promise.resolve();
  }

  close(): Promise<void> {
    return Promise.resolve();
  }
}

const PASSWORD = 'CorrectHorseBattery3';

interface TestMember {
  id: string;
  email: string;
  username: string;
  access: string;
}

describeIntegration('Phase 5/6 venues, discovery and matching', () => {
  let app: NestExpressApplication;
  let module: TestingModule;
  let database: Database;
  let venueId: string;
  let activityId: string;
  let activityName: string;
  let first: TestMember;
  let second: TestMember;
  let third: TestMember;
  let staffId: string;
  let clubId: string;
  const createdUserIds: string[] = [];

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  const register = async (label: string): Promise<TestMember> => {
    const email = `phase56.${label}.${Date.now()}.${randomUUID().slice(0, 8)}@example.com`;
    const response = await request(app.getHttpServer())
      .post('/v1/auth/register')
      .send({
        email,
        password: PASSWORD,
        date_of_birth: '1992-04-12',
        locale: 'en-GB',
        timezone: 'Europe/London',
        accepted_terms_version: '2026-01-01',
        accepted_privacy_version: '2026-01-01',
        device: {
          installation_id: `android-${randomUUID()}`,
          platform: 'android',
          app_version: '0.1.0',
          locale: 'en-GB',
          timezone: 'Europe/London',
        },
      });
    expect(response.status).toBe(201);
    const access = response.body.access_token as string;
    const me = await request(app.getHttpServer())
      .get('/v1/me')
      .set(auth(access))
      .expect(200);
    const id = me.body.user_id as string;
    createdUserIds.push(id);
    const username = me.body.profile.username as string;
    await database.query('UPDATE app_user SET email_verified_at = now() WHERE id = $1', [id]);
    await database.query(
      `UPDATE profile
          SET display_name = $2,
              onboarding_completed_at = now(),
              city = 'London',
              region = 'England',
              country_code = 'GB',
              timezone = 'Europe/London',
              profile_completeness = 50
        WHERE user_id = $1`,
      [id, `Phase 56 ${label}`],
    );
    return { id, email, username, access };
  };

  const optIn = async (member: TestMember) => {
    const privacy = {
      discoverable: true,
      follower_approval_required: false,
      messaging_policy: 'everyone',
      availability_visibility: 'connections',
      checkin_visibility: 'connections',
      presence_visibility: 'nobody',
      matching_opt_out: false,
      routine_learning_enabled: false,
      profile_visibility: 'public',
    };
    await request(app.getHttpServer())
      .put('/v1/me/privacy')
      .set(auth(member.access))
      .send(privacy)
      .expect(200);
    await request(app.getHttpServer())
      .put('/v1/me/activities')
      .set(auth(member.access))
      .send({
        data: [
          {
            activity_node_id: activityId,
            experience_level: 'intermediate',
            is_favourite: true,
          },
        ],
      })
      .expect(200);
    await request(app.getHttpServer())
      .put('/v1/me/preferences')
      .set(auth(member.access))
      .send({
        intensity: 'high',
        environment: ['gym'],
        group_size_preference: 'small_group',
        social_intent: 'both',
        frequency: 'several_times_week',
        partner_preference: 'regular',
        community_preference: 'crews',
      })
      .expect(200);
    await request(app.getHttpServer())
      .put('/v1/me/availability')
      .set(auth(member.access))
      .send({
        data: [
          {
            weekday: 'monday',
            start_local_time: '18:00',
            end_local_time: '20:00',
            timezone: 'Europe/London',
            kind: 'recurring',
          },
        ],
      })
      .expect(200);
    await request(app.getHttpServer())
      .put('/v1/me/favourite-venues')
      .set(auth(member.access))
      .send({ venue_ids: [venueId], visibility: 'public' })
      .expect(204);
  };

  beforeAll(async () => {
    const config = loadConfig({ loadEnvFile: false });
    const redis = new Redis(config.redisUrl, { maxRetriesPerRequest: 1 });
    const keys = await redis.keys('swolo:*:ratelimit:*');
    if (keys.length > 0) await redis.del(...keys);
    redis.disconnect();

    module = await Test.createTestingModule({ imports: [buildAppModule(config)] })
      .overrideProvider(JOB_QUEUE)
      .useValue(new FakeJobQueue())
      .compile();
    app = module.createNestApplication<NestExpressApplication>({ logger: false });
    configureApp(app, config);
    await app.init();
    database = module.get(Database);

    const taxonomy = await request(app.getHttpServer()).get('/v1/taxonomy').expect(200);
    const node = (taxonomy.body as { data: { id: string; name: string }[] }).data[0];
    if (!node) throw new Error('Taxonomy seed is empty');
    activityId = node.id;
    activityName = node.name;

    first = await register('a');
    second = await register('b');
    third = await register('c');

    const venue = await database.query<{ id: string }>(
      `INSERT INTO venue
         (slug, name, venue_type, description, address_line1, city, region,
          postal_code, country_code, timezone, location)
       VALUES ($1, 'Harbour Strength', 'gym', 'Integration-test venue',
               '1 Harbour Way', 'London', 'England', 'E1 1AA', 'GB',
               'Europe/London',
               ST_SetSRID(ST_MakePoint(-0.12, 51.51), 4326)::geography)
       RETURNING id`,
      [`harbour-strength-${randomUUID().slice(0, 8)}`],
    );
    venueId = venue.rows[0]?.id ?? '';
    await database.query(
      'INSERT INTO venue_activity (venue_id, activity_node_id) VALUES ($1, $2)',
      [venueId, activityId],
    );
    const club = await database.query<{ id: string }>(
      `INSERT INTO club (created_by, slug, name, privacy_mode)
       VALUES ($1, $2, 'Harbour Run Club', 'public') RETURNING id`,
      [first.id, `harbour-run-${randomUUID().slice(0, 8)}`],
    );
    clubId = club.rows[0]?.id ?? '';
    await database.query(
      'INSERT INTO club_venue (club_id, venue_id) VALUES ($1, $2)',
      [clubId, venueId],
    );

    await optIn(first);
    await optIn(second);
    await optIn(third);
  });

  afterAll(async () => {
    if (database) {
      const ids = createdUserIds;
      if (clubId) await database.query('DELETE FROM club WHERE id = $1', [clubId]);
      if (ids.length > 0) {
        // Announcements restrict author deletion, so remove them before users.
        await database.query(
          'DELETE FROM venue_announcement WHERE author_id = ANY($1::uuid[])',
          [ids],
        );
        await database.query('DELETE FROM app_user WHERE id = ANY($1::uuid[])', [ids]);
      }
      if (venueId) {
        await database.query(
          'DELETE FROM venue_merge WHERE source_venue_id = $1 OR target_venue_id = $1',
          [venueId],
        );
        await database.query('DELETE FROM venue WHERE merged_into_id = $1', [venueId]);
        await database.query('DELETE FROM venue WHERE id = $1', [venueId]);
      }
      if (staffId) await database.query('DELETE FROM staff_user WHERE id = $1', [staffId]);
    }
    await app?.close();
  });

  it('requires an explicit input location and never exposes a coordinate', async () => {
    const missing = await request(app.getHttpServer())
      .put('/v1/me/location')
      .set(auth(first.access))
      .send({});
    expect(missing.status).toBe(400);
    expect(missing.body.code).toBe('validation_failed');

    const saved = await request(app.getHttpServer())
      .put('/v1/me/location')
      .set(auth(first.access))
      .send({ city: 'London', country_code: 'GB' })
      .expect(200);
    expect(saved.body).toMatchObject({ city: 'London', source: 'manual' });
    expect(saved.body).not.toHaveProperty('latitude');
    expect(saved.body).not.toHaveProperty('longitude');

    const read = await request(app.getHttpServer())
      .get('/v1/me/location')
      .set(auth(first.access))
      .expect(200);
    expect(read.body.city).toBe('London');
    expect(read.body).not.toHaveProperty('location');

    const other = await request(app.getHttpServer())
      .get(`/v1/profiles/${first.username}`)
      .set(auth(second.access))
      .expect(200);
    expect(JSON.stringify(other.body)).not.toMatch(/latitude|longitude|51\.51|-0\.12/);
  });

  it('approves a real venue claim and records the staff reviewer', async () => {
    const venues = module.get(VenuesService);
    const staff = await database.query<{ id: string }>(
      `INSERT INTO staff_user (email, display_name, password_hash, role, mfa_enabled)
       VALUES ($1, 'Phase 56 reviewer', 'not-a-login-hash', 'admin', false)
       RETURNING id`,
      [`phase56.staff.${Date.now()}@example.com`],
    );
    staffId = staff.rows[0]?.id ?? '';

    const claim = await venues.claim(first.id, venueId, {
      evidence: 'I manage this venue and can prove it',
      relationship: 'Owner',
    });
    await venues.decideClaim(staffId, claim.id, 'approve', 'Evidence checked');

    const manager = await database.query(
      'SELECT 1 FROM venue_manager WHERE venue_id = $1 AND user_id = $2',
      [venueId, first.id],
    );
    expect(manager.rows).toHaveLength(1);
    const reviewer = await database.query<{ reviewed_by: string }>(
      'SELECT reviewed_by FROM venue_claim WHERE id = $1',
      [claim.id],
    );
    expect(reviewer.rows[0]?.reviewed_by).toBe(staffId);

    const announcement = await request(app.getHttpServer())
      .post(`/v1/venues/${venueId}/announcements`)
      .set(auth(first.access))
      .send({ title: 'New class timetable', body: 'Evening classes now start at 18:00.' })
      .expect(201);
    expect(announcement.body).toMatchObject({
      title: 'New class timetable',
      body: 'Evening classes now start at 18:00.',
    });

    const detail = await request(app.getHttpServer())
      .get(`/v1/venues/${venueId}`)
      .set(auth(first.access))
      .expect(200);
    expect(detail.body.viewer_can_manage).toBe(true);
    expect(JSON.stringify(detail.body)).toContain('Evening classes now start at 18:00.');
  });

  it('merges a verified duplicate into the canonical venue', async () => {
    const venues = module.get(VenuesService);
    const duplicate = await database.query<{ id: string }>(
      `INSERT INTO venue
         (slug, name, venue_type, city, country_code, timezone, location)
       VALUES ($1, 'Harbour Strength Duplicate', 'gym', 'London', 'GB',
               'Europe/London',
               ST_SetSRID(ST_MakePoint(-0.1201, 51.5101), 4326)::geography)
       RETURNING id`,
      [`harbour-strength-duplicate-${randomUUID().slice(0, 8)}`],
    );
    const duplicateId = duplicate.rows[0]?.id ?? '';
    await venues.mergeVenues(staffId, {
      source_venue_id: duplicateId,
      target_venue_id: venueId,
      reason: 'Same address and trading name confirmed',
    });
    const source = await database.query<{ merged_into_id: string; is_active: boolean }>(
      'SELECT merged_into_id, is_active FROM venue WHERE id = $1',
      [duplicateId],
    );
    expect(source.rows[0]).toMatchObject({ merged_into_id: venueId, is_active: false });
    const resolved = await request(app.getHttpServer())
      .get(`/v1/venues/${duplicateId}`)
      .expect(200);
    expect(resolved.body.id).toBe(venueId);
  });

  it('searches venues manually, by radius, type and activity', async () => {
    const byName = await request(app.getHttpServer())
      .get('/v1/venues?q=Harbour')
      .expect(200);
    expect((byName.body.data as { id: string }[]).map((venue) => venue.id)).toContain(venueId);
    expect(byName.body.data[0]).toHaveProperty('favourite_visibility');
    expect(byName.body.markers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'club',
          id: clubId,
          venue_id: venueId,
          name: 'Harbour Run Club',
        }),
      ]),
    );

    const nearby = await request(app.getHttpServer())
      .get('/v1/venues?latitude=51.51&longitude=-0.12&radius_km=1')
      .expect(200);
    expect(nearby.body.data[0]).toMatchObject({
      id: venueId,
      distance_band: 'under_1km',
      is_favourite: false,
    });

    const far = await request(app.getHttpServer())
      .get('/v1/venues?latitude=55.95&longitude=-3.19&radius_km=1')
      .expect(200);
    expect((far.body.data as { id: string }[]).map((venue) => venue.id)).not.toContain(venueId);

    const byType = await request(app.getHttpServer())
      .get('/v1/venues?venue_type=gym')
      .expect(200);
    expect((byType.body.data as { id: string }[]).map((venue) => venue.id)).toContain(venueId);

    const byActivity = await request(app.getHttpServer())
      .get(`/v1/venues?activity_node_id=${activityId}`)
      .expect(200);
    expect((byActivity.body.data as { id: string }[]).map((venue) => venue.id)).toContain(venueId);

    const invalid = await request(app.getHttpServer()).get('/v1/venues?latitude=51.5');
    expect(invalid.status).toBe(400);
    expect(invalid.body.code).toBe('validation_failed');

    const detail = await request(app.getHttpServer())
      .get(`/v1/venues/${venueId}`)
      .set(auth(first.access))
      .expect(200);
    expect(detail.body).toMatchObject({
      name: 'Harbour Strength',
      venue_type: 'gym',
      is_favourite: true,
      viewer_can_manage: true,
    });
    expect(detail.body.activities).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: activityId, name: activityName })]),
    );
  });

  it('ranks real profiles and explains why, then respects blocks and opt-out', async () => {
    const recommendations = await request(app.getHttpServer())
      .get('/v1/recommendations/people')
      .set(auth(first.access))
      .expect(200);
    expect(recommendations.body.viewer_visible).toBe(true);
    const candidate = (recommendations.body.data as { profile: { user_id: string } }[]).find(
      (item) => item.profile.user_id === second.id,
    );
    expect(candidate).toBeDefined();
    expect(JSON.stringify(candidate)).toMatch(/Harbour Strength/);
    expect(JSON.stringify(candidate)).toMatch(new RegExp(activityName, 'i'));

    const partner = await request(app.getHttpServer())
      .get(`/v1/partner-search?activity_node_id=${activityId}&level=any`)
      .set(auth(first.access))
      .expect(200);
    expect(
      (partner.body.data as { profile: { user_id: string } }[]).map(
        (item) => item.profile.user_id,
      ),
    ).toContain(second.id);

    const now = new Date();
    const daysUntilMonday = (1 - now.getUTCDay() + 7) % 7 || 7;
    const monday = new Date(now.getTime() + daysUntilMonday * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const tooEarly = await request(app.getHttpServer())
      .get(
        `/v1/partner-search?activity_node_id=${activityId}&level=any&starts_at=${monday}T07:00:00.000Z`,
      )
      .set(auth(first.access))
      .expect(200);
    expect(
      (tooEarly.body.data as { profile: { user_id: string } }[]).map(
        (item) => item.profile.user_id,
      ),
    ).not.toContain(second.id);
    const atEvening = await request(app.getHttpServer())
      .get(
        `/v1/partner-search?activity_node_id=${activityId}&level=any&starts_at=${monday}T18:00:00.000Z`,
      )
      .set(auth(first.access))
      .expect(200);
    expect(
      (atEvening.body.data as { profile: { user_id: string } }[]).map(
        (item) => item.profile.user_id,
      ),
    ).toContain(second.id);

    await request(app.getHttpServer())
      .post(`/v1/blocks/${second.id}`)
      .set(auth(first.access))
      .expect(204);

    const blocked = await request(app.getHttpServer())
      .get('/v1/recommendations/people')
      .set(auth(first.access))
      .expect(200);
    expect(
      (blocked.body.data as { profile: { user_id: string } }[]).map(
        (item) => item.profile.user_id,
      ),
    ).not.toContain(second.id);

    const blockedPartner = await request(app.getHttpServer())
      .get(`/v1/partner-search?activity_node_id=${activityId}&level=any`)
      .set(auth(first.access))
      .expect(200);
    expect(
      (blockedPartner.body.data as { profile: { user_id: string } }[]).map(
        (item) => item.profile.user_id,
      ),
    ).not.toContain(second.id);

    await request(app.getHttpServer())
      .delete(`/v1/blocks/${second.id}`)
      .set(auth(first.access))
      .expect(204);

    const privacy = {
      discoverable: true,
      follower_approval_required: false,
      messaging_policy: 'everyone',
      availability_visibility: 'connections',
      checkin_visibility: 'connections',
      presence_visibility: 'nobody',
      matching_opt_out: true,
      routine_learning_enabled: false,
      profile_visibility: 'public',
    };
    await request(app.getHttpServer())
      .put('/v1/me/privacy')
      .set(auth(second.access))
      .send(privacy)
      .expect(200);

    const hidden = await request(app.getHttpServer())
      .get('/v1/recommendations/people')
      .set(auth(first.access))
      .expect(200);
    expect(
      (hidden.body.data as { profile: { user_id: string } }[]).map(
        (item) => item.profile.user_id,
      ),
    ).not.toContain(second.id);

    await request(app.getHttpServer())
      .put('/v1/me/privacy')
      .set(auth(second.access))
      .send({ ...privacy, matching_opt_out: false })
      .expect(200);
  });

  it('applies privacy, mute, completeness and consent exclusions to matching', async () => {
    const fourth = await register('eligibility_fourth');
    await optIn(fourth);
    const privacy = {
      discoverable: true,
      follower_approval_required: false,
      messaging_policy: 'everyone',
      availability_visibility: 'connections',
      checkin_visibility: 'connections',
      presence_visibility: 'nobody',
      matching_opt_out: false,
      routine_learning_enabled: false,
      profile_visibility: 'public',
    };
    const people = async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/recommendations/people')
        .set(auth(first.access))
        .expect(200);
      return (response.body.data as { profile: { user_id: string } }[]).map(
        (item) => item.profile.user_id,
      );
    };

    expect(await people()).toContain(fourth.id);

    await request(app.getHttpServer())
      .put('/v1/me/privacy')
      .set(auth(fourth.access))
      .send({ ...privacy, profile_visibility: 'private' })
      .expect(200);
    expect(await people()).not.toContain(fourth.id);
    await request(app.getHttpServer())
      .put('/v1/me/privacy')
      .set(auth(fourth.access))
      .send(privacy)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/v1/mutes/${fourth.id}`)
      .set(auth(first.access))
      .expect(204);
    expect(await people()).not.toContain(fourth.id);
    await request(app.getHttpServer())
      .delete(`/v1/mutes/${fourth.id}`)
      .set(auth(first.access))
      .expect(204);

    await database.query('UPDATE profile SET profile_completeness = 15 WHERE user_id = $1', [
      fourth.id,
    ]);
    expect(await people()).not.toContain(fourth.id);
    await database.query('UPDATE profile SET profile_completeness = 50 WHERE user_id = $1', [
      fourth.id,
    ]);

    await database.query(
      `INSERT INTO consent_record (user_id, consent_type, version, granted, source, recorded_at)
       VALUES ($1, 'terms', '2026-01-01', false, 'app', now() + interval '1 second')`,
      [fourth.id],
    );
    expect(await people()).not.toContain(fourth.id);
    await database.query(
      `INSERT INTO consent_record (user_id, consent_type, version, granted, source, recorded_at)
       VALUES ($1, 'terms', '2026-01-01', true, 'app', now() + interval '2 seconds')`,
      [fourth.id],
    );
    expect(await people()).toContain(fourth.id);

    // A local Monday evening west of UTC falls on Tuesday in UTC. The exact
    // instant filter must still find the member, not expand only Tuesday's
    // local weekday.
    await request(app.getHttpServer())
      .put('/v1/me/availability')
      .set(auth(fourth.access))
      .send({
        data: [
          {
            weekday: 'monday',
            start_local_time: '18:00',
            end_local_time: '20:00',
            timezone: 'Pacific/Honolulu',
            kind: 'recurring',
          },
        ],
      })
      .expect(200);
    const now = new Date();
    const daysUntilMonday = (1 - now.getUTCDay() + 7) % 7 || 7;
    const monday = new Date(Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + daysUntilMonday,
    ));
    const honoluluEvening = new Date(monday.getTime() + 28 * 3_600_000).toISOString();
    const exact = await request(app.getHttpServer())
      .get(
        `/v1/partner-search?activity_node_id=${activityId}&level=any&starts_at=${honoluluEvening}`,
      )
      .set(auth(first.access))
      .expect(200);
    expect(
      (exact.body.data as { profile: { user_id: string } }[]).map(
        (item) => item.profile.user_id,
      ),
    ).toContain(fourth.id);
  });

  it('follows, connects, accepts and removes a real social relationship', async () => {
    await request(app.getHttpServer())
      .post(`/v1/users/${second.id}/follow`)
      .set(auth(first.access))
      .expect(204);
    const relationship = await request(app.getHttpServer())
      .get(`/v1/users/${second.id}/relationship`)
      .set(auth(first.access))
      .expect(200);
    expect(relationship.body.following).toBe(true);
    const hydrated = await request(app.getHttpServer())
      .get('/v1/recommendations/people')
      .set(auth(first.access))
      .expect(200);
    expect(
      (hydrated.body.data as { profile: { user_id: string }; viewer_following: boolean }[]).find(
        (item) => item.profile.user_id === second.id,
      )?.viewer_following,
    ).toBe(true);
    await request(app.getHttpServer())
      .delete(`/v1/users/${second.id}/follow`)
      .set(auth(first.access))
      .expect(204);

    await request(app.getHttpServer())
      .post('/v1/connections/requests')
      .set(auth(first.access))
      .send({ user_id: second.id })
      .expect(201);
    const incoming = await request(app.getHttpServer())
      .get('/v1/connections/requests?direction=incoming')
      .set(auth(second.access))
      .expect(200);
    const requestRow = (incoming.body.data as { id: string; profile: { user_id: string } }[]).find(
      (row) => row.profile.user_id === first.id,
    );
    expect(requestRow).toBeDefined();
    if (!requestRow) throw new Error('Connection request missing');
    await request(app.getHttpServer())
      .post(`/v1/connections/requests/${requestRow.id}/accept`)
      .set(auth(second.access))
      .expect(204);

    const connections = await request(app.getHttpServer())
      .get('/v1/connections')
      .set(auth(first.access))
      .expect(200);
    expect(
      (connections.body.data as { profile: { user_id: string } }[]).map(
        (row) => row.profile.user_id,
      ),
    ).toContain(second.id);

    // A third member connected to both sides must appear in shared context.
    const connect = async (a: typeof first, b: typeof second): Promise<void> => {
      await request(app.getHttpServer())
        .post('/v1/connections/requests')
        .set(auth(a.access))
        .send({ user_id: b.id })
        .expect(201);
      const incoming = await request(app.getHttpServer())
        .get('/v1/connections/requests?direction=incoming')
        .set(auth(b.access))
        .expect(200);
      const row = (
        incoming.body.data as { id: string; profile: { user_id: string } }[]
      ).find((entry) => entry.profile.user_id === a.id);
      if (!row) throw new Error('Connection request missing');
      await request(app.getHttpServer())
        .post(`/v1/connections/requests/${row.id}/accept`)
        .set(auth(b.access))
        .expect(204);
    };
    await connect(first, third);
    await connect(second, third);
    const shared = await request(app.getHttpServer())
      .get(`/v1/connections/${second.id}/shared`)
      .set(auth(first.access))
      .expect(200);
    expect(shared.body.mutual_connection_count).toBe(1);
    expect(
      (shared.body.mutual_connections as { user_id: string }[]).map((row) => row.user_id),
    ).toContain(third.id);
    expect(shared.body.shared_clubs).toEqual(expect.any(Array));
    expect(shared.body.shared_venues).toEqual(expect.any(Array));

    await request(app.getHttpServer())
      .delete(`/v1/connections/${second.id}`)
      .set(auth(first.access))
      .expect(204);
    const removed = await request(app.getHttpServer())
      .get('/v1/connections')
      .set(auth(first.access))
      .expect(200);
    expect(
      (removed.body.data as { profile: { user_id: string } }[]).map(
        (row) => row.profile.user_id,
      ),
    ).not.toContain(second.id);
  });

  it('uploads, completes and attaches a real avatar image', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    const checksum = createHash('sha256').update(png).digest('hex');
    const ticket = await request(app.getHttpServer())
      .post('/v1/media/uploads')
      .set(auth(first.access))
      .set('Idempotency-Key', randomUUID())
      .send({
        purpose: 'avatar',
        content_type: 'image/png',
        byte_size: png.length,
        checksum_sha256: checksum,
      })
      .expect(201);
    const ticketBody = ticket.body as {
      media_id: string;
      upload_url: string;
    };
    const uploadPath = new URL(ticketBody.upload_url).pathname;
    await request(app.getHttpServer())
      .put(uploadPath)
      .set('content-type', 'image/png')
      .send(png)
      .expect(204);
    await request(app.getHttpServer())
      .post(`/v1/media/${ticketBody.media_id}/complete`)
      .set(auth(first.access))
      .expect(202);
    await request(app.getHttpServer())
      .patch('/v1/me/profile')
      .set(auth(first.access))
      .send({ avatar_media_id: ticketBody.media_id })
      .expect(200);
    const profile = await request(app.getHttpServer())
      .get(`/v1/profiles/${first.username}`)
      .set(auth(first.access))
      .expect(200);
    expect(profile.body.avatar_url).toEqual(expect.any(String));
  });

  it('rejects attaching non-avatar media as a profile photo', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    const checksum = createHash('sha256').update(png).digest('hex');
    const ticket = await request(app.getHttpServer())
      .post('/v1/media/uploads')
      .set(auth(first.access))
      .set('Idempotency-Key', randomUUID())
      .send({
        purpose: 'post',
        content_type: 'image/png',
        byte_size: png.length,
        checksum_sha256: checksum,
      })
      .expect(201);
    const mediaId = (ticket.body as { media_id: string }).media_id;
    await request(app.getHttpServer())
      .put(new URL((ticket.body as { upload_url: string }).upload_url).pathname)
      .set('content-type', 'image/png')
      .send(png)
      .expect(204);
    await request(app.getHttpServer())
      .post(`/v1/media/${mediaId}/complete`)
      .set(auth(first.access))
      .expect(202);
    const rejected = await request(app.getHttpServer())
      .patch('/v1/me/profile')
      .set(auth(first.access))
      .send({ avatar_media_id: mediaId });
    expect(rejected.status).toBe(400);
  });

  it('lists and accepts a real follow request that needs approval', async () => {
    await request(app.getHttpServer())
      .put('/v1/me/privacy')
      .set(auth(third.access))
      .send({
        discoverable: true,
        follower_approval_required: true,
        messaging_policy: 'everyone',
        availability_visibility: 'connections',
        checkin_visibility: 'connections',
        presence_visibility: 'nobody',
        matching_opt_out: false,
        routine_learning_enabled: false,
        profile_visibility: 'public',
      })
      .expect(200);
    const requested = await request(app.getHttpServer())
      .post(`/v1/users/${third.id}/follow`)
      .set(auth(first.access))
      .expect(202);
    expect(requested.status).toBe(202);
    const pending = await request(app.getHttpServer())
      .get('/v1/me/follow-requests')
      .set(auth(third.access))
      .expect(200);
    const row = (pending.body.data as { id: string; requester: { user_id: string } | null }[]).find(
      (entry) => entry.requester?.user_id === first.id,
    );
    expect(row).toBeDefined();
    if (!row) throw new Error('Follow request missing');
    await request(app.getHttpServer())
      .post(`/v1/follow-requests/${row.id}/accept`)
      .set(auth(third.access))
      .expect(204);
    const relationship = await request(app.getHttpServer())
      .get(`/v1/users/${third.id}/relationship`)
      .set(auth(first.access))
      .expect(200);
    expect(relationship.body.following).toBe(true);
  });

  it('supports group matching with three or more compatible members', async () => {
    const groups = await request(app.getHttpServer())
      .post('/v1/recommendations/groups')
      .set(auth(first.access))
      .send({ activity_node_id: activityId, venue_id: venueId, size: 3 })
      .expect(200);
    const rows = groups.body.data as {
      members: { user_id: string }[];
      reasons: string[];
      activity: { id: string; name: string };
    }[];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]?.members.length).toBeGreaterThanOrEqual(3);
    expect(rows[0]?.members.length).toBeLessThanOrEqual(8);
    expect(rows[0]?.activity.id).toBe(activityId);
    expect(rows[0]?.reasons.join(' ')).toContain(activityName);
    const tooSmall = await request(app.getHttpServer())
      .post('/v1/recommendations/groups')
      .set(auth(first.access))
      .send({ activity_node_id: activityId, size: 2 });
    expect(tooSmall.status).toBe(400);

    // Add a fourth compatible member so a safe group still exists after the
    // blocked pair is excluded; otherwise this test could pass on an empty list.
    const fourth = await register('group_fourth');
    await optIn(fourth);

    // Candidates may be free at a time the viewer is not. The viewer's own
    // availability must gate the group, even when several candidates overlap.
    for (const member of [second, third, fourth]) {
      await request(app.getHttpServer())
        .put('/v1/me/availability')
        .set(auth(member.access))
        .send({
          data: [
            {
              weekday: 'monday',
              start_local_time: '06:00',
              end_local_time: '09:00',
              timezone: 'Europe/London',
              kind: 'recurring',
            },
          ],
        })
        .expect(200);
    }
    const now = new Date();
    const daysUntilMonday = (1 - now.getUTCDay() + 7) % 7 || 7;
    const monday = new Date(Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + daysUntilMonday,
    ));
    const viewerBusy = new Date(monday.getTime() + 7 * 3_600_000).toISOString();
    const viewerUnavailableGroups = await request(app.getHttpServer())
      .post('/v1/recommendations/groups')
      .set(auth(first.access))
      .send({ activity_node_id: activityId, starts_at: viewerBusy, size: 3 })
      .expect(200);
    expect((viewerUnavailableGroups.body.data as unknown[]).length).toBe(0);

    // Two compatible candidates who block each other must never share a group,
    // even though both are individually compatible with the viewer.
    await request(app.getHttpServer())
      .post(`/v1/blocks/${third.id}`)
      .set(auth(second.access))
      .expect(204);
    const safeGroups = await request(app.getHttpServer())
      .post('/v1/recommendations/groups')
      .set(auth(first.access))
      .send({ activity_node_id: activityId, venue_id: venueId, size: 8 })
      .expect(200);
    expect((safeGroups.body.data as { members: unknown[] }[]).length).toBeGreaterThan(0);
    for (const row of safeGroups.body.data as { members: { user_id: string }[] }[]) {
      const ids = row.members.map((member) => member.user_id);
      expect(ids.includes(second.id) && ids.includes(third.id)).toBe(false);
    }
    await request(app.getHttpServer())
      .delete(`/v1/blocks/${third.id}`)
      .set(auth(second.access))
      .expect(204);
  });

  it('creates, lists, accepts and withdraws real partner invitations', async () => {
    const startsAt = new Date(Date.now() + 2 * 86_400_000).toISOString();
    const created = await request(app.getHttpServer())
      .post('/v1/partner-invitations')
      .set(auth(first.access))
      .set('Idempotency-Key', `invite-${randomUUID()}`)
      .send({
        recipient_id: second.id,
        activity_node_id: activityId,
        venue_id: venueId,
        starts_at: startsAt,
        level: 'intermediate',
        note: 'Push day at Harbour?',
      })
      .expect(201);
    expect(created.body).toMatchObject({
      status: 'pending',
      level: 'intermediate',
      note: 'Push day at Harbour?',
    });

    const incoming = await request(app.getHttpServer())
      .get('/v1/partner-invitations?direction=incoming')
      .set(auth(second.access))
      .expect(200);
    expect(
      (incoming.body.data as { id: string }[]).map((row) => row.id),
    ).toContain(created.body.id as string);

    await request(app.getHttpServer())
      .post(`/v1/partner-invitations/${created.body.id as string}/accept`)
      .set(auth(second.access))
      .expect(204);

    const outgoing = await request(app.getHttpServer())
      .get('/v1/partner-invitations?direction=outgoing')
      .set(auth(first.access))
      .expect(200);
    expect(
      (outgoing.body.data as { id: string; status: string }[]).find(
        (row) => row.id === created.body.id,
      )?.status,
    ).toBe('accepted');

    await request(app.getHttpServer())
      .post('/v1/partner-invitations')
      .set(auth(first.access))
      .send({
        recipient_id: first.id,
        activity_node_id: activityId,
        starts_at: startsAt,
      })
      .expect(400);

    const secondInvite = await request(app.getHttpServer())
      .post('/v1/partner-invitations')
      .set(auth(first.access))
      .send({
        recipient_id: third.id,
        activity_node_id: activityId,
        starts_at: startsAt,
      })
      .expect(201);
    await request(app.getHttpServer())
      .delete(`/v1/partner-invitations/${secondInvite.body.id as string}`)
      .set(auth(first.access))
      .expect(204);
  });

  it('withdraws and hides partner invitations after a block', async () => {
    const startsAt = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const created = await request(app.getHttpServer())
      .post('/v1/partner-invitations')
      .set(auth(first.access))
      .send({
        recipient_id: third.id,
        activity_node_id: activityId,
        starts_at: startsAt,
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/v1/blocks/${third.id}`)
      .set(auth(first.access))
      .expect(204);
    const incoming = await request(app.getHttpServer())
      .get('/v1/partner-invitations?direction=incoming')
      .set(auth(third.access))
      .expect(200);
    expect((incoming.body.data as { id: string }[]).map((row) => row.id)).not.toContain(
      created.body.id as string,
    );
    await request(app.getHttpServer())
      .post(`/v1/partner-invitations/${created.body.id as string}/accept`)
      .set(auth(third.access))
      .expect(404);
    await request(app.getHttpServer())
      .delete(`/v1/blocks/${third.id}`)
      .set(auth(first.access))
      .expect(204);
  });

  it('derives routine signals only above the threshold and lets the member reset them', async () => {
    await request(app.getHttpServer())
      .patch('/v1/me/routine')
      .set(auth(second.access))
      .send({ enabled: true, matching_enabled: true })
      .expect(200);

    for (let index = 0; index < 5; index += 1) {
      await database.query(
        `INSERT INTO checkin (user_id, venue_id, visibility, expires_at)
         VALUES ($1, $2, 'connections', now() + interval '2 hours')`,
        [second.id, venueId],
      );
    }
    // A second weekday proves routine signals are per value, not one per kind.
    for (let index = 0; index < 5; index += 1) {
      await database.query(
        `INSERT INTO checkin (user_id, venue_id, visibility, expires_at, created_at)
         VALUES ($1, $2, 'connections', now() + interval '2 hours', now() - interval '1 day')`,
        [second.id, venueId],
      );
    }

    const routine = await request(app.getHttpServer())
      .get('/v1/me/routine')
      .set(auth(second.access))
      .expect(200);
    expect(routine.body.enabled).toBe(true);
    expect(routine.body.sample_threshold).toBe(5);
    expect(routine.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'weekday', value: expect.any(String), sample_size: 5 }),
        expect.objectContaining({ kind: 'venue', value: 'Harbour Strength', sample_size: 10 }),
      ]),
    );
    const weekdaySignals = (routine.body.data as { id: string; kind: string }[]).filter(
      (item) => item.kind === 'weekday',
    );
    expect(weekdaySignals.length).toBeGreaterThanOrEqual(2);

    const signal = weekdaySignals[0];
    expect(signal).toBeDefined();
    await request(app.getHttpServer())
      .delete(`/v1/me/routine/signals/${signal?.id ?? ''}`)
      .set(auth(second.access))
      .expect(204);

    // Force the derivation window stale: the removed signal must not return.
    await database.query(
      `UPDATE routine_signal SET computed_at = now() - interval '3 days'
        WHERE user_id = $1`,
      [second.id],
    );
    const afterRemoval = await request(app.getHttpServer())
      .get('/v1/me/routine')
      .set(auth(second.access))
      .expect(200);
    expect((afterRemoval.body.data as { id: string }[]).map((item) => item.id)).not.toContain(
      signal?.id,
    );

    await request(app.getHttpServer())
      .delete('/v1/me/routine')
      .set(auth(second.access))
      .expect(204);
    const reset = await request(app.getHttpServer())
      .get('/v1/me/routine')
      .set(auth(second.access))
      .expect(200);
    expect(reset.body.data).toEqual([]);
  });
});
