import { randomUUID } from 'node:crypto';
import { Test, type TestingModule } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Database, loadConfig } from '@swolo/platform';
import { Redis } from 'ioredis';
import request from 'supertest';
import { buildAppModule } from '../src/app.module.js';
import { configureApp } from '../src/bootstrap.js';
import { JOB_QUEUE, type JobQueue } from '../src/common/jobs/job-queue.js';

const describeIntegration =
  process.env.RUN_INTEGRATION === '1' ? describe : describe.skip;

class FakeJobQueue implements JobQueue {
  readonly jobs: { name: string; payload: Record<string, unknown> }[] = [];

  enqueue(name: string, payload: Record<string, unknown>): Promise<void> {
    this.jobs.push({ name, payload });
    return Promise.resolve();
  }

  close(): Promise<void> {
    return Promise.resolve();
  }

  tokenFrom(subject: string): string {
    const email = [...this.jobs]
      .reverse()
      .find((job) => job.name === 'email.send' && job.payload.subject === subject);
    const text = email?.payload.text;
    if (typeof text !== 'string') throw new Error(`No text in email: ${subject}`);
    const match = /token=([A-Za-z0-9._~-]+)/.exec(text);
    if (!match?.[1]) throw new Error(`No token in email: ${subject}`);
    return decodeURIComponent(match[1]);
  }
}

const PASSWORD = 'CorrectHorseBattery1';
const NEW_PASSWORD = 'CorrectHorseBattery2';

