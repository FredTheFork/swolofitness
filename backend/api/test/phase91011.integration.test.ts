import { createHash, randomUUID } from 'node:crypto';
import { Test, type TestingModule } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Database, loadConfig } from '@swolo/platform';
import { Redis } from 'ioredis';
import sharp from 'sharp';
import request from 'supertest';
import { buildAppModule } from '../src/app.module.js';
import { JOB_QUEUE, type JobQueue } from '../src/common/jobs/job-queue.js';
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
}

describeIntegration('Phase 9/10/11 messaging, social content and check-ins', () => {
  let app: NestExpressApplication;
  let module: TestingModule;
  let database: Database;
  let alpha: Member;
  let beta: Member;
  let gamma: Member;
  let venueId: string;
  let conversationId: string;
  const userIds: string[] = [];

  const auth = (member: Member) => ({ Authorization: `Bearer ${member.access}` });

  const register = async (label: string): Promise<Member> => {
    const email = `phase91011.${label}.${Date.now()}.${randomUUID().slice(0, 8)}@example.com`;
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
          installation_id: `ios-${randomUUID()}`,
          platform: 'ios',
          app_version: '0.1.0',
          locale: 'en-GB',
          timezone: 'Europe/London',
        },
      });
    expect(response.status).toBe(201);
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
         timezone = 'Europe/London', profile_completeness = 50
       WHERE user_id = $1`,
      [id, `Phase 9 ${label}`],
    );
    return { id, access, username: me.body.profile.username as string };
  };

  const uploadImage = async (member: Member): Promise<string> => {
    const image = await sharp({
      create: { width: 1600, height: 1200, channels: 3, background: '#246b4a' },
    })
      .jpeg({ quality: 90 })
      .toBuffer();
    const ticket = await request(app.getHttpServer())
      .post('/v1/media/uploads')
      .set(auth(member))
      .set('Idempotency-Key', randomUUID())
      .send({
        purpose: 'post',
        content_type: 'image/jpeg',
        byte_size: image.byteLength,
        checksum_sha256: createHash('sha256').update(image).digest('hex'),
      })
      .expect(201);
    const uploadUrl = new URL(ticket.body.upload_url as string);
    const uploaded = await request(app.getHttpServer())
      .put(uploadUrl.pathname)
      .set('content-type', 'image/jpeg')
      .send(image);
    if (uploaded.status !== 204) {
      throw new Error(`upload failed ${String(uploaded.status)}: ${uploaded.text}`);
    }
    const completed = await request(app.getHttpServer())
      .post(`/v1/media/${String(ticket.body.media_id)}/complete`)
      .set(auth(member))
      .expect(202);
    const completedBody = completed.body as {
      status: string;
      variants: { kind: string }[];
    };
    expect(completedBody.status).toBe('ready');
    expect(completedBody.variants.map((variant) => variant.kind)).toEqual(
      expect.arrayContaining(['thumb', 'small', 'medium', 'large']),
    );
    return ticket.body.media_id as string;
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
    alpha = await register('alpha');
    beta = await register('beta');
    gamma = await register('gamma');

    const venue = await database.query<{ id: string }>(
      `INSERT INTO venue (name, slug, country_code, timezone, location, is_active)
       VALUES ('Phase 9 Gym', $1, 'GB', 'Europe/London',
               ST_SetSRID(ST_MakePoint(-0.1276, 51.5072), 4326), true)
       RETURNING id`,
      [`phase9-gym-${randomUUID()}`],
    );
    venueId = venue.rows[0]!.id;
  });

  afterAll(async () => {
    try {
      if (database && userIds.length > 0) {
        await database.query('DELETE FROM post WHERE author_id = ANY($1::uuid[])', [userIds]);
        await database.query('DELETE FROM moment WHERE author_id = ANY($1::uuid[])', [userIds]);
        await database.query('DELETE FROM checkin WHERE user_id = ANY($1::uuid[])', [userIds]);
        await database.query('DELETE FROM conversation WHERE created_by = ANY($1::uuid[])', [userIds]);
        await database.query('DELETE FROM media_asset WHERE owner_id = ANY($1::uuid[])', [userIds]);
        await database.query('DELETE FROM app_user WHERE id = ANY($1::uuid[])', [userIds]);
        await database.query('DELETE FROM venue WHERE id = $1', [venueId]);
      }
    } finally {
      await app?.close();
    }
  });

  it('creates a message request, accepts it, and delivers ordered idempotent messages', async () => {
    const created = await request(app.getHttpServer())
      .post('/v1/conversations')
      .set(auth(alpha))
      .send({ kind: 'direct', member_ids: [beta.id] })
      .expect(201);
    conversationId = created.body.id as string;

    const requests = await request(app.getHttpServer())
      .get('/v1/message-requests')
      .set(auth(beta))
      .expect(200);
    expect(requests.body.data).toHaveLength(1);
    expect(requests.body.data[0].state).toBe('pending');

    await request(app.getHttpServer())
      .post(`/v1/message-requests/${String(requests.body.data[0].id)}/accept`)
      .set(auth(beta))
      .expect(204);

    const clientId = randomUUID();
    const first = await request(app.getHttpServer())
      .post(`/v1/conversations/${conversationId}/messages`)
      .set(auth(alpha))
      .send({ client_message_id: clientId, kind: 'text', body: 'See you at the gym' })
      .expect(201);
    expect(first.body.seq).toBe(2);
    const duplicate = await request(app.getHttpServer())
      .post(`/v1/conversations/${conversationId}/messages`)
      .set(auth(alpha))
      .send({ client_message_id: clientId, kind: 'text', body: 'See you at the gym' })
      .expect(201);
    expect(duplicate.body.id).toBe(first.body.id);

    const attachment = await uploadImage(alpha);
    const imageMessage = await request(app.getHttpServer())
      .post(`/v1/conversations/${conversationId}/messages`)
      .set(auth(alpha))
      .send({
        client_message_id: randomUUID(),
        kind: 'image',
        attachment_media_ids: [attachment],
        reply_to_id: first.body.id,
      })
      .expect(201);
    expect(imageMessage.body.attachments).toHaveLength(1);
    expect(imageMessage.body.reply_to_id).toBe(first.body.id);
    await request(app.getHttpServer())
      .post(`/v1/conversations/${conversationId}/delivered`)
      .set(auth(beta))
      .send({ last_delivered_seq: 3 })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/v1/messages/${String(first.body.id)}`)
      .set(auth(alpha))
      .send({ body: 'See you at the gym at six' })
      .expect(200);

    const history = await request(app.getHttpServer())
      .get(`/v1/conversations/${conversationId}/messages`)
      .set(auth(beta))
      .expect(200);
    const historyBody = history.body as {
      data: {
        seq: number;
        body: string;
        attachments: unknown[];
        reactions: { reaction: string; count: number }[];
      }[];
    };
    expect(historyBody.data.map((message) => message.seq)).toEqual([1, 2, 3]);
    expect(historyBody.data[1]?.body).toBe('See you at the gym at six');
    expect(historyBody.data[2]?.attachments).toHaveLength(1);

    await request(app.getHttpServer())
      .post(`/v1/messages/${String(first.body.id)}/reactions`)
      .set(auth(beta))
      .send({ reaction: 'like', active: true })
      .expect(204);
    const reacted = await request(app.getHttpServer())
      .get(`/v1/conversations/${conversationId}/messages`)
      .set(auth(beta))
      .expect(200);
    const reactedBody = reacted.body as typeof historyBody;
    expect(reactedBody.data[1]?.reactions).toEqual([
      { reaction: 'like', count: 1, viewer_reacted: true },
    ]);

    const conversations = await request(app.getHttpServer())
      .get('/v1/conversations')
      .set(auth(beta))
      .expect(200);
    expect(conversations.body.data[0].unread_count).toBeGreaterThan(0);

    await request(app.getHttpServer())
      .post(`/v1/conversations/${conversationId}/read`)
      .set(auth(beta))
      .send({ last_read_seq: 3 })
      .expect(204);
    const read = await request(app.getHttpServer())
      .get(`/v1/conversations/${conversationId}`)
      .set(auth(beta))
      .expect(200);
    expect(read.body.unread_count).toBe(0);

    await request(app.getHttpServer())
      .delete(`/v1/messages/${String(imageMessage.body.id)}`)
      .set(auth(alpha))
      .expect(204);
    const afterDelete = await request(app.getHttpServer())
      .get(`/v1/conversations/${conversationId}/messages`)
      .set(auth(beta))
      .expect(200);
    const afterDeleteBody = afterDelete.body as { data: { seq: number }[] };
    expect(afterDeleteBody.data).toHaveLength(2);
    expect(afterDeleteBody.data.map((message) => message.seq)).toEqual([1, 2]);
  });

  it('manages groups, invitations, roles, archive and leaving', async () => {
    const group = await request(app.getHttpServer())
      .post('/v1/conversations')
      .set(auth(alpha))
      .send({ kind: 'group', member_ids: [beta.id], subject: 'Run crew' })
      .expect(201);
    const groupId = group.body.id as string;
    expect(group.body.kind).toBe('group');

    const invite = await request(app.getHttpServer())
      .post(`/v1/conversations/${groupId}/invites`)
      .set(auth(alpha))
      .send({ user_id: gamma.id })
      .expect(201);
    const invites = await request(app.getHttpServer())
      .get('/v1/conversation-invites')
      .set(auth(gamma))
      .expect(200);
    expect(invites.body.data[0].id).toBe(invite.body.id);
    await request(app.getHttpServer())
      .post(`/v1/conversation-invites/${String(invite.body.id)}/accept`)
      .set(auth(gamma))
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/v1/conversations/${groupId}/members/${beta.id}`)
      .set(auth(alpha))
      .send({ role: 'admin' })
      .expect(204);
    const members = await request(app.getHttpServer())
      .get(`/v1/conversations/${groupId}/members`)
      .set(auth(alpha))
      .expect(200);
    const memberRows = (members.body as {
      data: { role: string; user: { user_id: string } }[];
    }).data;
    expect(memberRows).toHaveLength(3);
    expect(memberRows.find((item) => item.user.user_id === beta.id)?.role).toBe('admin');

    await request(app.getHttpServer())
      .post(`/v1/conversations/${groupId}/archive`)
      .set(auth(beta))
      .send({ archived: true })
      .expect(204);
    const archived = await request(app.getHttpServer())
      .get('/v1/conversations?archived=true')
      .set(auth(beta))
      .expect(200);
    expect((archived.body as { data: { id: string }[] }).data.some((item) => item.id === groupId)).toBe(true);

    await request(app.getHttpServer())
      .patch(`/v1/conversations/${groupId}/members/${beta.id}`)
      .set(auth(alpha))
      .send({ role: 'member' })
      .expect(204);

    await request(app.getHttpServer())
      .post(`/v1/conversations/${groupId}/leave`)
      .set(auth(gamma))
      .expect(204);
    const removedHistory = await request(app.getHttpServer())
      .get(`/v1/conversations/${groupId}/messages`)
      .set(auth(gamma));
    expect([403, 404]).toContain(removedHistory.status);
  });

  it('publishes media-backed posts, enforces visibility and persists interactions', async () => {
    const followed = await request(app.getHttpServer())
      .post(`/v1/users/${alpha.id}/follow`)
      .set(auth(beta));
    expect([202, 204]).toContain(followed.status);

    const mediaId = await uploadImage(alpha);
    const post = await request(app.getHttpServer())
      .post('/v1/posts')
      .set(auth(alpha))
      .send({
        body: 'Sunrise run #training',
        visibility: 'public',
        media_ids: [mediaId],
        venue_id: venueId,
        hashtags: ['training'],
        mention_user_ids: [beta.id],
      })
      .expect(201);
    const postBody = post.body as {
      media: { variants: { kind: string }[] }[];
      hashtags: string[];
      body: string;
      id: string;
    };
    expect(postBody.media).toHaveLength(1);
    expect(postBody.media[0]?.variants.map((variant) => variant.kind)).toEqual(
      expect.arrayContaining(['thumb', 'small', 'medium', 'large']),
    );
    expect(post.body.hashtags).toContain('training');

    const imageOnlyMedia = await uploadImage(alpha);
    const imageOnly = await request(app.getHttpServer())
      .post('/v1/posts')
      .set(auth(alpha))
      .send({ body: '', visibility: 'public', media_ids: [imageOnlyMedia] })
      .expect(201);
    expect(imageOnly.body.body).toBe('');
    expect(imageOnly.body.media).toHaveLength(1);

    await request(app.getHttpServer())
      .post('/v1/posts')
      .set(auth(alpha))
      .send({ body: '', visibility: 'public' })
      .expect(400);

    const home = await request(app.getHttpServer())
      .get('/v1/feed/home')
      .set(auth(beta))
      .expect(200);
    expect((home.body as { data: { id: string }[] }).data.some((item) => item.id === postBody.id)).toBe(true);

    const followers = await request(app.getHttpServer())
      .post('/v1/posts')
      .set(auth(alpha))
      .send({ body: 'For my followers', visibility: 'followers' })
      .expect(201);
    await request(app.getHttpServer())
      .get(`/v1/posts/${String(followers.body.id)}`)
      .set(auth(beta))
      .expect(200);
    await request(app.getHttpServer())
      .get(`/v1/posts/${String(followers.body.id)}`)
      .set(auth(gamma))
      .expect(404);

    await request(app.getHttpServer())
      .post(`/v1/posts/${String(post.body.id)}/reactions`)
      .set(auth(beta))
      .send({ reaction_type: 'like' })
      .expect(204);
    await request(app.getHttpServer())
      .post(`/v1/posts/${String(post.body.id)}/comments`)
      .set(auth(beta))
      .send({ body: 'Strong session' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/v1/posts/${String(post.body.id)}/save`)
      .set(auth(gamma))
      .expect(204);
    const share = await request(app.getHttpServer())
      .post(`/v1/posts/${String(post.body.id)}/share`)
      .set(auth(alpha))
      .send({ destination_conversation_id: conversationId })
      .expect(201);
    expect(share.body.share_count).toBe(1);

    const detail = await request(app.getHttpServer())
      .get(`/v1/posts/${String(post.body.id)}`)
      .set(auth(beta))
      .expect(200);
    expect(detail.body.comment_count).toBe(1);
    expect(detail.body.viewer_reacted).toBe(true);

    await request(app.getHttpServer())
      .post('/v1/posts')
      .set(auth(alpha))
      .send({ body: 'I will kill you', visibility: 'public' })
      .expect(422);
  });

  it('creates proximity check-ins, active status and a Moment with reactions', async () => {
    const checkin = await request(app.getHttpServer())
      .post('/v1/checkins')
      .set(auth(alpha))
      .send({
        venue_id: venueId,
        visibility: 'public',
        verification_method: 'proximity',
        latitude: 51.5072,
        longitude: -0.1276,
        duration_minutes: 90,
      })
      .expect(201);
    expect(checkin.body.verification).toBe('proximity_verified');
    const active = await request(app.getHttpServer())
      .get('/v1/checkins/me?state=active')
      .set(auth(alpha))
      .expect(200);
    expect(active.body.data).toHaveLength(1);
    await request(app.getHttpServer())
      .delete(`/v1/checkins/${String(checkin.body.id)}`)
      .set(auth(alpha))
      .expect(204);

    const expiring = await request(app.getHttpServer())
      .post('/v1/checkins')
      .set(auth(alpha))
      .send({ venue_id: venueId, visibility: 'public', verification_method: 'self_reported' })
      .expect(201);
    await database.query(
      "UPDATE checkin SET created_at = now() - interval '2 hours', expires_at = now() - interval '1 hour' WHERE id = $1",
      [expiring.body.id],
    );
    const expired = await request(app.getHttpServer())
      .get('/v1/checkins/me?state=active')
      .set(auth(alpha))
      .expect(200);
    expect(expired.body.data).toHaveLength(0);
    const history = await request(app.getHttpServer())
      .get('/v1/checkins/me')
      .set(auth(alpha))
      .expect(200);
    expect(
      (history.body as { data: { id: string; ended_reason: string }[] }).data.find(
        (item) => item.id === expiring.body.id,
      )?.ended_reason,
    ).toBe('expired');

    const status = await request(app.getHttpServer())
      .put('/v1/me/active-status')
      .set(auth(alpha))
      .send({ kind: 'training_now', audience: 'public', ttl_minutes: 60 })
      .expect(200);
    expect(status.body.data.kind).toBe('training_now');
    await request(app.getHttpServer())
      .get(`/v1/users/${alpha.id}/active-status`)
      .set(auth(beta))
      .expect(200);

    const mediaOne = await uploadImage(alpha);
    const mediaTwo = await uploadImage(alpha);
    const moment = await request(app.getHttpServer())
      .post('/v1/moments')
      .set(auth(alpha))
      .send({
        capture_mode: 'dual',
        media_ids: [mediaOne, mediaTwo],
        media_lenses: ['front', 'rear'],
        visibility: 'public',
        caption: 'Genuine gym moment',
        captured_at: new Date().toISOString(),
      })
      .expect(201);
    const feed = await request(app.getHttpServer())
      .get('/v1/moments')
      .set(auth(beta))
      .expect(200);
    expect((feed.body as { data: { id: string }[] }).data.some((item) => item.id === moment.body.id)).toBe(true);
    await request(app.getHttpServer())
      .post(`/v1/moments/${String(moment.body.id)}/comments`)
      .set(auth(beta))
      .send({ body: 'Nice' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/v1/moments/${String(moment.body.id)}/reactions`)
      .set(auth(beta))
      .send({ reaction: 'like', active: true })
      .expect(204);
    const detail = await request(app.getHttpServer())
      .get(`/v1/moments/${String(moment.body.id)}`)
      .set(auth(beta))
      .expect(200);
    expect(detail.body.comment_count).toBe(1);
    expect(detail.body.reaction_count).toBe(1);
  });

  it('persists reports and exposes a notification inbox', async () => {
    const post = await request(app.getHttpServer())
      .post('/v1/posts')
      .set(auth(gamma))
      .send({ body: 'Reportable but real content', visibility: 'public' })
      .expect(201);
    const report = await request(app.getHttpServer())
      .post('/v1/reports')
      .set(auth(beta))
      .send({ target_type: 'post', target_id: post.body.id, reason: 'spam' })
      .expect(201);
    expect(report.body.status).toBe('open');
    await request(app.getHttpServer())
      .get(`/v1/reports/${String(report.body.id)}`)
      .set(auth(beta))
      .expect(200);
    const notifications = await request(app.getHttpServer())
      .get('/v1/notifications')
      .set(auth(beta))
      .expect(200);
    expect(Array.isArray(notifications.body.data)).toBe(true);
  });
});
