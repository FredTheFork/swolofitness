import { createHash, randomUUID } from 'node:crypto';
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
  access: string;
  username: string;
}

function futureIso(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString();
}

function nextWednesday(): { date: string; startsAt: string } {
  const now = new Date();
  const delta = (3 - now.getUTCDay() + 7) % 7 || 7;
  const date = new Date(Date.now() + delta * 86_400_000);
  const day = date.toISOString().slice(0, 10);
  return { date: day, startsAt: `${day}T18:00:00.000Z` };
}

describeIntegration('Phase 7/8 communities and events', () => {
  let app: NestExpressApplication;
  let module: TestingModule;
  let database: Database;
  let activityId: string;
  let alpha: TestMember;
  let beta: TestMember;
  let gamma: TestMember;
  let publicClubId: string;
  let approvalClubId: string;
  let inviteClubId: string;
  let organizerChannelId: string;
  let capacityEventId: string;
  let crewId: string;
  const userIds: string[] = [];

  const auth = (member: TestMember) => ({ Authorization: `Bearer ${member.access}` });

  const register = async (label: string): Promise<TestMember> => {
    const email = `phase78.${label}.${Date.now()}.${randomUUID().slice(0, 8)}@example.com`;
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
      .set(auth({ access } as TestMember))
      .expect(200);
    const id = me.body.user_id as string;
    userIds.push(id);
    await database.query('UPDATE app_user SET email_verified_at = now() WHERE id = $1', [id]);
    await database.query(
      `UPDATE profile SET display_name = $2, onboarding_completed_at = now(),
         city = 'London', region = 'England', country_code = 'GB',
         timezone = 'Europe/London', profile_completeness = 50
       WHERE user_id = $1`,
      [id, `Phase 78 ${label}`],
    );
    return { id, access, username: me.body.profile.username as string };
  };

  const makeClub = async (name: string, privacyMode: string) => {
    const response = await request(app.getHttpServer())
      .post('/v1/clubs')
      .set(auth(alpha))
      .set('Idempotency-Key', randomUUID())
      .send({
        name,
        description: 'A real local community for testing',
        privacy_mode: privacyMode,
        activity_node_ids: [activityId],
        country_code: 'GB',
        city: 'London',
        rules: 'Respect everyone. Show up when you say you will.',
        welcome_message: 'Welcome! Introduce yourself in general.',
        beginner_friendly: true,
        all_abilities_welcome: true,
      });
    expect(response.status).toBe(201);
    return response.body.id as string;
  };

  const makeEvent = async (
    overrides: Record<string, unknown> = {},
  ) => {
    const response = await request(app.getHttpServer())
      .post('/v1/events')
      .set(auth(alpha))
      .set('Idempotency-Key', randomUUID())
      .send({
        title: 'Open invite: easy run',
        description: 'A relaxed run, everyone welcome.',
        activity_node_id: activityId,
        starts_at: futureIso(3),
        timezone: 'Europe/London',
        duration_minutes: 60,
        visibility: 'public',
        join_policy: 'open',
        capacity: 1,
        waitlist_enabled: true,
        is_open_invite: true,
        beginner_friendly: true,
        all_abilities_welcome: true,
        allow_maybe: true,
        ...overrides,
      });
    expect(response.status).toBe(201);
    return response.body.id as string;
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
    activityId = taxonomy.body.data[0].id as string;
    alpha = await register('alpha');
    beta = await register('beta');
    gamma = await register('gamma');
  });

  afterAll(async () => {
    if (database) {
      await database.query('DELETE FROM event_attendance WHERE user_id = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM message WHERE sender_id = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM conversation WHERE created_by = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM post WHERE author_id = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM event WHERE organiser_id = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM event_series WHERE organiser_id = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM club WHERE created_by = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM crew WHERE created_by = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM media_asset WHERE owner_id = ANY($1::uuid[])', [userIds]);
      await database.query('DELETE FROM app_user WHERE id = ANY($1::uuid[])', [userIds]);
    }
    await app?.close();
  });

  it('creates a club with defaults, activities, rules, permissions and milestones', async () => {
    publicClubId = await makeClub(`Harbour Community ${randomUUID().slice(0, 6)}`, 'public');
    const detail = await request(app.getHttpServer())
      .get(`/v1/clubs/${publicClubId}`)
      .expect(200);
    expect(detail.body).toMatchObject({
      id: publicClubId,
      privacy_mode: 'public',
      beginner_friendly: true,
      all_abilities_welcome: true,
      member_count: 1,
      viewer_membership: 'none',
    });
    expect(detail.body.activities).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: activityId })]),
    );
    expect(detail.body.rules).toMatchObject({ version: 1 });
    expect(detail.body.organiser.user_id).toBe(alpha.id);

    const owner = await request(app.getHttpServer())
      .get(`/v1/clubs/${publicClubId}`)
      .set(auth(alpha))
      .expect(200);
    expect(owner.body.viewer_membership).toBe('active');
    expect(owner.body.viewer_role).toBe('owner');
    expect(owner.body.viewer_permissions).toEqual(
      expect.arrayContaining(['club.manage', 'club.roles.manage', 'club.events.manage']),
    );

    const permissions = await request(app.getHttpServer())
      .get(`/v1/clubs/${publicClubId}/permissions`)
      .set(auth(alpha))
      .expect(200);
    expect(permissions.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: 'organiser', permission_key: 'club.events.manage', allowed: true }),
        expect.objectContaining({ role: 'member', permission_key: 'club.content.publish', allowed: true }),
      ]),
    );

    const channels = await request(app.getHttpServer())
      .get(`/v1/clubs/${publicClubId}/channels`)
      .set(auth(alpha))
      .expect(200);
    expect((channels.body as { data: { kind: string }[] }).data.map((channel) => channel.kind)).toEqual(
      expect.arrayContaining(['general', 'announcements']),
    );

    const milestones = await request(app.getHttpServer())
      .get(`/v1/clubs/${publicClubId}/milestones`)
      .expect(200);
    expect(milestones.body.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'founded' })]),
    );

    const search = await request(app.getHttpServer())
      .get('/v1/clubs?q=Harbour')
      .expect(200);
    expect((search.body as { data: { id: string }[] }).data.map((club) => club.id)).toContain(publicClubId);

    const archivedClubId = await makeClub(`Archive Club ${randomUUID().slice(0, 6)}`, 'public');
    const archivedChannel = await database.query<{ id: string }>(
      `SELECT id FROM community_channel WHERE club_id = $1 AND kind = 'general'`,
      [archivedClubId],
    );
    await request(app.getHttpServer())
      .post(`/v1/clubs/${archivedClubId}/archive`)
      .set(auth(alpha))
      .expect(204);
    await request(app.getHttpServer())
      .get(`/v1/clubs/${archivedClubId}`)
      .set(auth(alpha))
      .expect(404);
    await request(app.getHttpServer())
      .get(`/v1/community-channels/${archivedChannel.rows[0]!.id}/messages`)
      .set(auth(alpha))
      .expect(403);
  });

  it('supports public, approval, invitation and private membership modes with no private leakage', async () => {
    const joined = await request(app.getHttpServer())
      .post(`/v1/clubs/${publicClubId}/join`)
      .set(auth(beta))
      .expect(202);
    expect(joined.body.state).toBe('active');
    const again = await request(app.getHttpServer())
      .post(`/v1/clubs/${publicClubId}/join`)
      .set(auth(beta))
      .expect(202);
    expect(again.body.state).toBe('active');
    const members = await request(app.getHttpServer())
      .get(`/v1/clubs/${publicClubId}/members`)
      .set(auth(alpha))
      .expect(200);
    expect(members.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ user: expect.objectContaining({ user_id: beta.id }), status: 'active' }),
      ]),
    );
    expect(
      (members.body as { data: { user: { user_id: string } }[] }).data.filter(
        (member) => member.user.user_id === beta.id,
      ),
    ).toHaveLength(1);
    await request(app.getHttpServer())
      .get(`/v1/clubs/${publicClubId}/members`)
      .set(auth(gamma))
      .expect(403);
    await request(app.getHttpServer())
      .get(`/v1/clubs/${publicClubId}/members`)
      .expect(403);

    approvalClubId = await makeClub(`Approval Club ${randomUUID().slice(0, 6)}`, 'approval_required');
    const requestMembership = await request(app.getHttpServer())
      .post(`/v1/clubs/${approvalClubId}/join`)
      .set(auth(gamma))
      .expect(202);
    expect(requestMembership.body.state).toBe('requested');
    const pending = await request(app.getHttpServer())
      .get(`/v1/clubs/${approvalClubId}/members/requests`)
      .set(auth(alpha))
      .expect(200);
    expect(pending.body.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ user: expect.objectContaining({ user_id: gamma.id }) })]),
    );
    await request(app.getHttpServer())
      .post(`/v1/clubs/${approvalClubId}/members/${gamma.id}/accept`)
      .set(auth(alpha))
      .expect(204);
    const approved = await request(app.getHttpServer())
      .get(`/v1/clubs/${approvalClubId}`)
      .set(auth(gamma))
      .expect(200);
    expect(approved.body.viewer_membership).toBe('active');

    inviteClubId = await makeClub(`Invite Club ${randomUUID().slice(0, 6)}`, 'invite_only');
    await request(app.getHttpServer())
      .post(`/v1/clubs/${inviteClubId}/join`)
      .set(auth(beta))
      .expect(403);
    const hidden = await request(app.getHttpServer())
      .get(`/v1/clubs/${inviteClubId}`)
      .set(auth(beta));
    expect(hidden.status).toBe(403);
    const privateSearch = await request(app.getHttpServer())
      .get('/v1/clubs?q=Invite')
      .set(auth(beta))
      .expect(200);
    expect((privateSearch.body as { data: { id: string }[] }).data.map((club) => club.id)).not.toContain(
      inviteClubId,
    );

    const invitation = await request(app.getHttpServer())
      .post(`/v1/clubs/${inviteClubId}/invitations`)
      .set(auth(alpha))
      .send({ invitee_id: beta.id })
      .expect(201);
    expect(invitation.body.status).toBe('pending');
    const invitations = await request(app.getHttpServer())
      .get('/v1/me/club-invitations')
      .set(auth(beta))
      .expect(200);
    expect(invitations.body.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ club_id: inviteClubId })]),
    );
    await request(app.getHttpServer())
      .post(`/v1/club-invitations/${invitation.body.id}/accept`)
      .set(auth(beta))
      .expect(204);
    const invited = await request(app.getHttpServer())
      .get(`/v1/clubs/${inviteClubId}`)
      .set(auth(beta))
      .expect(200);
    expect(invited.body.viewer_role).toBe('member');
    const inviteChannels = await request(app.getHttpServer())
      .get(`/v1/clubs/${inviteClubId}/channels`)
      .set(auth(beta))
      .expect(200);
    const generalChannel = (
      inviteChannels.body as { data: { id: string; kind: string; conversation_id?: string }[] }
    ).data.find((channel) => channel.kind === 'general');
    expect(generalChannel?.conversation_id).toBeTruthy();
    await request(app.getHttpServer())
      .delete(`/v1/clubs/${inviteClubId}/members/${beta.id}`)
      .set(auth(alpha))
      .expect(204);
    await request(app.getHttpServer())
      .get(`/v1/clubs/${inviteClubId}`)
      .set(auth(beta))
      .expect(403);
    await request(app.getHttpServer())
      .get(`/v1/community-channels/${generalChannel!.id}/messages`)
      .set(auth(beta))
      .expect(403);
    const revoked = await database.query(
      `SELECT 1 FROM conversation_member WHERE conversation_id = $1 AND user_id = $2`,
      [generalChannel!.conversation_id, beta.id],
    );
    expect(revoked.rows).toHaveLength(0);
  });

  it('enforces configurable role permissions and role-restricted channels', async () => {
    await request(app.getHttpServer())
      .post(`/v1/clubs/${publicClubId}/join`)
      .set(auth(gamma))
      .expect(202);

    await request(app.getHttpServer())
      .patch(`/v1/clubs/${publicClubId}/members/${beta.id}/role`)
      .set(auth(beta))
      .send({ role: 'organiser' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/v1/clubs/${publicClubId}/members/${beta.id}/role`)
      .set(auth(alpha))
      .send({ role: 'organiser' })
      .expect(204);
    await request(app.getHttpServer())
      .patch(`/v1/clubs/${publicClubId}/members/${beta.id}/role`)
      .set(auth(alpha))
      .send({ role: 'owner' })
      .expect(204);
    await request(app.getHttpServer())
      .patch(`/v1/clubs/${publicClubId}/members/${alpha.id}/role`)
      .set(auth(beta))
      .send({ role: 'owner' })
      .expect(204);
    const ownerView = await request(app.getHttpServer())
      .get(`/v1/clubs/${publicClubId}`)
      .set(auth(alpha))
      .expect(200);
    expect(ownerView.body.organiser.user_id).toBe(alpha.id);

    const organizerPost = await request(app.getHttpServer())
      .post(`/v1/clubs/${publicClubId}/posts`)
      .set(auth(beta))
      .send({ body: 'Organiser announcement: Wednesday session is on.' })
      .expect(201);
    expect(organizerPost.body.body).toContain('Wednesday session');

    const memberPost = await request(app.getHttpServer())
      .post(`/v1/clubs/${publicClubId}/posts`)
      .set(auth(gamma))
      .send({ body: 'Hello from a new member!' })
      .expect(201);
    const comments = await request(app.getHttpServer())
      .get(`/v1/posts/${memberPost.body.id}/comments`)
      .set(auth(beta))
      .expect(200);
    expect(comments.body.data).toEqual([]);
    await request(app.getHttpServer())
      .post(`/v1/posts/${memberPost.body.id}/comments`)
      .set(auth(beta))
      .send({ body: 'Welcome!' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/v1/posts/${memberPost.body.id}/reactions`)
      .set(auth(gamma))
      .send({ reaction_type: 'support' })
      .expect(204);
    const feed = await request(app.getHttpServer())
      .get(`/v1/clubs/${publicClubId}/posts`)
      .set(auth(gamma))
      .expect(200);
    expect(feed.body.data[0]).toMatchObject({ comment_count: 1, reaction_count: 1 });
    await request(app.getHttpServer())
      .get(`/v1/clubs/${publicClubId}/posts`)
      .set(auth({ ...alpha, access: 'invalid' }))
      .expect(401);

    organizerChannelId = (
      await request(app.getHttpServer())
        .post(`/v1/clubs/${publicClubId}/channels`)
        .set(auth(alpha))
        .send({
          name: 'organisers-room',
          kind: 'organisers',
          visibility: 'role_restricted',
          allowed_roles: ['owner', 'administrator', 'organiser'],
        })
        .expect(201)
    ).body.id;

    await request(app.getHttpServer())
      .get(`/v1/community-channels/${organizerChannelId}/messages`)
      .set(auth(gamma))
      .expect(403);
    const message = await request(app.getHttpServer())
      .post(`/v1/community-channels/${organizerChannelId}/messages`)
      .set(auth(beta))
      .send({ client_message_id: randomUUID(), body: 'Organisers meet 17:30.' })
      .expect(201);
    expect(message.body.seq).toBe(1);

    const permissionsUrl = `/v1/clubs/${publicClubId}/permissions`;
    await request(app.getHttpServer())
      .put(permissionsUrl)
      .set(auth(alpha))
      .send({
        permissions: [{ role: 'member', permission_key: 'club.content.publish', allowed: false }],
      })
      .expect(204);
    await request(app.getHttpServer())
      .post(`/v1/clubs/${publicClubId}/posts`)
      .set(auth(gamma))
      .send({ body: 'Should be blocked by the configured permission.' })
      .expect(403);
    await request(app.getHttpServer())
      .put(permissionsUrl)
      .set(auth(alpha))
      .send({
        permissions: [{ role: 'member', permission_key: 'club.content.publish', allowed: true }],
      })
      .expect(204);
  });

  it('creates crews with invitations, chat, availability and club association', async () => {
    const crew = await request(app.getHttpServer())
      .post('/v1/crews')
      .set(auth(alpha))
      .set('Idempotency-Key', randomUUID())
      .send({
        name: 'Dawn Runners',
        description: 'Early miles, friendly pace.',
        activity_node_id: activityId,
        club_id: publicClubId,
        join_policy: 'request',
        welcome_message: 'Welcome to Dawn Runners.',
        beginner_friendly: true,
        all_abilities_welcome: true,
      })
      .expect(201);
    crewId = crew.body.id;
    expect(crew.body).toMatchObject({ member_count: 1, viewer_role: 'leader', club_id: publicClubId });

    const channels = await request(app.getHttpServer())
      .get(`/v1/crews/${crewId}/channels`)
      .set(auth(alpha))
      .expect(200);
    expect(channels.body.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'general' })]),
    );

    const invitation = await request(app.getHttpServer())
      .post(`/v1/crews/${crewId}/invitations`)
      .set(auth(alpha))
      .send({ invitee_id: beta.id })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/v1/crew-invitations/${invitation.body.id}/accept`)
      .set(auth(beta))
      .expect(204);
    await request(app.getHttpServer())
      .post(`/v1/crews/${crewId}/invitations`)
      .set(auth(alpha))
      .send({ invitee_id: beta.id })
      .expect(409);

    const joinRequest = await request(app.getHttpServer())
      .post(`/v1/crews/${crewId}/join`)
      .set(auth(gamma))
      .expect(202);
    expect(joinRequest.body.state).toBe('requested');
    const requests = await request(app.getHttpServer())
      .get(`/v1/crews/${crewId}/requests`)
      .set(auth(alpha))
      .expect(200);
    expect(requests.body.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ user: expect.objectContaining({ user_id: gamma.id }) })]),
    );
    await request(app.getHttpServer())
      .post(`/v1/crews/${crewId}/members/${gamma.id}/accept`)
      .set(auth(alpha))
      .expect(204);

    const availability = await request(app.getHttpServer())
      .put(`/v1/crews/${crewId}/availability`)
      .set(auth(alpha))
      .send({
        windows: [
          {
            weekday: 3,
            start_local_time: '06:00',
            end_local_time: '07:30',
            timezone: 'Europe/London',
            note: 'Wednesday easy run',
          },
        ],
      })
      .expect(200);
    expect(availability.body.data).toHaveLength(1);
    const read = await request(app.getHttpServer())
      .get(`/v1/crews/${crewId}/availability`)
      .set(auth(gamma))
      .expect(200);
    expect(read.body.data[0].start_local_time).toBe('06:00');

    await request(app.getHttpServer())
      .post(`/v1/community-channels/${channels.body.data[0].id}/messages`)
      .set(auth(gamma))
      .send({ client_message_id: randomUUID(), body: 'Morning all.' })
      .expect(201);
    const chat = await request(app.getHttpServer())
      .get(`/v1/community-channels/${channels.body.data[0].id}/messages`)
      .set(auth(beta))
      .expect(200);
    expect(chat.body.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ body: 'Morning all.' })]),
    );
    await request(app.getHttpServer())
      .post(`/v1/crews/${crewId}/leave`)
      .set(auth(alpha))
      .expect(204);
    const newLeader = await request(app.getHttpServer())
      .get(`/v1/crews/${crewId}`)
      .set(auth(beta))
      .expect(200);
    expect(newLeader.body.viewer_role).toBe('leader');
  });

  it('enforces capacity, prevents duplicate RSVP/waitlist entries and promotes the waitlist', async () => {
    capacityEventId = await makeEvent({
      title: 'Capacity test session',
      club_id: publicClubId,
      capacity: 1,
    });
    const going = await request(app.getHttpServer())
      .post(`/v1/events/${capacityEventId}/rsvp`)
      .set(auth(beta))
      .send({ state: 'going' })
      .expect(201);
    expect(going.body).toMatchObject({ state: 'going', going_count: 1, waitlist_position: null });

    const waitlisted = await request(app.getHttpServer())
      .post(`/v1/events/${capacityEventId}/rsvp`)
      .set(auth(gamma))
      .send({ state: 'going' })
      .expect(201);
    expect(waitlisted.body).toMatchObject({ state: 'waitlisted', waitlist_position: 1 });
    const duplicateWaitlist = await request(app.getHttpServer())
      .post(`/v1/events/${capacityEventId}/rsvp`)
      .set(auth(gamma))
      .send({ state: 'going' })
      .expect(201);
    expect(duplicateWaitlist.body.waitlist_position).toBe(1);
    const counts = await database.query<{ count: string }>(
      `SELECT count(*) FROM event_waitlist_entry WHERE event_id = $1 AND user_id = $2 AND state = 'waiting'`,
      [capacityEventId, gamma.id],
    );
    expect(counts.rows[0]!.count).toBe('1');

    const detail = await request(app.getHttpServer())
      .get(`/v1/events/${capacityEventId}`)
      .set(auth(gamma))
      .expect(200);
    expect(detail.body).toMatchObject({ going_count: 1, waitlist_count: 1, viewer_waitlist_position: 1 });

    await request(app.getHttpServer())
      .delete(`/v1/events/${capacityEventId}/rsvp`)
      .set(auth(beta))
      .expect(204);
    const promoted = await request(app.getHttpServer())
      .get(`/v1/events/${capacityEventId}`)
      .set(auth(gamma))
      .expect(200);
    expect(promoted.body.going_count).toBe(1);
    expect(promoted.body.viewer_rsvp_state).toBe('going');
    expect(promoted.body.waitlist_count).toBe(0);

    const approvalEventId = await makeEvent({
      title: 'Approval capacity session',
      join_policy: 'request',
      capacity: 1,
    });
    await request(app.getHttpServer())
      .post(`/v1/events/${approvalEventId}/rsvp`)
      .set(auth(beta))
      .send({ state: 'going' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/v1/events/${approvalEventId}/rsvp/${beta.id}/accept`)
      .set(auth(alpha))
      .expect(204);
    const pendingJoin = await request(app.getHttpServer())
      .post(`/v1/events/${approvalEventId}/rsvp`)
      .set(auth(gamma))
      .send({ state: 'going' })
      .expect(201);
    expect(pendingJoin.body.state).toBe('requested');
    await request(app.getHttpServer())
      .post(`/v1/events/${approvalEventId}/rsvp/${gamma.id}/accept`)
      .set(auth(alpha))
      .expect(204);
    const approvalWaitlist = await request(app.getHttpServer())
      .get(`/v1/events/${approvalEventId}`)
      .set(auth(gamma))
      .expect(200);
    expect(approvalWaitlist.body).toMatchObject({
      going_count: 1,
      waitlist_count: 1,
      viewer_waitlist_position: 1,
    });
  });

  it('keeps RSVP, confirmation and recorded attendance separate and idempotent', async () => {
    await request(app.getHttpServer())
      .post(`/v1/events/${capacityEventId}/attendance`)
      .set(auth(gamma))
      .send({ state: 'confirmed' })
      .expect(201);
    const detail = await request(app.getHttpServer())
      .get(`/v1/events/${capacityEventId}`)
      .set(auth(gamma))
      .expect(200);
    expect(detail.body.viewer_rsvp_state).toBe('going');
    expect(detail.body.viewer_attendance_state).toBe('confirmed');

    await request(app.getHttpServer())
      .post(`/v1/events/${capacityEventId}/attendance`)
      .set(auth(gamma))
      .send({ state: 'no_show' })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/v1/events/${capacityEventId}/attendance`)
      .set(auth(alpha))
      .send({ state: 'checked_in', user_id: gamma.id })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/v1/events/${capacityEventId}/attendance`)
      .set(auth(alpha))
      .send({ state: 'no_show', user_id: gamma.id })
      .expect(201);
    const rows = await database.query<{ count: string; state: string }>(
      'SELECT count(*)::text AS count, min(state) AS state FROM event_attendance WHERE event_id = $1 AND user_id = $2',
      [capacityEventId, gamma.id],
    );
    expect(rows.rows[0]).toMatchObject({ count: '1', state: 'no_show' });

    const attendance = await request(app.getHttpServer())
      .get(`/v1/events/${capacityEventId}/attendance`)
      .set(auth(alpha))
      .expect(200);
    expect(attendance.body.summary).toMatchObject({ no_show: 1 });
    const observer = await register('phase78-observer');
    const visibleParticipants = await request(app.getHttpServer())
      .get(`/v1/events/${capacityEventId}/participants`)
      .set(auth(observer))
      .expect(200);
    const visibleBody = visibleParticipants.body as { data: { user?: { user_id: string } }[] };
    expect(visibleBody.data.map((participant) => participant.user?.user_id)).not.toContain(gamma.id);
    const organiserParticipants = await request(app.getHttpServer())
      .get(`/v1/events/${capacityEventId}/participants`)
      .set(auth(alpha))
      .expect(200);
    const organiserBody = organiserParticipants.body as {
      data: { user?: { user_id: string }; attendance_state: string | null }[];
    };
    expect(organiserBody.data.find((participant) => participant.user?.user_id === gamma.id)).toMatchObject({
      attendance_state: 'no_show',
    });
    await request(app.getHttpServer())
      .get(`/v1/events/${capacityEventId}/attendance`)
      .set(auth(gamma))
      .expect(403);
  });

  it('handles join requests, private invites, post-event artifacts and discovery', async () => {
    const outsider = await register('phase78-outsider');
    const requestEvent = await makeEvent({
      title: 'Request-only session',
      join_policy: 'request',
      capacity: 5,
    });
    const requested = await request(app.getHttpServer())
      .post(`/v1/events/${requestEvent}/rsvp`)
      .set(auth(beta))
      .send({ state: 'going' })
      .expect(201);
    expect(requested.body.state).toBe('requested');
    await request(app.getHttpServer())
      .post(`/v1/events/${requestEvent}/rsvp/${beta.id}/accept`)
      .set(auth(alpha))
      .expect(204);
    const accepted = await request(app.getHttpServer())
      .get(`/v1/events/${requestEvent}`)
      .set(auth(beta))
      .expect(200);
    expect(accepted.body.viewer_rsvp_state).toBe('going');

    const privateEvent = await makeEvent({
      title: 'Private gathering',
      club_id: publicClubId,
      visibility: 'invite_only',
      join_policy: 'invite_only',
      is_open_invite: false,
    });
    const privateChannel = await database.query<{ id: string }>(
      'SELECT id FROM community_channel WHERE event_id = $1',
      [privateEvent],
    );
    await request(app.getHttpServer())
      .post(`/v1/clubs/${publicClubId}/join`)
      .set(auth(gamma))
      .expect(202);
    const hiddenChannels = await request(app.getHttpServer())
      .get(`/v1/clubs/${publicClubId}/channels`)
      .set(auth(gamma))
      .expect(200);
    expect((hiddenChannels.body as { data: { id: string }[] }).data.map((channel) => channel.id)).not.toContain(
      privateChannel.rows[0]!.id,
    );
    await request(app.getHttpServer())
      .get(`/v1/community-channels/${privateChannel.rows[0]!.id}/messages`)
      .set(auth(gamma))
      .expect(404);
    await request(app.getHttpServer())
      .get(`/v1/events/${privateEvent}`)
      .set(auth(beta))
      .expect(404);
    await request(app.getHttpServer())
      .post(`/v1/events/${privateEvent}/invitations`)
      .set(auth(alpha))
      .send({ invitee_id: beta.id })
      .expect(204);
    await request(app.getHttpServer())
      .get(`/v1/events/${privateEvent}`)
      .set(auth(beta))
      .expect(200);
    await request(app.getHttpServer())
      .post(`/v1/events/${privateEvent}/invitations/accept`)
      .set(auth(beta))
      .expect(204);
    const invitedRsvp = await request(app.getHttpServer())
      .get(`/v1/events/${privateEvent}`)
      .set(auth(beta))
      .expect(200);
    expect(invitedRsvp.body.viewer_rsvp_state).toBe('going');
    const joinedChannels = await request(app.getHttpServer())
      .get(`/v1/clubs/${publicClubId}/channels`)
      .set(auth(beta))
      .expect(200);
    expect((joinedChannels.body as { data: { id: string }[] }).data.map((channel) => channel.id)).toContain(
      privateChannel.rows[0]!.id,
    );
    const congested = await makeEvent({
      title: 'Full private session',
      club_id: publicClubId,
      visibility: 'invite_only',
      join_policy: 'invite_only',
      capacity: 1,
      waitlist_enabled: false,
      is_open_invite: false,
    });
    await request(app.getHttpServer())
      .post(`/v1/events/${congested}/invitations`)
      .set(auth(alpha))
      .send({ invitee_id: gamma.id })
      .expect(204);
    await request(app.getHttpServer())
      .post(`/v1/events/${congested}/invitations/accept`)
      .set(auth(gamma))
      .expect(204);
    await request(app.getHttpServer())
      .post(`/v1/events/${congested}/invitations`)
      .set(auth(alpha))
      .send({ invitee_id: beta.id })
      .expect(204);
    await request(app.getHttpServer())
      .post(`/v1/events/${congested}/invitations/accept`)
      .set(auth(beta))
      .expect(409);
    const pendingInvitation = await database.query<{ status: string }>(
      `SELECT status FROM event_invitation WHERE event_id = $1 AND invitee_id = $2`,
      [congested, beta.id],
    );
    expect(pendingInvitation.rows[0]!.status).toBe('pending');
    await request(app.getHttpServer())
      .delete(`/v1/events/${congested}/rsvp`)
      .set(auth(gamma))
      .expect(204);
    await request(app.getHttpServer())
      .post(`/v1/events/${congested}/invitations/accept`)
      .set(auth(beta))
      .expect(204);
    const congestedChannel = await database.query<{ id: string }>(
      'SELECT id FROM community_channel WHERE event_id = $1',
      [congested],
    );
    await request(app.getHttpServer())
      .delete(`/v1/clubs/${publicClubId}/members/${gamma.id}`)
      .set(auth(alpha))
      .expect(204);
    await request(app.getHttpServer())
      .get(`/v1/community-channels/${congestedChannel.rows[0]!.id}/messages`)
      .set(auth(gamma))
      .expect(403);

    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    const uploadTicket = await request(app.getHttpServer())
      .post('/v1/media/uploads')
      .set(auth(gamma))
      .set('Idempotency-Key', randomUUID())
      .send({
        purpose: 'event',
        content_type: 'image/png',
        byte_size: png.length,
        checksum_sha256: createHash('sha256').update(png).digest('hex'),
      })
      .expect(201);
    const uploadBody = uploadTicket.body as { media_id: string; upload_url: string };
    await request(app.getHttpServer())
      .put(new URL(uploadBody.upload_url).pathname)
      .set('content-type', 'image/png')
      .send(png)
      .expect(204);
    await request(app.getHttpServer())
      .post(`/v1/media/${uploadBody.media_id}/complete`)
      .set(auth(gamma))
      .expect(202);
    const mediaId = uploadBody.media_id;
    const album = await request(app.getHttpServer())
      .post(`/v1/events/${capacityEventId}/albums`)
      .set(auth(gamma))
      .send({ title: 'Wednesday session photos' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/v1/events/${capacityEventId}/albums/${album.body.id}/items`)
      .set(auth(gamma))
      .send({ media_id: mediaId, position: 0 })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/v1/events/${capacityEventId}/albums/${album.body.id}/items`)
      .set(auth(gamma))
      .send({ media_id: mediaId, position: 0 })
      .expect(201);
    const albums = await request(app.getHttpServer())
      .get(`/v1/events/${capacityEventId}/albums`)
      .set(auth(gamma))
      .expect(200);
    expect(albums.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: album.body.id,
          title: 'Wednesday session photos',
          items: [expect.objectContaining({ media_id: mediaId })],
        }),
      ]),
    );
    await request(app.getHttpServer())
      .post(`/v1/events/${capacityEventId}/albums`)
      .set(auth(outsider))
      .send({ title: 'Should not be allowed' })
      .expect(403);

    await database.query(
      `UPDATE event SET starts_at = now() - interval '2 hours',
                        ends_at = now() - interval '1 hour', updated_at = now()
        WHERE id = $1`,
      [capacityEventId],
    );
    await request(app.getHttpServer())
      .post(`/v1/events/${capacityEventId}/feedback`)
      .set(auth(gamma))
      .send({ rating: 5, body: 'Great session.' })
      .expect(201);
    const feedback = await request(app.getHttpServer())
      .get(`/v1/events/${capacityEventId}/feedback`)
      .set(auth(alpha))
      .expect(200);
    expect(feedback.body).toMatchObject({ average: 5, count: 1 });
    expect(feedback.body.data).toHaveLength(1);
    const participantFeedback = await request(app.getHttpServer())
      .get(`/v1/events/${capacityEventId}/feedback`)
      .set(auth(gamma))
      .expect(200);
    expect(participantFeedback.body).toMatchObject({ average: 5, count: 1, data: [] });

    const recap = await request(app.getHttpServer())
      .post(`/v1/events/${capacityEventId}/recap`)
      .set(auth(alpha))
      .send({ recap: 'Thanks to everyone who came. Same time next week.' })
      .expect(201);
    expect(recap.body.recap).toContain('Same time next week');
    await request(app.getHttpServer())
      .post(`/v1/events/${capacityEventId}/recap`)
      .set(auth(alpha))
      .send({ recap: 'Thanks again; photos are in the album.' })
      .expect(201);
    const recapPosts = await database.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM post
        WHERE event_id = $1 AND author_id = $2 AND visibility = 'event'`,
      [capacityEventId, alpha.id],
    );
    expect(recapPosts.rows[0]!.count).toBe('1');
    await database.query(
      `UPDATE event SET starts_at = now() + interval '3 days',
                        ends_at = now() + interval '3 days 1 hour', updated_at = now()
        WHERE id = $1`,
      [capacityEventId],
    );
    const changes = await request(app.getHttpServer())
      .get(`/v1/events/${capacityEventId}/changes`)
      .set(auth(alpha))
      .expect(200);
    expect(changes.body.data.length).toBeGreaterThan(0);

    const search = await request(app.getHttpServer())
      .get(`/v1/events?club_id=${publicClubId}&limit=50`)
      .set(auth(beta))
      .expect(200);
    expect((search.body as { data: { id: string }[] }).data.map((event) => event.id)).toContain(
      capacityEventId,
    );

    const nearby = await request(app.getHttpServer())
      .get(`/v1/events?activity_node_id=${activityId}&limit=50`)
      .set(auth(beta))
      .expect(200);
    expect((nearby.body as { data: { id: string }[] }).data.map((event) => event.id)).toContain(
      capacityEventId,
    );
  });

  it('materialises recurring instances and applies series edits and cancellation', async () => {
    const wednesday = nextWednesday();
    const series = await request(app.getHttpServer())
      .post('/v1/events/series')
      .set(auth(alpha))
      .set('Idempotency-Key', randomUUID())
      .send({
        event: {
          title: 'Every Wednesday run',
          description: 'Weekly social run.',
          activity_node_id: activityId,
          starts_at: wednesday.startsAt,
          timezone: 'UTC',
          duration_minutes: 60,
          visibility: 'public',
          join_policy: 'open',
          capacity: 12,
          waitlist_enabled: true,
        },
        rrule: 'FREQ=WEEKLY;BYDAY=WE;COUNT=3',
        starts_on: wednesday.date,
        timezone: 'UTC',
      })
      .expect(201);
    expect(series.body.instances_created).toBe(3);

    const detail = await request(app.getHttpServer())
      .get(`/v1/events/series/${series.body.id}`)
      .set(auth(alpha))
      .expect(200);
    expect(detail.body.instances).toHaveLength(3);
    const firstInstanceId = detail.body.instances[0].id as string;
    const cancelledId = detail.body.instances[1].id as string;

    await request(app.getHttpServer())
      .patch(`/v1/events/series/${series.body.id}`)
      .set(auth(alpha))
      .send({ title: 'Wednesday social run (updated)', capacity: 20 })
      .expect(200);
    const updated = await request(app.getHttpServer())
      .get(`/v1/events/${firstInstanceId}`)
      .set(auth(alpha))
      .expect(200);
    expect(updated.body).toMatchObject({ title: 'Wednesday social run (updated)', capacity: 20 });
    const seriesDates = await database.query<{ instance_local_date: string }>(
      'SELECT instance_local_date FROM event WHERE series_id = $1 ORDER BY starts_at',
      [series.body.id],
    );
    const shortened = await request(app.getHttpServer())
      .patch(`/v1/events/series/${series.body.id}`)
      .set(auth(alpha))
      .send({ ends_on: new Date(seriesDates.rows[0]!.instance_local_date).toISOString().slice(0, 10) });
    expect(shortened.status).toBe(200);
    expect(shortened.body.instances_cancelled).toBe(2);
    const fourthDate = new Date(
      new Date(seriesDates.rows[0]!.instance_local_date).getTime() + 21 * 86_400_000,
    )
      .toISOString()
      .slice(0, 10);
    const extended = await request(app.getHttpServer())
      .patch(`/v1/events/series/${series.body.id}`)
      .set(auth(alpha))
      .send({ rrule: 'FREQ=WEEKLY;BYDAY=WE;COUNT=4', ends_on: fourthDate })
      .expect(200);
    expect(extended.body.instances_created).toBe(1);
    const extendedDetail = await request(app.getHttpServer())
      .get(`/v1/events/series/${series.body.id}`)
      .set(auth(alpha))
      .expect(200);
    expect(extendedDetail.body.instances).toHaveLength(4);

    await request(app.getHttpServer())
      .post(`/v1/events/${cancelledId}/cancel`)
      .set(auth(alpha))
      .send({ scope: 'instance', reason: 'Venue unavailable' })
      .expect(204);
    const cancelled = await request(app.getHttpServer())
      .get(`/v1/events/${cancelledId}`)
      .set(auth(alpha))
      .expect(200);
    expect(cancelled.body).toMatchObject({ status: 'cancelled', cancelled_reason: 'Venue unavailable' });

    await request(app.getHttpServer())
      .post(`/v1/events/series/${series.body.id}/cancel`)
      .set(auth(alpha))
      .send({ scope: 'series', reason: 'Series finished for the season' })
      .expect(204);
  });

  it('shares and revokes a static event safety summary only for confirmed participants', async () => {
    const eventId = await makeEvent({ title: 'Safety-shared evening run', visibility: 'public' });
    const contact = await request(app.getHttpServer())
      .post('/v1/safety/trusted-contacts')
      .set(auth(alpha))
      .send({ name: 'Trusted Friend', relationship: 'friend', phone: '+44 7700 900123' })
      .expect(201);
    const share = await request(app.getHttpServer())
      .post(`/v1/events/${eventId}/safety-share`)
      .set(auth(alpha))
      .send({ trusted_contact_id: contact.body.id })
      .expect(201);
    expect(share.body.share_text).toContain('Safety-shared evening run');
    expect(share.body.share_text).toContain('static event safety share');
    expect(share.body.share_text).not.toContain('latitude');

    const current = await request(app.getHttpServer())
      .get(`/v1/events/${eventId}/safety-share`)
      .set(auth(alpha))
      .expect(200);
    expect(current.body).toMatchObject({ shared: true, trusted_contact_name: 'Trusted Friend' });

    await request(app.getHttpServer())
      .post(`/v1/events/${eventId}/safety-share`)
      .set(auth(beta))
      .send({ trusted_contact_id: contact.body.id })
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/v1/events/${eventId}/safety-share`)
      .set(auth(alpha))
      .expect(204);
    const revoked = await request(app.getHttpServer())
      .get(`/v1/events/${eventId}/safety-share`)
      .set(auth(alpha))
      .expect(200);
    expect(revoked.body).toEqual({ shared: false });
  });
});
