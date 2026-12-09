import { Inject, Injectable } from '@nestjs/common';
import { Database, uuidv7 } from '@swolo/platform';
import type { PoolClient } from 'pg';
import { AuditService } from '../common/audit/audit.service.js';
import { Errors } from '../common/app-error.js';
import { OutboxService } from '../common/outbox/outbox.service.js';
import {
  clampLimit,
  decodeCursor,
  encodeCursor,
  page,
} from '../common/http/pagination.js';
import { MediaService } from '../media/media.service.js';
import { ProfileSummaryService, type ProfileSummary } from '../profiles/profile-summary.service.js';
import {
  CommunityAccessService,
  DEFAULT_CLUB_PERMISSIONS,
  type ClubRole,
} from './community-access.service.js';
import type {
  ChannelMessageCreateDto,
  ClubChannelCreateDto,
  ClubCreateDto,
  ClubInvitationDto,
  ClubMemberRoleDto,
  ClubPermissionsUpdateDto,
  ClubSearchQueryDto,
  ClubUpdateDto,
  CommentCreateDto,
  CommunityPostCreateDto,
  NewcomerBuddyDto,
  ReactionDto,
} from './dto.js';

interface ClubRow {
  id: string;
  created_by: string;
  owner_id: string;
  slug: string;
  name: string;
  description: string | null;
  privacy_mode: string;
  member_count: number;
  operating_city: string | null;
  operating_country_code: string | null;
  operating_area: string | null;
  location: string | null;
  avatar_media_id: string | null;
  welcome_message: string | null;
  beginner_friendly: boolean;
  all_abilities_welcome: boolean;
  contact_email: string | null;
  website_url: string | null;
  viewer_membership: string | null;
  viewer_role: ClubRole | null;
  created_at: Date;
  updated_at: Date;
}

interface ActivityRow {
  id: string;
  parent_id: string | null;
  node_type: string;
  slug: string;
  name: string;
  path: string;
  icon_key: string | null;
  sort_order: number;
  is_active: boolean;
}

interface ChannelRow {
  id: string;
  club_id: string;
  conversation_id: string | null;
  name: string;
  kind: string;
  visibility: string;
  allowed_roles: string[];
  is_archived: boolean;
  description: string | null;
  activity_node_id: string | null;
  event_id: string | null;
  is_default: boolean;
  created_at: Date;
}

interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  seq: string;
  kind: string;
  body: string | null;
  reply_to_id: string | null;
  created_at: Date;
  edited_at: Date | null;
  client_message_id: string;
}

interface PostRow {
  id: string;
  author_id: string;
  kind: string;
  body: string;
  created_at: Date;
  comment_count: number;
  reaction_count: number;
  viewer_reacted: boolean;
}

interface InvitationRow {
  id: string;
  club_id: string;
  club_name: string;
  inviter_id: string;
  invitee_id: string;
  status: string;
  expires_at: Date;
  created_at: Date;
}

function requiresApproval(privacyMode: string): boolean {
  return privacyMode === 'approval_required' || privacyMode === 'private';
}

@Injectable()
export class ClubsService {
  constructor(
    @Inject(Database) private readonly database: Database,
    private readonly access: CommunityAccessService,
    private readonly profiles: ProfileSummaryService,
    private readonly media: MediaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  private async slugBase(name: string): Promise<string> {
    const base =
      name
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')
        .slice(0, 70) || 'club';
    const exists = await this.database.query('SELECT 1 FROM club WHERE slug = $1', [base]);
    if (exists.rows.length === 0) return base;
    return `${base}-${uuidv7().slice(-6)}`;
  }

  private async activities(clubId: string): Promise<ActivityRow[]> {
    const result = await this.database.query<ActivityRow>(
      `SELECT a.id, a.parent_id, a.node_type, a.slug::text AS slug,
              COALESCE((SELECT t.name FROM activity_translation t
                         WHERE t.activity_node_id = a.id
                         ORDER BY (t.locale = 'en-GB') DESC, t.locale LIMIT 1), a.slug::text) AS name,
              a.path, a.icon_key, a.sort_order, a.is_active
         FROM club_activity ca JOIN activity_node a ON a.id = ca.activity_node_id
        WHERE ca.club_id = $1
        ORDER BY a.sort_order, name`,
      [clubId],
    );
    return result.rows;
  }

  private async venues(clubId: string, requestOrigin: string) {
    const result = await this.database.query<{
      id: string;
      name: string;
      city: string | null;
      venue_type: string;
      is_primary: boolean;
      avatar_media_id: string | null;
    }>(
      `SELECT v.id, v.name, v.city, v.venue_type, cv.is_primary,
              NULL::uuid AS avatar_media_id
         FROM club_venue cv JOIN venue v ON v.id = cv.venue_id
        WHERE cv.club_id = $1 AND v.deleted_at IS NULL
        ORDER BY cv.is_primary DESC, v.name`,
      [clubId],
    );
    return Promise.all(
      result.rows.map(async (row) => ({
        id: row.id,
        name: row.name,
        city: row.city,
        venue_type: row.venue_type,
        is_primary: row.is_primary,
        photo_url: await this.media.urlIfReady(row.avatar_media_id, requestOrigin),
      })),
    );
  }

  private async trainers(clubId: string, requestOrigin: string): Promise<ProfileSummary[]> {
    const result = await this.database.query<{ user_id: string }>(
      'SELECT user_id FROM club_trainer WHERE club_id = $1',
      [clubId],
    );
    const summaries = await this.profiles.summaries(
      result.rows.map((row) => row.user_id),
      requestOrigin,
    );
    return [...summaries.values()];
  }

  private async clubResponse(row: ClubRow, requestOrigin: string, userId: string | null) {
    const [activities, venues, trainers] = await Promise.all([
      this.activities(row.id),
      this.venues(row.id, requestOrigin),
      this.trainers(row.id, requestOrigin),
    ]);
    const organiser = await this.profiles.summary(row.owner_id, requestOrigin);
    const permissions =
      userId && row.viewer_role && row.viewer_membership === 'active'
        ? [...(await this.access.permissions(row.id, row.viewer_role))]
        : [];
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      avatar_url: await this.media.urlIfReady(row.avatar_media_id, requestOrigin),
      privacy_mode: row.privacy_mode,
      member_count: row.member_count,
      activities,
      operating_city: row.operating_city,
      operating_country_code: row.operating_country_code,
      operating_area: row.operating_area,
      beginner_friendly: row.beginner_friendly,
      all_abilities_welcome: row.all_abilities_welcome,
      welcome_message: row.welcome_message,
      contact_email: row.contact_email,
      website_url: row.website_url,
      rules: await this.currentRules(row.id),
      venues,
      trainers,
      organiser,
      viewer_membership: row.viewer_membership ?? 'none',
      viewer_role: row.viewer_role,
      viewer_permissions: permissions,
      created_at: row.created_at.toISOString(),
      updated_at: row.updated_at.toISOString(),
    };
  }

  private async currentRules(clubId: string): Promise<{ version: number; body: string } | null> {
    const result = await this.database.query<{ version: number; body: string }>(
      `SELECT version, body FROM club_rules WHERE club_id = $1 ORDER BY version DESC LIMIT 1`,
      [clubId],
    );
    return result.rows[0] ?? null;
  }

  async search(
    userId: string | null,
    query: ClubSearchQueryDto,
    requestOrigin: string,
  ) {
    const limit = clampLimit(query.limit);
    const cursor = decodeCursor(query.cursor, 2);
    const values: unknown[] = [userId];
    const where: string[] = [
      'c.deleted_at IS NULL',
      'c.is_active',
      `(c.privacy_mode IN ('public', 'approval_required')
        OR EXISTS (
          SELECT 1 FROM club_member mine
           WHERE mine.club_id = c.id AND mine.user_id = $1 AND mine.status = 'active'
        ))`,
    ];
    if (query.q) {
      values.push(`%${query.q.trim()}%`);
      where.push(`(c.name ILIKE $${values.length} OR c.description ILIKE $${values.length})`);
    }
    if (query.activity_node_id) {
      values.push(query.activity_node_id);
      where.push(
        `EXISTS (SELECT 1 FROM club_activity ca WHERE ca.club_id = c.id AND ca.activity_node_id = $${values.length})`,
      );
    }
    if (query.city) {
      values.push(query.city);
      where.push(`c.operating_city ILIKE $${values.length}`);
    }
    const sort = query.sort ?? 'relevance';
    const order = sort === 'members' ? 'c.member_count DESC, c.name' : sort === 'newest' ? 'c.created_at DESC, c.id DESC' : 'c.name, c.id';
    if (cursor) {
      values.push(cursor[0], cursor[1]);
      where.push(
        sort === 'members'
          ? `(c.member_count, c.name) < ($${values.length - 1}::int, $${values.length})`
          : sort === 'newest'
            ? `(c.created_at, c.id) < ($${values.length - 1}::timestamptz, $${values.length})`
            : `(c.name, c.id) > ($${values.length - 1}, $${values.length})`,
      );
    }
    values.push(limit + 1);
    const result = await this.database.query<ClubRow>(
      `SELECT c.id, c.created_by,
              COALESCE((SELECT m.user_id FROM club_member m
                         WHERE m.club_id = c.id AND m.role = 'owner' AND m.status = 'active'
                         LIMIT 1), c.created_by) AS owner_id,
              c.slug::text AS slug, c.name, c.description, c.privacy_mode,
              c.member_count, c.operating_city, c.operating_country_code, c.operating_area,
              c.avatar_media_id, c.welcome_message, c.beginner_friendly, c.all_abilities_welcome,
              c.contact_email::text AS contact_email, c.website_url, c.created_at, c.updated_at,
              (SELECT m.status FROM club_member m WHERE m.club_id = c.id AND m.user_id = $1) AS viewer_membership,
              (SELECT m.role FROM club_member m WHERE m.club_id = c.id AND m.user_id = $1) AS viewer_role
         FROM club c
        WHERE ${where.join(' AND ')}
        ORDER BY ${order}
        LIMIT $${values.length}`,
      values,
    );
    const paged = page(result.rows, limit, (row) =>
      encodeCursor(
        sort === 'members'
          ? [row.member_count, row.name]
          : sort === 'newest'
            ? [row.created_at.toISOString(), row.id]
            : [row.name, row.id],
      ),
    );
    return {
      data: await Promise.all(
        paged.data.map((row) => this.clubResponse(row, requestOrigin, userId)),
      ),
      page: paged.page,
    };
  }

