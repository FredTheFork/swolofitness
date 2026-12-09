import { Inject, Injectable } from '@nestjs/common';
import { Database, uuidv7 } from '@swolo/platform';
import { AuditService } from '../common/audit/audit.service.js';
import { Errors } from '../common/app-error.js';
import { NotificationsService } from '../common/notifications/notifications.service.js';
import {
  clampLimit,
  decodeCursor,
  encodeCursor,
  page,
} from '../common/http/pagination.js';
import { candidateEligibilitySql } from '../profiles/candidate-eligibility.js';
import { ProfileSummaryService, type ProfileSummary } from '../profiles/profile-summary.service.js';
import type {
  ConnectionRequestDto,
  ConnectionRequestListQueryDto,
  PageQueryDto,
  PeopleSearchQueryDto,
} from './dto.js';

interface TargetRow {
  user_id: string;
  username: string;
  display_name: string;
  status: string;
  discoverable: boolean;
  profile_visibility: string;
  follower_approval_required: boolean;
  messaging_policy: string;
  city: string | null;
}

interface PersonRow {
  user_id: string;
  username: string;
  display_name: string;
  avatar_media_id: string | null;
  professional_status: string | null;
  city: string | null;
  completeness: number;
  distance_km: number | null;
  relevance: number;
  sort_key: string | number | null;
}

function bandFor(km: number | null): 'under_1km' | 'under_5km' | 'under_25km' | null {
  if (km === null) return null;
  if (km <= 1) return 'under_1km';
  if (km <= 5) return 'under_5km';
  if (km <= 25) return 'under_25km';
  return null;
}

