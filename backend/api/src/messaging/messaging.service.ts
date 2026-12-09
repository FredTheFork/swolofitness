import { Inject, Injectable } from '@nestjs/common';
import { Database, uuidv7, type AppConfig } from '@swolo/platform';
import type { PoolClient } from 'pg';
import { AppError, Errors } from '../common/app-error.js';
import { AuditService } from '../common/audit/audit.service.js';
import {
  clampLimit,
  decodeCursor,
  encodeCursor,
} from '../common/http/pagination.js';
import { ModerationService } from '../common/moderation/moderation.service.js';
import { NotificationsService } from '../common/notifications/notifications.service.js';
import { RealtimePublisher } from '../common/realtime/realtime.publisher.js';
import { CommunityAccessService } from '../communities/community-access.service.js';
import { MediaService } from '../media/media.service.js';
import { ProfileSummaryService } from '../profiles/profile-summary.service.js';
import { APP_CONFIG } from '../tokens.js';
import type {
  ConversationCreateDto,
  ConversationInviteDto,
  ConversationMemberDto,
  ConversationUpdateDto,
  MessageCreateDto,
  MessageEditDto,
  MessageQueryDto,
  MuteDto,
  PageQueryDto,
  RequestListQueryDto,
} from './dto.js';

const EDIT_WINDOW_MINUTES = 15;
const MAX_GROUP_MEMBERS = 250;
const INVITE_DAYS = 14;

interface ConversationRow {
  id: string;
  created_by: string;
  event_id: string | null;
  kind: string;
  title: string | null;
  description: string | null;
  avatar_media_id: string | null;
  last_message_seq: string;
  is_organiser_only: boolean;
  archived_at: Date | null;
  created_at: Date;
  updated_at: Date;
  last_read_seq: string;
  muted_until: Date | null;
  notification_level: string;
  member_archived_at: Date | null;
  member_role: string;
}

interface MemberRow {
  conversation_id: string;
  user_id: string;
  role: string;
  joined_at: Date;
  left_at: Date | null;
  last_read_seq: string;
  last_delivered_seq: string;
  archived_at: Date | null;
  muted_until: Date | null;
  notification_level: string;
}

interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  seq: string;
  client_message_id: string;
  kind: string;
  body: string | null;
  reply_to_id: string | null;
  created_at: Date;
  edited_at: Date | null;
  deleted_at: Date | null;
  moderation_state: string;
}

interface AttachmentRow {
  message_id: string;
  media_id: string;
  content_type: string;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  moderation_state: string;
}

interface ChannelRow {
  id: string;
  conversation_id: string | null;
  event_id: string | null;
  club_id: string | null;
  crew_id: string | null;
}

interface RequestRow {
  id: string;
  conversation_id: string;
  requester_id: string;
  recipient_id: string;
  state: string;
  created_at: Date;
  title: string | null;
  preview: string | null;
}