  async detail(clubId: string, userId: string | null, requestOrigin: string) {
    await this.access.requireClubAccess(clubId, userId);
    const result = await this.database.query<ClubRow>(
      `SELECT c.id, c.created_by,
              COALESCE((SELECT m.user_id FROM club_member m
                         WHERE m.club_id = c.id AND m.role = 'owner' AND m.status = 'active'
                         LIMIT 1), c.created_by) AS owner_id,
              c.slug::text AS slug, c.name, c.description, c.privacy_mode,
              c.member_count, c.operating_city, c.operating_country_code, c.operating_area,
              c.avatar_media_id, c.welcome_message, c.beginner_friendly, c.all_abilities_welcome,
              c.contact_email::text AS contact_email, c.website_url, c.created_at, c.updated_at,
              (SELECT m.status FROM club_member m WHERE m.club_id = c.id AND m.user_id = $2) AS viewer_membership,
              (SELECT m.role FROM club_member m WHERE m.club_id = c.id AND m.user_id = $2) AS viewer_role
         FROM club c WHERE c.id = $1`,
      [clubId, userId],
    );
    return this.clubResponse(result.rows[0]!, requestOrigin, userId);
  }

  private async assertMediaOwned(userId: string, mediaId: string | undefined): Promise<void> {
    if (!mediaId) return;
    const result = await this.database.query(
      `SELECT 1 FROM media_asset WHERE id = $1 AND owner_id = $2 AND status = 'ready'`,
      [mediaId, userId],
    );
    if (result.rows.length === 0) {
      throw Errors.validation([
        { field: 'avatar_media_id', code: 'invalid_value', message: 'must be a ready media asset you own' },
      ]);
    }
  }

