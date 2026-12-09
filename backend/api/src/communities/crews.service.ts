import { Inject, Injectable } from '@nestjs/common';
import { Database, uuidv7 } from '@swolo/platform';
import type { PoolClient } from 'pg';
import { AuditService } from '../common/audit/audit.service.js';
import { Errors } from '../common/app-error.js';
import { clampLimit, decodeCursor, encodeCursor, page } from '../common/http/pagination.js';
import { ProfileSummaryService } from '../profiles/profile-summary.service.js';
import { CommunityAccessService } from './community-access.service.js';
import type {
  ChannelMessageCreateDto,
  CrewAvailabilityDto,
  CrewCreateDto,
  CrewInvitationDto,
  CrewSearchQueryDto,
  CrewUpdateDto,
} from './dto.js';

interface CrewRow {
  id: string;
  club_id: string | null;
  created_by: string;
  activity_node_id: string;
  activity_name: string;
  name: string;
  description: string | null;
  member_count: number;
  join_policy: string;
  welcome_message: string | null;
  beginner_friendly: boolean;
  all_abilities_welcome: boolean;
  viewer_status: string | null;
  viewer_role: string | null;
  created_at: Date;
  event_count: number;
}

interface ChannelRow {
  id: string;
  crew_id: string;
  conversation_id: string | null;
  name: string;
  kind: string;
  visibility: string;
  allowed_roles: string[];
  description: string | null;
  is_archived: boolean;
  created_at: Date;
}

@Injectable()
export class CrewsService {
  constructor(
    @Inject(Database) private readonly database: Database,
    private readonly access: CommunityAccessService,
    private readonly profiles: ProfileSummaryService,
    private readonly audit: AuditService,
  ) {}