describeIntegration('Phase 4 identity and account flows', () => {
  let app: NestExpressApplication;
  let module: TestingModule;
  let queue: FakeJobQueue;
  let email: string;
  let username: string;
  let access: string;
  let refreshToken: string;
  let deviceId: string;
  let sessionId: string;

  const device = (installation = `ios-${randomUUID()}`) => ({
    installation_id: installation,
    platform: 'ios' as const,
    app_version: '0.1.0',
    locale: 'en-GB',
    timezone: 'Europe/London',
  });

  const register = (address: string) =>
    request(app.getHttpServer())
      .post('/v1/auth/register')
      .send({
        email: address,
        password: PASSWORD,
        date_of_birth: '1990-01-01',
        locale: 'en-GB',
        timezone: 'Europe/London',
        accepted_terms_version: '2026-01-01',
        accepted_privacy_version: '2026-01-01',
        device: device(),
      });

  const login = (address: string, password = PASSWORD) =>
    request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ email: address, password, device: device() });

  beforeAll(async () => {
    const config = loadConfig({ loadEnvFile: false });
    // Rate limits are per route and identity. Repeated local runs would
    // otherwise exhaust the register/login windows for the whole minute.
    const redis = new Redis(config.redisUrl, { maxRetriesPerRequest: 1 });
    const staleLimits = await redis.keys('swolo:*:ratelimit:*');
    if (staleLimits.length > 0) await redis.del(...staleLimits);
    redis.disconnect();

    queue = new FakeJobQueue();
    module = await Test.createTestingModule({ imports: [buildAppModule(config)] })
      .overrideProvider(JOB_QUEUE)
      .useValue(queue)
      .compile();
    app = module.createNestApplication<NestExpressApplication>({ logger: false });
    configureApp(app, config);
    await app.init();
    email = `phase4.${Date.now()}.${randomUUID().slice(0, 8)}@example.com`;
    username = `p4_${Date.now().toString(36)}${randomUUID().slice(0, 4)}`;
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects an under-18 registration and invalid request bodies', async () => {
    const underage = await register(`minor.${Date.now()}@example.com`).send({
      date_of_birth: '2015-01-01',
    });
    expect(underage.status).toBe(403);
    expect(underage.body.code).toBe('age_restricted');

    const invalid = await request(app.getHttpServer())
      .post('/v1/auth/register')
      .send({ email: 'not-an-email', password: 'short' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.code).toBe('validation_failed');
    expect(invalid.body.errors.length).toBeGreaterThan(2);

    const social = await request(app.getHttpServer())
      .post('/v1/auth/apple')
      .send({ identity_token: 'x'.repeat(32), device: device() });
    expect(social.status).toBe(503);
    expect(social.body.code).toBe('provider_not_configured');
  });

  it('registers, gates unverified profiles, sends and verifies email', async () => {
    const response = await register(email);
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      token_type: 'Bearer',
      email_verified: false,
    });
    expect(response.body.access_token).toEqual(expect.any(String));
    expect(response.body.refresh_token).toEqual(expect.any(String));
    access = response.body.access_token;
    refreshToken = response.body.refresh_token;
    deviceId = response.body.device_id;
    sessionId = response.body.session_id;

    const me = await request(app.getHttpServer())
      .get('/v1/me')
      .set('Authorization', `Bearer ${access}`)
      .expect(200);
    expect(me.body).toMatchObject({
      email_verified: false,
      onboarding_complete: false,
      account_status: 'active',
    });
    expect(me.body).not.toHaveProperty('date_of_birth');
    expect(me.body).not.toHaveProperty('email');

    const blocked = await request(app.getHttpServer())
      .patch('/v1/me/profile')
      .set('Authorization', `Bearer ${access}`)
      .send({ display_name: 'Too Early' });
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('email_not_verified');

    const token = queue.tokenFrom('Verify your SWOLO email');
    await request(app.getHttpServer())
      .post('/v1/auth/verify-email')
      .send({ token })
      .expect(200, { verified: true, email_changed: false });

    const verified = await request(app.getHttpServer())
      .get('/v1/me')
      .set('Authorization', `Bearer ${access}`)
      .expect(200);
    expect(verified.body.email_verified).toBe(true);
  });

  it('rejects a duplicate email and logs in from a second device', async () => {
    const duplicate = await register(email);
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.code).toBe('email_taken');

    const second = await login(email);
    expect(second.status).toBe(200);
    expect(second.body.session_id).not.toBe(sessionId);
    access = second.body.access_token;
    refreshToken = second.body.refresh_token;
    deviceId = second.body.device_id;

    const sessions = await request(app.getHttpServer())
      .get('/v1/me/sessions')
      .set('Authorization', `Bearer ${access}`)
      .expect(200);
    const sessionRows = (sessions.body as { data: { current: boolean }[] }).data;
    expect(sessionRows).toHaveLength(2);
    expect(sessionRows.filter((item) => item.current)).toHaveLength(1);
  });

  it('deactivates and recovers an account by signing in again', async () => {
    const before = await request(app.getHttpServer())
      .get('/v1/me')
      .set('Authorization', `Bearer ${access}`)
      .expect(200);
    const handle = (before.body as { profile: { username: string } }).profile.username;

    await request(app.getHttpServer())
      .post('/v1/me/deactivate')
      .set('Authorization', `Bearer ${access}`)
      .expect(204);

    const blocked = await request(app.getHttpServer())
      .get('/v1/me')
      .set('Authorization', `Bearer ${access}`);
    expect(blocked.status).toBe(401);
    expect(blocked.body.code).toBe('unauthenticated');

    const hiddenProfile = await request(app.getHttpServer()).get(`/v1/profiles/${handle}`);
    expect(hiddenProfile.status).toBe(404);

    const recovered = await login(email);
    expect(recovered.status).toBe(200);
    access = recovered.body.access_token;
    refreshToken = recovered.body.refresh_token;
    deviceId = recovered.body.device_id;

    const me = await request(app.getHttpServer())
      .get('/v1/me')
      .set('Authorization', `Bearer ${access}`)
      .expect(200);
    expect(me.body.account_status).toBe('active');
  });

  it('edits the profile, username, activities and training preferences', async () => {
    const updated = await request(app.getHttpServer())
      .patch('/v1/me/profile')
      .set('Authorization', `Bearer ${access}`)
      .send({
        display_name: 'Phase Four',
        bio: 'A clean profile.',
        city: 'London',
        country_code: 'GB',
        timezone: 'Europe/London',
      })
      .expect(200);
    expect(updated.body).toMatchObject({
      display_name: 'Phase Four',
      city: 'London',
      country_code: 'GB',
      visibility: 'public',
    });

    const handle = await request(app.getHttpServer())
      .put('/v1/me/username')
      .set('Authorization', `Bearer ${access}`)
      .send({ username })
      .expect(200);
    expect(handle.body.username).toBe(username);

    const taxonomy = await request(app.getHttpServer()).get('/v1/taxonomy').expect(200);
    const taxonomyNodes = (taxonomy.body as { data: { id: string; is_active: boolean }[] }).data;
    const node = taxonomyNodes.find((item) => item.is_active);
    expect(node).toBeDefined();
    if (!node) throw new Error('No active taxonomy node in the seed');

    const activities = await request(app.getHttpServer())
      .put('/v1/me/activities')
      .set('Authorization', `Bearer ${access}`)
      .send({
        data: [
          {
            activity_node_id: node.id,
            experience_level: 'intermediate',
            is_favourite: true,
          },
        ],
      })
      .expect(200);
    expect(activities.body.data).toHaveLength(1);

    const preferences = await request(app.getHttpServer())
      .put('/v1/me/preferences')
      .set('Authorization', `Bearer ${access}`)
      .send({
        intensity: 'moderate',
        environment: ['gym', 'outdoor'],
        group_size_preference: 'small_group',
        social_intent: 'both',
        frequency: 'several_times_week',
        partner_preference: 'regular',
        community_preference: 'crews',
      })
      .expect(200);
    expect(preferences.body.community_preference).toBe('crews');

    const availability = await request(app.getHttpServer())
      .put('/v1/me/availability')
      .set('Authorization', `Bearer ${access}`)
      .send({
        data: [
          {
            weekday: 'monday',
            start_local_time: '18:00',
            end_local_time: '19:30',
            timezone: 'Europe/London',
            kind: 'recurring',
          },
        ],
      })
      .expect(200);
    expect(availability.body.data[0]).toMatchObject({ weekday: 'monday' });

    await request(app.getHttpServer())
      .put('/v1/me/favourite-venues')
      .set('Authorization', `Bearer ${access}`)
      .send({ venue_ids: [] })
      .expect(204);

    const favourites = await request(app.getHttpServer())
      .get('/v1/me/favourite-venues')
      .set('Authorization', `Bearer ${access}`)
      .expect(200);
    expect(favourites.body.data).toEqual([]);

    const me = await request(app.getHttpServer())
      .get('/v1/me')
      .set('Authorization', `Bearer ${access}`)
      .expect(200);
    expect(me.body.onboarding_complete).toBe(true);
  });

  it('applies profile visibility consistently to anonymous viewers', async () => {
    const publicView = await request(app.getHttpServer())
      .get(`/v1/profiles/${username}`)
      .expect(200);
    expect(publicView.body).toMatchObject({
      username,
      display_name: 'Phase Four',
      visibility: 'public',
    });
    expect(publicView.body.sections).toMatchObject({ connections: 0, posts: 0 });

    const privacy = {
      discoverable: true,
      follower_approval_required: true,
      messaging_policy: 'connections',
      availability_visibility: 'followers',
      checkin_visibility: 'connections',
      presence_visibility: 'nobody',
      matching_opt_out: true,
      routine_learning_enabled: true,
      profile_visibility: 'private',
    };
    await request(app.getHttpServer())
      .put('/v1/me/privacy')
      .set('Authorization', `Bearer ${access}`)
      .send(privacy)
      .expect(200);

    const restricted = await request(app.getHttpServer()).get(`/v1/profiles/${username}`);
    expect(restricted.status).toBe(403);
    expect(restricted.body.code).toBe('forbidden');

    const ownerView = await request(app.getHttpServer())
      .get(`/v1/profiles/${username}`)
      .set('Authorization', `Bearer ${access}`)
      .expect(200);
    expect(ownerView.body.visibility).toBe('private');

    const settings = await request(app.getHttpServer())
      .get('/v1/me/privacy')
      .set('Authorization', `Bearer ${access}`)
      .expect(200);
    expect(settings.body.profile_visibility).toBe('private');
    expect(settings.body).not.toHaveProperty('user_id');
  });

  it('stores notification preferences and quiet hours', async () => {
    const initial = await request(app.getHttpServer())
      .get('/v1/notifications/preferences')
      .set('Authorization', `Bearer ${access}`)
      .expect(200);
    expect(initial.body.categories).toHaveLength(8);
    expect(initial.body.categories[0].frequency).toBe('instant');
    expect(initial.body.quiet_hours.enabled).toBe(false);

    const saved = await request(app.getHttpServer())
      .put('/v1/notifications/preferences')
      .set('Authorization', `Bearer ${access}`)
      .send({
        categories: [
          { category: 'social', push: true, email: false, in_app: true },
          { category: 'events', push: false, email: true, in_app: true },
        ],
        quiet_hours: {
          enabled: true,
          start_local_time: '22:00',
          end_local_time: '07:00',
          timezone: 'Europe/London',
        },
      })
      .expect(200);
    expect(saved.body.categories).toHaveLength(2);
    expect(saved.body.quiet_hours).toMatchObject({
      enabled: true,
      start_local_time: '22:00',
      end_local_time: '07:00',
    });
  });

  it('rotates refresh tokens and revokes the family on reuse', async () => {
    const oldRefresh = refreshToken;
    const rotated = await request(app.getHttpServer())
      .post('/v1/auth/refresh')
      .send({ refresh_token: oldRefresh, device_id: deviceId })
      .expect(200);
    expect(rotated.body.refresh_token).not.toBe(oldRefresh);

    const reuse = await request(app.getHttpServer())
      .post('/v1/auth/refresh')
      .send({ refresh_token: oldRefresh, device_id: deviceId });
    expect(reuse.status).toBe(401);
    expect(reuse.body.code).toBe('token_reused');

    const revokedAccess = await request(app.getHttpServer())
      .get('/v1/me')
      .set('Authorization', `Bearer ${rotated.body.access_token}`);
    expect(revokedAccess.status).toBe(401);
  });

  it('recovers a password and invalidates old sessions', async () => {
    const accepted = await request(app.getHttpServer())
      .post('/v1/auth/password/forgot')
      .send({ email })
      .expect(202);
    expect(accepted.body).toEqual({ status: 'accepted' });

    const unknown = await request(app.getHttpServer())
      .post('/v1/auth/password/forgot')
      .send({ email: 'nobody@example.com' })
      .expect(202);
    expect(unknown.body).toEqual({ status: 'accepted' });

    const token = queue.tokenFrom('Reset your SWOLO password');
    await request(app.getHttpServer())
      .post('/v1/auth/password/reset')
      .send({ token, new_password: NEW_PASSWORD })
      .expect(204);

    const oldPassword = await login(email);
    expect(oldPassword.status).toBe(401);
    expect(oldPassword.body.code).toBe('invalid_credentials');

    const newPassword = await login(email, NEW_PASSWORD);
    expect(newPassword.status).toBe(200);
    access = newPassword.body.access_token;
    refreshToken = newPassword.body.refresh_token;
    deviceId = newPassword.body.device_id;
  });

  it('builds an account export for its owner and hides it from another member', async () => {
    const requested = await request(app.getHttpServer())
      .post('/v1/me/export')
      .set('Authorization', `Bearer ${access}`)
      .set('Idempotency-Key', `export-${randomUUID()}`)
      .expect(202);
    const exportId = requested.body.export_id;
    expect(exportId).toEqual(expect.any(String));

    const status = await request(app.getHttpServer())
      .get(`/v1/me/export/${exportId}`)
      .set('Authorization', `Bearer ${access}`)
      .expect(200);
    expect(status.body.state).toBe('ready');
    expect(status.body.download_url).toContain('/_local/exports/');

    const downloadUrl = status.body.download_url as string;
    const path = new URL(downloadUrl).pathname;
    const download = await request(app.getHttpServer()).get(path).expect(200);
    expect(download.body.account.email).toBe(email);
    expect(download.body).not.toHaveProperty('password_hash');

    const otherRegistration = await register(
      `export-other.${Date.now()}.${randomUUID().slice(0, 6)}@example.com`,
    );
    expect(otherRegistration.status).toBe(201);
    const other = await request(app.getHttpServer())
      .get(`/v1/me/export/${exportId}`)
      .set('Authorization', `Bearer ${otherRegistration.body.access_token}`);
    expect(other.status).toBe(404);
  });

  it('ends access immediately when deletion is scheduled, and recovers on sign-in', async () => {
    const scheduledEmail = `scheduled.${Date.now()}.${randomUUID().slice(0, 6)}@example.com`;
    const registered = await register(scheduledEmail);
    expect(registered.status).toBe(201);
    const token = queue.tokenFrom('Verify your SWOLO email');
    await request(app.getHttpServer())
      .post('/v1/auth/verify-email')
      .send({ token })
      .expect(200);
    const scheduledAccess = registered.body.access_token as string;
    const me = await request(app.getHttpServer())
      .get('/v1/me')
      .set('Authorization', `Bearer ${scheduledAccess}`)
      .expect(200);
    const handle = (me.body as { profile: { username: string } }).profile.username;

    const scheduled = await request(app.getHttpServer())
      .post('/v1/me/delete')
      .set('Authorization', `Bearer ${scheduledAccess}`)
      .set('Idempotency-Key', `schedule-${randomUUID()}`)
      .send({ password_or_provider_token: PASSWORD, immediate: false });
    expect(scheduled.status).toBe(202);
    expect(scheduled.body.scheduled_for).toEqual(expect.any(String));

    const afterRequest = await request(app.getHttpServer())
      .get('/v1/me')
      .set('Authorization', `Bearer ${scheduledAccess}`);
    expect(afterRequest.status).toBe(401);
    const hiddenProfile = await request(app.getHttpServer()).get(`/v1/profiles/${handle}`);
    expect(hiddenProfile.status).toBe(404);

    const recovered = await login(scheduledEmail);
    expect(recovered.status).toBe(200);
    const recoveredMe = await request(app.getHttpServer())
      .get('/v1/me')
      .set('Authorization', `Bearer ${recovered.body.access_token}`)
      .expect(200);
    expect(recoveredMe.body.account_status).toBe('active');
    const visibleAgain = await request(app.getHttpServer()).get(`/v1/profiles/${handle}`);
    expect(visibleAgain.status).toBe(200);
  });

  it('supports the Google Play external deletion request end to end', async () => {
    const externalEmail = `external.${Date.now()}@example.com`;
    const created = await register(externalEmail);
    expect(created.status).toBe(201);

    const requested = await request(app.getHttpServer())
      .post('/v1/account/deletion-requests')
      .send({ email: externalEmail })
      .expect(202);
    expect(requested.body).toEqual({ status: 'accepted' });

    const token = queue.tokenFrom('Confirm your SWOLO account deletion request');
    await request(app.getHttpServer())
      .post('/v1/account/deletion-requests/confirm')
      .send({ token })
      .expect(204);

    const after = await login(externalEmail);
    expect(after.status).toBe(401);
    expect(after.body.code).toBe('invalid_credentials');
  });

  it('permanently deletes the account and its dependent records', async () => {
    const beforeDelete = await request(app.getHttpServer())
      .get('/v1/me')
      .set('Authorization', `Bearer ${access}`)
      .expect(200);
    const deletingUserId = (beforeDelete.body as { user_id: string }).user_id;

    const deleted = await request(app.getHttpServer())
      .post('/v1/me/delete')
      .set('Authorization', `Bearer ${access}`)
      .set('Idempotency-Key', `delete-${randomUUID()}`)
      .send({ password_or_provider_token: NEW_PASSWORD, immediate: true });
    expect(deleted.status).toBe(202);
    expect(deleted.body.scheduled_for).toEqual(expect.any(String));

    const session = await request(app.getHttpServer())
      .get('/v1/me')
      .set('Authorization', `Bearer ${access}`);
    expect(session.status).toBe(401);

    const profile = await request(app.getHttpServer()).get(`/v1/profiles/${username}`);
    expect(profile.status).toBe(404);

    const signIn = await login(email, NEW_PASSWORD);
    expect(signIn.status).toBe(401);
    expect(signIn.body.code).toBe('invalid_credentials');

    const row = await module
      .get<Database>(Database)
      .query<{ status: string; email: string; date_of_birth: string | null }>(
        'SELECT status, email::text AS email, to_char(date_of_birth, \'YYYY-MM-DD\') AS date_of_birth FROM app_user WHERE email LIKE $1',
        ['deleted+%@deleted.invalid'],
      );
    expect(row.rows.length).toBeGreaterThan(0);
    expect(row.rows.every((item) => item.status === 'deleted')).toBe(true);
    expect(row.rows.every((item) => item.date_of_birth === null)).toBe(true);
    expect(row.rows.every((item) => item.email.endsWith('@deleted.invalid'))).toBe(true);

    const retainedConsent = await module
      .get<Database>(Database)
      .query<{ count: string }>(
        'SELECT count(*)::text AS count FROM consent_record WHERE user_id = $1',
        [deletingUserId],
      );
    expect(Number(retainedConsent.rows[0]?.count)).toBeGreaterThan(0);
  });

  it('resends verification without revealing whether the address exists', async () => {
    const known = await request(app.getHttpServer())
      .post('/v1/auth/verify-email/resend')
      .send({ email: `no-such-account.${randomUUID()}@example.com` });
    expect(known.status).toBe(202);
    expect(known.body).toEqual({ status: 'accepted' });

    const malformed = await request(app.getHttpServer())
      .post('/v1/auth/verify-email/resend')
      .send({ email: 'not-an-email' });
    expect(malformed.status).toBe(400);
    expect(malformed.body.code).toBe('validation_failed');
  });

  it('completes onboarding from the profile alone, with activities optional', async () => {
    const address = `onboarding.${Date.now()}.${randomUUID().slice(0, 8)}@example.com`;
    const registered = await register(address);
    expect(registered.status).toBe(201);
    const token = registered.body.access_token as string;

    const verification = queue.tokenFrom('Verify your SWOLO email');
    await request(app.getHttpServer())
      .post('/v1/auth/verify-email')
      .send({ token: verification })
      .expect(200);

    await request(app.getHttpServer())
      .patch('/v1/me/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ display_name: 'No Activities Yet' })
      .expect(200);

    const me = await request(app.getHttpServer())
      .get('/v1/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(me.body.onboarding_complete).toBe(true);

    const activities = await request(app.getHttpServer())
      .get('/v1/me/activities')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(activities.body.data).toEqual([]);
  });

  it('removes a device and invalidates its sessions', async () => {
    const address = `device.${Date.now()}.${randomUUID().slice(0, 8)}@example.com`;
    const registered = await register(address);
    expect(registered.status).toBe(201);
    const token = registered.body.access_token as string;
    const deviceId = registered.body.device_id as string;

    await request(app.getHttpServer())
      .delete(`/v1/me/devices/${deviceId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(204);

    const after = await request(app.getHttpServer())
      .get('/v1/me')
      .set('Authorization', `Bearer ${token}`);
    expect(after.status).toBe(401);
  });
});
