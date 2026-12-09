import { randomUUID, createHash } from 'node:crypto';
import { Test, type TestingModule } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Database, loadConfig } from '@swolo/platform';
import { Redis } from 'ioredis';
import request from 'supertest';
import { buildAdminModule, buildAppModule } from '../src/app.module.js';
import { hashPassword } from '../src/auth/password.js';
import { JOB_QUEUE, type JobQueue } from '../src/common/jobs/job-queue.js';
import { configureApp } from '../src/bootstrap.js';
import { ProfessionalService } from '../src/professional/professional.service.js';
import { PaymentsService } from '../src/payments/payments.service.js';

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
}

function futureDate(days: number, hour = 10): Date {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  date.setUTCHours(hour, 0, 0, 0);
  return date;
}

describeIntegration('Phase 12/13 trainer marketplace and payments', () => {
  let app: NestExpressApplication;
  let adminApp: NestExpressApplication;
  let module: TestingModule;
  let database: Database;
  let trainer: Member;
  let client: Member;
  let secondClient: Member;
  let staffId: string;
  let staffEmail: string;
  let staffAccess: string;
  let activityId: string;
  let serviceId: string;
  let sessionId: string;
  let bookingId: string;
  let groupServiceId: string;
  let groupBookingId: string;
  let waitlistBookingId: string;
  let subscriptionProductId: string;
  const userIds: string[] = [];

  const auth = (member: Member) => ({ Authorization: `Bearer ${member.access}` });
  const clientKey = () => randomUUID();
  const responseData = <T>(body: unknown): T[] => {
    const data = (body as { data?: unknown }).data;
    if (!Array.isArray(data)) throw new Error('Response data is not an array');
    return data as T[];
  };
  const responseBody = <T>(body: unknown): T => body as T;

  const register = async (label: string): Promise<Member> => {
    const email = `phase1213.${label}.${Date.now()}.${randomUUID().slice(0, 8)}@example.com`;
    const response = await request(app.getHttpServer())
      .post('/v1/auth/register')
      .send({
        email,
        password: PASSWORD,
        date_of_birth: '1990-02-14',
        locale: 'en-GB',
        timezone: 'Europe/London',
        accepted_terms_version: '2026-01-01',
        accepted_privacy_version: '2026-01-01',
        device: {
          installation_id: `ios-${randomUUID()}`,
          platform: 'ios',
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
      [id, `Phase 12 ${label}`],
    );
    return { id, access, username: me.body.profile.username as string };
  };

  const evidence = async (owner: Member): Promise<string> => {
    const result = await database.query<{ id: string }>(
      `INSERT INTO media_asset
         (owner_id, purpose, status, content_type, byte_size, checksum_sha256,
          storage_key, width, height, visibility, moderation_state)
       VALUES ($1, 'qualification', 'ready', 'image/jpeg', 2048, $2, $3, 1200, 900,
               'private', 'not_required')
       RETURNING id`,
      [
        owner.id,
        createHash('sha256').update(randomUUID()).digest('hex'),
        `phase1213/${randomUUID()}.jpg`,
      ],
    );
    return result.rows[0]!.id;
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
    trainer = await register('trainer');
    client = await register('client');
    secondClient = await register('second');
    const activity = await database.query<{ id: string }>(
      `SELECT id FROM activity_node WHERE slug = 'yoga' LIMIT 1`,
    );
    activityId = activity.rows[0]?.id ?? '';
    expect(activityId).not.toBe('');
    staffEmail = `phase1213.staff.${Date.now()}@example.com`;
    const staffPasswordHash = await hashPassword('ReviewerPassw0rd!');
    const staff = await database.query<{ id: string }>(
      `INSERT INTO staff_user (email, display_name, password_hash, role, mfa_enabled)
       VALUES ($1, 'Phase 12 reviewer', $2, 'admin', false)
       RETURNING id`,
      [staffEmail, staffPasswordHash],
    );
    staffId = staff.rows[0]!.id;
    const adminModule = await Test.createTestingModule({ imports: [buildAdminModule(config)] })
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
      await database.query(
        `DELETE FROM refund WHERE payment_id IN (
           SELECT p.id FROM payment p JOIN payment_order o ON o.id = p.order_id
            WHERE o.buyer_id = ANY($1::uuid[])
         )`,
        [userIds],
      );
      await database.query(
        `DELETE FROM payment WHERE order_id IN (
           SELECT id FROM payment_order WHERE buyer_id = ANY($1::uuid[])
         )`,
        [userIds],
      );
      await database.query(
        `DELETE FROM payment_attempt WHERE order_id IN (
           SELECT id FROM payment_order WHERE buyer_id = ANY($1::uuid[])
         )`,
        [userIds],
      );
      await database.query('DELETE FROM payout WHERE professional_user_id = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM entitlement WHERE user_id = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM subscription WHERE user_id = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM booking WHERE client_id = ANY($1::uuid[]) OR trainer_id = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM professional_session WHERE trainer_id = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM payment_order WHERE buyer_id = ANY($1::uuid[])', [userIds]);
      await database.query(
        'DELETE FROM product WHERE owner_type = $1 AND owner_id IN (SELECT id FROM professional_service WHERE user_id = ANY($2::uuid[]))',
        ['service', userIds],
      );
      await database.query('DELETE FROM product WHERE id = $1', [subscriptionProductId ?? null]);
      await database.query('DELETE FROM professional_service WHERE user_id = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM connected_account WHERE user_id = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM professional_photo WHERE user_id = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM professional_qualification WHERE user_id = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM professional_profile WHERE user_id = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM media_asset WHERE owner_id = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM app_user WHERE id = ANY($1::uuid[])', [userIds]);
      if (staffId) await database.query('DELETE FROM staff_user WHERE id = $1', [staffId]);
    } finally {
      await adminApp?.close();
      await app?.close();
    }
  });

  it('keeps unverified professionals out of discovery until staff approval', async () => {
    const qualificationMedia = await evidence(trainer);
    const applied = await request(app.getHttpServer())
      .post('/v1/professional/apply')
      .set(auth(trainer))
      .set('Idempotency-Key', clientKey())
      .send({
        professional_name: 'Coach Phase Twelve',
        bio: 'Certified yoga and mobility coach with a decade of studio experience.',
        headline: 'Yoga and mobility',
        specialities: [activityId],
        experience_years: 10,
        operating_country_code: 'GB',
        operating_city: 'London',
        business_name: 'Phase Twelve Movement Ltd',
        business_email: 'coach@phase-twelve.test',
        business_phone: '+44 20 7946 0958',
        operating_areas: ['North London', 'City of London'],
        qualifications: [
          {
            title: 'RYT 500',
            issuer: 'Yoga Alliance',
            evidence_media_id: qualificationMedia,
          },
        ],
        professional_terms_accepted: true,
      })
      .expect(202);
    expect(applied.body.status).toBe('pending');
    expect(applied.body.verified).toBe(false);
    expect(applied.body.qualifications[0].status).toBe('pending');

    const hidden = await request(app.getHttpServer())
      .get(`/v1/trainers/${trainer.username}`)
      .set(auth(client))
      .expect(404);
    expect(hidden.body.code).toBe('not_found');

    const unverifiedSearch = await request(app.getHttpServer())
      .get('/v1/trainers')
      .query({ q: 'Coach Phase Twelve' })
      .set(auth(client))
      .expect(200);
    expect(unverifiedSearch.body.data).toHaveLength(0);
  });

  it('verifies with staff authority and then exposes the professional profile', async () => {
    const professional = module.get(ProfessionalService);
    const decision = await professional.adminDecision(staffId, trainer.id, {
      decision: 'approve',
      reason: 'Evidence checked',
    });
    expect(decision.status).toBe('verified');

    const profile = await request(app.getHttpServer())
      .get(`/v1/trainers/${trainer.username}`)
      .set(auth(client))
      .expect(200);
    expect(profile.body.verified).toBe(true);
    expect(profile.body.qualifications[0].status).toBe('verified');
    expect(profile.body.qualifications[0].evidence_url).toBeUndefined();
    expect(profile.body.business_name).toBe('Phase Twelve Movement Ltd');
    expect(profile.body.operating_areas).toEqual(['North London', 'City of London']);
    expect(profile.body.business_email).toBeUndefined();
    expect(profile.body.business_phone).toBeUndefined();

    const owner = await request(app.getHttpServer())
      .get('/v1/professional/me')
      .set(auth(trainer))
      .expect(200);
    expect(owner.body.business_email).toBe('coach@phase-twelve.test');
    expect(owner.body.business_phone).toBe('+44 20 7946 0958');

    const search = await request(app.getHttpServer())
      .get('/v1/trainers')
      .query({ q: 'Coach Phase Twelve', activity_node_id: activityId })
      .set(auth(client))
      .expect(200);
    expect(
      responseData<{ user_id: string }>(search.body).some(
        (item) => item.user_id === trainer.id,
      ),
    ).toBe(true);
  });

  it('creates priced services and accurate recurring availability', async () => {
    const service = await request(app.getHttpServer())
      .post('/v1/professional/services')
      .set(auth(trainer))
      .set('Idempotency-Key', clientKey())
      .send({
        kind: 'one_to_one',
        activity_node_id: activityId,
        title: 'Private mobility session',
        description: 'One-to-one coaching at the studio.',
        duration_minutes: 60,
        capacity: 1,
        cancellation_policy: 'flexible',
        beginner_friendly: true,
        experience_level: 'all_levels',
        price: { amount_minor: 4500, currency: 'GBP' },
      })
      .expect(201);
    serviceId = service.body.id as string;
    expect(service.body.price).toEqual({ amount_minor: 4500, currency: 'GBP' });
    expect(service.body.purchase_rail).toBe('external');

    const beginnerSearch = await request(app.getHttpServer())
      .get('/v1/trainers')
      .query({
        q: 'Coach Phase Twelve',
        activity_node_id: activityId,
        beginner_friendly: 'true',
        max_price_minor: 5000,
      })
      .set(auth(client))
      .expect(200);
    expect(
      responseData<{ user_id: string }>(beginnerSearch.body).some(
        (item) => item.user_id === trainer.id,
      ),
    ).toBe(true);

    await request(app.getHttpServer())
      .put('/v1/professional/availability')
      .set(auth(trainer))
      .send({
        windows: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
          weekday,
          start_local_time: '09:00',
          end_local_time: '18:00',
          timezone: 'Europe/London',
        })),
      })
      .expect(200);

    const availability = await request(app.getHttpServer())
      .get('/v1/professional/availability')
      .set(auth(trainer))
      .expect(200);
    expect(availability.body.data).toHaveLength(7);

    const slots = await request(app.getHttpServer())
      .get(`/v1/trainers/${trainer.username}/availability`)
      .query({ service_id: serviceId, days: 14 })
      .set(auth(client))
      .expect(200);
    expect(slots.body.duration_minutes).toBe(60);
    expect(slots.body.data.length).toBeGreaterThan(0);
    const slotTimes = responseData<{ starts_at: string }>(slots.body).map(
      (slot) => slot.starts_at,
    );
    expect(new Set(slotTimes).size).toBe(slotTimes.length);

    const group = await request(app.getHttpServer())
      .post('/v1/professional/services')
      .set(auth(trainer))
      .set('Idempotency-Key', clientKey())
      .send({
        kind: 'class',
        activity_node_id: activityId,
        title: 'Small group flow',
        duration_minutes: 60,
        capacity: 2,
        cancellation_policy: 'standard',
        beginner_friendly: true,
        price: { amount_minor: 2000, currency: 'GBP' },
      })
      .expect(201);
    groupServiceId = group.body.id as string;
    expect(responseBody<{ capacity: number }>(group.body).capacity).toBe(2);
  });

  it('prevents overbooking and overlapping trainer time', async () => {
    const startsAt = futureDate(8, 10);
    const booking = await request(app.getHttpServer())
      .post('/v1/bookings')
      .set(auth(client))
      .set('Idempotency-Key', clientKey())
      .send({ service_id: serviceId, starts_at: startsAt.toISOString() })
      .expect(201);
    bookingId = booking.body.id as string;
    expect(booking.body.status).toBe('pending');
    expect(booking.body.order_id).toBeTruthy();

    const overlap = await request(app.getHttpServer())
      .post('/v1/bookings')
      .set(auth(secondClient))
      .set('Idempotency-Key', clientKey())
      .send({ service_id: serviceId, starts_at: startsAt.toISOString() })
      .expect(409);
    expect(overlap.body.code).toBe('trainer_booked');

    const order = await request(app.getHttpServer())
      .get(`/v1/orders/${booking.body.order_id as string}`)
      .set(auth(client))
      .expect(200);
    expect(order.body.state).toBe('paid');
    expect(order.body.purchase_rail).toBe('external');
  });

  it('accepts, completes and permits exactly one eligible review', async () => {
    await request(app.getHttpServer())
      .post(`/v1/bookings/${bookingId}/accept`)
      .set(auth(secondClient))
      .expect(403);
    const accepted = await request(app.getHttpServer())
      .post(`/v1/bookings/${bookingId}/accept`)
      .set(auth(trainer))
      .expect(200);
    expect(accepted.body.status).toBe('confirmed');
    await request(app.getHttpServer())
      .post(`/v1/bookings/${bookingId}/attendance`)
      .set(auth(trainer))
      .send({ status: 'completed' })
      .expect(204);
    const reviewed = await request(app.getHttpServer())
      .post(`/v1/bookings/${bookingId}/review`)
      .set(auth(client))
      .send({ rating: 5, body: 'Excellent session.' })
      .expect(201);
    expect(reviewed.body.status).toBe('completed');
    const duplicate = await request(app.getHttpServer())
      .post(`/v1/bookings/${bookingId}/review`)
      .set(auth(client))
      .send({ rating: 4 })
      .expect(409);
    expect(duplicate.body.code).toBe('review_exists');
    const reviews = await request(app.getHttpServer())
      .get(`/v1/trainers/${trainer.username}/reviews`)
      .set(auth(client))
      .expect(200);
    expect(reviews.body.summary.count).toBe(1);
    expect(reviews.body.data[0].rating).toBe(5);
  });

  it('enforces class capacity with a waitlist and promotes on cancellation', async () => {
    const sessionStart = futureDate(15, 12);
    const session = await request(app.getHttpServer())
      .post('/v1/professional/sessions')
      .set(auth(trainer))
      .set('Idempotency-Key', clientKey())
      .send({
        service_id: groupServiceId,
        starts_at: sessionStart.toISOString(),
        capacity: 1,
      })
      .expect(201);
    sessionId = session.body.data[0].id as string;
    expect(session.body.data[0].capacity).toBe(1);

    const first = await request(app.getHttpServer())
      .post('/v1/bookings')
      .set(auth(client))
      .set('Idempotency-Key', clientKey())
      .send({ service_id: groupServiceId, session_id: sessionId })
      .expect(201);
    groupBookingId = first.body.id as string;
    expect(first.body.status).toBe('pending');

    const waitlisted = await request(app.getHttpServer())
      .post('/v1/bookings')
      .set(auth(secondClient))
      .set('Idempotency-Key', clientKey())
      .send({ service_id: groupServiceId, session_id: sessionId })
      .expect(201);
    waitlistBookingId = waitlisted.body.id as string;
    expect(waitlisted.body.status).toBe('waitlisted');
    expect(waitlisted.body.waitlist_position).toBe(1);

    await request(app.getHttpServer())
      .post(`/v1/bookings/${groupBookingId}/cancel`)
      .set(auth(client))
      .send({ reason: 'Schedule changed' })
      .expect(200);

    const promoted = await request(app.getHttpServer())
      .get('/v1/bookings')
      .query({ role: 'client' })
      .set(auth(secondClient))
      .expect(200);
    const promotedRow = responseData<{ id: string; status: string }>(promoted.body).find(
      (row) => row.id === waitlistBookingId,
    );
    expect(promotedRow).toBeDefined();
    expect(promotedRow?.status).toBe('pending');
  });

  it('refunds paid participants when a trainer cancels a class', async () => {
    const sessionStart = futureDate(18, 12);
    const session = await request(app.getHttpServer())
      .post('/v1/professional/sessions')
      .set(auth(trainer))
      .set('Idempotency-Key', clientKey())
      .send({ service_id: groupServiceId, starts_at: sessionStart.toISOString(), capacity: 2 })
      .expect(201);
    const createdSessions = responseBody<{ data: { id: string; starts_at: string }[] }>(session.body).data;
    const cancelledSessionId = createdSessions.find(
      (row) => row.starts_at === sessionStart.toISOString(),
    )?.id;
    expect(cancelledSessionId).toBeTruthy();

    const booking = await request(app.getHttpServer())
      .post('/v1/bookings')
      .set(auth(client))
      .set('Idempotency-Key', clientKey())
      .send({ service_id: groupServiceId, session_id: cancelledSessionId })
      .expect(201);
    const cancelledBookingId = responseBody<{ id: string; order_id: string }>(booking.body).id;
    expect(responseBody<{ status: string }>(booking.body).status).toBe('pending');
    const orderId = responseBody<{ order_id: string }>(booking.body).order_id;
    expect(orderId).toBeTruthy();

    await request(app.getHttpServer())
      .post(`/v1/professional/sessions/${String(cancelledSessionId)}/cancel`)
      .set(auth(trainer))
      .send({ reason: 'Venue unavailable' })
      .expect(200);

    const order = await request(app.getHttpServer())
      .get(`/v1/orders/${orderId}`)
      .set(auth(client))
      .expect(200);
    expect(responseBody<{ state: string }>(order.body).state).toBe('refunded');

    const bookings = await request(app.getHttpServer())
      .get('/v1/bookings')
      .query({ role: 'client' })
      .set(auth(client))
      .expect(200);
    const cancelled = responseData<{ id: string; status: string }>(bookings.body).find(
      (row) => row.id === cancelledBookingId,
    );
    expect(cancelled?.status).toBe('cancelled');
  });

  it('server-verifies store purchases, grants entitlements and revokes them on cancellation', async () => {
    const payments = module.get(PaymentsService);
    const product = await payments.createProduct(staffId, {
      owner_type: 'subscription',
      owner_id: randomUUID(),
      kind: 'subscription',
      name: 'SWOLO Premium',
      amount_minor: 599,
      currency: 'GBP',
      entitlement_key: 'premium',
    });
    subscriptionProductId = product.id;
    const order = await request(app.getHttpServer())
      .post('/v1/orders')
      .set(auth(client))
      .set('Idempotency-Key', clientKey())
      .send({ product_id: product.id, platform: 'ios' })
      .expect(201);
    expect(order.body.purchase_rail).toBe('storekit');
    expect(order.body.state).toBe('pending');

    const verified = await request(app.getHttpServer())
      .post('/v1/store/verify')
      .set(auth(client))
      .send({
        provider: 'apple',
        product_id: product.id,
        receipt: JSON.stringify({
          provider_reference: `apple_${randomUUID()}`,
          current_period_end: new Date(Date.now() + 30 * 86_400_000).toISOString(),
        }),
      })
      .expect(200);
    expect(verified.body.entitlements).toEqual(
      expect.arrayContaining([expect.objectContaining({ key: 'premium', active: true })]),
    );
    expect(verified.body.subscription.state).toBe('active');

    const cancelled = await request(app.getHttpServer())
      .post('/v1/subscriptions/me/cancel')
      .set(auth(client))
      .send({ immediate: true })
      .expect(200);
    expect(cancelled.body.entitlements).toHaveLength(0);
  });

  it('connects an account, pays out completed bookings and exposes finance totals to staff only', async () => {
    const connected = await request(app.getHttpServer())
      .post('/v1/professional/me/connect')
      .set(auth(trainer))
      .set('Idempotency-Key', clientKey())
      .expect(201);
    expect(connected.body.payouts_enabled).toBe(true);

    const payments = module.get(PaymentsService);
    const day = futureDate(8, 10).toISOString().slice(0, 10);
    const run = await payments.runPayouts(day, day);
    expect(run.payouts_created).toBeGreaterThanOrEqual(1);

    const payouts = await request(app.getHttpServer())
      .get('/v1/payouts')
      .set(auth(trainer))
      .expect(200);
    expect(payouts.body.data.length).toBeGreaterThanOrEqual(1);
    expect(payouts.body.data[0].net.amount_minor).toBeGreaterThan(0);

    const summary = await payments.financeSummary();
    expect(summary.gross_minor).toBeGreaterThan(0);
    expect(summary.commission_minor).toBeGreaterThan(0);

    await request(adminApp.getHttpServer()).get('/v1/admin/finance/summary').expect(401);
    const adminSummary = await request(adminApp.getHttpServer())
      .get('/v1/admin/finance/summary')
      .set('Authorization', `Bearer ${staffAccess}`)
      .expect(200);
    expect(adminSummary.body.gross_minor).toBeGreaterThan(0);
    await request(adminApp.getHttpServer())
      .get('/v1/admin/professional-applications')
      .set('Authorization', `Bearer ${staffAccess}`)
      .expect(200);
  });

  it('reports review moderation through the safety report target', async () => {
    const reviews = await request(app.getHttpServer())
      .get(`/v1/trainers/${trainer.username}/reviews`)
      .set(auth(secondClient))
      .expect(200);
    const reviewId = reviews.body.data[0].id as string;
    const report = await request(app.getHttpServer())
      .post('/v1/reports')
      .set(auth(secondClient))
      .send({
        target_type: 'booking_review',
        target_id: reviewId,
        reason: 'This review is abusive',
      })
      .expect(201);
    expect(report.body.target_type).toBe('booking_review');
  });
});