  private async crewResponse(row: CrewRow, requestOrigin: string) {
    const members = await this.database.query<{ user_id: string }>(
      `SELECT user_id FROM crew_member WHERE crew_id = $1 AND status = 'active' ORDER BY joined_at, user_id LIMIT 12`,
      [row.id],
    );
    const summaries = await this.profiles.summaries(
      members.rows.map((member) => member.user_id),
      requestOrigin,
    );
    const availability = await this.availabilityRows(row.id);
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      activity_node_id: row.activity_node_id,
      activity_name: row.activity_name,
      club_id: row.club_id,
      member_count: row.member_count,
      join_policy: row.join_policy,
      welcome_message: row.welcome_message,
      beginner_friendly: row.beginner_friendly,
      all_abilities_welcome: row.all_abilities_welcome,
      viewer_status: row.viewer_status ?? 'none',
      viewer_role: row.viewer_role,
      created_by: row.created_by,
      event_count: row.event_count,
      members: [...summaries.values()],
      availability,
      created_at: row.created_at.toISOString(),
    };
  }

  private baseSelect = `
    SELECT c.id, c.club_id, c.created_by, c.activity_node_id,
           COALESCE((SELECT t.name FROM activity_translation t
                      WHERE t.activity_node_id = a.id
                      ORDER BY (t.locale = 'en-GB') DESC, t.locale LIMIT 1), a.slug::text) AS activity_name,
           c.name, c.description, c.member_count, c.join_policy, c.welcome_message,
           c.beginner_friendly, c.all_abilities_welcome, c.created_at,
           (SELECT m.status FROM crew_member m WHERE m.crew_id = c.id AND m.user_id = $1) AS viewer_status,
           (SELECT m.role FROM crew_member m WHERE m.crew_id = c.id AND m.user_id = $1) AS viewer_role,
           (SELECT count(*)::int FROM event e WHERE e.crew_id = c.id AND e.status IN ('published','completed')) AS event_count
      FROM crew c JOIN activity_node a ON a.id = c.activity_node_id
  `;

  async search(userId: string, query: CrewSearchQueryDto, requestOrigin: string) {
    const limit = clampLimit(query.limit);
    let cursor: (string | number | null)[] | null = null;
    if (query.cursor) {
      try {
        cursor = decodeCursor(query.cursor, 2);
      } catch {
        cursor = null;
      }
    }
    const values: unknown[] = [userId];
    const where = ['c.deleted_at IS NULL', 'c.is_active'];
    if (query.activity_node_id) {
      values.push(query.activity_node_id);
      where.push(`c.activity_node_id = $${values.length}`);
    }
    if (query.club_id) {
      values.push(query.club_id);
      where.push(`c.club_id = $${values.length}`);
    }
    if (query.scope === 'mine') {
      where.push(
        `EXISTS (SELECT 1 FROM crew_member mine WHERE mine.crew_id = c.id AND mine.user_id = $1 AND mine.status = 'active')`,
      );
    }
    if (cursor) {
      values.push(cursor[0], cursor[1]);
      where.push(`(c.name, c.id) > ($${values.length - 1}, $${values.length}::uuid)`);
    }
    values.push(limit + 1);
    const result = await this.database.query<CrewRow>(
      `${this.baseSelect} WHERE ${where.join(' AND ')} ORDER BY c.name, c.id LIMIT $${values.length}`,
      values,
    );
    const paged = page(result.rows, limit, (row) => encodeCursor([row.name, row.id]));
    return {
      data: await Promise.all(paged.data.map((row) => this.crewResponse(row, requestOrigin))),
      page: paged.page,
    };
  }

  private async detailRow(crewId: string, userId: string, requestOrigin: string) {
    await this.access.requireCrewAccess(crewId, userId);
    const result = await this.database.query<CrewRow>(`${this.baseSelect} WHERE c.id = $2`, [userId, crewId]);
    if (!result.rows[0]) throw Errors.notFound('Crew not found');
    return this.crewResponse(result.rows[0], requestOrigin);
  }

  async detail(crewId: string, userId: string, requestOrigin: string) {
    return this.detailRow(crewId, userId, requestOrigin);
  }

  async create(userId: string, dto: CrewCreateDto, requestOrigin: string) {
    const activity = await this.database.query('SELECT 1 FROM activity_node WHERE id = $1 AND is_active', [
      dto.activity_node_id,
    ]);
    if (activity.rows.length === 0) {
      throw Errors.validation([{ field: 'activity_node_id', code: 'invalid_value', message: 'Unknown activity' }]);
    }
    if (dto.club_id) {
      await this.access.requireMembership(dto.club_id, userId);
    }
    const crewId = uuidv7();
    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO crew
           (id, club_id, created_by, activity_node_id, name, description, join_policy,
            welcome_message, beginner_friendly, all_abilities_welcome)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          crewId,
          dto.club_id ?? null,
          userId,
          dto.activity_node_id,
          dto.name,
          dto.description ?? null,
          dto.join_policy ?? 'request',
          dto.welcome_message ?? null,
          dto.beginner_friendly ?? false,
          dto.all_abilities_welcome ?? false,
        ],
      );
      await client.query(
        `INSERT INTO crew_member (crew_id, user_id, role, status, joined_at)
         VALUES ($1, $2, 'leader', 'active', now())`,
        [crewId, userId],
      );
      await client.query('UPDATE crew SET member_count = 1 WHERE id = $1', [crewId]);
      await this.createDefaultChannel(client, crewId, userId);
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'community.crew.created',
          targetType: 'crew',
          targetId: crewId,
          after: { name: dto.name, club_id: dto.club_id ?? null },
        },
        client,
      );
    });
    return this.detailRow(crewId, userId, requestOrigin);
  }

  private async createDefaultChannel(client: PoolClient, crewId: string, userId: string): Promise<void> {
    const conversationId = uuidv7();
    const channelId = uuidv7();
    await client.query(
      `INSERT INTO conversation (id, created_by, kind, title) VALUES ($1, $2, 'crew', 'crew chat')`,
      [conversationId, userId],
    );
    await client.query(
      `INSERT INTO conversation_member (conversation_id, user_id, role) VALUES ($1, $2, 'owner')`,
      [conversationId, userId],
    );
    await client.query(
      `INSERT INTO community_channel
         (id, crew_id, conversation_id, name, kind, visibility, description, is_default, created_by)
       VALUES ($1, $2, $3, 'crew-chat', 'general', 'members', 'Crew chat', true, $4)`,
      [channelId, crewId, conversationId, userId],
    );
  }

  async update(userId: string, crewId: string, dto: CrewUpdateDto, requestOrigin: string) {
    const access = await this.access.requireCrewAccess(crewId, userId);
    if (access.role !== 'leader') throw Errors.forbidden('Only the crew leader can edit the crew');
    if (dto.club_id) await this.access.requireMembership(dto.club_id, userId);
    if (dto.activity_node_id) {
      const activity = await this.database.query('SELECT 1 FROM activity_node WHERE id = $1 AND is_active', [
        dto.activity_node_id,
      ]);
      if (activity.rows.length === 0) {
        throw Errors.validation([{ field: 'activity_node_id', code: 'invalid_value', message: 'Unknown activity' }]);
      }
    }
    const sets: string[] = [];
    const values: unknown[] = [crewId];
    const add = (column: string, value: unknown) => {
      values.push(value);
      sets.push(`${column} = $${values.length}`);
    };
    if (dto.name !== undefined) add('name', dto.name);
    if (dto.description !== undefined) add('description', dto.description);
    if (dto.activity_node_id !== undefined) add('activity_node_id', dto.activity_node_id);
    if (dto.club_id !== undefined) add('club_id', dto.club_id);
    if (dto.join_policy !== undefined) add('join_policy', dto.join_policy);
    if (dto.welcome_message !== undefined) add('welcome_message', dto.welcome_message);
    if (dto.beginner_friendly !== undefined) add('beginner_friendly', dto.beginner_friendly);
    if (dto.all_abilities_welcome !== undefined) add('all_abilities_welcome', dto.all_abilities_welcome);
    if (sets.length > 0) {
      sets.push('updated_at = now()');
      await this.database.query(`UPDATE crew SET ${sets.join(', ')} WHERE id = $1`, values);
    }
    return this.detailRow(crewId, userId, requestOrigin);
  }

  async join(userId: string, crewId: string) {
    return this.database.transaction(async (client) => {
      const crew = await client.query<{ join_policy: string; created_by: string; name: string; welcome_message: string | null }>(
        `SELECT join_policy, created_by, name, welcome_message FROM crew
          WHERE id = $1 AND deleted_at IS NULL AND is_active FOR UPDATE`,
        [crewId],
      );
      if (!crew.rows[0]) throw Errors.notFound('Crew not found');
      const existing = await client.query<{ status: string }>(
        'SELECT status FROM crew_member WHERE crew_id = $1 AND user_id = $2',
        [crewId, userId],
      );
      const status = existing.rows[0]?.status;
      if (status === 'active') return { state: 'active', crew_id: crewId };
      if (status === 'removed') throw Errors.forbidden('You are no longer part of this crew');
      if (status === 'invited') {
        const pending = await client.query(
          `SELECT 1 FROM crew_invitation
            WHERE crew_id = $1 AND invitee_id = $2 AND status = 'pending' AND expires_at > now()
            LIMIT 1`,
          [crewId, userId],
        );
        if (pending.rows.length > 0) {
          await this.activate(client, crewId, userId, crew.rows[0], true);
          return { state: 'active', crew_id: crewId };
        }
        if (crew.rows[0].join_policy === 'invite_only') {
          throw Errors.forbidden('A current invitation is required');
        }
      }
      if (status === 'requested') return { state: 'requested', crew_id: crewId };
      if (crew.rows[0].join_policy === 'invite_only') {
        throw Errors.forbidden('This crew is invitation only');
      }
      await client.query(
        `INSERT INTO crew_member (crew_id, user_id, role, status) VALUES ($1, $2, 'member', 'requested')
         ON CONFLICT (crew_id, user_id) DO UPDATE SET status = 'requested', updated_at = now()`,
        [crewId, userId],
      );
      await this.access.notify(
        client,
        crew.rows[0].created_by,
        'community.crew.join_requested',
        'crew',
        crewId,
        { crew_id: crewId, user_id: userId, crew_name: crew.rows[0].name },
        userId,
      );
      return { state: 'requested', crew_id: crewId };
    });
  }

  private async activate(
    client: PoolClient,
    crewId: string,
    userId: string,
    crew: { created_by: string; name: string; welcome_message: string | null },
    invited: boolean,
  ): Promise<void> {
    await client.query(
      `INSERT INTO crew_member (crew_id, user_id, role, status, joined_at)
       VALUES ($1, $2, 'member', 'active', now())
       ON CONFLICT (crew_id, user_id) DO UPDATE
         SET status = 'active', role = 'member', joined_at = COALESCE(crew_member.joined_at, now()), updated_at = now()`,
      [crewId, userId],
    );
    await client.query(
      `UPDATE crew SET member_count = (SELECT count(*)::int FROM crew_member WHERE crew_id = $1 AND status = 'active')
        WHERE id = $1`,
      [crewId],
    );
    if (invited) {
      await client.query(
        `UPDATE crew_invitation SET status = 'accepted', updated_at = now()
          WHERE crew_id = $1 AND invitee_id = $2 AND status = 'pending'`,
        [crewId, userId],
      );
    }
    const channel = await client.query<{ conversation_id: string | null }>(
      `SELECT conversation_id FROM community_channel WHERE crew_id = $1 AND is_default AND is_archived = false LIMIT 1`,
      [crewId],
    );
    if (channel.rows[0]?.conversation_id) {
      await client.query(
        `INSERT INTO conversation_member (conversation_id, user_id, role) VALUES ($1, $2, 'member')
         ON CONFLICT DO NOTHING`,
        [channel.rows[0].conversation_id, userId],
      );
      const seq = await client.query<{ last_message_seq: string }>(
        `UPDATE conversation SET last_message_seq = last_message_seq + 1, updated_at = now()
          WHERE id = $1 RETURNING last_message_seq`,
        [channel.rows[0].conversation_id],
      );
      await client.query(
        `INSERT INTO message (id, conversation_id, sender_id, seq, client_message_id, kind, body)
         VALUES ($1, $2, $3, $4, $5, 'system', $6)`,
        [
          uuidv7(),
          channel.rows[0].conversation_id,
          crew.created_by,
          seq.rows[0]!.last_message_seq,
          uuidv7(),
          crew.welcome_message ?? `Welcome to ${crew.name}!`,
        ],
      );
    }
    await this.access.notify(
      client,
      userId,
      'community.crew.welcome',
      'crew',
      crewId,
      { crew_id: crewId, crew_name: crew.name },
      uuidv7(),
    );
    await this.access.notify(
      client,
      crew.created_by,
      'community.crew.member_joined',
      'crew',
      crewId,
      { crew_id: crewId, user_id: userId },
      userId,
    );
  }

  async leave(userId: string, crewId: string): Promise<void> {
    await this.database.transaction(async (client) => {
      const member = await client.query<{ role: string; status: string }>(
        'SELECT role, status FROM crew_member WHERE crew_id = $1 AND user_id = $2 FOR UPDATE',
        [crewId, userId],
      );
      const row = member.rows[0];
      if (!row || row.status !== 'active') throw Errors.forbidden('Active crew membership required');
      if (row.role === 'leader') {
        const successor = await client.query<{ user_id: string }>(
          `SELECT user_id FROM crew_member
            WHERE crew_id = $1 AND status = 'active' AND user_id <> $2
            ORDER BY joined_at NULLS LAST, user_id LIMIT 1`,
          [crewId, userId],
        );
        if (successor.rows[0]) {
          await client.query(
            `UPDATE crew_member SET role = 'leader', updated_at = now()
              WHERE crew_id = $1 AND user_id = $2`,
            [crewId, successor.rows[0].user_id],
          );
        } else {
          await client.query('UPDATE crew SET is_active = false, updated_at = now() WHERE id = $1', [crewId]);
        }
      }
      await client.query('DELETE FROM crew_member WHERE crew_id = $1 AND user_id = $2', [crewId, userId]);
      await this.revokeChannelAccess(client, crewId, userId);
      await client.query(
        `UPDATE crew SET member_count = (SELECT count(*)::int FROM crew_member WHERE crew_id = $1 AND status = 'active')
          WHERE id = $1`,
        [crewId],
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'community.crew.left',
          targetType: 'crew',
          targetId: crewId,
        },
        client,
      );
    });
  }

  async members(userId: string, crewId: string, requestOrigin: string) {
    await this.access.requireCrewAccess(crewId, userId);
    const result = await this.database.query<{
      user_id: string;
      role: string;
      status: string;
      joined_at: Date | null;
    }>(
      `SELECT user_id, role, status, joined_at FROM crew_member
        WHERE crew_id = $1 AND status = 'active' ORDER BY role, joined_at`,
      [crewId],
    );
    const summaries = await this.profiles.summaries(result.rows.map((row) => row.user_id), requestOrigin);
    return {
      data: result.rows.map((row) => ({
        user: summaries.get(row.user_id),
        role: row.role,
        status: row.status,
        joined_at: row.joined_at?.toISOString() ?? null,
      })),
    };
  }

  async requests(userId: string, crewId: string, requestOrigin: string) {
    const access = await this.access.requireCrewAccess(crewId, userId);
    if (access.role !== 'leader') throw Errors.forbidden('Only the crew leader can review requests');
    const result = await this.database.query<{ user_id: string; status: string; joined_at: Date | null }>(
      `SELECT user_id, status, joined_at FROM crew_member WHERE crew_id = $1 AND status = 'requested' ORDER BY created_at`,
      [crewId],
    );
    const summaries = await this.profiles.summaries(result.rows.map((row) => row.user_id), requestOrigin);
    return {
      data: result.rows.map((row) => ({
        user: summaries.get(row.user_id),
        role: 'member',
        status: row.status,
        joined_at: row.joined_at?.toISOString() ?? null,
      })),
    };
  }

  async respondToRequest(userId: string, crewId: string, targetUserId: string, accept: boolean): Promise<void> {
    await this.database.transaction(async (client) => {
      const access = await this.access.requireCrewAccess(crewId, userId);
      if (access.role !== 'leader') throw Errors.forbidden('Only the crew leader can review requests');
      const crew = await client.query<{ created_by: string; name: string; welcome_message: string | null }>(
        'SELECT created_by, name, welcome_message FROM crew WHERE id = $1 FOR UPDATE',
        [crewId],
      );
      if (!crew.rows[0]) throw Errors.notFound('Crew not found');
      const target = await client.query<{ status: string }>(
        'SELECT status FROM crew_member WHERE crew_id = $1 AND user_id = $2',
        [crewId, targetUserId],
      );
      if (target.rows[0]?.status !== 'requested') throw Errors.notFound('Crew request not found');
      if (accept) {
        await this.activate(client, crewId, targetUserId, crew.rows[0], false);
        await this.access.notify(
          client,
          targetUserId,
          'community.crew.accepted',
          'crew',
          crewId,
          { crew_id: crewId },
          uuidv7(),
        );
      } else {
        await client.query(
          `UPDATE crew_member SET status = 'removed', updated_at = now() WHERE crew_id = $1 AND user_id = $2`,
          [crewId, targetUserId],
        );
        await this.access.notify(
          client,
          targetUserId,
          'community.crew.rejected',
          'crew',
          crewId,
          { crew_id: crewId },
          uuidv7(),
        );
      }
    });
  }

  async invite(userId: string, crewId: string, dto: CrewInvitationDto, requestOrigin: string) {
    const access = await this.access.requireCrewAccess(crewId, userId);
    if (access.role !== 'leader') throw Errors.forbidden('Only the crew leader can invite members');
    if (dto.invitee_id === userId) throw Errors.validation([{ field: 'invitee_id', code: 'invalid_value', message: 'You cannot invite yourself' }]);
    const target = await this.database.query('SELECT 1 FROM app_user WHERE id = $1 AND deleted_at IS NULL', [dto.invitee_id]);
    if (target.rows.length === 0) throw Errors.notFound('User not found');
    await this.database.transaction(async (client) => {
      const existing = await client.query<{ status: string }>(
        'SELECT status FROM crew_member WHERE crew_id = $1 AND user_id = $2 FOR UPDATE',
        [crewId, dto.invitee_id],
      );
      if (existing.rows[0]?.status === 'active') {
        throw Errors.conflict('already_member', 'This user is already an active crew member');
      }
      await client.query(
        `INSERT INTO crew_invitation (id, crew_id, inviter_id, invitee_id, status, expires_at)
         VALUES ($1, $2, $3, $4, 'pending', now() + interval '14 days')
         ON CONFLICT (crew_id, invitee_id) WHERE status = 'pending'
         DO UPDATE SET inviter_id = EXCLUDED.inviter_id, expires_at = EXCLUDED.expires_at, updated_at = now()`,
        [uuidv7(), crewId, userId, dto.invitee_id],
      );
      await client.query(
        `INSERT INTO crew_member (crew_id, user_id, role, status) VALUES ($1, $2, 'member', 'invited')
         ON CONFLICT (crew_id, user_id) DO UPDATE SET status = 'invited', updated_at = now()`,
        [crewId, dto.invitee_id],
      );
      await this.access.notify(
        client,
        dto.invitee_id,
        'community.crew.invitation',
        'crew',
        crewId,
        { crew_id: crewId, inviter_id: userId },
        uuidv7(),
      );
    });
    const result = await this.database.query<{ id: string; invitee_id: string; status: string; expires_at: Date; created_at: Date }>(
      `SELECT id, invitee_id, status, expires_at, created_at FROM crew_invitation
        WHERE crew_id = $1 AND invitee_id = $2 AND status = 'pending'`,
      [crewId, dto.invitee_id],
    );
    const invitation = result.rows[0]!;
    return {
      id: invitation.id,
      crew_id: crewId,
      invitee: await this.profiles.summary(invitation.invitee_id, requestOrigin),
      status: invitation.status,
      expires_at: invitation.expires_at.toISOString(),
      created_at: invitation.created_at.toISOString(),
    };
  }

  async myInvitations(userId: string, requestOrigin: string) {
    const result = await this.database.query<{
      id: string;
      crew_id: string;
      crew_name: string;
      inviter_id: string;
      status: string;
      expires_at: Date;
      created_at: Date;
    }>(
      `SELECT i.id, i.crew_id, c.name AS crew_name, i.inviter_id, i.status, i.expires_at, i.created_at
         FROM crew_invitation i JOIN crew c ON c.id = i.crew_id
        WHERE i.invitee_id = $1 AND i.status = 'pending' AND i.expires_at > now()
        ORDER BY i.created_at DESC`,
      [userId],
    );
    return {
      data: await Promise.all(
        result.rows.map(async (row) => ({
          id: row.id,
          crew_id: row.crew_id,
          crew_name: row.crew_name,
          inviter: await this.profiles.summary(row.inviter_id, requestOrigin),
          status: row.status,
          expires_at: row.expires_at.toISOString(),
          created_at: row.created_at.toISOString(),
        })),
      ),
    };
  }

  async respondToInvitation(userId: string, invitationId: string, accept: boolean): Promise<void> {
    await this.database.transaction(async (client) => {
      const result = await client.query<{
        crew_id: string;
        invitee_id: string;
        status: string;
        expires_at: Date;
        created_by: string;
        name: string;
        welcome_message: string | null;
      }>(
        `SELECT i.crew_id, i.invitee_id, i.status, i.expires_at, c.created_by, c.name, c.welcome_message
           FROM crew_invitation i JOIN crew c ON c.id = i.crew_id WHERE i.id = $1 FOR UPDATE`,
        [invitationId],
      );
      const invitation = result.rows[0];
      if (!invitation || invitation.invitee_id !== userId) throw Errors.notFound('Invitation not found');
      if (invitation.status !== 'pending') throw Errors.conflict('invitation_not_pending', 'This invitation is no longer pending');
      if (invitation.expires_at <= new Date()) {
        await client.query(`UPDATE crew_invitation SET status = 'expired', updated_at = now() WHERE id = $1`, [invitationId]);
        throw Errors.conflict('invitation_expired', 'This invitation has expired');
      }
      if (accept) {
        await this.activate(client, invitation.crew_id, userId, invitation, true);
      } else {
        await client.query(`UPDATE crew_invitation SET status = 'declined', updated_at = now() WHERE id = $1`, [invitationId]);
        await client.query(
          `UPDATE crew_member SET status = 'removed', updated_at = now() WHERE crew_id = $1 AND user_id = $2 AND status = 'invited'`,
          [invitation.crew_id, userId],
        );
      }
    });
  }

  async removeMember(userId: string, crewId: string, targetUserId: string): Promise<void> {
    const access = await this.access.requireCrewAccess(crewId, userId);
    if (access.role !== 'leader') throw Errors.forbidden('Only the crew leader can remove members');
    if (targetUserId === userId) throw Errors.validation([{ field: 'userId', code: 'invalid_value', message: 'Use leave to leave the crew' }]);
    await this.database.transaction(async (client) => {
      await client.query(
        `UPDATE crew_member SET status = 'removed', updated_at = now() WHERE crew_id = $1 AND user_id = $2`,
        [crewId, targetUserId],
      );
      await this.revokeChannelAccess(client, crewId, targetUserId);
      await client.query(
        `UPDATE crew SET member_count = (SELECT count(*)::int FROM crew_member WHERE crew_id = $1 AND status = 'active') WHERE id = $1`,
        [crewId],
      );
    });
  }

  private async revokeChannelAccess(
    client: PoolClient,
    crewId: string,
    userId: string,
  ): Promise<void> {
    await client.query(
      `DELETE FROM conversation_member cm
        USING community_channel cc
        WHERE cc.crew_id = $1
          AND cc.conversation_id = cm.conversation_id
          AND cm.user_id = $2`,
      [crewId, userId],
    );
  }

  async channels(userId: string, crewId: string) {
    await this.access.requireCrewAccess(crewId, userId);
    const result = await this.database.query<ChannelRow>(
      `SELECT id, crew_id, conversation_id, name, kind, visibility, allowed_roles,
              description, is_archived, created_at
         FROM community_channel WHERE crew_id = $1 AND is_archived = false
        ORDER BY is_default DESC, name`,
      [crewId],
    );
    return {
      data: result.rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        name: row.name,
        visibility: row.visibility,
        allowed_roles: row.allowed_roles,
        conversation_id: row.conversation_id,
        description: row.description,
        is_archived: row.is_archived,
      })),
    };
  }

  async messages(userId: string, channelId: string, query: { before_seq?: number; limit?: number }) {
    const channel = await this.access.requireChannelAccess(channelId, userId);
    if (!channel.conversation_id) return { data: [], page: { next_cursor: null, has_more: false, limit: 20 } };
    const limit = clampLimit(query.limit, 100);
    const result = await this.database.query<{
      id: string;
      conversation_id: string;
      sender_id: string;
      seq: string;
      kind: string;
      body: string | null;
      reply_to_id: string | null;
      created_at: Date;
      edited_at: Date | null;
    }>(
      `SELECT id, conversation_id, sender_id, seq::text AS seq, kind, body, reply_to_id,
              created_at, edited_at
         FROM message WHERE conversation_id = $1 AND deleted_at IS NULL
          AND ($2::bigint IS NULL OR seq < $2)
        ORDER BY seq DESC LIMIT $3`,
      [channel.conversation_id, query.before_seq ?? null, limit + 1],
    );
    const rows = result.rows.slice(0, limit).reverse();
    const summaries = await this.profiles.summaries([...new Set(rows.map((row) => row.sender_id))], '');
    return {
      data: rows.map((row) => ({
        id: row.id,
        conversation_id: row.conversation_id,
        seq: Number(row.seq),
        sender: summaries.get(row.sender_id),
        kind: row.kind,
        body: row.body,
        reply_to_id: row.reply_to_id,
        created_at: row.created_at.toISOString(),
        edited_at: row.edited_at?.toISOString() ?? null,
        deleted_at: null,
      })),
      page: {
        next_cursor: rows.length > 0 ? String(rows[0]!.seq) : null,
        has_more: result.rows.length > limit,
        limit,
      },
    };
  }

  async postMessage(userId: string, channelId: string, dto: ChannelMessageCreateDto) {
    const channel = await this.access.requireChannelAccess(channelId, userId);
    if (!channel.conversation_id) throw Errors.notFound('Channel has no conversation');
    let message: { id: string; seq: string; created_at: Date } | undefined;
    try {
      message = await this.database.transaction(async (client) => {
        const seqResult = await client.query<{ last_message_seq: string }>(
          `UPDATE conversation SET last_message_seq = last_message_seq + 1, updated_at = now()
            WHERE id = $1 RETURNING last_message_seq`,
          [channel.conversation_id],
        );
        await client.query(
          `INSERT INTO conversation_member (conversation_id, user_id, role) VALUES ($1, $2, 'member')
           ON CONFLICT DO NOTHING`,
          [channel.conversation_id, userId],
        );
        const inserted = await client.query<{ id: string; seq: string; created_at: Date }>(
          `INSERT INTO message (id, conversation_id, sender_id, seq, client_message_id, kind, body, reply_to_id)
           VALUES ($1, $2, $3, $4, $5, 'text', $6, $7)
           RETURNING id, seq::text AS seq, created_at`,
          [uuidv7(), channel.conversation_id, userId, seqResult.rows[0]!.last_message_seq, dto.client_message_id, dto.body, dto.reply_to_id ?? null],
        );
        return inserted.rows[0];
      });
    } catch (error: unknown) {
      if (typeof error === 'object' && error !== null && 'code' in error && (error as { code: string }).code === '23505') {
        const existing = await this.database.query<{ id: string; seq: string; created_at: Date }>(
          `SELECT id, seq::text AS seq, created_at FROM message
            WHERE conversation_id = $1 AND sender_id = $2 AND client_message_id = $3`,
          [channel.conversation_id, userId, dto.client_message_id],
        );
        message = existing.rows[0];
      } else throw error;
    }
    if (!message) throw Errors.conflict('message_not_created', 'The message could not be created');
    return {
      id: message.id,
      conversation_id: channel.conversation_id,
      seq: Number(message.seq),
      sender: await this.profiles.summary(userId, ''),
      kind: 'text',
      body: dto.body,
      reply_to_id: dto.reply_to_id ?? null,
      created_at: message.created_at.toISOString(),
      edited_at: null,
      deleted_at: null,
    };
  }

  async availability(userId: string, crewId: string) {
    await this.access.requireCrewAccess(crewId, userId);
    return { data: await this.availabilityRows(crewId) };
  }

  private async availabilityRows(crewId: string) {
    const result = await this.database.query<{
      id: string;
      weekday: number;
      start_local_time: string;
      end_local_time: string;
      timezone: string;
      note: string | null;
    }>(
      `SELECT id, weekday, to_char(start_local_time, 'HH24:MI') AS start_local_time,
              to_char(end_local_time, 'HH24:MI') AS end_local_time, timezone, note
         FROM crew_availability WHERE crew_id = $1 ORDER BY weekday, start_local_time`,
      [crewId],
    );
    return result.rows.map((row) => ({
      id: row.id,
      weekday: row.weekday,
      start_local_time: row.start_local_time,
      end_local_time: row.end_local_time,
      timezone: row.timezone,
      note: row.note,
    }));
  }

  async replaceAvailability(userId: string, crewId: string, dto: CrewAvailabilityDto) {
    const access = await this.access.requireCrewAccess(crewId, userId);
    if (access.role !== 'leader') throw Errors.forbidden('Only the crew leader can edit recurring availability');
    await this.database.transaction(async (client) => {
      await client.query('DELETE FROM crew_availability WHERE crew_id = $1', [crewId]);
      for (const window of dto.windows) {
        if (window.end_local_time <= window.start_local_time) {
          throw Errors.validation([
            {
              field: 'windows',
              code: 'invalid_value',
              message: 'end_local_time must be later than start_local_time',
            },
          ]);
        }
        await client.query(
          `INSERT INTO crew_availability
             (id, crew_id, weekday, start_local_time, end_local_time, timezone, note, created_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [uuidv7(), crewId, window.weekday, window.start_local_time, window.end_local_time, window.timezone, window.note ?? null, userId],
        );
      }
    });
    return { data: await this.availabilityRows(crewId) };
  }
}
