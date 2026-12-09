import { randomUUID } from 'node:crypto';
import { Test, type TestingModule } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Database, loadConfig } from '@swolo/platform';
import { Redis } from 'ioredis';
import request from 'supertest';
import { buildAdminModule, buildAppModule } from '../src/app.module.js';
import { hashPassword } from '../src/auth/password.js';
import { JOB_QUEUE, type JobQueue } from '../src/common/jobs/job-queue.js';
import { NotificationsService } from '../src/common/notifications/notifications.service.js';
import { configureApp } from '../src/bootstrap.js';

const describeIntegration = process.env.RUN_INTEGRATION === '1' ? describe : describe.skip;
const PASSWORD = 'CorrectHorseBattery3';

class FakeJobQueue implements JobQueue {
  enqueue(): Promise<void> {
    return Promise.resolve();
  }
  close(): Promise<void> {
    return Promise.resolve();
  }
}

interface Member {
  id: string;
  access: string;
  username: string;
  email: string;
}

interface NotificationCategory {
  category: string;
  push: boolean;
  email: boolean;
  in_app: boolean;
  frequency: string;
}

const auth = (member: Member) => ({ Authorization: `Bearer ${member.access}` });

describeIntegration('Phase 14/15 notifications, search, discovery, moderation and appeals', () => {
  let app: NestExpressApplication;
  let adminApp: NestExpressApplication;
  let module: TestingModule;
  let adminModule: TestingModule;
  let database: Database;
  let alice: Member;
  let bob: Member;
  let carol: Member;
  let staffId: string;
  let staffAccess: string;
  let reportId: string;
  let caseId: string;
  let decisionId: string;
  const userIds: string[] = [];

  const register = async (label: string): Promise<Member> => {
    const email = `phase1415.${label}.${Date.now()}.${randomUUID().slice(0, 8)}@example.com`;
    const response = await request(app.getHttpServer())
      .post('/v1/auth/register')
      .send({
        email,
        password: PASSWORD,
        date_of_birth: '1991-03-12',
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
      })
      .expect(201);
    const access = response.body.access_token as string;
    const me = await request(app.getHttpServer())
      .get('/v1/me')
      .set('Authorization', `Bearer ${access}`)
      .expect(200);
    const id = me.body.user_id as string;
    userIds.push(id);
    await database.query('UPDATE app_user SET email_verified_at = now() WHERE id = $1', [id]);
    await database.query(
      `UPDATE profile SET display_name = $2, onboarding_completed_at = now(),
         city = 'London', region = 'England', country_code = 'GB',
         timezone = 'Europe/London', profile_completeness = 80
       WHERE user_id = $1`,
      [id, `Phase 14 ${label}`],
    );
    return { id, access, username: me.body.profile.username as string, email };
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
    app = module.createNestApplication<NestExpressApplication>({ logger: ['error'] });
    configureApp(app, config);
    await app.init();
    database = module.get(Database);
    alice = await register('alice');
    bob = await register('bob');
    carol = await register('carol');

    const staffEmail = `phase1415.staff.${Date.now()}@example.com`;
    const passwordHash = await hashPassword('ReviewerPassw0rd!');
    const staff = await database.query<{ id: string }>(
      `INSERT INTO staff_user (email, display_name, password_hash, role, mfa_enabled)
       VALUES ($1, 'Phase 14 reviewer', $2, 'admin', false) RETURNING id`,
      [staffEmail, passwordHash],
    );
    staffId = staff.rows[0]!.id;
    adminModule = await Test.createTestingModule({ imports: [buildAdminModule(config)] })
      .overrideProvider(JOB_QUEUE)
      .useValue(new FakeJobQueue())
      .compile();
    adminApp = adminModule.createNestApplication<NestExpressApplication>({ logger: ['error'] });
    configureApp(adminApp, config);
    await adminApp.init();
    const login = await request(adminApp.getHttpServer())
      .post('/v1/admin/auth/login')
      .send({ email: staffEmail, password: 'ReviewerPassw0rd!' })
      .expect(200);
    staffAccess = login.body.access_token as string;
  });

  afterAll(async () => {
    try {
      if (!database) return;
      await database.query('DELETE FROM privacy_request WHERE requester_id = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM trusted_contact WHERE user_id = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM event_safety_share WHERE user_id = ANY($1::uuid[])', [userIds]);
      await database.query(
        `DELETE FROM moderation_note WHERE case_id IN (
           SELECT id FROM moderation_case WHERE subject_user_id = ANY($1::uuid[]))`,
        [userIds],
      );
      await database.query('DELETE FROM appeal WHERE appellant_id = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM enforcement WHERE target_user_id = ANY($1::uuid[])', [userIds]);
      await database.query(
        `DELETE FROM moderation_decision WHERE deciding_staff_id = $1`,
        [staffId ?? null],
      );
      await database.query(
        `DELETE FROM case_report WHERE case_id IN (
           SELECT id FROM moderation_case WHERE subject_user_id = ANY($1::uuid[]))`,
        [userIds],
      );
      await database.query('DELETE FROM moderation_case WHERE subject_user_id = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM report WHERE reporter_id = ANY($1::uuid[]) OR target_id = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM app_user WHERE id = ANY($1::uuid[])', [userIds]);
      if (staffId) await database.query('DELETE FROM staff_user WHERE id = $1', [staffId]);
    } finally {
      await adminApp?.close();
      await app?.close();
      await adminModule?.close();
      await module?.close();
    }
  });

  it('enforces per-category preferences, quiet-hour-ready delivery rows and deep links', async () => {
    const preferences = await request(app.getHttpServer())
      .get('/v1/notifications/preferences')
      .set(auth(alice))
      .expect(200);
    const categories = preferences.body.categories as NotificationCategory[];
    expect(categories.map((item) => item.category)).toContain('matching');

    const eventId = randomUUID();
    const notifications = module.get(NotificationsService);
    await notifications.notify({
      recipientIds: [alice.id],
      type: 'event.reminder',
      subjectType: 'event',
      subjectId: eventId,
      payload: { event_id: eventId, preview: 'Your event starts soon' },
      category: 'events',
    });
    await notifications.notify({
      recipientIds: [alice.id],
      type: 'event.reminder',
      subjectType: 'event',
      subjectId: eventId,
      payload: { event_id: eventId, preview: 'Your event starts soon' },
      category: 'events',
    });

    const inbox = await request(app.getHttpServer())
      .get('/v1/notifications')
      .set(auth(alice))
      .expect(200);
    const matches = (inbox.body.data as Array<{ subject_id: string; deep_link: string }>).filter(
      (item) => item.subject_id === eventId,
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]!.deep_link).toBe(`swolo://event/${eventId}`);

    const notificationId = (inbox.body.data as Array<{ id: string; subject_id: string }>).find(
      (item) => item.subject_id === eventId,
    )!.id;
    const deliveries = await request(app.getHttpServer())
      .get(`/v1/notifications/${notificationId}/deliveries`)
      .set(auth(alice))
      .expect(200);
    expect(
      (deliveries.body.data as Array<{ channel: string }>).map((item) => item.channel).sort(),
    ).toEqual(['in_app', 'push']);
    const unread = await request(app.getHttpServer())
      .get('/v1/notifications/unread-count')
      .set(auth(alice))
      .expect(200);
    expect(unread.body.unread).toBeGreaterThan(0);

    const updated = await request(app.getHttpServer())
      .put('/v1/notifications/preferences')
      .set(auth(alice))
      .send({
        categories: categories.map((item) => ({
          ...item,
          in_app: item.category !== 'matching',
          frequency: 'instant',
        })),
        quiet_hours: preferences.body.quiet_hours,
        push_preview: true,
      })
      .expect(200);
    const matching = (updated.body.categories as NotificationCategory[]).find(
      (item) => item.category === 'matching',
    );
    expect(matching).toMatchObject({ in_app: false, frequency: 'instant' });
    expect(updated.body.categories).toHaveLength(8);
  });

  it('searches live data, applies blocks and returns personalised discovery', async () => {
    const found = await request(app.getHttpServer())
      .get(`/v1/search?q=${encodeURIComponent('Phase 14 bob')}&types=people`)
      .set(auth(alice))
      .expect(200);
    expect((found.body.data as Array<{ id: string }>).some((item) => item.id === bob.id)).toBe(
      true,
    );

    const mixed = await request(app.getHttpServer())
      .get(
        `/v1/search?q=${encodeURIComponent('Phase 14 bob')}&types=people,clubs,crews,events,activities,venues,trainers,posts,hashtags`,
      )
      .set(auth(alice))
      .expect(200);
    expect(Array.isArray(mixed.body.data)).toBe(true);
    expect(mixed.body.applied.types).toHaveLength(9);

    await request(app.getHttpServer()).post(`/v1/blocks/${bob.id}`).set(auth(alice)).expect(204);
    const blockList = await request(app.getHttpServer())
      .get('/v1/me/blocks')
      .set(auth(alice))
      .expect(200);
    expect(blockList.body.data[0].profile.user_id).toBe(bob.id);
    const blocked = await request(app.getHttpServer())
      .get(`/v1/search?q=${encodeURIComponent('Phase 14 bob')}&types=people`)
      .set(auth(alice))
      .expect(200);
    expect((blocked.body.data as Array<{ id: string }>).some((item) => item.id === bob.id)).toBe(
      false,
    );
    await request(app.getHttpServer()).delete(`/v1/blocks/${bob.id}`).set(auth(alice)).expect(204);

    const discovery = await request(app.getHttpServer())
      .get('/v1/discover')
      .set(auth(alice))
      .expect(200);
    for (const key of [
      'people',
      'clubs',
      'crews',
      'events',
      'venues',
      'trainers',
      'activities',
    ]) {
      expect(Array.isArray(discovery.body[key])).toBe(true);
    }

    const activities = await request(app.getHttpServer())
      .get('/v1/search/activities?q=Yoga')
      .set(auth(alice))
      .expect(200);
    expect(activities.body.data.length).toBeGreaterThan(0);

    const contact = await request(app.getHttpServer())
      .post('/v1/safety/trusted-contacts')
      .set(auth(alice))
      .send({ name: 'Trusted Person', email: 'trusted@example.com' })
      .expect(201);
    expect(contact.body.consent_confirmed).toBe(true);
    await request(app.getHttpServer())
      .delete(`/v1/safety/trusted-contacts/${contact.body.id}`)
      .set(auth(alice))
      .expect(204);

    const privacy = await request(app.getHttpServer())
      .post('/v1/privacy/requests')
      .set(auth(alice))
      .send({ kind: 'access', body: 'Please provide a copy of my account data.' })
      .expect(202);
    expect(privacy.body.status).toBe('open');
    const publicPrivacy = await request(app.getHttpServer())
      .post('/v1/privacy/requests/public')
      .send({
        kind: 'complaint',
        body: 'I have a privacy complaint about a deleted account.',
        contact_email: 'person@example.com',
      })
      .expect(202);
    expect(publicPrivacy.body.id).toBeTruthy();
  });

  it('disables and restores central search through the audited feature-flag control', async () => {
    const flag = (enabled: boolean, rolloutPercent: number) =>
      request(adminApp.getHttpServer())
        .patch('/v1/admin/feature-flags/search.central')
        .set({ Authorization: `Bearer ${staffAccess}` })
        .send({ enabled, rollout_percent: rolloutPercent })
        .expect(200);

    const disabled = await flag(false, 0);
    expect(disabled.body.enabled).toBe(false);
    await request(app.getHttpServer())
      .get(`/v1/search?q=${encodeURIComponent('run')}&types=people`)
      .set(auth(alice))
      .expect(503);

    const restored = await flag(true, 100);
    expect(restored.body.enabled).toBe(true);
    await request(app.getHttpServer())
      .get(`/v1/search?q=${encodeURIComponent('run')}&types=people`)
      .set(auth(alice))
      .expect(200);
  });

  it('triages, enforces, blocks mutations, accepts an appeal and reinstates with audit evidence', async () => {
    const report = await request(app.getHttpServer())
      .post('/v1/reports')
      .set(auth(alice))
      .send({
        target_type: 'user',
        target_id: carol.id,
        reason: 'harassment',
        detail: 'Repeated hostile contact after being asked to stop.',
      })
      .expect(201);
    reportId = report.body.id;

    const triaged = await request(adminApp.getHttpServer())
      .post(`/v1/admin/reports/${reportId}/triage`)
      .set('Authorization', `Bearer ${staffAccess}`)
      .send({ priority: 1, summary: 'Repeated harassment report' })
      .expect(201);
    caseId = triaged.body.id;
    expect(triaged.body.subject_user_id).toBe(carol.id);

    const decision = await request(adminApp.getHttpServer())
      .post(`/v1/admin/cases/${caseId}/decision`)
      .set('Authorization', `Bearer ${staffAccess}`)
      .send({
        decision: 'restrict',
        target_user_id: carol.id,
        reason: 'Temporary restriction while the harassment report is reviewed.',
      })
      .expect(201);
    decisionId = decision.body.decision_id;
    expect(decision.body.enforcements[0].kind).toBe('restriction');

    const restricted = await database.query<{ status: string }>(
      'SELECT status FROM app_user WHERE id = $1',
      [carol.id],
    );
    expect(restricted.rows[0]!.status).toBe('restricted');

    await request(app.getHttpServer())
      .post(`/v1/blocks/${alice.id}`)
      .set(auth(carol))
      .expect(403);

    const appeal = await request(app.getHttpServer())
      .post('/v1/appeals')
      .set(auth(carol))
      .send({
        decision_id: decisionId,
        body: 'I did not send the messages described and would like this reviewed.',
      })
      .expect(201);
    expect(appeal.body.state).toBe('open');

    await request(adminApp.getHttpServer())
      .post(`/v1/admin/appeals/${appeal.body.id}/resolve`)
      .set('Authorization', `Bearer ${staffAccess}`)
      .send({ state: 'granted', note: 'Evidence did not support the restriction.' })
      .expect(200);

    const reinstated = await database.query<{ status: string }>(
      'SELECT status FROM app_user WHERE id = $1',
      [carol.id],
    );
    expect(reinstated.rows[0]!.status).toBe('active');
    const audit = await database.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM audit_log
        WHERE actor_type = 'staff' AND actor_id = $1
          AND action IN ('moderation.case_opened', 'moderation.decision', 'moderation.appeal_resolved')`,
      [staffId],
    );
    expect(audit.rows[0]!.count).toBeGreaterThanOrEqual(3);

    const detail = await request(adminApp.getHttpServer())
      .get(`/v1/admin/cases/${caseId}`)
      .set('Authorization', `Bearer ${staffAccess}`)
      .expect(200);
    expect(detail.body.state).toBe('resolved');
    expect(detail.body.evidence.length).toBeGreaterThan(0);
  });
});