@Injectable()
export class SocialService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(ProfileSummaryService) private readonly summaries: ProfileSummaryService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
  ) {}

  // ------------------------------------------------------------- primitives

  private async target(userId: string): Promise<TargetRow> {
    const result = await this.database.query<TargetRow>(
      `SELECT u.id AS user_id, p.username, p.display_name, u.status, pr.discoverable,
              pr.profile_visibility, pr.follower_approval_required, pr.messaging_policy,
              p.city
         FROM app_user u
         JOIN profile p ON p.user_id = u.id
         JOIN profile_privacy pr ON pr.user_id = u.id
        WHERE u.id = $1`,
      [userId],
    );
    const row = result.rows[0];
    if (!row || row.status !== 'active' || !row.discoverable) {
      throw Errors.notFound('Member not found');
    }
    return row;
  }

  async isBlocked(viewerId: string, targetId: string): Promise<boolean> {
    if (viewerId === targetId) return false;
    const result = await this.database.query(
      `SELECT 1 FROM block
        WHERE (blocker_id = $1 AND blocked_id = $2)
           OR (blocker_id = $2 AND blocked_id = $1)
        LIMIT 1`,
      [viewerId, targetId],
    );
    return result.rows.length > 0;
  }

  private async requireNotBlocked(viewerId: string, targetId: string): Promise<void> {
    if (await this.isBlocked(viewerId, targetId)) {
      throw Errors.forbidden('This member is not available');
    }
  }

  private async isConnected(a: string, b: string): Promise<boolean> {
    const result = await this.database.query(
      `SELECT 1 FROM connection
        WHERE user_a_id = least($1::uuid, $2::uuid)
          AND user_b_id = greatest($1::uuid, $2::uuid)`,
      [a, b],
    );
    return result.rows.length > 0;
  }

  private async notify(
    recipientId: string,
    type: string,
    subjectType: string,
    subjectId: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    await this.notifications.notify({
      recipientIds: [recipientId],
      type,
      subjectType,
      subjectId,
      payload,
      category: 'social',
    });
  }

  // ------------------------------------------------------------- follow graph

  async follow(viewerId: string, targetId: string) {
    if (viewerId === targetId) {
      throw Errors.validation([
        { field: 'userId', code: 'invalid_value', message: 'you cannot follow yourself' },
      ]);
    }
    const target = await this.target(targetId);
    await this.requireNotBlocked(viewerId, targetId);

    const existing = await this.database.query(
      'SELECT 1 FROM follow WHERE follower_id = $1 AND followee_id = $2',
      [viewerId, targetId],
    );
    if (existing.rows.length > 0) return { status: 'following' as const };

    if (target.follower_approval_required) {
      const pending = await this.database.query(
        `SELECT 1 FROM follow_request
          WHERE requester_id = $1 AND target_id = $2 AND status = 'pending'`,
        [viewerId, targetId],
      );
      if (pending.rows.length === 0) {
        const requestId = uuidv7();
        await this.database.transaction(async (client) => {
          await client.query(
            `INSERT INTO follow_request (id, requester_id, target_id)
             VALUES ($1, $2, $3)`,
            [requestId, viewerId, targetId],
          );
          await this.audit.record(
            {
              actorType: 'member',
              actorId: viewerId,
              action: 'follow.request',
              targetType: 'app_user',
              targetId,
              after: { request_id: requestId },
            },
            client,
          );
        });
        await this.notify(targetId, 'social.follow_request', 'follow_request', requestId, {
          requester_id: viewerId,
        });
      }
      return { status: 'requested' as const };
    }

    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO follow (follower_id, followee_id) VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [viewerId, targetId],
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId: viewerId,
          action: 'follow.create',
          targetType: 'app_user',
          targetId,
        },
        client,
      );
    });
    await this.notify(targetId, 'social.follow', 'app_user', viewerId, {
      follower_id: viewerId,
    });
    return { status: 'following' as const };
  }

  async unfollow(viewerId: string, targetId: string): Promise<void> {
    await this.database.query(
      'DELETE FROM follow WHERE follower_id = $1 AND followee_id = $2',
      [viewerId, targetId],
    );
    await this.database.query(
      `UPDATE follow_request SET status = 'withdrawn'
        WHERE requester_id = $1 AND target_id = $2 AND status = 'pending'`,
      [viewerId, targetId],
    );
  }

  async incomingFollowRequests(userId: string, query: PageQueryDto, requestOrigin: string) {
    const limit = clampLimit(query.limit, 50);
    const values: unknown[] = [userId];
    let cursorCondition = '';
    const cursor = decodeCursor(query.cursor, 2);
    if (cursor) {
      values.push(cursor[0], cursor[1]);
      cursorCondition = `AND (r.created_at, r.id) > ($${String(values.length - 1)}::timestamptz, $${String(values.length)}::uuid)`;
    }
    values.push(limit + 1);
    const result = await this.database.query<{
      id: string;
      requester_id: string;
      created_at: Date;
    }>(
      `SELECT r.id, r.requester_id, r.created_at
         FROM follow_request r
         JOIN app_user u ON u.id = r.requester_id
        WHERE r.target_id = $1 AND r.status = 'pending' AND u.status = 'active'
        ${cursorCondition}
        ORDER BY r.created_at ASC, r.id ASC
        LIMIT $${String(values.length)}`,
      values,
    );
    const summaries = await this.summaries.summaries(
      result.rows.map((row) => row.requester_id),
      requestOrigin,
    );
    const mapped = result.rows.flatMap((row) => {
      const requester = summaries.get(row.requester_id);
      if (!requester) return [];
      return [{ id: row.id, requester, created_at: row.created_at }];
    });
    return page(mapped, limit, (item) =>
      encodeCursor([
        item.created_at instanceof Date ? item.created_at.toISOString() : item.created_at,
        item.id,
      ]),
    );
  }

  async respondToFollowRequest(
    userId: string,
    requestId: string,
    accept: boolean,
  ): Promise<void> {
    const request = await this.database.query<{
      id: string;
      requester_id: string;
      status: string;
    }>(
      `SELECT id, requester_id, status FROM follow_request
        WHERE id = $1 AND target_id = $2 FOR UPDATE`,
      [requestId, userId],
    );
    const row = request.rows[0];
    if (!row) throw Errors.notFound('Follow request not found');
    if (row.status !== 'pending') {
      throw Errors.conflict('follow_request_resolved', 'This request has already been handled');
    }
    await this.database.transaction(async (client) => {
      await client.query(
        `UPDATE follow_request SET status = $2, responded_at = now() WHERE id = $1`,
        [requestId, accept ? 'accepted' : 'declined'],
      );
      if (accept) {
        await client.query(
          `INSERT INTO follow (follower_id, followee_id) VALUES ($1, $2)
           ON CONFLICT DO NOTHING`,
          [row.requester_id, userId],
        );
      }
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: accept ? 'follow_request.accept' : 'follow_request.decline',
          targetType: 'follow_request',
          targetId: requestId,
          after: { requester_id: row.requester_id },
        },
        client,
      );
    });
    if (accept) {
      await this.notify(row.requester_id, 'social.follow_accepted', 'app_user', userId, {
        user_id: userId,
      });
    }
  }

  // -------------------------------------------------------------- connections

  async relationship(viewerId: string, targetId: string) {
    const result = await this.database.query<{
      following: boolean;
      follow_requested: boolean;
      connected: boolean;
      incoming_request: boolean;
      outgoing_request: boolean;
      blocked_by_viewer: boolean;
      blocked_viewer: boolean;
      muted: boolean;
    }>(
      `SELECT
        EXISTS (SELECT 1 FROM follow WHERE follower_id = $1 AND followee_id = $2) AS following,
        EXISTS (SELECT 1 FROM follow_request
                 WHERE requester_id = $1 AND target_id = $2 AND status = 'pending') AS follow_requested,
        EXISTS (SELECT 1 FROM connection
                 WHERE user_a_id = least($1::uuid, $2::uuid)
                   AND user_b_id = greatest($1::uuid, $2::uuid)) AS connected,
        EXISTS (SELECT 1 FROM connection_request
                 WHERE requester_id = $2 AND recipient_id = $1 AND status = 'pending') AS incoming_request,
        EXISTS (SELECT 1 FROM connection_request
                 WHERE requester_id = $1 AND recipient_id = $2 AND status = 'pending') AS outgoing_request,
        EXISTS (SELECT 1 FROM block WHERE blocker_id = $1 AND blocked_id = $2) AS blocked_by_viewer,
        EXISTS (SELECT 1 FROM block WHERE blocker_id = $2 AND blocked_id = $1) AS blocked_viewer,
        EXISTS (SELECT 1 FROM mute WHERE user_id = $1 AND muted_user_id = $2) AS muted`,
      [viewerId, targetId],
    );
    const mutual = await this.mutualConnectionIds(viewerId, targetId);
    return {
      ...result.rows[0],
      mutual_connection_count: mutual.length,
    };
  }

  private async mutualConnectionIds(a: string, b: string): Promise<string[]> {
    const result = await this.database.query<{ user_id: string }>(
      `WITH mine AS (
         SELECT CASE WHEN user_a_id = $1 THEN user_b_id ELSE user_a_id END AS user_id
           FROM connection WHERE user_a_id = $1 OR user_b_id = $1
       ), theirs AS (
         SELECT CASE WHEN user_a_id = $2 THEN user_b_id ELSE user_a_id END AS user_id
           FROM connection WHERE user_a_id = $2 OR user_b_id = $2
       )
       SELECT mine.user_id FROM mine JOIN theirs USING (user_id)
        WHERE NOT EXISTS (
          SELECT 1 FROM block bl
           WHERE (bl.blocker_id = $1 AND bl.blocked_id = mine.user_id)
              OR (bl.blocker_id = mine.user_id AND bl.blocked_id = $1)
        )
        LIMIT 50`,
      [a, b],
    );
    return result.rows.map((row) => row.user_id);
  }

  async sendConnectionRequest(
    viewerId: string,
    dto: ConnectionRequestDto,
    requestOrigin: string,
  ) {
    if (viewerId === dto.user_id) {
      throw Errors.validation([
        { field: 'user_id', code: 'invalid_value', message: 'you cannot connect to yourself' },
      ]);
    }
    await this.target(dto.user_id);
    await this.requireNotBlocked(viewerId, dto.user_id);
    if (await this.isConnected(viewerId, dto.user_id)) {
      throw Errors.conflict('already_connected', 'You are already connected');
    }

    const reverse = await this.database.query<{ id: string }>(
      `SELECT id FROM connection_request
        WHERE requester_id = $1 AND recipient_id = $2 AND status = 'pending'`,
      [dto.user_id, viewerId],
    );
    if (reverse.rows[0]) {
      await this.acceptConnectionRequest(viewerId, reverse.rows[0].id);
      const summaries = await this.summaries.summaries([viewerId, dto.user_id], requestOrigin);
      return {
        id: reverse.rows[0].id,
        requester: summaries.get(dto.user_id) ?? null,
        recipient: summaries.get(viewerId) ?? null,
        status: 'accepted',
        message: null,
        created_at: new Date().toISOString(),
      };
    }

    const existing = await this.database.query<{ id: string }>(
      `SELECT id FROM connection_request
        WHERE requester_id = $1 AND recipient_id = $2 AND status = 'pending'`,
      [viewerId, dto.user_id],
    );
    if (existing.rows[0]) {
      throw Errors.conflict('request_exists', 'A connection request is already pending');
    }

    const requestId = uuidv7();
    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO connection_request (id, requester_id, recipient_id, message)
         VALUES ($1, $2, $3, $4)`,
        [requestId, viewerId, dto.user_id, dto.message ?? null],
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId: viewerId,
          action: 'connection.request',
          targetType: 'connection_request',
          targetId: requestId,
          after: { recipient_id: dto.user_id },
        },
        client,
      );
    });
    await this.notify(dto.user_id, 'social.connection_request', 'connection_request', requestId, {
      requester_id: viewerId,
      message: dto.message ?? null,
    });
    const summaries = await this.summaries.summaries(
      [viewerId, dto.user_id],
      requestOrigin,
    );
    return {
      id: requestId,
      requester: summaries.get(viewerId) ?? null,
      recipient: summaries.get(dto.user_id) ?? null,
      status: 'pending',
      message: dto.message ?? null,
      created_at: new Date().toISOString(),
    };
  }

  async acceptConnectionRequest(userId: string, requestId: string): Promise<void> {
    await this.resolveConnectionRequest(userId, requestId, true);
  }

  async declineConnectionRequest(userId: string, requestId: string): Promise<void> {
    await this.resolveConnectionRequest(userId, requestId, false);
  }

  private async resolveConnectionRequest(
    userId: string,
    requestId: string,
    accept: boolean,
  ): Promise<void> {
    await this.database.transaction(async (client) => {
      const result = await client.query<{
        id: string;
        requester_id: string;
        recipient_id: string;
        status: string;
      }>(
        `SELECT id, requester_id, recipient_id, status FROM connection_request
          WHERE id = $1 FOR UPDATE`,
        [requestId],
      );
      const request = result.rows[0];
      if (!request || request.recipient_id !== userId) {
        throw Errors.notFound('Connection request not found');
      }
      if (request.status !== 'pending') {
        throw Errors.conflict('request_resolved', 'This request has already been handled');
      }
      if (accept && (await this.isBlocked(request.requester_id, request.recipient_id))) {
        throw Errors.forbidden('This member is not available');
      }
      await client.query(
        `UPDATE connection_request SET status = $2, responded_at = now() WHERE id = $1`,
        [requestId, accept ? 'accepted' : 'declined'],
      );
      if (accept) {
        await client.query(
          `INSERT INTO connection (user_a_id, user_b_id)
           VALUES (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid))
           ON CONFLICT DO NOTHING`,
          [request.requester_id, request.recipient_id],
        );
      }
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: accept ? 'connection.accept' : 'connection.decline',
          targetType: 'connection_request',
          targetId: requestId,
          after: { requester_id: request.requester_id },
        },
        client,
      );
      if (accept) {
        await this.notify(
          request.requester_id,
          'social.connection_accepted',
          'app_user',
          userId,
          { user_id: userId },
        );
      }
    });
  }

  async listConnectionRequests(
    userId: string,
    query: ConnectionRequestListQueryDto,
    requestOrigin: string,
  ) {
    const limit = clampLimit(query.limit, 50);
    const incoming = (query.direction ?? 'incoming') === 'incoming';
    const values: unknown[] = [userId];
    let cursorCondition = '';
    const cursor = decodeCursor(query.cursor, 2);
    if (cursor) {
      values.push(cursor[0], cursor[1]);
      cursorCondition = `AND (r.created_at, r.id) > ($${String(values.length - 1)}::timestamptz, $${String(values.length)}::uuid)`;
    }
    values.push(limit + 1);
    const result = await this.database.query<{
      id: string;
      requester_id: string;
      recipient_id: string;
      status: string;
      message: string | null;
      created_at: Date;
    }>(
      `SELECT r.id, r.requester_id, r.recipient_id, r.status, r.message, r.created_at
         FROM connection_request r
        WHERE r.${incoming ? 'recipient_id' : 'requester_id'} = $1
          AND r.status IN ('pending', 'accepted', 'declined')
        ${cursorCondition}
        ORDER BY r.created_at ASC, r.id ASC
        LIMIT $${String(values.length)}`,
      values,
    );
    const counterpartIds = result.rows.map((row) =>
      incoming ? row.requester_id : row.recipient_id,
    );
    const summaries = await this.summaries.summaries(counterpartIds, requestOrigin);
    const mapped = result.rows.map((row) => {
      const counterpart = incoming ? row.requester_id : row.recipient_id;
      return {
        id: row.id,
        direction: incoming ? 'incoming' : 'outgoing',
        profile: summaries.get(counterpart) ?? null,
        status: row.status,
        message: row.message,
        created_at: row.created_at,
      };
    });
    return page(mapped, limit, (item) =>
      encodeCursor([
        item.created_at instanceof Date ? item.created_at.toISOString() : item.created_at,
        item.id,
      ]),
    );
  }

  async connections(userId: string, query: PageQueryDto, requestOrigin: string) {
    const limit = clampLimit(query.limit, 50);
    const values: unknown[] = [userId];
    let cursorCondition = '';
    const cursor = decodeCursor(query.cursor, 2);
    if (cursor) {
      values.push(cursor[0], cursor[1]);
      cursorCondition = `AND (c.created_at,
        CASE WHEN c.user_a_id = $1 THEN c.user_b_id ELSE c.user_a_id END)
        > ($${String(values.length - 1)}::timestamptz, $${String(values.length)}::uuid)`;
    }
    values.push(limit + 1);
    const result = await this.database.query<{
      user_id: string;
      created_at: Date;
    }>(
      `SELECT CASE WHEN c.user_a_id = $1 THEN c.user_b_id ELSE c.user_a_id END AS user_id,
              c.created_at
         FROM connection c
        WHERE (c.user_a_id = $1 OR c.user_b_id = $1)
        ${cursorCondition}
        ORDER BY c.created_at ASC,
                 CASE WHEN c.user_a_id = $1 THEN c.user_b_id ELSE c.user_a_id END ASC
        LIMIT $${String(values.length)}`,
      values,
    );
    const summaries = await this.summaries.summaries(
      result.rows.map((row) => row.user_id),
      requestOrigin,
    );
    const mapped = result.rows.flatMap((row) => {
      const profile = summaries.get(row.user_id);
      if (!profile) return [];
      return [{ profile, connected_at: row.created_at }];
    });
    return page(mapped, limit, (item) =>
      encodeCursor([
        item.connected_at instanceof Date ? item.connected_at.toISOString() : item.connected_at,
        item.profile?.user_id ?? '',
      ]),
    );
  }

  async removeConnection(userId: string, targetId: string): Promise<void> {
    await this.database.query(
      `DELETE FROM connection
        WHERE user_a_id = least($1::uuid, $2::uuid)
          AND user_b_id = greatest($1::uuid, $2::uuid)`,
      [userId, targetId],
    );
  }

  async mutualConnections(userId: string, targetId: string, requestOrigin: string) {
    await this.target(targetId);
    if (await this.isBlocked(userId, targetId)) throw Errors.notFound('Member not found');
    const ids = await this.mutualConnectionIds(userId, targetId);
    const summaries = await this.summaries.summaries(ids, requestOrigin);
    return {
      data: ids
        .map((id) => summaries.get(id))
        .filter((summary): summary is ProfileSummary => Boolean(summary)),
    };
  }

  async sharedContext(viewerId: string, targetId: string, requestOrigin: string) {
    if (!(await this.isConnected(viewerId, targetId))) {
      throw Errors.forbidden('Shared context is available to connections');
    }
    await this.requireNotBlocked(viewerId, targetId);
    const [clubs, venues, mutualIds] = await Promise.all([
      this.database.query<{ id: string; name: string; slug: string }>(
        `SELECT c.id, c.name, c.slug::text AS slug
           FROM club_member a
           JOIN club_member b ON b.club_id = a.club_id
           JOIN club c ON c.id = a.club_id
          WHERE a.user_id = $1 AND b.user_id = $2
            AND a.status = 'active' AND b.status = 'active'
            AND c.privacy_mode = 'public' AND c.is_active
          ORDER BY c.name
          LIMIT 20`,
        [viewerId, targetId],
      ),
      this.database.query<{
        id: string;
        name: string;
        slug: string;
        venue_type: string;
        city: string | null;
      }>(
        `SELECT v.id, v.name, v.slug::text AS slug, v.venue_type, v.city
           FROM user_favourite_venue a
           JOIN user_favourite_venue b ON b.venue_id = a.venue_id
           JOIN venue v ON v.id = a.venue_id
          WHERE a.user_id = $1 AND b.user_id = $2
            AND a.visibility IN ('connections', 'public')
            AND b.visibility IN ('connections', 'public')
            AND v.is_active AND v.deleted_at IS NULL
          ORDER BY v.name
          LIMIT 20`,
        [viewerId, targetId],
      ),
      this.mutualConnectionIds(viewerId, targetId),
    ]);
    const summaries = await this.summaries.summaries(mutualIds.slice(0, 5), requestOrigin);
    return {
      mutual_connection_count: mutualIds.length,
      mutual_connections: mutualIds
        .slice(0, 5)
        .map((id) => summaries.get(id))
        .filter((summary): summary is ProfileSummary => Boolean(summary)),
      shared_clubs: clubs.rows,
      shared_venues: venues.rows,
    };
  }

  // ------------------------------------------------------------ blocks/mutes

  async blockedMembers(userId: string, requestOrigin: string) {
    const result = await this.database.query<{
      user_id: string;
      blocked_at: Date;
      reason: string | null;
    }>(
      `SELECT blocked_id AS user_id, created_at AS blocked_at, reason
         FROM block
        WHERE blocker_id = $1
        ORDER BY created_at DESC, blocked_id`,
      [userId],
    );
    const summaries = await this.summaries.summaries(
      result.rows.map((row) => row.user_id),
      requestOrigin,
    );
    return {
      data: result.rows
        .map((row) => {
          const profile = summaries.get(row.user_id);
          return profile
            ? {
                profile,
                blocked_at: row.blocked_at.toISOString(),
                reason: row.reason,
              }
            : null;
        })
        .filter((row): row is NonNullable<typeof row> => row !== null),
    };
  }

  async block(userId: string, targetId: string, reason?: string): Promise<void> {
    if (userId === targetId) {
      throw Errors.validation([
        { field: 'userId', code: 'invalid_value', message: 'you cannot block yourself' },
      ]);
    }
    const target = await this.database.query('SELECT 1 FROM app_user WHERE id = $1', [targetId]);
    if (target.rows.length === 0) throw Errors.notFound('Member not found');
    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO block (blocker_id, blocked_id, reason) VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING`,
        [userId, targetId, reason ?? null],
      );
      await client.query(
        `DELETE FROM follow
          WHERE (follower_id = $1 AND followee_id = $2)
             OR (follower_id = $2 AND followee_id = $1)`,
        [userId, targetId],
      );
      await client.query(
        `DELETE FROM connection
          WHERE user_a_id = least($1::uuid, $2::uuid)
            AND user_b_id = greatest($1::uuid, $2::uuid)`,
        [userId, targetId],
      );
      await client.query(
        `UPDATE connection_request SET status = 'withdrawn', responded_at = now()
          WHERE status = 'pending'
            AND ((requester_id = $1 AND recipient_id = $2)
              OR (requester_id = $2 AND recipient_id = $1))`,
        [userId, targetId],
      );
      await client.query(
        `UPDATE follow_request SET status = 'withdrawn', responded_at = now()
          WHERE status = 'pending'
            AND ((requester_id = $1 AND target_id = $2)
              OR (requester_id = $2 AND target_id = $1))`,
        [userId, targetId],
      );
      await client.query(
        `UPDATE partner_invitation SET status = 'withdrawn', responded_at = now()
          WHERE status = 'pending'
            AND ((sender_id = $1 AND recipient_id = $2)
              OR (sender_id = $2 AND recipient_id = $1))`,
        [userId, targetId],
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'block.create',
          targetType: 'app_user',
          targetId,
        },
        client,
      );
    });
  }

  async unblock(userId: string, targetId: string): Promise<void> {
    await this.database.query(
      'DELETE FROM block WHERE blocker_id = $1 AND blocked_id = $2',
      [userId, targetId],
    );
  }

  async mute(userId: string, targetId: string): Promise<void> {
    if (userId === targetId) {
      throw Errors.validation([
        { field: 'userId', code: 'invalid_value', message: 'you cannot mute yourself' },
      ]);
    }
    const target = await this.database.query('SELECT 1 FROM app_user WHERE id = $1', [targetId]);
    if (target.rows.length === 0) throw Errors.notFound('Member not found');
    await this.database.query(
      `INSERT INTO mute (user_id, muted_user_id) VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [userId, targetId],
    );
  }

  async unmute(userId: string, targetId: string): Promise<void> {
    await this.database.query(
      'DELETE FROM mute WHERE user_id = $1 AND muted_user_id = $2',
      [userId, targetId],
    );
  }

  // ---------------------------------------------------------- people search

  async people(
    viewerId: string,
    query: PeopleSearchQueryDto,
    requestOrigin: string,
  ): Promise<{ data: unknown[]; page: { next_cursor: string | null; has_more: boolean; limit: number } }> {
    const limit = clampLimit(query.limit, 50);
    const viewerLocation = await this.database.query<{
      latitude: number;
      longitude: number;
      city: string | null;
    }>(
      `SELECT ST_Y(location::geometry)::float8 AS latitude,
              ST_X(location::geometry)::float8 AS longitude, city
         FROM profile_location WHERE user_id = $1 AND location IS NOT NULL`,
      [viewerId],
    );
    const location = viewerLocation.rows[0] ?? null;
    if (
      query.distance_band &&
      query.distance_band !== 'anywhere' &&
      !location
    ) {
      throw Errors.validation([
        {
          field: 'distance_band',
          code: 'location_required',
          message: 'add a location before filtering by distance',
        },
      ]);
    }

    const values: unknown[] = [viewerId];
    const conditions = [
      candidateEligibilitySql('$1', { requireMatchingOptIn: false }),
      'p.user_id <> $1',
      `NOT EXISTS (
         SELECT 1 FROM block b
          WHERE (b.blocker_id = $1 AND b.blocked_id = p.user_id)
             OR (b.blocker_id = p.user_id AND b.blocked_id = $1))`,
    ];

    let queryIndex: number | null = null;
    if (query.q) {
      values.push(query.q);
      queryIndex = values.length;
      conditions.push(
        `(p.username ILIKE '%' || $${String(values.length)} || '%'
          OR p.display_name ILIKE '%' || $${String(values.length)} || '%')`,
      );
    }
    if (query.activity_node_id) {
      values.push(query.activity_node_id);
      conditions.push(
        `EXISTS (SELECT 1 FROM user_activity_interest i
                  WHERE i.user_id = p.user_id AND i.activity_node_id = $${String(values.length)})`,
      );
    }
    if (query.availability && query.availability !== 'flexible') {
      const start = query.availability === 'weekday_morning' ? '05:00' : '17:00';
      const end = query.availability === 'weekday_morning' ? '12:00' : '23:00';
      const dayCondition =
        query.availability === 'weekend'
          ? 'w.weekday IN (6, 7)'
          : 'w.weekday BETWEEN 1 AND 5';
      values.push(start, end);
      const startIndex = values.length - 1;
      const endIndex = values.length;
      const timeCondition =
        query.availability === 'weekend'
          ? 'true'
          : `w.start_local_time < $${String(endIndex)}::time AND w.end_local_time > $${String(startIndex)}::time`;
      conditions.push(
        `EXISTS (SELECT 1 FROM availability_window w
                  WHERE w.user_id = p.user_id
                    AND ${dayCondition}
                    AND (w.valid_from IS NULL OR w.valid_from <= current_date)
                    AND (w.valid_to IS NULL OR w.valid_to >= current_date)
                    AND ${timeCondition})`,
      );
    } else if (query.availability === 'flexible') {
      conditions.push(
        `EXISTS (SELECT 1 FROM availability_window w
                  WHERE w.user_id = p.user_id
                    AND (w.valid_from IS NULL OR w.valid_from <= current_date)
                    AND (w.valid_to IS NULL OR w.valid_to >= current_date))`,
      );
    }

    let distanceExpression = 'NULL::float8';
    if (location) {
      values.push(location.longitude, location.latitude);
      const longitudeIndex = values.length - 1;
      const latitudeIndex = values.length;
      const point = `ST_SetSRID(ST_MakePoint($${String(longitudeIndex)}::float8, $${String(latitudeIndex)}::float8), 4326)::geography`;
      distanceExpression = 'ST_Distance(pl.location, ' + point + ') / 1000.0';
      const band = query.distance_band;
      if (band === 'under_1km') {
        conditions.push(`ST_DWithin(pl.location, ${point}, 1000)`);
      } else if (band === 'under_5km') {
        conditions.push(`ST_DWithin(pl.location, ${point}, 5000)`);
      } else if (band === 'under_25km') {
        conditions.push(`ST_DWithin(pl.location, ${point}, 25000)`);
      } else if (band === 'same_city') {
        values.push(location.city);
        conditions.push(
          `(p.city IS NOT NULL AND lower(p.city) = lower($${String(values.length)}::text))`,
        );
      }
    }

    const relevanceExpression =
      queryIndex !== null
        ? `similarity(p.username::text || ' ' || p.display_name, $${String(queryIndex)})`
        : '0::float8';
    const sort = query.q ? 'relevance' : location ? 'distance' : 'completeness';
    const sortExpression =
      sort === 'relevance'
        ? relevanceExpression
        : sort === 'distance'
          ? distanceExpression
          : 'p.profile_completeness::float8';
    const order =
      sort === 'distance'
        ? 'ORDER BY distance_km ASC NULLS LAST, id ASC'
        : 'ORDER BY relevance DESC, id DESC';

    const cursor = decodeCursor(query.cursor, 2);
    let cursorCondition = '';
    if (cursor) {
      values.push(cursor[0], cursor[1]);
      const key = `$${String(values.length - 1)}`;
      const id = `$${String(values.length)}::uuid`;
      cursorCondition =
        sort === 'relevance' || sort === 'completeness'
          ? `WHERE (relevance, id) < (${key}::float8, ${id})`
          : `WHERE (distance_km, id) > (${key}::float8, ${id})`;
    }

    values.push(limit + 1);
    const result = await this.database.query<PersonRow>(
      `WITH found AS (
         SELECT p.user_id, p.username, p.display_name, p.avatar_media_id,
                prof.status AS professional_status, p.city,
                p.profile_completeness AS completeness,
                ${distanceExpression} AS distance_km,
                ${sortExpression} AS relevance,
                ${sortExpression} AS sort_key
           FROM profile p
           JOIN app_user u ON u.id = p.user_id
           JOIN profile_privacy pr ON pr.user_id = p.user_id
           LEFT JOIN professional_profile prof ON prof.user_id = p.user_id
           LEFT JOIN profile_location pl ON pl.user_id = p.user_id
          WHERE ${conditions.join(' AND ')}
       )
       SELECT * FROM found
       ${cursorCondition}
       ${order}
       LIMIT $${String(values.length)}`,
      values,
    );
    const summaries = await this.summaries.summaries(
      result.rows.map((row) => row.user_id),
      requestOrigin,
    );
    const mapped = result.rows.map((row) => ({
      row,
      summary: summaries.get(row.user_id) ?? {
        user_id: row.user_id,
        username: row.username,
        display_name: row.display_name,
        avatar_url: null,
        verified_professional: false,
      },
    }));
    const paged = page(mapped, limit, (person) =>
      encodeCursor([person.row.sort_key ?? '', person.row.user_id]),
    );
    return {
      data: paged.data.map(({ row, summary }) => ({
        ...summary,
        distance_band: bandFor(row.distance_km === null ? null : Number(row.distance_km)),
      })),
      page: paged.page,
    };
  }
}