@Injectable()
export class MessagingService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(ProfileSummaryService) private readonly profiles: ProfileSummaryService,
    @Inject(MediaService) private readonly media: MediaService,
    @Inject(CommunityAccessService) private readonly access: CommunityAccessService,
    @Inject(ModerationService) private readonly moderation: ModerationService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(RealtimePublisher) private readonly realtime: RealtimePublisher,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  // ------------------------------------------------------------- membership

  private async conversation(conversationId: string, userId: string): Promise<ConversationRow> {
    const result = await this.database.query<ConversationRow>(
      `SELECT c.id, c.created_by, c.event_id, c.kind, c.title, c.description,
              c.avatar_media_id, c.last_message_seq, c.is_organiser_only,
              c.archived_at, c.created_at, c.updated_at,
              COALESCE(cm.last_read_seq, 0)::text AS last_read_seq,
              cm.muted_until, COALESCE(cm.notification_level, 'all') AS notification_level,
              cm.archived_at AS member_archived_at,
              COALESCE(cm.role, 'member') AS member_role
         FROM conversation c
         LEFT JOIN conversation_member cm
           ON cm.conversation_id = c.id AND cm.user_id = $2 AND cm.left_at IS NULL
        WHERE c.id = $1`,
      [conversationId, userId],
    );
    const row = result.rows[0];
    if (!row) throw Errors.notFound('Conversation not found');
    if (!row.last_read_seq) row.last_read_seq = '0';
    if (!row.member_role) row.member_role = 'member';
    return row;
  }

  private async member(
    conversationId: string,
    userId: string,
    client?: PoolClient,
  ): Promise<MemberRow | null> {
    const db = (client ?? this.database) as unknown as {
      query<T>(text: string, values?: readonly unknown[]): Promise<{ rows: T[] }>;
    };
    const result = await db.query<MemberRow>(
      `SELECT conversation_id, user_id, role, joined_at, left_at,
              last_read_seq::text, last_delivered_seq::text, archived_at,
              muted_until, notification_level
         FROM conversation_member
        WHERE conversation_id = $1 AND user_id = $2 AND left_at IS NULL`,
      [conversationId, userId],
    );
    return result.rows[0] ?? null;
  }

  private async linkedChannel(conversationId: string): Promise<ChannelRow | null> {
    const result = await this.database.query<ChannelRow>(
      `SELECT id, conversation_id, event_id, club_id, crew_id
         FROM community_channel WHERE conversation_id = $1`,
      [conversationId],
    );
    return result.rows[0] ?? null;
  }

  private async canAccessEvent(eventId: string, userId: string): Promise<boolean> {
    return this.access.canAccessEventChannel(eventId, userId);
  }

  /**
   * Managed conversations (club, crew and event) are governed by the community
   * permission system, not by a stale membership row. A permitted member is
   * added lazily; a removed member is denied even if a row survived.
   */
  private async ensureAccess(
    conversationId: string,
    userId: string,
  ): Promise<{ conversation: ConversationRow; member: MemberRow }> {
    const conversation = await this.conversation(conversationId, userId);
    const linked = await this.linkedChannel(conversationId);
    if (linked) {
      try {
        await this.access.requireChannelAccess(linked.id, userId);
        const existing = await this.member(conversationId, userId);
        if (existing) return { conversation, member: existing };
        const inserted = await this.database.query<MemberRow>(
          `INSERT INTO conversation_member (conversation_id, user_id, role)
           VALUES ($1, $2, 'member')
           ON CONFLICT (conversation_id, user_id)
           DO UPDATE SET left_at = NULL
           RETURNING conversation_id, user_id, role, joined_at, left_at,
                     last_read_seq::text, last_delivered_seq::text, archived_at,
                     muted_until, notification_level`,
          [conversationId, userId],
        );
        return { conversation, member: inserted.rows[0]! };
      } catch (error) {
        if (error instanceof AppError && error.statusCode === 403) {
          throw Errors.forbidden('You no longer have access to this conversation');
        }
        throw error;
      }
    }
    if (conversation.event_id && (await this.canAccessEvent(conversation.event_id, userId))) {
      const existing = await this.member(conversationId, userId);
      if (existing) return { conversation, member: existing };
      const inserted = await this.database.query<MemberRow>(
        `INSERT INTO conversation_member (conversation_id, user_id, role)
         VALUES ($1, $2, 'member')
         ON CONFLICT (conversation_id, user_id)
         DO UPDATE SET left_at = NULL
         RETURNING conversation_id, user_id, role, joined_at, left_at,
                   last_read_seq::text, last_delivered_seq::text, archived_at,
                   muted_until, notification_level`,
        [conversationId, userId],
      );
      return { conversation, member: inserted.rows[0]! };
    }
    const member = await this.member(conversationId, userId);
    if (!member) throw Errors.notFound('Conversation not found');
    if (conversation.kind === 'direct') {
      const other = await this.database.query<{ user_id: string }>(
        `SELECT user_id FROM conversation_member
          WHERE conversation_id = $1 AND user_id <> $2::uuid AND left_at IS NULL
          LIMIT 1`,
        [conversationId, userId],
      );
      if (other.rows[0] && (await this.blocked(userId, other.rows[0].user_id))) {
        throw Errors.forbidden('This conversation is unavailable because one member blocked the other');
      }
    }
    return { conversation, member };
  }

  private async requireManage(
    conversation: ConversationRow,
    userId: string,
  ): Promise<void> {
    if (conversation.member_role === 'owner' || conversation.member_role === 'admin') {
      return;
    }
    const linked = await this.linkedChannel(conversation.id);
    if (linked?.club_id) {
      if (await this.access.hasPermission(linked.club_id, userId, 'club.channels.manage')) {
        return;
      }
    }
    if (linked?.crew_id) {
      const crew = await this.database.query<{ role: string }>(
        `SELECT role FROM crew_member
          WHERE crew_id = $1 AND user_id = $2 AND status = 'active'`,
        [linked.crew_id, userId],
      );
      if (crew.rows[0]?.role === 'leader') return;
    }
    if (conversation.event_id) {
      const event = await this.database.query<{ organiser_id: string; club_id: string | null }>(
        'SELECT organiser_id, club_id FROM event WHERE id = $1',
        [conversation.event_id],
      );
      const row = event.rows[0];
      if (row?.organiser_id === userId) return;
      if (row?.club_id && (await this.access.hasPermission(row.club_id, userId, 'club.events.manage'))) {
        return;
      }
    }
    throw Errors.forbidden('Only a conversation administrator may do that');
  }

  private async recipients(conversationId: string): Promise<string[]> {
    const result = await this.database.query<{ user_id: string }>(
      `SELECT user_id FROM conversation_member
        WHERE conversation_id = $1 AND left_at IS NULL`,
      [conversationId],
    );
    return result.rows.map((row) => row.user_id);
  }

  private async blocked(a: string, b: string): Promise<boolean> {
    const result = await this.database.query(
      `SELECT 1 FROM block
        WHERE (blocker_id = $1 AND blocked_id = $2)
           OR (blocker_id = $2 AND blocked_id = $1)`,
      [a, b],
    );
    return result.rows.length > 0;
  }

  // ------------------------------------------------------------ conversations

  async list(userId: string, query: PageQueryDto & { archived?: boolean }) {
    const limit = clampLimit(query.limit, 50);
    const lastCursor = decodeCursor(query.cursor, 2);
    const archived = query.archived === true;
    const values: unknown[] = [userId, archived];
    const cursorClause = lastCursor
      ? 'AND (c.updated_at, c.id) < ($3::timestamptz, $4::uuid)'
      : '';
    if (lastCursor) values.push(lastCursor[0], lastCursor[1]);
    values.push(limit + 1);
    const result = await this.database.query<ConversationRow & { last_preview: string | null }>(
      `SELECT c.id, c.created_by, c.event_id, c.kind, c.title, c.description,
              c.avatar_media_id, c.last_message_seq, c.is_organiser_only,
              c.archived_at, c.created_at, c.updated_at,
              cm.last_read_seq::text, cm.muted_until, cm.notification_level,
              cm.archived_at AS member_archived_at, cm.role AS member_role,
              (SELECT CASE m.kind
                        WHEN 'text' THEN m.body
                        WHEN 'image' THEN '[image]'
                        WHEN 'video' THEN '[video]'
                        ELSE NULL
                      END
                 FROM message m
                WHERE m.conversation_id = c.id AND m.deleted_at IS NULL
                ORDER BY m.seq DESC LIMIT 1) AS last_preview
         FROM conversation_member cm
         JOIN conversation c ON c.id = cm.conversation_id
        WHERE cm.user_id = $1 AND cm.left_at IS NULL
          AND (($2 = true AND cm.archived_at IS NOT NULL)
            OR ($2 = false AND cm.archived_at IS NULL))
          ${cursorClause}
        ORDER BY c.updated_at DESC, c.id DESC
        LIMIT $${String(values.length)}`,
      values,
    );
    const rows = result.rows.slice(0, limit);
    const data = await Promise.all(
      rows.map((row) => this.toConversation(row, userId, row.last_preview)),
    );
    return {
      data,
      page: {
        next_cursor:
          rows.length > 0
            ? encodeCursor([rows[rows.length - 1]!.updated_at.toISOString(), rows[rows.length - 1]!.id])
            : null,
        has_more: result.rows.length > limit,
        limit,
      },
    };
  }

  private async toConversation(
    row: ConversationRow,
    userId: string,
    lastPreview: string | null,
  ) {
    const memberResult = await this.database.query<{
      user_id: string;
      role: string;
      last_read_seq: string;
    }>(
      `SELECT user_id, role, last_read_seq::text
         FROM conversation_member
        WHERE conversation_id = $1 AND left_at IS NULL
        ORDER BY joined_at, user_id
        LIMIT 250`,
      [row.id],
    );
    const summaries = await this.profiles.summaries(
      memberResult.rows.map((member) => member.user_id),
      this.config.appOrigin,
    );
    const unread = Math.max(0, Number(row.last_message_seq) - Number(row.last_read_seq));
    return {
      id: row.id,
      kind: row.kind,
      title: row.title,
      description: row.description,
      avatar_url: await this.media.urlIfReady(row.avatar_media_id),
      members: memberResult.rows.map((member) => ({
        ...(summaries.get(member.user_id) ?? {
          user_id: member.user_id,
          username: '',
          display_name: '',
          avatar_url: null,
          verified_professional: false,
        }),
        role: member.role,
      })),
      member_count: memberResult.rows.length,
      unread_count: unread,
      last_message_seq: Number(row.last_message_seq),
      last_read_seq: Number(row.last_read_seq),
      last_message_preview: lastPreview,
      muted_until: row.muted_until?.toISOString() ?? null,
      notification_level: row.notification_level,
      archived: row.member_archived_at !== null,
      is_organiser_only: row.is_organiser_only,
      created_at: row.created_at.toISOString(),
      updated_at: row.updated_at.toISOString(),
      viewer_role: row.member_role,
      viewer: userId,
    };
  }

  async get(userId: string, conversationId: string) {
    const { conversation } = await this.ensureAccess(conversationId, userId);
    const preview = await this.database.query<{ preview: string | null }>(
      `SELECT CASE kind WHEN 'text' THEN body WHEN 'image' THEN '[image]'
                         WHEN 'video' THEN '[video]' ELSE NULL END AS preview
         FROM message WHERE conversation_id = $1 AND deleted_at IS NULL
        ORDER BY seq DESC LIMIT 1`,
      [conversationId],
    );
    const data = await this.toConversation(conversation, userId, preview.rows[0]?.preview ?? null);
    const active = await this.database.query<{ user_id: string }>(
      `SELECT user_id FROM conversation_member
        WHERE conversation_id = $1 AND left_at IS NULL`,
      [conversationId],
    );
    return { ...data, member_count: active.rows.length };
  }

  async create(userId: string, dto: ConversationCreateDto) {
    const memberIds = [...new Set(dto.member_ids ?? [])].filter((id) => id !== userId);
    if (dto.kind === 'direct' && memberIds.length !== 1) {
      throw Errors.validation([
        { field: 'member_ids', code: 'invalid_value', message: 'direct conversations need exactly one other member' },
      ]);
    }
    if (dto.kind === 'group' && memberIds.length === 0) {
      throw Errors.validation([
        { field: 'member_ids', code: 'invalid_value', message: 'add at least one member' },
      ]);
    }
    if (memberIds.length > MAX_GROUP_MEMBERS) {
      throw Errors.validation([
        { field: 'member_ids', code: 'too_many', message: `groups support up to ${String(MAX_GROUP_MEMBERS)} members` },
      ]);
    }
    for (const id of memberIds) {
      const target = await this.database.query<{ status: string }>(
        'SELECT status FROM app_user WHERE id = $1',
        [id],
      );
      if (target.rows[0]?.status !== 'active') throw Errors.notFound('Member not found');
      if (await this.blocked(userId, id)) {
        throw Errors.forbidden('You cannot add a blocked member');
      }
    }

    if (dto.kind === 'direct') return this.createDirect(userId, memberIds[0]!, dto);
    if (dto.club_id) return this.createClubChannel(userId, dto);
    if (dto.crew_id) return this.createCrewChannel(userId, dto);
    if (dto.event_id) return this.createEventChannel(userId, dto);
    if (dto.kind === 'professional' || dto.kind === 'trainer') {
      const professional = await this.database.query(
        `SELECT 1 FROM professional_profile WHERE user_id = $1 AND status = 'verified'`,
        [userId],
      );
      if (professional.rows.length === 0) {
        throw Errors.forbidden('A verified professional profile is required');
      }
    }
    return this.createGroup(userId, dto, memberIds);
  }

  private async createDirect(userId: string, targetId: string, dto: ConversationCreateDto) {
    if (await this.blocked(userId, targetId)) {
      throw Errors.forbidden('You cannot message a blocked member');
    }
    const existing = await this.database.query<{ id: string }>(
      `SELECT c.id
         FROM conversation c
         JOIN conversation_member a ON a.conversation_id = c.id AND a.user_id = $1 AND a.left_at IS NULL
         JOIN conversation_member b ON b.conversation_id = c.id AND b.user_id = $2 AND b.left_at IS NULL
        WHERE c.kind = 'direct'
        LIMIT 1`,
      [userId, targetId],
    );
    if (existing.rows[0]) {
      const conversation = await this.ensureAccess(existing.rows[0].id, userId);
      return this.toConversation(conversation.conversation, userId, null);
    }
    const policy = await this.database.query<{ messaging_policy: string }>(
      `SELECT messaging_policy FROM profile_privacy WHERE user_id = $1`,
      [targetId],
    );
    const setting = policy.rows[0]?.messaging_policy ?? 'connections';
    if (setting === 'nobody') throw Errors.forbidden('This member does not accept messages');
    let permitted = setting === 'everyone';
    if (setting === 'connections') {
      const connection = await this.database.query(
        `SELECT 1 FROM connection
          WHERE user_a_id = least($1::uuid, $2::uuid)
            AND user_b_id = greatest($1::uuid, $2::uuid)`,
        [userId, targetId],
      );
      permitted = connection.rows.length > 0;
    }
    if (setting === 'followers') {
      const follower = await this.database.query(
        'SELECT 1 FROM follow WHERE follower_id = $1 AND followee_id = $2',
        [userId, targetId],
      );
      permitted = follower.rows.length > 0;
    }
    const conversationId = uuidv7();
    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO conversation (id, created_by, kind, title)
         VALUES ($1, $2, 'direct', $3)`,
        [conversationId, userId, dto.subject ?? null],
      );
      await client.query(
        `INSERT INTO conversation_member (conversation_id, user_id, role)
         VALUES ($1, $2, 'owner')`,
        [conversationId, userId],
      );
      if (!permitted) {
        await client.query(
          `INSERT INTO message_request
             (id, conversation_id, requester_id, recipient_id, state)
           VALUES ($1, $2, $3, $4, 'pending')`,
          [uuidv7(), conversationId, userId, targetId],
        );
      } else {
        await client.query(
          `INSERT INTO conversation_member (conversation_id, user_id, role)
           VALUES ($1, $2, 'member')`,
          [conversationId, targetId],
        );
      }
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'conversation.create',
          targetType: 'conversation',
          targetId: conversationId,
          after: { kind: 'direct', request: !permitted },
        },
        client,
      );
    });
    if (permitted) {
      await this.realtime.publish([userId, targetId], {
        type: 'conversation.created',
        topic: `user:${targetId}`,
        data: { conversation_id: conversationId },
      });
    } else {
      await this.notifications.notify({
        recipientIds: [targetId],
        type: 'message.request',
        subjectType: 'conversation',
        subjectId: conversationId,
        payload: { requester_id: userId },
        category: 'messages',
      });
      await this.realtime.publish([targetId], {
        type: 'message.request',
        topic: `user:${targetId}`,
        data: { conversation_id: conversationId },
      });
    }
    const conversation = await this.conversation(conversationId, userId);
    return this.toConversation(conversation, userId, null);
  }

  private async createGroup(
    userId: string,
    dto: ConversationCreateDto,
    memberIds: readonly string[],
  ) {
    const conversationId = uuidv7();
    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO conversation
           (id, created_by, kind, title, description, is_organiser_only)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          conversationId,
          userId,
          dto.kind === 'organiser' ? 'organiser' : dto.kind === 'trainer' ? 'trainer' : 'group',
          dto.subject ?? 'New conversation',
          dto.description ?? null,
          dto.kind === 'organiser' || dto.is_organiser_only === true,
        ],
      );
      await client.query(
        `INSERT INTO conversation_member (conversation_id, user_id, role)
         VALUES ($1, $2, 'owner')`,
        [conversationId, userId],
      );
      for (const memberId of memberIds) {
        await client.query(
          `INSERT INTO conversation_member (conversation_id, user_id, role)
           VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING`,
          [conversationId, memberId],
        );
      }
      await client.query(
        `INSERT INTO message
           (id, conversation_id, sender_id, seq, client_message_id, kind, body)
         VALUES ($1, $2, $3, 1, $4, 'system', $5)`,
        [uuidv7(), conversationId, userId, uuidv7(), 'Conversation created'],
      );
      await client.query(
        'UPDATE conversation SET last_message_seq = 1 WHERE id = $1',
        [conversationId],
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'conversation.create',
          targetType: 'conversation',
          targetId: conversationId,
          after: { kind: dto.kind, members: memberIds.length + 1 },
        },
        client,
      );
    });
    await this.realtime.publish([userId, ...memberIds], {
      type: 'conversation.created',
      topic: 'messaging',
      data: { conversation_id: conversationId },
    });
    return this.get(userId, conversationId);
  }

  private async requireMembershipFor(clubId: string, userId: string): Promise<void> {
    const member = await this.database.query(
      `SELECT 1 FROM club_member WHERE club_id = $1 AND user_id = $2
        AND status = 'active'`,
      [clubId, userId],
    );
    if (member.rows.length === 0) throw Errors.forbidden('Active club membership is required');
  }

  private async createClubChannel(userId: string, dto: ConversationCreateDto) {
    await this.requireMembershipFor(dto.club_id!, userId);
    const channel = await this.database.query<{ id: string; conversation_id: string | null }>(
      `SELECT id, conversation_id FROM community_channel
        WHERE club_id = $1 AND kind = 'general' ORDER BY created_at LIMIT 1`,
      [dto.club_id],
    );
    if (!channel.rows[0]?.conversation_id) {
      throw Errors.notFound('This club has no general channel');
    }
    await this.access.requireChannelAccess(channel.rows[0].id, userId);
    const inserted = await this.member(channel.rows[0].conversation_id, userId);
    if (!inserted) {
      await this.database.query(
        `INSERT INTO conversation_member (conversation_id, user_id, role)
         VALUES ($1, $2, 'member') ON CONFLICT (conversation_id, user_id)
         DO UPDATE SET left_at = NULL`,
        [channel.rows[0].conversation_id, userId],
      );
    }
    return this.get(userId, channel.rows[0].conversation_id);
  }

  private async createCrewChannel(userId: string, dto: ConversationCreateDto) {
    await this.access.requireCrewAccess(dto.crew_id!, userId);
    const channel = await this.database.query<{ id: string; conversation_id: string | null }>(
      `SELECT id, conversation_id FROM community_channel
        WHERE crew_id = $1 AND kind = 'general' ORDER BY created_at LIMIT 1`,
      [dto.crew_id],
    );
    if (!channel.rows[0]?.conversation_id) {
      throw Errors.notFound('This crew has no general channel');
    }
    await this.access.requireChannelAccess(channel.rows[0].id, userId);
    return this.get(userId, channel.rows[0].conversation_id);
  }

  private async createEventChannel(userId: string, dto: ConversationCreateDto) {
    if (!(await this.canAccessEvent(dto.event_id!, userId))) {
      throw Errors.forbidden('Event participation is required');
    }
    const channel = await this.database.query<{ id: string; conversation_id: string | null }>(
      `SELECT id, conversation_id FROM community_channel
        WHERE event_id = $1 ORDER BY created_at LIMIT 1`,
      [dto.event_id],
    );
    if (channel.rows[0]?.conversation_id) {
      return this.get(userId, channel.rows[0].conversation_id);
    }
    const existing = await this.database.query<{ id: string }>(
      `SELECT id FROM conversation
        WHERE event_id = $1 AND kind = 'event'
        ORDER BY created_at LIMIT 1`,
      [dto.event_id],
    );
    if (existing.rows[0]) {
      return this.get(userId, existing.rows[0].id);
    }
    const event = await this.database.query<{ title: string; organiser_id: string }>(
      'SELECT title, organiser_id FROM event WHERE id = $1',
      [dto.event_id],
    );
    if (!event.rows[0]) throw Errors.notFound('Event not found');
    const conversationId = uuidv7();
    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO conversation (id, created_by, event_id, kind, title)
         VALUES ($1, $2, $3, 'event', $4)`,
        [conversationId, event.rows[0]!.organiser_id, dto.event_id, event.rows[0]!.title],
      );
      await client.query(
        `INSERT INTO conversation_member (conversation_id, user_id, role)
         VALUES ($1, $2, 'owner') ON CONFLICT DO NOTHING`,
        [conversationId, event.rows[0]!.organiser_id],
      );
      if (event.rows[0]!.organiser_id !== userId) {
        await client.query(
          `INSERT INTO conversation_member (conversation_id, user_id, role)
           VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING`,
          [conversationId, userId],
        );
      }
    });
    return this.get(userId, conversationId);
  }

  // --------------------------------------------------------------- requests

  async requests(userId: string, query: RequestListQueryDto) {
    const incoming = query.direction !== 'outgoing';
    const limit = clampLimit(query.limit, 50);
    const result = await this.database.query<RequestRow>(
      `SELECT r.id, r.conversation_id, r.requester_id, r.recipient_id, r.state,
              r.created_at, c.title,
              (SELECT CASE m.kind WHEN 'text' THEN m.body WHEN 'image' THEN '[image]'
                                  WHEN 'video' THEN '[video]' ELSE NULL END
                 FROM message m WHERE m.conversation_id = c.id AND m.deleted_at IS NULL
                ORDER BY m.seq LIMIT 1) AS preview
         FROM message_request r
         JOIN conversation c ON c.id = r.conversation_id
        WHERE ${incoming ? 'r.recipient_id' : 'r.requester_id'} = $1
          AND r.state IN ('pending', 'accepted', 'declined', 'expired')
        ORDER BY r.created_at DESC
        LIMIT $2`,
      [userId, limit],
    );
    const summaries = await this.profiles.summaries(
      [...new Set(result.rows.flatMap((row) => [row.requester_id, row.recipient_id]))],
      this.config.appOrigin,
    );
    return {
      data: result.rows.map((row) => ({
        id: row.id,
        conversation_id: row.conversation_id,
        requester: summaries.get(row.requester_id) ?? null,
        recipient: summaries.get(row.recipient_id) ?? null,
        state: row.state,
        title: row.title,
        preview: row.preview,
        created_at: row.created_at.toISOString(),
      })),
    };
  }

  async acceptRequest(userId: string, requestId: string): Promise<void> {
    const result = await this.database.query<RequestRow>(
      `SELECT id, conversation_id, requester_id, recipient_id, state, created_at,
              NULL::text AS title, NULL::text AS preview
         FROM message_request
        WHERE id = $1 AND recipient_id = $2`,
      [requestId, userId],
    );
    const request = result.rows[0];
    if (!request) throw Errors.notFound('Message request not found');
    if (request.state !== 'pending') throw Errors.conflict('request_not_pending', 'This request is no longer pending');
    if (await this.blocked(userId, request.requester_id)) {
      throw Errors.forbidden('This member is blocked');
    }
    await this.database.transaction(async (client) => {
      await client.query(
        `UPDATE message_request SET state = 'accepted', updated_at = now() WHERE id = $1`,
        [requestId],
      );
      await client.query(
        `INSERT INTO conversation_member (conversation_id, user_id, role)
         VALUES ($1, $2, 'member')
         ON CONFLICT (conversation_id, user_id) DO UPDATE SET left_at = NULL`,
        [request.conversation_id, userId],
      );
      const conversation = await client.query<{ last_message_seq: string }>(
        'SELECT last_message_seq::text FROM conversation WHERE id = $1 FOR UPDATE',
        [request.conversation_id],
      );
      const seq = Number(conversation.rows[0]?.last_message_seq ?? 0) + 1;
      await client.query(
        'UPDATE conversation SET last_message_seq = $2, updated_at = now() WHERE id = $1',
        [request.conversation_id, seq],
      );
      await client.query(
        `INSERT INTO message
           (id, conversation_id, sender_id, seq, client_message_id, kind, body)
         VALUES ($1, $2, $3, $4, $5, 'system', 'Message request accepted')`,
        [uuidv7(), request.conversation_id, userId, seq, uuidv7()],
      );
    });
    await this.realtime.publish([request.requester_id, userId], {
      type: 'message.request.accepted',
      topic: 'messaging',
      data: { conversation_id: request.conversation_id, request_id: requestId },
    });
    await this.notifySystem(request.conversation_id, request.requester_id, 'Message request accepted');
  }

  async incomingInvites(userId: string) {
    const result = await this.database.query<{
      id: string;
      conversation_id: string;
      title: string | null;
      inviter_id: string;
      expires_at: Date;
      kind: string;
    }>(
      `SELECT i.id, i.conversation_id, c.title, i.inviter_id, i.expires_at, c.kind
         FROM conversation_invite i
         JOIN conversation c ON c.id = i.conversation_id
        WHERE i.invitee_id = $1 AND i.state = 'pending' AND i.expires_at > now()
        ORDER BY i.created_at DESC`,
      [userId],
    );
    const summaries = await this.profiles.summaries(
      result.rows.map((row) => row.inviter_id),
      this.config.appOrigin,
    );
    return {
      data: result.rows.map((row) => ({
        id: row.id,
        conversation_id: row.conversation_id,
        title: row.title,
        kind: row.kind,
        inviter: summaries.get(row.inviter_id) ?? null,
        expires_at: row.expires_at.toISOString(),
      })),
    };
  }

  async declineRequest(userId: string, requestId: string): Promise<void> {
    const result = await this.database.query<{ requester_id: string; state: string }>(
      `UPDATE message_request SET state = 'declined', updated_at = now()
        WHERE id = $1 AND recipient_id = $2 AND state = 'pending'
        RETURNING requester_id, state`,
      [requestId, userId],
    );
    if (!result.rows[0]) throw Errors.notFound('Message request not found');
    await this.realtime.publish([result.rows[0].requester_id], {
      type: 'message.request.declined',
      topic: 'messaging',
      data: { request_id: requestId },
    });
  }

  // ---------------------------------------------------------------- messages

  async messages(userId: string, conversationId: string, query: MessageQueryDto) {
    await this.ensureAccess(conversationId, userId);
    const limit = clampLimit(query.limit, 50);
    const values: unknown[] = [conversationId, userId];
    let boundary = '';
    if (query.before_seq !== undefined) {
      values.push(query.before_seq);
      boundary = `AND seq < $${String(values.length)}`;
    } else if (query.after_seq !== undefined) {
      values.push(query.after_seq);
      boundary = `AND seq > $${String(values.length)}`;
    }
    values.push(limit + 1);
    const result = await this.database.query<MessageRow>(
      `SELECT id, conversation_id, sender_id, seq::text, client_message_id, kind,
              body, reply_to_id, created_at, edited_at, deleted_at, moderation_state
         FROM message
        WHERE conversation_id = $1 AND deleted_at IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM block b
             WHERE b.blocker_id = $2 AND b.blocked_id = sender_id
          )
          ${boundary}
        ORDER BY seq ${query.after_seq !== undefined && query.before_seq === undefined ? 'ASC' : 'DESC'}
        LIMIT $${String(values.length)}`,
      values,
    );
    const rows = result.rows.slice(0, limit);
    const chronological = query.after_seq !== undefined && query.before_seq === undefined
      ? rows
      : [...rows].reverse();
    return {
      data: await this.messagePayloads(chronological, userId),
      page: {
        next_cursor: chronological.length > 0 ? String(chronological[chronological.length - 1]!.seq) : null,
        has_more: result.rows.length > limit,
        limit,
      },
    };
  }

  private async messagePayloads(rows: readonly MessageRow[], viewer?: string) {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.id);
    const reactions = await this.database.query<{
      message_id: string;
      reaction: string;
      count: string;
      viewer_reacted: boolean;
    }>(
      `SELECT message_id, reaction, count(*)::text AS count,
              COALESCE(bool_or(user_id = $2::uuid), false) AS viewer_reacted
         FROM message_reaction
        WHERE message_id = ANY($1::uuid[])
        GROUP BY message_id, reaction`,
      [ids, viewer ?? null],
    );
    const reactionsByMessage = new Map<
      string,
      { reaction: string; count: number; viewer_reacted: boolean }[]
    >();
    for (const reaction of reactions.rows) {
      const list = reactionsByMessage.get(reaction.message_id) ?? [];
      list.push({
        reaction: reaction.reaction,
        count: Number(reaction.count),
        viewer_reacted: reaction.viewer_reacted,
      });
      reactionsByMessage.set(reaction.message_id, list);
    }
    const attachments = await this.database.query<AttachmentRow>(
      `SELECT ma.message_id, m.id AS media_id, m.content_type, m.width, m.height,
              m.duration_ms, m.moderation_state
         FROM message_attachment ma
         JOIN media_asset m ON m.id = ma.media_id
        WHERE ma.message_id = ANY($1::uuid[]) AND m.status = 'ready' AND m.deleted_at IS NULL
        ORDER BY ma.message_id, ma.position`,
      [ids],
    );
    const summaries = await this.profiles.summaries(
      [...new Set(rows.map((row) => row.sender_id))],
      this.config.appOrigin,
    );
    const byMessage = new Map<string, AttachmentRow[]>();
    for (const attachment of attachments.rows) {
      const existing = byMessage.get(attachment.message_id) ?? [];
      existing.push(attachment);
      byMessage.set(attachment.message_id, existing);
    }
    return rows.map((row) => ({
      id: row.id,
      conversation_id: row.conversation_id,
      seq: Number(row.seq),
      client_message_id: row.client_message_id,
      sender: summaries.get(row.sender_id) ?? null,
      kind: row.kind,
      body: row.body,
      attachments: (byMessage.get(row.id) ?? []).map((attachment) => ({
        id: attachment.media_id,
        content_type: attachment.content_type,
        width: attachment.width,
        height: attachment.height,
        duration_ms: attachment.duration_ms,
        moderation_state: attachment.moderation_state,
        purpose: 'message',
        status: 'ready',
        url: this.media.signedUrl(attachment.media_id),
      })),
      reactions: reactionsByMessage.get(row.id) ?? [],
      reply_to_id: row.reply_to_id,
      moderation_state: row.moderation_state,
      created_at: row.created_at.toISOString(),
      edited_at: row.edited_at?.toISOString() ?? null,
      deleted_at: row.deleted_at?.toISOString() ?? null,
    }));
  }

  async send(userId: string, conversationId: string, dto: MessageCreateDto) {
    const { conversation } = await this.ensureAccess(conversationId, userId);
    if (conversation.archived_at) throw Errors.conflict('conversation_archived', 'This conversation is archived');
    if (dto.kind === 'text' && (!dto.body || dto.body.trim().length === 0)) {
      throw Errors.validation([
        { field: 'body', code: 'required', message: 'text messages need a body' },
      ]);
    }
    if (dto.kind !== 'text' && (!dto.attachment_media_ids || dto.attachment_media_ids.length === 0)) {
      throw Errors.validation([
        { field: 'attachment_media_ids', code: 'required', message: 'attach at least one image or video' },
      ]);
    }
    if (dto.body) {
      const screening = this.moderation.screenText(dto.body);
      if (screening.state === 'rejected') {
        throw new AppError(422, 'content_rejected', 'This message is not allowed');
      }
    }
    if (dto.reply_to_id) {
      const reply = await this.database.query(
        'SELECT 1 FROM message WHERE id = $1 AND conversation_id = $2 AND deleted_at IS NULL',
        [dto.reply_to_id, conversationId],
      );
      if (reply.rows.length === 0) throw Errors.validation([
        { field: 'reply_to_id', code: 'invalid_value', message: 'reply target is not in this conversation' },
      ]);
    }
    const attachments = dto.attachment_media_ids ?? [];
    if (attachments.length > 0) {
      await this.moderation.assertPublishable(userId, '', attachments);
      const types = await this.database.query<{ id: string; content_type: string }>(
        'SELECT id, content_type FROM media_asset WHERE id = ANY($1::uuid[])',
        [attachments],
      );
      for (const asset of types.rows) {
        const expected = dto.kind === 'video' ? 'video/' : 'image/';
        if (!asset.content_type.startsWith(expected)) {
          throw Errors.validation([
            { field: 'attachment_media_ids', code: 'invalid_value', message: `a ${dto.kind} message needs matching media` },
          ]);
        }
      }
    }
    const linked = await this.linkedChannel(conversationId);
    if (linked?.club_id) {
      const membership = await this.access.membership(linked.club_id, userId);
      if (!membership || membership.status !== 'active') {
        throw Errors.forbidden('Active club membership is required');
      }
    }

    let message: MessageRow;
    try {
      message = await this.database.transaction(async (client) => {
        const seqResult = await client.query<{ last_message_seq: string }>(
          `UPDATE conversation SET last_message_seq = last_message_seq + 1, updated_at = now()
            WHERE id = $1 RETURNING last_message_seq::text`,
          [conversationId],
        );
        const seq = seqResult.rows[0]!.last_message_seq;
        const inserted = await client.query<MessageRow>(
          `INSERT INTO message
             (id, conversation_id, sender_id, seq, client_message_id, kind, body,
              reply_to_id, moderation_state)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'not_required')
           RETURNING id, conversation_id, sender_id, seq::text, client_message_id, kind,
                     body, reply_to_id, created_at, edited_at, deleted_at, moderation_state`,
          [
            uuidv7(),
            conversationId,
            userId,
            seq,
            dto.client_message_id,
            dto.kind,
            dto.body?.trim() ?? null,
            dto.reply_to_id ?? null,
          ],
        );
        const insertedMessage = inserted.rows[0]!;
        for (const [position, mediaId] of (dto.attachment_media_ids ?? []).entries()) {
          await client.query(
            `INSERT INTO message_attachment (id, message_id, media_id, position)
             VALUES ($1, $2, $3, $4)`,
            [uuidv7(), insertedMessage.id, mediaId, position],
          );
          await client.query(
            `INSERT INTO media_usage (id, media_id, owner_type, owner_id)
             VALUES ($1, $2, 'message', $3)
             ON CONFLICT (media_id, owner_type, owner_id) DO NOTHING`,
            [uuidv7(), mediaId, insertedMessage.id],
          );
        }
        await client.query(
          `UPDATE conversation_member
              SET last_read_seq = greatest(last_read_seq, $3::bigint),
                  last_delivered_seq = greatest(last_delivered_seq, $3::bigint),
                  updated_at = now()
            WHERE conversation_id = $1 AND user_id = $2`,
          [conversationId, userId, seq],
        );
        await this.audit.record(
          {
            actorType: 'member',
            actorId: userId,
            action: 'message.create',
            targetType: 'conversation',
            targetId: conversationId,
            after: { message_id: insertedMessage.id, seq, kind: dto.kind },
          },
          client,
        );
        return insertedMessage;
      });
    } catch (error: unknown) {
      if (typeof error === 'object' && error !== null && 'code' in error && (error as { code: string }).code === '23505') {
        const existing = await this.database.query<MessageRow>(
          `SELECT id, conversation_id, sender_id, seq::text, client_message_id, kind,
                  body, reply_to_id, created_at, edited_at, deleted_at, moderation_state
             FROM message
            WHERE conversation_id = $1 AND sender_id = $2 AND client_message_id = $3`,
          [conversationId, userId, dto.client_message_id],
        );
        if (!existing.rows[0]) throw error;
        message = existing.rows[0];
      } else {
        throw error;
      }
    }

    const recipients: string[] = [];
    for (const id of (await this.recipients(conversationId)).filter((member) => member !== userId)) {
      if (!(await this.blocked(userId, id))) recipients.push(id);
    }
    const preview = dto.kind === 'text' ? dto.body?.slice(0, 120) ?? '' : `[${dto.kind}]`;
    await this.notifications.notify({
      recipientIds: recipients,
      type: 'message.new',
      subjectType: 'message',
      subjectId: message.id,
      payload: {
        conversation_id: conversationId,
        message_id: message.id,
        sender_id: userId,
        seq: Number(message.seq),
      },
      preview,
      category: 'messages',
    });
    const payload = (await this.messagePayloads([message], userId))[0];
    await this.realtime.publish([userId, ...recipients], {
      type: 'message.created',
      topic: `conversation:${conversationId}`,
      seq: Number(message.seq),
      data: { conversation_id: conversationId, message: payload },
    });
    return payload;
  }

  async edit(userId: string, messageId: string, dto: MessageEditDto) {
    const result = await this.database.query<MessageRow & { age_minutes: number }>(
      `SELECT m.id, m.conversation_id, m.sender_id, m.seq::text, m.client_message_id,
              m.kind, m.body, m.reply_to_id, m.created_at, m.edited_at, m.deleted_at,
              m.moderation_state,
              EXTRACT(EPOCH FROM (now() - m.created_at)) / 60 AS age_minutes
         FROM message m WHERE m.id = $1`,
      [messageId],
    );
    const message = result.rows[0];
    if (!message) throw Errors.notFound('Message not found');
    await this.ensureAccess(message.conversation_id, userId);
    if (message.sender_id !== userId) throw Errors.forbidden('You can only edit your own messages');
    if (message.deleted_at) throw Errors.conflict('message_deleted', 'This message was deleted');
    if (message.kind !== 'text') throw Errors.conflict('message_not_editable', 'Only text messages can be edited');
    if (Number(message.age_minutes) > EDIT_WINDOW_MINUTES) {
      throw Errors.conflict('edit_window_closed', `Messages can be edited for ${String(EDIT_WINDOW_MINUTES)} minutes`);
    }
    const screening = this.moderation.screenText(dto.body);
    if (screening.state === 'rejected') {
      throw new AppError(422, 'content_rejected', 'This message is not allowed');
    }
    const updated = await this.database.query<MessageRow>(
      `UPDATE message SET body = $2, edited_at = now(), updated_at = now()
        WHERE id = $1
        RETURNING id, conversation_id, sender_id, seq::text, client_message_id, kind,
                  body, reply_to_id, created_at, edited_at, deleted_at, moderation_state`,
      [messageId, dto.body.trim()],
    );
    const payload = (await this.messagePayloads([updated.rows[0]!], userId))[0];
    await this.broadcastConversation(message.conversation_id, userId, {
      type: 'message.updated',
      data: { conversation_id: message.conversation_id, message: payload },
    });
    return payload;
  }

  async delete(userId: string, messageId: string): Promise<void> {
    const result = await this.database.query<MessageRow>(
      'SELECT id, conversation_id, sender_id, seq::text, client_message_id, kind, body, reply_to_id, created_at, edited_at, deleted_at, moderation_state FROM message WHERE id = $1',
      [messageId],
    );
    const message = result.rows[0];
    if (!message) throw Errors.notFound('Message not found');
    await this.ensureAccess(message.conversation_id, userId);
    if (message.sender_id !== userId) throw Errors.forbidden('You can only delete your own messages');
    await this.database.query(
      `UPDATE message SET deleted_at = now(), deleted_by = $2, updated_at = now()
        WHERE id = $1`,
      [messageId, userId],
    );
    await this.broadcastConversation(message.conversation_id, userId, {
      type: 'message.deleted',
      seq: Number(message.seq),
      data: { conversation_id: message.conversation_id, message_id: messageId },
    });
  }

  async react(userId: string, messageId: string, reaction: string): Promise<void> {
    const message = await this.database.query<{ conversation_id: string; deleted_at: Date | null }>(
      'SELECT conversation_id, deleted_at FROM message WHERE id = $1',
      [messageId],
    );
    if (!message.rows[0]) throw Errors.notFound('Message not found');
    if (message.rows[0].deleted_at) throw Errors.conflict('message_deleted', 'This message was deleted');
    await this.ensureAccess(message.rows[0].conversation_id, userId);
    await this.database.query(
      `INSERT INTO message_reaction (message_id, user_id, reaction)
       VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [messageId, userId, reaction],
    );
    await this.broadcastConversation(message.rows[0].conversation_id, userId, {
      type: 'message.reaction',
      data: { message_id: messageId, user_id: userId, reaction, added: true },
    });
  }

  async unreact(userId: string, messageId: string, reaction: string): Promise<void> {
    const message = await this.database.query<{ conversation_id: string }>(
      'SELECT conversation_id FROM message WHERE id = $1',
      [messageId],
    );
    if (!message.rows[0]) throw Errors.notFound('Message not found');
    await this.ensureAccess(message.rows[0].conversation_id, userId);
    await this.database.query(
      'DELETE FROM message_reaction WHERE message_id = $1 AND user_id = $2 AND reaction = $3',
      [messageId, userId, reaction],
    );
    await this.broadcastConversation(message.rows[0].conversation_id, userId, {
      type: 'message.reaction',
      data: { message_id: messageId, user_id: userId, reaction, added: false },
    });
  }

  async read(userId: string, conversationId: string, seq: number) {
    await this.ensureAccess(conversationId, userId);
    const result = await this.database.query<{ last_read_seq: string }>(
      `UPDATE conversation_member
          SET last_read_seq = greatest(last_read_seq, $3::bigint),
              last_delivered_seq = greatest(last_delivered_seq, $3::bigint),
              updated_at = now()
        WHERE conversation_id = $1 AND user_id = $2 AND left_at IS NULL
        RETURNING last_read_seq::text`,
      [conversationId, userId, seq],
    );
    const value = result.rows[0]?.last_read_seq;
    if (!value) throw Errors.notFound('Conversation not found');
    await this.broadcastConversation(conversationId, userId, {
      type: 'conversation.read',
      data: { conversation_id: conversationId, user_id: userId, last_read_seq: Number(value) },
    });
    return { last_read_seq: Number(value) };
  }

  async delivered(userId: string, conversationId: string, seq: number) {
    await this.ensureAccess(conversationId, userId);
    const result = await this.database.query<{ last_delivered_seq: string }>(
      `UPDATE conversation_member
          SET last_delivered_seq = greatest(last_delivered_seq, $3::bigint), updated_at = now()
        WHERE conversation_id = $1 AND user_id = $2 AND left_at IS NULL
        RETURNING last_delivered_seq::text`,
      [conversationId, userId, seq],
    );
    if (!result.rows[0]) throw Errors.notFound('Conversation not found');
    return { last_delivered_seq: Number(result.rows[0].last_delivered_seq) };
  }

  async mute(userId: string, conversationId: string, dto: MuteDto) {
    await this.ensureAccess(conversationId, userId);
    const until = dto.muted
      ? new Date(Date.now() + (dto.minutes ?? 480) * 60_000)
      : null;
    const result = await this.database.query<{ muted_until: Date | null; notification_level: string }>(
      `UPDATE conversation_member
          SET muted_until = $3,
              notification_level = COALESCE($4, notification_level),
              updated_at = now()
        WHERE conversation_id = $1 AND user_id = $2 AND left_at IS NULL
        RETURNING muted_until, notification_level`,
      [conversationId, userId, until, dto.notification_level ?? null],
    );
    if (!result.rows[0]) throw Errors.notFound('Conversation not found');
    return {
      muted_until: result.rows[0].muted_until?.toISOString() ?? null,
      notification_level: result.rows[0].notification_level,
    };
  }

  async archive(userId: string, conversationId: string, archived: boolean) {
    await this.ensureAccess(conversationId, userId);
    await this.database.query(
      `UPDATE conversation_member SET archived_at = $3, updated_at = now()
        WHERE conversation_id = $1 AND user_id = $2`,
      [conversationId, userId, archived ? new Date() : null],
    );
  }

  // ---------------------------------------------------------- administration

  async update(userId: string, conversationId: string, dto: ConversationUpdateDto) {
    const { conversation } = await this.ensureAccess(conversationId, userId);
    await this.requireManage(conversation, userId);
    if (dto.avatar_media_id) {
      const owned = await this.media.ownsReadyMedia(userId, dto.avatar_media_id);
      if (!owned) throw Errors.validation([
        { field: 'avatar_media_id', code: 'invalid_value', message: 'avatar media must be yours and ready' },
      ]);
    }
    const fields: string[] = [];
    const values: unknown[] = [conversationId];
    if (dto.subject !== undefined) {
      values.push(dto.subject);
      fields.push(`title = $${String(values.length)}`);
    }
    if (dto.description !== undefined) {
      values.push(dto.description);
      fields.push(`description = $${String(values.length)}`);
    }
    if (dto.avatar_media_id !== undefined) {
      values.push(dto.avatar_media_id);
      fields.push(`avatar_media_id = $${String(values.length)}`);
    }
    if (fields.length === 0) return this.get(userId, conversationId);
    fields.push('updated_at = now()');
    await this.database.query(
      `UPDATE conversation SET ${fields.join(', ')} WHERE id = $1`,
      values,
    );
    await this.broadcastConversation(conversationId, userId, {
      type: 'conversation.updated',
      data: { conversation_id: conversationId },
    });
    return this.get(userId, conversationId);
  }

  async members(userId: string, conversationId: string) {
    await this.ensureAccess(conversationId, userId);
    const result = await this.database.query<MemberRow>(
      `SELECT conversation_id, user_id, role, joined_at, left_at,
              last_read_seq::text, last_delivered_seq::text, archived_at,
              muted_until, notification_level
         FROM conversation_member
        WHERE conversation_id = $1 AND left_at IS NULL
        ORDER BY joined_at`,
      [conversationId],
    );
    const summaries = await this.profiles.summaries(
      result.rows.map((row) => row.user_id),
      this.config.appOrigin,
    );
    const invites = await this.database.query<{ id: string; invitee_id: string; expires_at: Date }>(
      `SELECT id, invitee_id, expires_at FROM conversation_invite
        WHERE conversation_id = $1 AND state = 'pending'
        ORDER BY created_at DESC`,
      [conversationId],
    );
    const inviteProfiles = await this.profiles.summaries(
      invites.rows.map((row) => row.invitee_id),
      this.config.appOrigin,
    );
    return {
      data: result.rows.map((row) => ({
        user: summaries.get(row.user_id) ?? null,
        role: row.role,
        joined_at: row.joined_at.toISOString(),
        last_read_seq: Number(row.last_read_seq),
        last_delivered_seq: Number(row.last_delivered_seq),
        muted_until: row.muted_until?.toISOString() ?? null,
      })),
      pending_invites: invites.rows.map((row) => ({
        id: row.id,
        user: inviteProfiles.get(row.invitee_id) ?? null,
        expires_at: row.expires_at.toISOString(),
      })),
    };
  }

  async addMember(userId: string, conversationId: string, dto: ConversationMemberDto) {
    const { conversation } = await this.ensureAccess(conversationId, userId);
    await this.requireManage(conversation, userId);
    if (conversation.kind === 'direct') throw Errors.conflict('direct_fixed', 'Direct conversations have two members');
    if (['club_channel', 'crew', 'event'].includes(conversation.kind)) {
      throw Errors.conflict('managed_membership', 'Membership follows the community or event');
    }
    if (await this.blocked(userId, dto.user_id)) throw Errors.forbidden('This member is blocked');
    const target = await this.database.query<{ status: string }>('SELECT status FROM app_user WHERE id = $1', [dto.user_id]);
    if (target.rows[0]?.status !== 'active') throw Errors.notFound('Member not found');
    const count = await this.database.query<{ count: string }>(
      `SELECT count(*)::text FROM conversation_member
        WHERE conversation_id = $1 AND left_at IS NULL`,
      [conversationId],
    );
    if (Number(count.rows[0]?.count ?? 0) >= MAX_GROUP_MEMBERS) {
      throw Errors.conflict('group_full', 'This group is full');
    }
    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO conversation_member (conversation_id, user_id, role)
         VALUES ($1, $2, 'member')
         ON CONFLICT (conversation_id, user_id) DO UPDATE SET left_at = NULL, archived_at = NULL`,
        [conversationId, dto.user_id],
      );
      await this.systemMessage(client, conversationId, 'A member joined');
    });
    await this.broadcastConversation(conversationId, userId, {
      type: 'conversation.member.added',
      data: { conversation_id: conversationId, user_id: dto.user_id },
    });
  }

  async removeMember(userId: string, conversationId: string, targetId: string) {
    const { conversation } = await this.ensureAccess(conversationId, userId);
    await this.requireManage(conversation, userId);
    const target = await this.member(conversationId, targetId);
    if (!target) throw Errors.notFound('Member not found');
    if (target.role === 'owner') throw Errors.forbidden('The owner cannot be removed');
    await this.database.transaction(async (client) => {
      await client.query(
        `UPDATE conversation_member SET left_at = now(), updated_at = now()
          WHERE conversation_id = $1 AND user_id = $2`,
        [conversationId, targetId],
      );
      await this.systemMessage(client, conversationId, 'A member left the conversation');
    });
    await this.realtime.publish([targetId], {
      type: 'conversation.removed',
      topic: `conversation:${conversationId}`,
      data: { conversation_id: conversationId },
    });
    await this.broadcastConversation(conversationId, userId, {
      type: 'conversation.member.removed',
      data: { conversation_id: conversationId, user_id: targetId },
    });
  }

  async invite(userId: string, conversationId: string, dto: ConversationInviteDto) {
    const { conversation } = await this.ensureAccess(conversationId, userId);
    await this.requireManage(conversation, userId);
    if (conversation.kind === 'direct') throw Errors.conflict('direct_fixed', 'Direct conversations have two members');
    if (await this.blocked(userId, dto.user_id)) throw Errors.forbidden('This member is blocked');
    if (await this.member(conversationId, dto.user_id)) {
      throw Errors.conflict('already_member', 'This member is already in the conversation');
    }
    const expires = new Date(Date.now() + (dto.expires_days ?? INVITE_DAYS) * 86_400_000);
    const invite = await this.database.query<{ id: string }>(
      `INSERT INTO conversation_invite
         (id, conversation_id, inviter_id, invitee_id, expires_at)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (conversation_id, invitee_id) WHERE state = 'pending'
       DO UPDATE SET expires_at = EXCLUDED.expires_at
       RETURNING id`,
      [uuidv7(), conversationId, userId, dto.user_id, expires],
    );
    await this.notifications.notify({
      recipientIds: [dto.user_id],
      type: 'conversation.invite',
      subjectType: 'conversation',
      subjectId: conversationId,
      payload: { invite_id: invite.rows[0]!.id, inviter_id: userId },
      category: 'messages',
    });
    await this.realtime.publish([dto.user_id], {
      type: 'conversation.invite',
      topic: 'messaging',
      data: { conversation_id: conversationId, invite_id: invite.rows[0]!.id },
    });
    return { id: invite.rows[0]!.id, expires_at: expires.toISOString() };
  }

  async acceptInvite(userId: string, inviteId: string) {
    const result = await this.database.query<{
      conversation_id: string;
      inviter_id: string;
      state: string;
      expires_at: Date;
    }>(
      `SELECT conversation_id, inviter_id, state, expires_at
         FROM conversation_invite WHERE id = $1 AND invitee_id = $2`,
      [inviteId, userId],
    );
    const invite = result.rows[0];
    if (!invite) throw Errors.notFound('Invitation not found');
    if (invite.state !== 'pending' || invite.expires_at.getTime() <= Date.now()) {
      throw Errors.conflict('invite_expired', 'This invitation is no longer valid');
    }
    await this.database.transaction(async (client) => {
      await client.query(
        `UPDATE conversation_invite SET state = 'accepted', updated_at = now() WHERE id = $1`,
        [inviteId],
      );
      await client.query(
        `INSERT INTO conversation_member (conversation_id, user_id, role)
         VALUES ($1, $2, 'member')
         ON CONFLICT (conversation_id, user_id) DO UPDATE SET left_at = NULL, archived_at = NULL`,
        [invite.conversation_id, userId],
      );
      await this.systemMessage(client, invite.conversation_id, 'A member joined');
    });
    await this.broadcastConversation(invite.conversation_id, userId, {
      type: 'conversation.member.added',
      data: { conversation_id: invite.conversation_id, user_id: userId },
    });
    return { conversation_id: invite.conversation_id };
  }

  async declineInvite(userId: string, inviteId: string): Promise<void> {
    const result = await this.database.query(
      `UPDATE conversation_invite SET state = 'declined', updated_at = now()
        WHERE id = $1 AND invitee_id = $2 AND state = 'pending'`,
      [inviteId, userId],
    );
    if (result.rowCount === 0) throw Errors.notFound('Invitation not found');
  }

  async setRole(userId: string, conversationId: string, targetId: string, role: string) {
    const { conversation } = await this.ensureAccess(conversationId, userId);
    if (conversation.member_role !== 'owner') {
      throw Errors.forbidden('Only the conversation owner can change roles');
    }
    const target = await this.member(conversationId, targetId);
    if (!target) throw Errors.notFound('Member not found');
    if (target.role === 'owner') throw Errors.forbidden('The owner role cannot be changed');
    await this.database.query(
      `UPDATE conversation_member SET role = $3, updated_at = now()
        WHERE conversation_id = $1 AND user_id = $2`,
      [conversationId, targetId, role],
    );
    await this.broadcastConversation(conversationId, userId, {
      type: 'conversation.member.role',
      data: { conversation_id: conversationId, user_id: targetId, role },
    });
  }

  async leave(userId: string, conversationId: string): Promise<void> {
    const { conversation, member } = await this.ensureAccess(conversationId, userId);
    if (conversation.kind === 'direct') {
      throw Errors.conflict('direct_cannot_leave', 'Archive a direct conversation instead of leaving it');
    }
    if (['club_channel', 'crew', 'event'].includes(conversation.kind)) {
      throw Errors.conflict('managed_membership', 'Leave the club, crew or event instead');
    }
    await this.database.transaction(async (client) => {
      if (member.role === 'owner') {
        const next = await client.query<{ user_id: string }>(
          `SELECT user_id FROM conversation_member
            WHERE conversation_id = $1 AND left_at IS NULL AND user_id <> $2
            ORDER BY CASE role WHEN 'admin' THEN 0 ELSE 1 END, joined_at
            LIMIT 1`,
          [conversationId, userId],
        );
        if (next.rows[0]) {
          await client.query(
            `UPDATE conversation_member SET role = 'owner', updated_at = now()
              WHERE conversation_id = $1 AND user_id = $2`,
            [conversationId, next.rows[0].user_id],
          );
        } else {
          await client.query(
            'UPDATE conversation SET archived_at = now(), updated_at = now() WHERE id = $1',
            [conversationId],
          );
        }
      }
      await client.query(
        `UPDATE conversation_member SET left_at = now(), updated_at = now()
          WHERE conversation_id = $1 AND user_id = $2`,
        [conversationId, userId],
      );
      await this.systemMessage(client, conversationId, 'A member left the conversation');
    });
    await this.broadcastConversation(conversationId, userId, {
      type: 'conversation.left',
      data: { conversation_id: conversationId, user_id: userId },
    });
  }

  private async systemMessage(client: PoolClient, conversationId: string, body: string) {
    const seqResult = await client.query<{ last_message_seq: string }>(
      `UPDATE conversation SET last_message_seq = last_message_seq + 1, updated_at = now()
        WHERE id = $1 RETURNING last_message_seq::text`,
      [conversationId],
    );
    await client.query(
      `INSERT INTO message
         (id, conversation_id, sender_id, seq, client_message_id, kind, body)
       SELECT $1, $2, created_by, $3, $4, 'system', $5
         FROM conversation WHERE id = $2`,
      [uuidv7(), conversationId, seqResult.rows[0]!.last_message_seq, uuidv7(), body],
    );
  }

  private async notifySystem(conversationId: string, recipient: string, body: string) {
    await this.notifications.notify({
      recipientIds: [recipient],
      type: 'message.system',
      subjectType: 'conversation',
      subjectId: conversationId,
      payload: { conversation_id: conversationId, body },
      category: 'messages',
      dedupeKey: `system:${conversationId}`,
    });
  }

  private async broadcastConversation(
    conversationId: string,
    actorId: string,
    event: { type: string; data: Record<string, unknown>; seq?: number },
  ) {
    const recipients = await this.recipients(conversationId);
    await this.realtime.publish(recipients, {
      type: event.type,
      topic: `conversation:${conversationId}`,
      ...(event.seq !== undefined ? { seq: event.seq } : {}),
      data: { ...event.data, actor_id: actorId },
    });
  }
}