  async create(userId: string, dto: ClubCreateDto, requestOrigin: string) {
    await this.assertMediaOwned(userId, dto.avatar_media_id);
    const slug = await this.slugBase(dto.name);
    const clubId = uuidv7();
    await this.database.transaction(async (client) => {
      const hasLocation = dto.latitude !== undefined && dto.longitude !== undefined;
      await client.query(
        `INSERT INTO club
           (id, created_by, slug, name, description, privacy_mode, operating_city,
            operating_country_code, operating_area, location, avatar_media_id,
            welcome_message, beginner_friendly, all_abilities_welcome, contact_email, website_url)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9,
                 CASE WHEN $10::boolean THEN ST_SetSRID(ST_MakePoint($11, $12), 4326)::geography ELSE NULL END,
                 $13, $14, $15, $16, $17, $18)`,
        [
          clubId,
          userId,
          slug,
          dto.name,
          dto.description,
          dto.privacy_mode,
          dto.city ?? null,
          dto.country_code ?? null,
          dto.operating_area ?? null,
          hasLocation,
          dto.longitude ?? 0,
          dto.latitude ?? 0,
          dto.avatar_media_id ?? null,
          dto.welcome_message ?? null,
          dto.beginner_friendly ?? false,
          dto.all_abilities_welcome ?? false,
          dto.contact_email ?? null,
          dto.website_url ?? null,
        ],
      );
      await client.query(
        `INSERT INTO club_member (club_id, user_id, role, status, joined_at)
         VALUES ($1, $2, 'owner', 'active', now())`,
        [clubId, userId],
      );
      await client.query('UPDATE club SET member_count = 1 WHERE id = $1', [clubId]);
      for (const activityId of dto.activity_node_ids) {
        const exists = await client.query('SELECT 1 FROM activity_node WHERE id = $1 AND is_active', [activityId]);
        if (exists.rows.length === 0) {
          throw Errors.validation([
            { field: 'activity_node_ids', code: 'invalid_value', message: `${activityId} is not an active activity` },
          ]);
        }
        await client.query(
          'INSERT INTO club_activity (club_id, activity_node_id) VALUES ($1, $2)',
          [clubId, activityId],
        );
      }
      if (dto.rules) {
        await client.query(
          `INSERT INTO club_rules (club_id, version, body, created_by) VALUES ($1, 1, $2, $3)`,
          [clubId, dto.rules, userId],
        );
      }
      await this.access.seedPermissions(client, clubId, userId);
      await this.addVenues(client, clubId, dto.venue_ids ?? []);
      await this.addTrainers(client, clubId, dto.trainer_user_ids ?? [], userId);
      await this.createDefaultChannels(client, clubId, userId);
      await client.query(
        `INSERT INTO community_milestone (club_id, kind, achieved_at, payload, title, description)
         VALUES ($1, 'founded', now(), '{}'::jsonb, 'Community founded', $2)`,
        [clubId, `${dto.name} was founded`],
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'community.club.created',
          targetType: 'club',
          targetId: clubId,
          after: { name: dto.name, privacy_mode: dto.privacy_mode },
        },
        client,
      );
      await this.outbox.publish(
        {
          aggregateType: 'club',
          aggregateId: clubId,
          eventType: 'club.created',
          payload: { club_id: clubId, created_by: userId },
        },
        client,
      );
    });
    return this.detail(clubId, userId, requestOrigin);
  }

  private async addVenues(client: PoolClient, clubId: string, venueIds: readonly string[]): Promise<void> {
    for (const [index, venueId] of venueIds.entries()) {
      const exists = await client.query('SELECT 1 FROM venue WHERE id = $1 AND deleted_at IS NULL', [venueId]);
      if (exists.rows.length === 0) {
        throw Errors.validation([
          { field: 'venue_ids', code: 'invalid_value', message: `${venueId} is not a venue` },
        ]);
      }
      await client.query(
        `INSERT INTO club_venue (club_id, venue_id, is_primary) VALUES ($1, $2, $3)
         ON CONFLICT (club_id, venue_id) DO UPDATE SET is_primary = EXCLUDED.is_primary`,
        [clubId, venueId, index === 0],
      );
    }
  }

  private async addTrainers(
    client: PoolClient,
    clubId: string,
    userIds: readonly string[],
    actorId: string,
  ): Promise<void> {
    for (const trainerId of userIds) {
      const professional = await client.query(
        `SELECT 1 FROM professional_profile WHERE user_id = $1 AND status = 'verified'`,
        [trainerId],
      );
      if (professional.rows.length === 0) {
        throw Errors.validation([
          {
            field: 'trainer_user_ids',
            code: 'invalid_value',
            message: `${trainerId} is not a verified professional`,
          },
        ]);
      }
      await client.query(
        `INSERT INTO club_trainer (club_id, user_id, added_by) VALUES ($1, $2, $3)
         ON CONFLICT (club_id, user_id) DO NOTHING`,
        [clubId, trainerId, actorId],
      );
    }
  }

  private async createDefaultChannels(client: PoolClient, clubId: string, userId: string): Promise<void> {
    await this.createChannelWithConversation(client, {
      clubId,
      userId,
      name: 'general',
      kind: 'general',
      description: 'General club chat and member introductions',
      visibility: 'members',
      allowedRoles: [],
      isDefault: true,
    });
    await this.createChannelWithConversation(client, {
      clubId,
      userId,
      name: 'announcements',
      kind: 'announcements',
      description: 'Official club announcements',
      visibility: 'members',
      allowedRoles: [],
      isDefault: true,
    });
  }

  private async createChannelWithConversation(
    client: PoolClient,
    input: {
      clubId?: string;
      crewId?: string;
      userId: string;
      name: string;
      kind: string;
      description?: string | undefined;
      visibility: string;
      allowedRoles: string[];
      activityNodeId?: string | undefined;
      eventId?: string | undefined;
      isDefault?: boolean | undefined;
    },
  ): Promise<{ channelId: string; conversationId: string }> {
    const conversationId = uuidv7();
    const channelId = uuidv7();
    await client.query(
      `INSERT INTO conversation (id, created_by, kind, title) VALUES ($1, $2, $3, $4)`,
      [
        conversationId,
        input.userId,
        input.crewId ? 'crew' : 'club_channel',
        `${input.name}`,
      ],
    );
    await client.query(
      `INSERT INTO conversation_member (conversation_id, user_id, role)
       VALUES ($1, $2, 'owner')`,
      [conversationId, input.userId],
    );
    await client.query(
      `INSERT INTO community_channel
         (id, club_id, crew_id, conversation_id, name, kind, visibility, allowed_roles,
          description, is_default, activity_node_id, event_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        channelId,
        input.clubId ?? null,
        input.crewId ?? null,
        conversationId,
        input.name,
        input.kind,
        input.visibility,
        input.allowedRoles,
        input.description ?? null,
        input.isDefault ?? false,
        input.activityNodeId ?? null,
        input.eventId ?? null,
        input.userId,
      ],
    );
    return { channelId, conversationId };
  }

  async update(userId: string, clubId: string, dto: ClubUpdateDto, requestOrigin: string) {
    await this.access.requirePermission(clubId, userId, 'club.manage');
    await this.assertMediaOwned(userId, dto.avatar_media_id);
    await this.database.transaction(async (client) => {
      const sets: string[] = [];
      const values: unknown[] = [clubId];
      const add = (column: string, value: unknown, cast = '') => {
        values.push(value);
        sets.push(`${column} = $${values.length}${cast}`);
      };
      if (dto.name !== undefined) add('name', dto.name);
      if (dto.description !== undefined) add('description', dto.description);
      if (dto.privacy_mode !== undefined) add('privacy_mode', dto.privacy_mode);
      if (dto.city !== undefined) add('operating_city', dto.city);
      if (dto.country_code !== undefined) add('operating_country_code', dto.country_code);
      if (dto.operating_area !== undefined) add('operating_area', dto.operating_area);
      if (dto.welcome_message !== undefined) add('welcome_message', dto.welcome_message);
      if (dto.beginner_friendly !== undefined) add('beginner_friendly', dto.beginner_friendly);
      if (dto.all_abilities_welcome !== undefined) add('all_abilities_welcome', dto.all_abilities_welcome);
      if (dto.avatar_media_id !== undefined) add('avatar_media_id', dto.avatar_media_id);
      if (dto.contact_email !== undefined) add('contact_email', dto.contact_email);
      if (dto.website_url !== undefined) add('website_url', dto.website_url);
      if (dto.latitude !== undefined && dto.longitude !== undefined) {
        values.push(dto.longitude, dto.latitude);
        sets.push(
          `location = ST_SetSRID(ST_MakePoint($${values.length - 1}, $${values.length}), 4326)::geography`,
        );
      }
      if (sets.length > 0) {
        sets.push('updated_at = now()');
        await client.query(`UPDATE club SET ${sets.join(', ')} WHERE id = $1`, values);
      }
      if (dto.rules !== undefined) {
        const version = await client.query<{ next: number }>(
          `SELECT COALESCE(max(version), 0) + 1 AS next FROM club_rules WHERE club_id = $1`,
          [clubId],
        );
        await client.query(
          `INSERT INTO club_rules (club_id, version, body, created_by) VALUES ($1, $2, $3, $4)`,
          [clubId, version.rows[0]!.next, dto.rules, userId],
        );
      }
      if (dto.activity_node_ids) {
        await client.query('DELETE FROM club_activity WHERE club_id = $1', [clubId]);
        for (const activityId of dto.activity_node_ids) {
          const exists = await client.query('SELECT 1 FROM activity_node WHERE id = $1 AND is_active', [activityId]);
          if (exists.rows.length === 0) {
            throw Errors.validation([
              { field: 'activity_node_ids', code: 'invalid_value', message: `${activityId} is not an active activity` },
            ]);
          }
          await client.query('INSERT INTO club_activity (club_id, activity_node_id) VALUES ($1, $2)', [
            clubId,
            activityId,
          ]);
        }
      }
      if (dto.venue_ids) {
        await client.query('DELETE FROM club_venue WHERE club_id = $1', [clubId]);
        await this.addVenues(client, clubId, dto.venue_ids);
      }
      if (dto.trainer_user_ids) {
        await client.query('DELETE FROM club_trainer WHERE club_id = $1', [clubId]);
        await this.addTrainers(client, clubId, dto.trainer_user_ids, userId);
      }
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'community.club.updated',
          targetType: 'club',
          targetId: clubId,
          after: dto,
        },
        client,
      );
    });
    return this.detail(clubId, userId, requestOrigin);
  }

  async join(userId: string, clubId: string) {
    return this.database.transaction(async (client) => {
      const clubResult = await client.query<{ privacy_mode: string; created_by: string; name: string; welcome_message: string | null; member_count: number }>(
        `SELECT privacy_mode, created_by, name, welcome_message, member_count
           FROM club WHERE id = $1 AND deleted_at IS NULL AND is_active FOR UPDATE`,
        [clubId],
      );
      const club = clubResult.rows[0];
      if (!club) throw Errors.notFound('Club not found');
      const existing = await client.query<{ status: string; role: string }>(
        'SELECT status, role FROM club_member WHERE club_id = $1 AND user_id = $2',
        [clubId, userId],
      );
      const membership = existing.rows[0];
      if (membership?.status === 'active') return { state: 'active', club_id: clubId };
      if (membership?.status === 'banned') throw Errors.forbidden('You are banned from this club');
      if (membership?.status === 'suspended') throw Errors.forbidden('Your membership is suspended');
      if (membership?.status === 'requested') return { state: 'requested', club_id: clubId };
      if (membership?.status === 'invited') {
        const pending = await client.query(
          `SELECT 1 FROM club_invitation
            WHERE club_id = $1 AND invitee_id = $2 AND status = 'pending' AND expires_at > now()
            LIMIT 1`,
          [clubId, userId],
        );
        if (pending.rows.length > 0) {
          await this.activateMembership(client, clubId, userId, club, 'member', true);
          return { state: 'active', club_id: clubId };
        }
        if (club.privacy_mode === 'invite_only') {
          throw Errors.forbidden('A current invitation is required');
        }
      }
      if (club.privacy_mode === 'invite_only') {
        throw Errors.forbidden('This club is invitation only');
      }
      if (requiresApproval(club.privacy_mode)) {
        await client.query(
          `INSERT INTO club_member (club_id, user_id, role, status, is_newcomer)
           VALUES ($1, $2, 'member', 'requested', true)
           ON CONFLICT (club_id, user_id) DO UPDATE SET status = 'requested', updated_at = now()`,
          [clubId, userId],
        );
        const managers = await client.query<{ user_id: string }>(
          `SELECT user_id FROM club_member WHERE club_id = $1 AND status = 'active'
             AND role IN ('owner', 'administrator', 'moderator')`,
          [clubId],
        );
        for (const manager of managers.rows) {
          await this.access.notify(
            client,
            manager.user_id,
            'community.join_requested',
            'club',
            clubId,
            { club_id: clubId, user_id: userId, club_name: club.name },
            userId,
          );
        }
        return { state: 'requested', club_id: clubId };
      }
      await this.activateMembership(client, clubId, userId, club, 'member', false);
      return { state: 'active', club_id: clubId };
    });
  }

  private async activateMembership(
    client: PoolClient,
    clubId: string,
    userId: string,
    club: { created_by: string; name: string; welcome_message: string | null },
    role: string,
    invited: boolean,
  ): Promise<void> {
    await client.query(
      `INSERT INTO club_member (club_id, user_id, role, status, joined_at, is_newcomer, welcomed_at)
       VALUES ($1, $2, $3, 'active', now(), true, now())
       ON CONFLICT (club_id, user_id) DO UPDATE
         SET status = 'active', role = EXCLUDED.role, joined_at = COALESCE(club_member.joined_at, now()),
             is_newcomer = true, welcomed_at = now(), updated_at = now()`,
      [clubId, userId, role],
    );
    await client.query(
      `UPDATE club SET member_count = (SELECT count(*)::int FROM club_member WHERE club_id = $1 AND status = 'active'),
                       updated_at = now() WHERE id = $1`,
      [clubId],
    );
    if (invited) {
      await client.query(
        `UPDATE club_invitation SET status = 'accepted', updated_at = now()
          WHERE club_id = $1 AND invitee_id = $2 AND status = 'pending'`,
        [clubId, userId],
      );
    }
    const general = await client.query<{ conversation_id: string | null; id: string }>(
      `SELECT id, conversation_id FROM community_channel
        WHERE club_id = $1 AND kind = 'general' AND is_archived = false
        ORDER BY is_default DESC, created_at LIMIT 1`,
      [clubId],
    );
    const channel = general.rows[0];
    if (channel?.conversation_id) {
      await client.query(
        `INSERT INTO conversation_member (conversation_id, user_id, role)
         VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING`,
        [channel.conversation_id, userId],
      );
      const welcome =
        club.welcome_message ??
        `Welcome to ${club.name}! Introduce yourself and say hello.`;
      const messageId = uuidv7();
      await client.query(
        `UPDATE conversation SET last_message_seq = last_message_seq + 1, updated_at = now()
          WHERE id = $1 RETURNING last_message_seq`,
        [channel.conversation_id],
      );
      const seq = await client.query<{ last_message_seq: string }>(
        'SELECT last_message_seq FROM conversation WHERE id = $1',
        [channel.conversation_id],
      );
      await client.query(
        `INSERT INTO message
           (id, conversation_id, sender_id, seq, client_message_id, kind, body)
         VALUES ($1, $2, $3, $4, $5, 'system', $6)`,
        [messageId, channel.conversation_id, club.created_by, seq.rows[0]!.last_message_seq, uuidv7(), welcome],
      );
    }
    await this.access.notify(
      client,
      userId,
      'community.welcome',
      'club',
      clubId,
      { club_id: clubId, club_name: club.name },
      uidBucket(),
    );
    await this.access.notify(
      client,
      club.created_by,
      'community.member_joined',
      'club',
      clubId,
      { club_id: clubId, user_id: userId },
      userId,
    );
    await this.syncMilestones(clubId, client);
  }

  private async revokeChannelAccess(
    client: PoolClient,
    clubId: string,
    userId: string,
  ): Promise<void> {
    await client.query(
      `DELETE FROM conversation_member cm
        USING community_channel cc
        WHERE cc.club_id = $1
          AND cc.conversation_id = cm.conversation_id
          AND cm.user_id = $2`,
      [clubId, userId],
    );
  }

  private async grantGeneralChannel(
    client: PoolClient,
    clubId: string,
    userId: string,
  ): Promise<void> {
    await client.query(
      `INSERT INTO conversation_member (conversation_id, user_id, role)
       SELECT cc.conversation_id, $2, 'member'
         FROM community_channel cc
        WHERE cc.club_id = $1 AND cc.kind = 'general' AND cc.conversation_id IS NOT NULL
       ON CONFLICT DO NOTHING`,
      [clubId, userId],
    );
  }

  async leave(userId: string, clubId: string): Promise<void> {
    await this.database.transaction(async (client) => {
      const membership = await this.access.requireMembership(clubId, userId, ['active', 'suspended'], client);
      if (membership.role === 'owner') {
        const otherOwner = await client.query(
          `SELECT 1 FROM club_member WHERE club_id = $1 AND role = 'owner' AND status = 'active' AND user_id <> $2`,
          [clubId, userId],
        );
        if (otherOwner.rows.length === 0) {
          throw Errors.conflict('owner_cannot_leave', 'Transfer ownership before leaving this club');
        }
      }
      await client.query('DELETE FROM club_member WHERE club_id = $1 AND user_id = $2', [clubId, userId]);
      await this.revokeChannelAccess(client, clubId, userId);
      await client.query(
        `UPDATE club SET member_count = (SELECT count(*)::int FROM club_member WHERE club_id = $1 AND status = 'active')
          WHERE id = $1`,
        [clubId],
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'community.club.left',
          targetType: 'club',
          targetId: clubId,
        },
        client,
      );
    });
  }

  async members(
    userId: string | null,
    clubId: string,
    query: { cursor?: string; limit?: number; role?: string; status?: string },
    requestOrigin: string,
  ) {
    const access = await this.access.requireClubAccess(clubId, userId, { allowPublicPreview: false });
    const manager = Boolean(userId && access.membership?.status === 'active' &&
      (await this.access.hasPermission(clubId, userId, 'club.members.manage')));
    const limit = clampLimit(query.limit, 100);
    const cursor = decodeCursor(query.cursor, 2);
    const values: unknown[] = [clubId];
    const where = ['m.club_id = $1'];
    if (manager) {
      if (query.status) {
        values.push(query.status);
        where.push(`m.status = $${values.length}`);
      }
    } else {
      where.push(`m.status = 'active'`);
    }
    if (query.role) {
      values.push(query.role);
      where.push(`m.role = $${values.length}`);
    }
    if (!manager) {
      values.push(userId);
      where.push(
        userId
          ? `NOT EXISTS (
              SELECT 1 FROM block b
               WHERE (b.blocker_id = $${values.length} AND b.blocked_id = m.user_id)
                  OR (b.blocker_id = m.user_id AND b.blocked_id = $${values.length})
            )`
          : 'true',
      );
    }
    if (cursor) {
      values.push(cursor[0], cursor[1]);
      where.push(`(m.role, m.user_id) > ($${values.length - 1}, $${values.length}::uuid)`);
    }
    values.push(limit + 1);
    const result = await this.database.query<{
      user_id: string;
      role: ClubRole;
      status: string;
      joined_at: Date | null;
      is_newcomer: boolean;
      newcomer_buddy_id: string | null;
    }>(
      `SELECT m.user_id, m.role, m.status, m.joined_at, m.is_newcomer, m.newcomer_buddy_id
         FROM club_member m
        WHERE ${where.join(' AND ')}
        ORDER BY m.role, m.user_id
        LIMIT $${values.length}`,
      values,
    );
    const paged = page(result.rows, limit, (row) => encodeCursor([row.role, row.user_id]));
    const summaries = await this.profiles.summaries(
      paged.data.flatMap((row) => [row.user_id, row.newcomer_buddy_id].filter(Boolean) as string[]),
      requestOrigin,
    );
    return {
      data: paged.data.map((row) => ({
        user: summaries.get(row.user_id),
        role: row.role,
        status: row.status,
        joined_at: row.joined_at?.toISOString() ?? null,
        is_newcomer: row.is_newcomer,
        newcomer_buddy: row.newcomer_buddy_id ? summaries.get(row.newcomer_buddy_id) ?? null : null,
      })),
      page: paged.page,
    };
  }

  async archive(userId: string, clubId: string): Promise<void> {
    await this.database.transaction(async (client) => {
      const club = await client.query<{ id: string; is_active: boolean; deleted_at: Date | null }>(
        'SELECT id, is_active, deleted_at FROM club WHERE id = $1 FOR UPDATE',
        [clubId],
      );
      const row = club.rows[0];
      if (!row || !row.is_active || row.deleted_at) throw Errors.notFound('Club not found');
      await this.access.requirePermission(clubId, userId, 'club.manage');
      await client.query(
        'UPDATE club SET is_active = false, deleted_at = now(), updated_at = now() WHERE id = $1',
        [clubId],
      );
      const members = await client.query<{ user_id: string }>(
        `SELECT user_id FROM club_member WHERE club_id = $1 AND status = 'active'`,
        [clubId],
      );
      for (const member of members.rows) {
        await this.access.notify(
          client,
          member.user_id,
          'community.club.archived',
          'club',
          clubId,
          { club_id: clubId },
          uuidv7(),
        );
      }
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'community.club.archived',
          targetType: 'club',
          targetId: clubId,
        },
        client,
      );
    });
  }

  async membershipRequests(userId: string, clubId: string, requestOrigin: string) {
    await this.access.requirePermission(clubId, userId, 'club.members.manage');
    return this.members(userId, clubId, { status: 'requested', limit: 100 }, requestOrigin);
  }

  async respondToRequest(userId: string, clubId: string, targetUserId: string, accept: boolean): Promise<void> {
    await this.database.transaction(async (client) => {
      await this.access.requirePermission(clubId, userId, 'club.members.manage');
      const club = await client.query<{ created_by: string; name: string; welcome_message: string | null; privacy_mode: string }>(
        `SELECT created_by, name, welcome_message, privacy_mode FROM club WHERE id = $1 FOR UPDATE`,
        [clubId],
      );
      const target = await client.query<{ status: string }>(
        'SELECT status FROM club_member WHERE club_id = $1 AND user_id = $2',
        [clubId, targetUserId],
      );
      if (!target.rows[0] || target.rows[0].status !== 'requested') {
        throw Errors.notFound('Membership request not found');
      }
      if (accept) {
        await this.activateMembership(client, clubId, targetUserId, club.rows[0]!, 'member', false);
        await this.access.notify(
          client,
          targetUserId,
          'community.membership_accepted',
          'club',
          clubId,
          { club_id: clubId, club_name: club.rows[0]!.name },
          uidBucket(),
        );
      } else {
        await client.query(
          `UPDATE club_member SET status = 'rejected', updated_at = now()
            WHERE club_id = $1 AND user_id = $2`,
          [clubId, targetUserId],
        );
        await this.access.notify(
          client,
          targetUserId,
          'community.membership_rejected',
          'club',
          clubId,
          { club_id: clubId },
          uidBucket(),
        );
      }
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: accept ? 'community.membership.accepted' : 'community.membership.rejected',
          targetType: 'club',
          targetId: clubId,
          after: { target_user_id: targetUserId },
        },
        client,
      );
    });
  }

  async invite(userId: string, clubId: string, dto: ClubInvitationDto, requestOrigin: string) {
    await this.access.requirePermission(clubId, userId, 'club.members.manage');
    const inviteeId = dto.invitee_id ?? dto.user_id;
    if (!inviteeId) {
      throw Errors.validation([{ field: 'user_id', code: 'required', message: 'user_id is required' }]);
    }
    if (inviteeId === userId) throw Errors.validation([{ field: 'user_id', code: 'invalid_value', message: 'You cannot invite yourself' }]);
    const target = await this.database.query(
      `SELECT 1 FROM app_user WHERE id = $1 AND deleted_at IS NULL`,
      [inviteeId],
    );
    if (target.rows.length === 0) throw Errors.notFound('User not found');
    const existing = await this.database.query<{ status: string }>(
      'SELECT status FROM club_member WHERE club_id = $1 AND user_id = $2',
      [clubId, inviteeId],
    );
    if (existing.rows[0]?.status === 'active') throw Errors.conflict('already_member', 'That user is already a member');
    if (existing.rows[0]?.status === 'banned') throw Errors.conflict('banned', 'That user is banned from this club');
    if (existing.rows[0]?.status === 'suspended') {
      throw Errors.conflict('member_suspended', 'That membership is suspended; reinstate it instead');
    }
    const invitationId = uuidv7();
    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO club_invitation (id, club_id, inviter_id, invitee_id, status, expires_at)
         VALUES ($1, $2, $3, $4, 'pending', now() + interval '14 days')
         ON CONFLICT (club_id, invitee_id) WHERE status = 'pending'
         DO UPDATE SET inviter_id = EXCLUDED.inviter_id, expires_at = EXCLUDED.expires_at, updated_at = now()`,
        [invitationId, clubId, userId, inviteeId],
      );
      await client.query(
        `INSERT INTO club_member (club_id, user_id, role, status, is_newcomer)
         VALUES ($1, $2, $3, 'invited', true)
         ON CONFLICT (club_id, user_id) DO UPDATE
           SET status = 'invited', role = EXCLUDED.role, updated_at = now()`,
        [clubId, inviteeId, dto.role ?? 'member'],
      );
      await this.access.notify(
        client,
        inviteeId,
        'community.invitation',
        'club',
        clubId,
        { club_id: clubId, inviter_id: userId },
        uidBucket(),
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'community.invitation.created',
          targetType: 'club',
          targetId: clubId,
          after: { invitee_id: inviteeId },
        },
        client,
      );
    });
    const rows = await this.database.query<InvitationRow>(
      `SELECT i.id, i.club_id, c.name AS club_name, i.inviter_id, i.invitee_id, i.status,
              i.expires_at, i.created_at
         FROM club_invitation i JOIN club c ON c.id = i.club_id
        WHERE i.club_id = $1 AND i.invitee_id = $2 AND i.status = 'pending'`,
      [clubId, inviteeId],
    );
    return this.invitationResponse(rows.rows[0]!, requestOrigin);
  }

  async myInvitations(userId: string, requestOrigin: string) {
    const rows = await this.database.query<InvitationRow>(
      `SELECT i.id, i.club_id, c.name AS club_name, i.inviter_id, i.invitee_id, i.status,
              i.expires_at, i.created_at
         FROM club_invitation i JOIN club c ON c.id = i.club_id
        WHERE i.invitee_id = $1 AND i.status = 'pending' AND i.expires_at > now()
        ORDER BY i.created_at DESC`,
      [userId],
    );
    return { data: await Promise.all(rows.rows.map((row) => this.invitationResponse(row, requestOrigin))) };
  }

  private async invitationResponse(row: InvitationRow, requestOrigin: string) {
    const [inviter, invitee] = await Promise.all([
      this.profiles.summary(row.inviter_id, requestOrigin),
      this.profiles.summary(row.invitee_id, requestOrigin),
    ]);
    return {
      id: row.id,
      club_id: row.club_id,
      club_name: row.club_name,
      inviter,
      invitee,
      status: row.status,
      expires_at: row.expires_at.toISOString(),
      created_at: row.created_at.toISOString(),
    };
  }

  async respondToInvitation(userId: string, invitationId: string, accept: boolean): Promise<void> {
    await this.database.transaction(async (client) => {
      const result = await client.query<{
        club_id: string;
        invitee_id: string;
        status: string;
        expires_at: Date;
        created_by: string;
        name: string;
        welcome_message: string | null;
        privacy_mode: string;
      }>(
        `SELECT i.club_id, i.invitee_id, i.status, i.expires_at,
                c.created_by, c.name, c.welcome_message, c.privacy_mode
           FROM club_invitation i JOIN club c ON c.id = i.club_id
          WHERE i.id = $1 FOR UPDATE`,
        [invitationId],
      );
      const invitation = result.rows[0];
      if (!invitation || invitation.invitee_id !== userId) throw Errors.notFound('Invitation not found');
      if (invitation.status !== 'pending') throw Errors.conflict('invitation_not_pending', 'This invitation is no longer pending');
      if (invitation.expires_at <= new Date()) {
        await client.query(`UPDATE club_invitation SET status = 'expired', updated_at = now() WHERE id = $1`, [invitationId]);
        throw Errors.conflict('invitation_expired', 'This invitation has expired');
      }
      if (accept) {
        await client.query(
          `UPDATE club_invitation SET status = 'accepted', updated_at = now() WHERE id = $1`,
          [invitationId],
        );
        await this.activateMembership(
          client,
          invitation.club_id,
          userId,
          {
            created_by: invitation.created_by,
            name: invitation.name,
            welcome_message: invitation.welcome_message,
          },
          'member',
          true,
        );
      } else {
        await client.query(
          `UPDATE club_invitation SET status = 'declined', updated_at = now() WHERE id = $1`,
          [invitationId],
        );
        await client.query(
          `UPDATE club_member SET status = 'rejected', updated_at = now()
            WHERE club_id = $1 AND user_id = $2 AND status = 'invited'`,
          [invitation.club_id, userId],
        );
      }
    });
  }

  async removeMember(userId: string, clubId: string, targetUserId: string, action: 'remove' | 'suspend' | 'ban' | 'reinstate'): Promise<void> {
    await this.database.transaction(async (client) => {
      const actor = await this.access.requirePermission(clubId, userId, 'club.members.manage');
      const target = await client.query<{ role: ClubRole; status: string }>(
        'SELECT role, status FROM club_member WHERE club_id = $1 AND user_id = $2 FOR UPDATE',
        [clubId, targetUserId],
      );
      const row = target.rows[0];
      if (!row) throw Errors.notFound('Club member not found');
      if (row.role === 'owner') throw Errors.forbidden('The owner cannot be removed');
      const rank: Record<string, number> = { owner: 100, administrator: 80, organiser: 60, head_coach: 55, moderator: 50, ambassador: 30, member: 10 };
      if ((rank[row.role] ?? 0) >= (rank[actor.role] ?? 0)) throw Errors.forbidden('You cannot manage a member at or above your role');
      if (action === 'remove') {
        await client.query('DELETE FROM club_member WHERE club_id = $1 AND user_id = $2', [clubId, targetUserId]);
        await this.revokeChannelAccess(client, clubId, targetUserId);
      } else {
        const status = action === 'suspend' ? 'suspended' : action === 'ban' ? 'banned' : 'active';
        await client.query(
          `UPDATE club_member SET status = $3, updated_at = now() WHERE club_id = $1 AND user_id = $2`,
          [clubId, targetUserId, status],
        );
        if (status === 'active') await this.grantGeneralChannel(client, clubId, targetUserId);
        else await this.revokeChannelAccess(client, clubId, targetUserId);
      }
      await client.query(
        `UPDATE club SET member_count = (SELECT count(*)::int FROM club_member WHERE club_id = $1 AND status = 'active')
          WHERE id = $1`,
        [clubId],
      );
      await this.access.notify(
        client,
        targetUserId,
        `community.member.${action}`,
        'club',
        clubId,
        { club_id: clubId },
        uidBucket(),
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: `community.member.${action}`,
          targetType: 'club',
          targetId: clubId,
          after: { target_user_id: targetUserId },
        },
        client,
      );
    });
  }

  async setRole(actorId: string, clubId: string, targetUserId: string, dto: ClubMemberRoleDto): Promise<void> {
    await this.database.transaction(async (client) => {
      // Serialise every role/ownership write for this club. Without this lock
      // two concurrent transfers can both observe the same owner and promote
      // two different members.
      await client.query('SELECT 1 FROM club WHERE id = $1 FOR UPDATE', [clubId]);
      const actor = await this.access.requirePermission(clubId, actorId, 'club.roles.manage');
      const target = await client.query<{ role: ClubRole; status: string }>(
        'SELECT role, status FROM club_member WHERE club_id = $1 AND user_id = $2 FOR UPDATE',
        [clubId, targetUserId],
      );
      const row = target.rows[0];
      if (!row) throw Errors.notFound('Club member not found');
      if (dto.role === 'owner') {
        if (actor.role !== 'owner') throw Errors.forbidden('Only the owner can transfer ownership');
        if (targetUserId === actorId) throw Errors.validation([{ field: 'role', code: 'invalid_value', message: 'You already own this club' }]);
        if (row.role === 'owner') throw Errors.conflict('already_owner', 'That member already owns this club');
        if (row.status !== 'active') throw Errors.conflict('member_not_active', 'Ownership can only transfer to an active member');
        await client.query(
          `UPDATE club_member SET role = 'administrator', updated_at = now()
            WHERE club_id = $1 AND user_id = $2 AND role = 'owner'`,
          [clubId, actorId],
        );
        await client.query(
          `UPDATE club_member SET role = 'owner', updated_at = now()
            WHERE club_id = $1 AND user_id = $2`,
          [clubId, targetUserId],
        );
        await this.access.notify(
          client,
          targetUserId,
          'community.ownership.transferred',
          'club',
          clubId,
          { club_id: clubId, previous_owner_id: actorId },
          roleBucket('owner'),
        );
        await this.audit.record(
          {
            actorType: 'member',
            actorId,
            action: 'community.ownership.transferred',
            targetType: 'club',
            targetId: clubId,
            after: { new_owner_id: targetUserId, previous_owner_id: actorId },
          },
          client,
        );
        return;
      }
      if (row.role === 'owner') throw Errors.forbidden('Ownership transfer is a separate operation');
      const rank: Record<string, number> = {
        owner: 100,
        administrator: 80,
        organiser: 60,
        head_coach: 55,
        moderator: 50,
        ambassador: 30,
        member: 10,
      };
      if ((rank[row.role] ?? 0) >= (rank[actor.role] ?? 0)) {
        throw Errors.forbidden('You cannot manage a member at or above your role');
      }
      if ((rank[dto.role] ?? 0) >= (rank[actor.role] ?? 0)) {
        throw Errors.forbidden('You cannot assign a role at or above your own');
      }
      await client.query(
        `UPDATE club_member SET role = $3, updated_at = now() WHERE club_id = $1 AND user_id = $2`,
        [clubId, targetUserId, dto.role],
      );
      await this.access.notify(
        client,
        targetUserId,
        'community.role.changed',
        'club',
        clubId,
        { club_id: clubId, role: dto.role },
        roleBucket(dto.role),
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId,
          action: 'community.member.role_changed',
          targetType: 'club',
          targetId: clubId,
          before: { role: row.role },
          after: { role: dto.role, target_user_id: targetUserId },
        },
        client,
      );
    });
  }

  async setBuddy(actorId: string, clubId: string, targetUserId: string, dto: NewcomerBuddyDto): Promise<void> {
    await this.database.transaction(async (client) => {
      await this.access.requirePermission(clubId, actorId, 'club.members.welcome');
      const [target, buddy] = await Promise.all([
        client.query<{ status: string }>('SELECT status FROM club_member WHERE club_id = $1 AND user_id = $2', [clubId, targetUserId]),
        client.query<{ role: string; status: string }>('SELECT role, status FROM club_member WHERE club_id = $1 AND user_id = $2', [clubId, dto.buddy_user_id]),
      ]);
      if (target.rows[0]?.status !== 'active') throw Errors.notFound('Newcomer membership not found');
      if (buddy.rows[0]?.status !== 'active') throw Errors.validation([{ field: 'buddy_user_id', code: 'invalid_value', message: 'The buddy must be an active member' }]);
      if (!['owner', 'administrator', 'organiser', 'head_coach', 'moderator', 'ambassador'].includes(buddy.rows[0].role)) {
        throw Errors.validation([{ field: 'buddy_user_id', code: 'invalid_value', message: 'The buddy must be an ambassador or organiser' }]);
      }
      await client.query(
        `UPDATE club_member SET newcomer_buddy_id = $3, is_newcomer = true, updated_at = now()
          WHERE club_id = $1 AND user_id = $2`,
        [clubId, targetUserId, dto.buddy_user_id],
      );
      await this.access.notify(
        client,
        dto.buddy_user_id,
        'community.buddy.assigned',
        'club',
        clubId,
        { club_id: clubId, newcomer_id: targetUserId },
        uidBucket(),
      );
      await this.access.notify(
        client,
        targetUserId,
        'community.buddy.welcome',
        'club',
        clubId,
        { club_id: clubId, buddy_id: dto.buddy_user_id },
        uidBucket(),
      );
    });
  }

  async permissions(userId: string, clubId: string) {
    await this.access.requirePermission(clubId, userId, 'club.roles.manage');
    const result = await this.database.query<{ role: ClubRole; permission_key: string; allowed: boolean }>(
      `SELECT role, permission_key, allowed FROM club_permission WHERE club_id = $1
        ORDER BY role, permission_key`,
      [clubId],
    );
    if (result.rows.length === 0) {
      return Object.entries(DEFAULT_CLUB_PERMISSIONS).flatMap(([role, keys]) =>
        keys.map((permission_key) => ({ role, permission_key, allowed: true })),
      );
    }
    return result.rows;
  }

  async updatePermissions(userId: string, clubId: string, dto: ClubPermissionsUpdateDto): Promise<void> {
    await this.database.transaction(async (client) => {
      await this.access.requirePermission(clubId, userId, 'club.roles.manage');
      for (const permission of dto.permissions) {
        if (permission.role === 'owner') {
          throw Errors.forbidden('Owner permissions cannot be reduced');
        }
        await client.query(
          `INSERT INTO club_permission (club_id, role, permission_key, allowed, updated_by)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (club_id, role, permission_key)
           DO UPDATE SET allowed = EXCLUDED.allowed, updated_by = EXCLUDED.updated_by, updated_at = now()`,
          [clubId, permission.role, permission.permission_key, permission.allowed, userId],
        );
      }
    });
  }

  async channels(userId: string, clubId: string): Promise<{ data: unknown[] }> {
    const membership = await this.access.requireMembership(clubId, userId);
    const result = await this.database.query<ChannelRow>(
      `SELECT id, club_id, conversation_id, name, kind, visibility, allowed_roles,
              is_archived, description, activity_node_id, event_id, is_default, created_at
         FROM community_channel WHERE club_id = $1 AND is_archived = false
        ORDER BY is_default DESC, kind, name`,
      [clubId],
    );
    const data = [];
    for (const row of result.rows) {
      if (row.visibility === 'role_restricted') {
        const allowed = row.allowed_roles.length > 0
          ? row.allowed_roles
          : row.kind === 'organisers'
            ? ['owner', 'administrator', 'organiser', 'head_coach']
            : ['owner', 'administrator'];
        if (!allowed.includes(membership.role)) continue;
      }
      if (row.event_id && !(await this.access.canAccessEventChannel(row.event_id, userId))) {
        continue;
      }
      data.push({
        id: row.id,
        kind: row.kind,
        name: row.name,
        visibility: row.visibility,
        allowed_roles: row.allowed_roles,
        conversation_id: row.conversation_id,
        description: row.description,
        activity_node_id: row.activity_node_id,
        event_id: row.event_id,
        is_archived: row.is_archived,
        created_at: row.created_at.toISOString(),
      });
    }
    return { data };
  }

  async createChannel(userId: string, clubId: string, dto: ClubChannelCreateDto) {
    const membership = await this.access.membership(clubId, userId);
    if (!membership || membership.status !== 'active') throw Errors.forbidden('Active membership required');
    const canManage = await this.access.hasPermission(clubId, userId, 'club.channels.manage');
    const canCreate = await this.access.hasPermission(clubId, userId, 'club.channels.create');
    if (!canManage && !canCreate) throw Errors.forbidden('Your role cannot create channels');
    if (['announcements', 'organisers'].includes(dto.kind) && !canManage) {
      throw Errors.forbidden('Only club managers can create this channel type');
    }
    if (dto.kind === 'event' && !(await this.access.hasPermission(clubId, userId, 'club.events.manage'))) {
      throw Errors.forbidden('Only event organisers can create event channels');
    }
    const name = dto.name.trim();
    const result = await this.database.transaction(async (client) => {
      if (dto.event_id) {
        const event = await client.query<{ club_id: string | null }>(
          'SELECT club_id FROM event WHERE id = $1',
          [dto.event_id],
        );
        if (event.rows[0]?.club_id !== clubId) throw Errors.validation([{ field: 'event_id', code: 'invalid_value', message: 'Event must belong to this club' }]);
      }
      const channel = await this.createChannelWithConversation(client, {
        clubId,
        userId,
        name,
        kind: dto.kind,
        description: dto.description,
        visibility: dto.visibility ?? (dto.kind === 'organisers' ? 'role_restricted' : 'members'),
        allowedRoles: dto.allowed_roles ?? (dto.kind === 'organisers' ? ['owner', 'administrator', 'organiser', 'head_coach'] : []),
        activityNodeId: dto.activity_node_id,
        eventId: dto.event_id,
      });
      return channel;
    }).catch((error: unknown) => {
      if (typeof error === 'object' && error !== null && 'code' in error && (error as { code: string }).code === '23505') {
        throw Errors.conflict('channel_name_taken', 'A channel with that name already exists');
      }
      throw error;
    });
    return {
      id: result.channelId,
      kind: dto.kind,
      name,
      visibility: dto.visibility ?? (dto.kind === 'organisers' ? 'role_restricted' : 'members'),
      allowed_roles: dto.allowed_roles ?? [],
      conversation_id: result.conversationId,
      is_archived: false,
      created_at: new Date().toISOString(),
    };
  }

  async messages(userId: string, channelId: string, query: { before_seq?: number; limit?: number }, requestOrigin: string) {
    const channel = await this.access.requireChannelAccess(channelId, userId);
    const limit = clampLimit(query.limit, 100);
    const result = await this.database.query<MessageRow>(
      `SELECT id, conversation_id, sender_id, seq::text AS seq, kind, body, reply_to_id,
              created_at, edited_at, client_message_id
         FROM message
        WHERE conversation_id = $1
          AND deleted_at IS NULL
          AND ($2::bigint IS NULL OR seq < $2)
        ORDER BY seq DESC
        LIMIT $3`,
      [channel.conversation_id, query.before_seq ?? null, limit + 1],
    );
    const rows = result.rows.slice(0, limit).reverse();
    const summaries = await this.profiles.summaries([...new Set(rows.map((row) => row.sender_id))], requestOrigin);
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

  async postMessage(userId: string, channelId: string, dto: ChannelMessageCreateDto, requestOrigin: string) {
    const channel = await this.access.requireChannelAccess(channelId, userId);
    if (channel.kind === 'announcements') {
      const role = String(channel.role);
      if (!['owner', 'administrator', 'organiser', 'head_coach'].includes(role)) {
        throw Errors.forbidden('Only organisers can post announcements');
      }
    }
    if (channel.visibility === 'role_restricted' && channel.allowed_roles.length > 0 && !channel.allowed_roles.includes(String(channel.role))) {
      throw Errors.forbidden('This channel is role restricted');
    }
    let message: MessageRow;
    try {
      message = await this.database.transaction(async (client) => {
        const seqResult = await client.query<{ last_message_seq: string }>(
          `UPDATE conversation SET last_message_seq = last_message_seq + 1, updated_at = now()
            WHERE id = $1 RETURNING last_message_seq`,
          [channel.conversation_id],
        );
        const seq = seqResult.rows[0]!.last_message_seq;
        await client.query(
          `INSERT INTO conversation_member (conversation_id, user_id, role)
           VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING`,
          [channel.conversation_id, userId],
        );
        const inserted = await client.query<MessageRow>(
          `INSERT INTO message
             (id, conversation_id, sender_id, seq, client_message_id, kind, body, reply_to_id)
           VALUES ($1, $2, $3, $4, $5, 'text', $6, $7)
           RETURNING id, conversation_id, sender_id, seq::text AS seq, kind, body,
                     reply_to_id, created_at, edited_at, client_message_id`,
          [uuidv7(), channel.conversation_id, userId, seq, dto.client_message_id, dto.body, dto.reply_to_id ?? null],
        );
        return inserted.rows[0]!;
      });
    } catch (error: unknown) {
      if (typeof error === 'object' && error !== null && 'code' in error && (error as { code: string }).code === '23505') {
        const existing = await this.database.query<MessageRow>(
          `SELECT id, conversation_id, sender_id, seq::text AS seq, kind, body, reply_to_id,
                  created_at, edited_at, client_message_id
             FROM message WHERE conversation_id = $1 AND sender_id = $2 AND client_message_id = $3`,
          [channel.conversation_id, userId, dto.client_message_id],
        );
        if (existing.rows[0]) message = existing.rows[0];
        else throw error;
      } else {
        throw error;
      }
    }
    const sender = await this.profiles.summary(userId, requestOrigin);
    return {
      id: message.id,
      conversation_id: message.conversation_id,
      seq: Number(message.seq),
      sender,
      kind: message.kind,
      body: message.body,
      reply_to_id: message.reply_to_id,
      created_at: message.created_at.toISOString(),
      edited_at: message.edited_at?.toISOString() ?? null,
      deleted_at: null,
    };
  }

  async posts(userId: string, clubId: string, query: { cursor?: string; limit?: number }, requestOrigin: string) {
    await this.access.requireMembership(clubId, userId);
    const limit = clampLimit(query.limit);
    const cursor = decodeCursor(query.cursor, 2);
    const values: unknown[] = [clubId, userId];
    const cursorClause = cursor
      ? `AND (p.created_at, p.id) < ($3::timestamptz, $4::uuid)`
      : '';
    if (cursor) values.push(cursor[0] as string, cursor[1] as string);
    values.push(limit + 1);
    const result = await this.database.query<PostRow>(
      `SELECT p.id, p.author_id, p.kind, p.body, p.created_at,
              (SELECT count(*)::int FROM comment c WHERE c.post_id = p.id AND c.deleted_at IS NULL) AS comment_count,
              (SELECT count(*)::int FROM reaction r WHERE r.post_id = p.id) AS reaction_count,
              EXISTS (SELECT 1 FROM reaction r WHERE r.post_id = p.id AND r.user_id = $2) AS viewer_reacted
         FROM post p
        WHERE p.club_id = $1 AND p.deleted_at IS NULL ${cursorClause}
        ORDER BY p.created_at DESC, p.id DESC
        LIMIT $${values.length}`,
      values,
    );
    const paged = page(result.rows, limit, (row) => encodeCursor([row.created_at.toISOString(), row.id]));
    const authors = await this.profiles.summaries([...new Set(paged.data.map((row) => row.author_id))], requestOrigin);
    const media = await this.postMedia(paged.data.map((row) => row.id), requestOrigin);
    return {
      data: paged.data.map((row) => ({
        id: row.id,
        author: authors.get(row.author_id),
        kind: row.kind,
        body: row.body,
        media: media.get(row.id) ?? [],
        comment_count: row.comment_count,
        reaction_count: row.reaction_count,
        viewer_reacted: row.viewer_reacted,
        created_at: row.created_at.toISOString(),
      })),
      page: paged.page,
    };
  }

  private async postMedia(postIds: readonly string[], requestOrigin: string) {
    if (postIds.length === 0) return new Map<string, { id: string; url: string | null }[]>();
    const result = await this.database.query<{ post_id: string; media_id: string }>(
      `SELECT post_id, media_id FROM post_media WHERE post_id = ANY($1::uuid[]) ORDER BY position`,
      [postIds],
    );
    const map = new Map<string, { id: string; url: string | null }[]>();
    for (const row of result.rows) {
      const list = map.get(row.post_id) ?? [];
      list.push({ id: row.media_id, url: await this.media.urlIfReady(row.media_id, requestOrigin) });
      map.set(row.post_id, list);
    }
    return map;
  }

  async createPost(userId: string, clubId: string, dto: CommunityPostCreateDto, requestOrigin: string) {
    await this.access.requirePermission(clubId, userId, 'club.content.publish');
    if (dto.kind === 'announcement') {
      const membership = await this.access.requireMembership(clubId, userId);
      if (!['owner', 'administrator', 'organiser', 'head_coach', 'moderator'].includes(membership.role)) {
        throw Errors.forbidden('Only club leaders can publish announcements');
      }
    }
    for (const mediaId of dto.media_ids ?? []) {
      await this.assertMediaOwned(userId, mediaId);
    }
    const postId = await this.database.transaction(async (client) => {
      const id = uuidv7();
      await client.query(
        `INSERT INTO post (id, author_id, kind, club_id, body, visibility, moderation_state)
         VALUES ($1, $2, $3, $4, $5, 'club', 'not_required')`,
        [id, userId, dto.kind ?? 'post', clubId, dto.body],
      );
      for (const [position, mediaId] of (dto.media_ids ?? []).entries()) {
        await client.query(
          'INSERT INTO post_media (post_id, media_id, position) VALUES ($1, $2, $3)',
          [id, mediaId, position],
        );
      }
      return id;
    });
    const row = await this.database.query<PostRow>(
      `SELECT p.id, p.author_id, p.kind, p.body, p.created_at, 0 AS comment_count, 0 AS reaction_count, false AS viewer_reacted
         FROM post p WHERE p.id = $1`,
      [postId],
    );
    const author = await this.profiles.summary(userId, requestOrigin);
    const media = await this.postMedia([postId], requestOrigin);
    return {
      id: row.rows[0]!.id,
      author,
      kind: row.rows[0]!.kind,
      body: row.rows[0]!.body,
      media: media.get(postId) ?? [],
      comment_count: 0,
      reaction_count: 0,
      viewer_reacted: false,
      created_at: row.rows[0]!.created_at.toISOString(),
    };
  }

  async addComment(userId: string, postId: string, dto: CommentCreateDto, requestOrigin: string) {
    const post = await this.database.query<{ club_id: string | null }>(
      'SELECT club_id FROM post WHERE id = $1 AND deleted_at IS NULL',
      [postId],
    );
    if (!post.rows[0]) throw Errors.notFound('Post not found');
    if (post.rows[0].club_id) await this.access.requireMembership(post.rows[0].club_id, userId);
    if (dto.parent_comment_id) {
      const parent = await this.database.query(
        'SELECT 1 FROM comment WHERE id = $1 AND post_id = $2 AND deleted_at IS NULL',
        [dto.parent_comment_id, postId],
      );
      if (parent.rows.length === 0) {
        throw Errors.validation([
          { field: 'parent_comment_id', code: 'invalid_value', message: 'must belong to this post' },
        ]);
      }
    }
    const commentId = uuidv7();
    await this.database.query(
      `INSERT INTO comment (id, post_id, author_id, parent_comment_id, body, moderation_state)
       VALUES ($1, $2, $3, $4, $5, 'not_required')`,
      [commentId, postId, userId, dto.parent_comment_id ?? null, dto.body],
    );
    const author = await this.profiles.summary(userId, requestOrigin);
    return { id: commentId, author, body: dto.body, created_at: new Date().toISOString() };
  }

  async comments(userId: string, postId: string, requestOrigin: string) {
    const post = await this.database.query<{ club_id: string | null }>(
      'SELECT club_id FROM post WHERE id = $1 AND deleted_at IS NULL',
      [postId],
    );
    if (!post.rows[0]) throw Errors.notFound('Post not found');
    if (post.rows[0].club_id) await this.access.requireMembership(post.rows[0].club_id, userId);
    const result = await this.database.query<{ id: string; author_id: string; body: string; created_at: Date; parent_comment_id: string | null }>(
      `SELECT id, author_id, body, created_at, parent_comment_id
         FROM comment WHERE post_id = $1 AND deleted_at IS NULL ORDER BY created_at`,
      [postId],
    );
    const authors = await this.profiles.summaries([...new Set(result.rows.map((row) => row.author_id))], requestOrigin);
    return {
      data: result.rows.map((row) => ({
        id: row.id,
        author: authors.get(row.author_id),
        body: row.body,
        parent_comment_id: row.parent_comment_id,
        created_at: row.created_at.toISOString(),
      })),
    };
  }

  async react(userId: string, postId: string, dto: ReactionDto): Promise<void> {
    const post = await this.database.query<{ club_id: string | null }>(
      'SELECT club_id FROM post WHERE id = $1 AND deleted_at IS NULL',
      [postId],
    );
    if (!post.rows[0]) throw Errors.notFound('Post not found');
    if (post.rows[0].club_id) await this.access.requireMembership(post.rows[0].club_id, userId);
    await this.database.query(
      `INSERT INTO reaction (post_id, user_id, reaction_type) VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING`,
      [postId, userId, dto.reaction_type],
    );
  }

  async unreact(userId: string, postId: string, reactionType: string): Promise<void> {
    const post = await this.database.query<{ club_id: string | null }>(
      'SELECT club_id FROM post WHERE id = $1 AND deleted_at IS NULL',
      [postId],
    );
    if (!post.rows[0]) throw Errors.notFound('Post not found');
    if (post.rows[0].club_id) await this.access.requireMembership(post.rows[0].club_id, userId);
    await this.database.query(
      'DELETE FROM reaction WHERE post_id = $1 AND user_id = $2 AND reaction_type = $3',
      [postId, userId, reactionType],
    );
  }

  async milestones(clubId: string, userId: string | null) {
    await this.access.requireClubAccess(clubId, userId, { allowPublicPreview: true });
    await this.syncMilestones(clubId);
    const result = await this.database.query<{
      id: string;
      kind: string;
      achieved_at: Date;
      payload: Record<string, unknown>;
      title: string | null;
      description: string | null;
    }>(
      `SELECT id, kind, achieved_at, payload, title, description
         FROM community_milestone WHERE club_id = $1 ORDER BY achieved_at DESC, id DESC`,
      [clubId],
    );
    return {
      data: result.rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        achieved_at: row.achieved_at.toISOString(),
        payload: row.payload,
        title: row.title ?? this.milestoneTitle(row.kind, row.payload),
        description: row.description,
      })),
    };
  }

  async syncMilestones(clubId: string, client?: PoolClient): Promise<void> {
    const db = (client ?? this.database) as unknown as {
      query<T>(text: string, values?: readonly unknown[]): Promise<{ rows: T[] }>;
    };
    const counts = await db.query<{
      member_count: number;
      event_count: number;
      attendance_total: number;
      first_event_at: Date | null;
    }>(
      `SELECT
         (SELECT count(*)::int FROM club_member WHERE club_id = $1 AND status = 'active') AS member_count,
         (SELECT count(*)::int FROM event WHERE club_id = $1 AND status IN ('published','completed')) AS event_count,
         (SELECT count(*)::int FROM event_attendance a JOIN event e ON e.id = a.event_id
           WHERE e.club_id = $1 AND a.state IN ('confirmed','checked_in')) AS attendance_total,
         (SELECT min(starts_at) FROM event WHERE club_id = $1 AND status IN ('published','completed')) AS first_event_at`,
      [clubId],
    );
    const row = counts.rows[0]!;
    const thresholds: [string, number][] = [
      ['member_count', 10],
      ['member_count', 50],
      ['member_count', 100],
      ['member_count', 250],
      ['member_count', 500],
      ['event_count', 1],
      ['event_count', 10],
      ['event_count', 50],
      ['attendance_total', 10],
      ['attendance_total', 50],
      ['attendance_total', 100],
    ];
    for (const [kind, threshold] of thresholds) {
      const actual =
        kind === 'member_count'
          ? row.member_count
          : kind === 'event_count'
            ? row.event_count
            : row.attendance_total;
      if (actual < threshold) continue;
      const exists = await db.query(
        `SELECT 1 FROM community_milestone
          WHERE club_id = $1 AND kind = $2 AND COALESCE((payload->>'threshold')::int, 0) = $3`,
        [clubId, kind, threshold],
      );
      if (exists.rows.length === 0) {
        await db.query(
          `INSERT INTO community_milestone (club_id, kind, achieved_at, payload, title, description)
           VALUES ($1, $2, now(), $3, $4, $5)`,
          [
            clubId,
            kind,
            JSON.stringify({ threshold }),
            this.milestoneTitle(kind, { threshold }),
            this.milestoneDescription(kind, threshold),
          ],
        );
      }
    }
    if (row.first_event_at) {
      const exists = await db.query(
        `SELECT 1 FROM community_milestone WHERE club_id = $1 AND kind = 'first_event'`,
        [clubId],
      );
      if (exists.rows.length === 0) {
        await db.query(
          `INSERT INTO community_milestone (club_id, kind, achieved_at, payload, title, description)
           VALUES ($1, 'first_event', $2, '{}'::jsonb, 'First session organised', 'The community organised its first real-world session.')`,
          [clubId, row.first_event_at],
        );
      }
    }
  }

  private milestoneTitle(kind: string, payload: Record<string, unknown>): string {
    const threshold = Number(payload.threshold ?? 0);
    switch (kind) {
      case 'founded':
        return 'Community founded';
      case 'member_count':
        return `${threshold} members strong`;
      case 'event_count':
        return `${threshold} sessions organised`;
      case 'attendance_total':
        return `${threshold} attendances`;
      case 'first_event':
        return 'First session organised';
      case 'first_group_race':
        return 'First group race';
      case 'first_inter_club_event':
        return 'First inter-club event';
      case 'new_member':
        return 'New member milestone';
      default:
        return 'Community milestone';
    }
  }

  private milestoneDescription(kind: string, threshold: number): string {
    if (kind === 'member_count') return `The community reached ${threshold} active members.`;
    if (kind === 'event_count') return `The community has organised ${threshold} sessions together.`;
    if (kind === 'attendance_total') return `Members have shown up ${threshold} times.`;
    return 'A community achievement built on participation.';
  }

  async eventSync(clubId: string): Promise<void> {
    await this.syncMilestones(clubId);
  }
}

function uidBucket(): string {
  return uuidv7();
}

function roleBucket(role: string): string {
  return role;
}
