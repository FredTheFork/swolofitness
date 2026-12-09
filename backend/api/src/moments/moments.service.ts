import { Inject, Injectable } from '@nestjs/common';
import { Database, uuidv7, type AppConfig } from '@swolo/platform';
import { AppError, Errors } from '../common/app-error.js';
import { AuditService } from '../common/audit/audit.service.js';
import { clampLimit, decodeCursor, encodeCursor } from '../common/http/pagination.js';
import { ModerationService } from '../common/moderation/moderation.service.js';
import { NotificationsService } from '../common/notifications/notifications.service.js';
import { RealtimePublisher } from '../common/realtime/realtime.publisher.js';
import { CommunityAccessService } from '../communities/community-access.service.js';
import { MediaService } from '../media/media.service.js';
import { ProfileSummaryService } from '../profiles/profile-summary.service.js';
import { APP_CONFIG } from '../tokens.js';
import type {
  MomentCommentDto,
  MomentCreateDto,
  MomentListQueryDto,
} from './moments.dto.js';

interface MomentRow {
  id: string;
  author_id: string;
  prompt_id: string | null;
  club_id: string | null;
  caption: string | null;
  capture_mode: string;
  visibility: string;
  moderation_state: string;
  captured_at: Date;
  created_at: Date;
  reaction_count: string;
  comment_count: string;
  viewer_reacted: boolean;
}

@Injectable()
export class MomentsService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(ProfileSummaryService) private readonly profiles: ProfileSummaryService,
    @Inject(MediaService) private readonly media: MediaService,
    @Inject(ModerationService) private readonly moderation: ModerationService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(RealtimePublisher) private readonly realtime: RealtimePublisher,
    @Inject(CommunityAccessService) private readonly access: CommunityAccessService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private visibility(viewer: string): string {
    return `(
      m.visibility = 'public'
      OR (m.visibility = 'private' AND m.author_id = ${viewer}::uuid)
      OR (m.author_id = ${viewer}::uuid)
      OR (m.visibility = 'followers' AND EXISTS (
          SELECT 1 FROM follow f WHERE f.follower_id = ${viewer}::uuid
            AND f.followee_id = m.author_id))
      OR (m.visibility = 'connections' AND EXISTS (
          SELECT 1 FROM connection cn
           WHERE cn.user_a_id = least(${viewer}::uuid, m.author_id)
             AND cn.user_b_id = greatest(${viewer}::uuid, m.author_id)))
      OR (m.visibility = 'club' AND m.club_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM club_member cm WHERE cm.club_id = m.club_id
            AND cm.user_id = ${viewer}::uuid AND cm.status = 'active'))
    )`;
  }

  async list(userId: string, query: MomentListQueryDto) {
    const limit = clampLimit(query.limit, 30);
    const cursor = decodeCursor(query.cursor, 2);
    const params: unknown[] = [userId];
    let club = '';
    if (query.club_id) {
      await this.access.requireMembership(query.club_id, userId);
      params.push(query.club_id);
      club = `AND m.club_id = $${String(params.length)}::uuid`;
    }
    let cursorClause = '';
    if (cursor) {
      params.push(cursor[0], cursor[1]);
      cursorClause = `AND (m.created_at, m.id) < ($${String(params.length - 1)}::timestamptz, $${String(params.length)}::uuid)`;
    }
    params.push(limit + 1);
    const result = await this.database.query<MomentRow>(
      `SELECT m.id, m.author_id, m.prompt_id, m.club_id, m.caption, m.capture_mode,
              m.visibility, m.moderation_state, m.captured_at, m.created_at,
              (SELECT count(*)::text FROM moment_reaction r WHERE r.moment_id = m.id) AS reaction_count,
              (SELECT count(*)::text FROM moment_comment c
                WHERE c.moment_id = m.id AND c.deleted_at IS NULL) AS comment_count,
              EXISTS (SELECT 1 FROM moment_reaction r WHERE r.moment_id = m.id
                      AND r.user_id = $1::uuid) AS viewer_reacted
         FROM moment m
        WHERE m.deleted_at IS NULL AND m.moderation_state <> 'rejected'
          AND (m.expires_at IS NULL OR m.expires_at > now())
          AND ${this.visibility('$1')}
          ${club}
          AND NOT EXISTS (SELECT 1 FROM block b
                          WHERE (b.blocker_id = $1 AND b.blocked_id = m.author_id)
                             OR (b.blocker_id = m.author_id AND b.blocked_id = $1))
          ${cursorClause}
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT $${String(params.length)}`,
      params,
    );
    const rows = result.rows.slice(0, limit);
    return {
      data: await this.serialize(rows),
      page: {
        next_cursor:
          rows.length > 0
            ? encodeCursor([rows[rows.length - 1]!.created_at.toISOString(), rows[rows.length - 1]!.id])
            : null,
        has_more: result.rows.length > limit,
        limit,
      },
    };
  }

  private async serialize(rows: readonly MomentRow[]) {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.id);
    const media = await this.database.query<{
      moment_id: string;
      media_id: string;
      lens: string;
      content_type: string;
      width: number | null;
      height: number | null;
      duration_ms: number | null;
    }>(
      `SELECT mm.moment_id, ma.id AS media_id, mm.lens, ma.content_type, ma.width,
              ma.height, ma.duration_ms
         FROM moment_media mm JOIN media_asset ma ON ma.id = mm.media_id
        WHERE mm.moment_id = ANY($1::uuid[]) AND ma.status = 'ready' AND ma.deleted_at IS NULL
        ORDER BY mm.moment_id, mm.position`,
      [ids],
    );
    const summaries = await this.profiles.summaries(
      [...new Set(rows.map((row) => row.author_id))],
      this.config.appOrigin,
    );
    const byMoment = new Map<string, typeof media.rows>();
    for (const item of media.rows) byMoment.set(item.moment_id, [...(byMoment.get(item.moment_id) ?? []), item]);
    return rows.map((row) => ({
      id: row.id,
      author: summaries.get(row.author_id) ?? null,
      prompt_id: row.prompt_id,
      club_id: row.club_id,
      caption: row.caption,
      capture_mode: row.capture_mode,
      visibility: row.visibility,
      media: (byMoment.get(row.id) ?? []).map((item) => ({
        id: item.media_id,
        lens: item.lens,
        content_type: item.content_type,
        width: item.width,
        height: item.height,
        duration_ms: item.duration_ms,
        url: this.media.signedUrl(item.media_id),
      })),
      reaction_count: Number(row.reaction_count),
      comment_count: Number(row.comment_count),
      viewer_reacted: row.viewer_reacted,
      captured_at: row.captured_at.toISOString(),
      created_at: row.created_at.toISOString(),
    }));
  }

  private async visible(userId: string, momentId: string): Promise<MomentRow> {
    const result = await this.database.query<MomentRow>(
      `SELECT m.id, m.author_id, m.prompt_id, m.club_id, m.caption, m.capture_mode,
              m.visibility, m.moderation_state, m.captured_at, m.created_at,
              (SELECT count(*)::text FROM moment_reaction r WHERE r.moment_id = m.id) AS reaction_count,
              (SELECT count(*)::text FROM moment_comment c
                WHERE c.moment_id = m.id AND c.deleted_at IS NULL) AS comment_count,
              EXISTS (SELECT 1 FROM moment_reaction r WHERE r.moment_id = m.id
                      AND r.user_id = $1::uuid) AS viewer_reacted
         FROM moment m
        WHERE m.id = $2 AND m.deleted_at IS NULL AND m.moderation_state <> 'rejected'
          AND (m.expires_at IS NULL OR m.expires_at > now())
          AND ${this.visibility('$1')}
          AND NOT EXISTS (SELECT 1 FROM block b
                          WHERE (b.blocker_id = $1 AND b.blocked_id = m.author_id)
                             OR (b.blocker_id = m.author_id AND b.blocked_id = $1))`,
      [userId, momentId],
    );
    if (!result.rows[0]) throw Errors.notFound('Moment not found');
    return result.rows[0];
  }

  async get(userId: string, momentId: string) {
    return (await this.serialize([await this.visible(userId, momentId)]))[0];
  }

  async create(userId: string, dto: MomentCreateDto) {
    const captured = Date.parse(dto.captured_at);
    if (Number.isNaN(captured)) throw Errors.validation([{ field: 'captured_at', code: 'invalid_value', message: 'captured_at must be a timestamp' }]);
    if (captured > Date.now() + 5 * 60_000 || captured < Date.now() - 7 * 86_400_000) {
      throw Errors.validation([{ field: 'captured_at', code: 'out_of_range', message: 'captured_at must be a recent capture time' }]);
    }
    if (dto.capture_mode === 'dual' && dto.media_ids.length !== 2) {
      throw Errors.validation([{ field: 'media_ids', code: 'invalid_value', message: 'dual capture needs front and rear media' }]);
    }
    if (new Set(dto.media_ids).size !== dto.media_ids.length) {
      throw Errors.validation([{ field: 'media_ids', code: 'invalid_value', message: 'media must be distinct' }]);
    }
    if (dto.visibility === 'club') {
      if (!dto.club_id) throw Errors.validation([{ field: 'club_id', code: 'required', message: 'club visibility needs a club' }]);
      await this.access.requireMembership(dto.club_id, userId);
    }
    if (dto.prompt_id) {
      const prompt = await this.database.query(
        `SELECT 1 FROM moment_prompt WHERE id = $1 AND active_from <= now()
          AND (active_until IS NULL OR active_until > now())`,
        [dto.prompt_id],
      );
      if (prompt.rows.length === 0) throw Errors.notFound('Prompt not found');
    }
    if (dto.location_venue_id) {
      const venue = await this.database.query('SELECT 1 FROM venue WHERE id = $1 AND is_active AND deleted_at IS NULL', [dto.location_venue_id]);
      if (venue.rows.length === 0) throw Errors.notFound('Venue not found');
    }
    const text = this.moderation.screenText(dto.caption ?? '');
    if (text.state === 'rejected') throw new AppError(422, 'content_rejected', 'This caption is not allowed');
    await this.moderation.assertPublishable(userId, dto.caption ?? '', dto.media_ids);
    const lenses =
      dto.media_lenses ??
      (dto.capture_mode === 'dual' || dto.capture_mode === 'sequential'
        ? ['front', 'rear']
        : [dto.capture_mode === 'front' ? 'front' : 'rear']);
    if (lenses.length !== dto.media_ids.length) {
      throw Errors.validation([{ field: 'media_lenses', code: 'invalid_value', message: 'one lens is required per media item' }]);
    }
    const momentId = uuidv7();
    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO moment
           (id, author_id, prompt_id, club_id, caption, capture_mode, visibility,
            moderation_state, captured_at, location_venue_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'approved', $8, $9)`,
        [
          momentId,
          userId,
          dto.prompt_id ?? null,
          dto.club_id ?? null,
          dto.caption?.trim() ?? null,
          dto.capture_mode,
          dto.visibility,
          new Date(captured),
          dto.location_venue_id ?? null,
        ],
      );
      for (const [position, mediaId] of dto.media_ids.entries()) {
        await client.query(
          `INSERT INTO moment_media (id, moment_id, media_id, lens, position)
           VALUES ($1, $2, $3, $4, $5)`,
          [uuidv7(), momentId, mediaId, lenses[position]!, position],
        );
        await client.query(
          `INSERT INTO media_usage (id, media_id, owner_type, owner_id)
           VALUES ($1, $2, 'moment', $3) ON CONFLICT DO NOTHING`,
          [uuidv7(), mediaId, momentId],
        );
      }
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'moment.create',
          targetType: 'moment',
          targetId: momentId,
          after: { capture_mode: dto.capture_mode, visibility: dto.visibility },
        },
        client,
      );
    });
    await this.realtime.publish([userId], {
      type: 'moment.created',
      topic: 'moments',
      data: { moment_id: momentId },
    });
    return this.get(userId, momentId);
  }

  async delete(userId: string, momentId: string): Promise<void> {
    const result = await this.database.query(
      'UPDATE moment SET deleted_at = now(), updated_at = now() WHERE id = $1 AND author_id = $2 AND deleted_at IS NULL',
      [momentId, userId],
    );
    if (result.rowCount === 0) throw Errors.notFound('Moment not found');
  }

  async prompt(userId: string, clubId?: string) {
    const result = await this.database.query<{
      id: string;
      text: string;
      active_from: Date;
      active_until: Date | null;
      audience: string;
    }>(
      `SELECT id, text, active_from, active_until, audience
         FROM moment_prompt
        WHERE active_from <= now() AND (active_until IS NULL OR active_until > now())
          AND (audience = 'everyone' OR ($2::uuid IS NOT NULL AND audience = 'club'))
        ORDER BY active_from DESC LIMIT 1`,
      [userId, clubId ?? null],
    );
    const row = result.rows[0];
    if (!row) return { data: null };
    return {
      data: {
        id: row.id,
        text: row.text,
        active_from: row.active_from.toISOString(),
        active_to: row.active_until?.toISOString() ?? null,
        audience: row.audience,
      },
    };
  }

  async comments(userId: string, momentId: string) {
    await this.visible(userId, momentId);
    const result = await this.database.query<{
      id: string;
      author_id: string;
      body: string;
      created_at: Date;
    }>(
      `SELECT id, author_id, body, created_at FROM moment_comment
        WHERE moment_id = $1 AND deleted_at IS NULL ORDER BY created_at ASC LIMIT 200`,
      [momentId],
    );
    const summaries = await this.profiles.summaries(
      [...new Set(result.rows.map((row) => row.author_id))],
      this.config.appOrigin,
    );
    return {
      data: result.rows.map((row) => ({
        id: row.id,
        author: summaries.get(row.author_id) ?? null,
        body: row.body,
        created_at: row.created_at.toISOString(),
      })),
    };
  }

  async comment(userId: string, momentId: string, dto: MomentCommentDto) {
    const moment = await this.visible(userId, momentId);
    const text = this.moderation.screenText(dto.body);
    if (text.state === 'rejected') throw new AppError(422, 'content_rejected', 'This comment is not allowed');
    const id = uuidv7();
    const result = await this.database.query<{ id: string; created_at: Date }>(
      `INSERT INTO moment_comment (id, moment_id, author_id, body)
       VALUES ($1, $2, $3, $4) RETURNING id, created_at`,
      [id, momentId, userId, dto.body.trim()],
    );
    if (moment.author_id !== userId) {
      await this.notifications.notify({
        recipientIds: [moment.author_id],
        type: 'moment.comment',
        subjectType: 'moment',
        subjectId: momentId,
        payload: { moment_id: momentId, comment_id: id, author_id: userId },
        preview: dto.body.slice(0, 120),
        category: 'social',
      });
    }
    return {
      id,
      moment_id: momentId,
      body: dto.body.trim(),
      created_at: result.rows[0]!.created_at.toISOString(),
    };
  }

  async react(userId: string, momentId: string, reaction: string): Promise<void> {
    await this.visible(userId, momentId);
    await this.database.query(
      `INSERT INTO moment_reaction (moment_id, user_id, reaction_type)
       VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [momentId, userId, reaction],
    );
    await this.realtime.publish([userId], {
      type: 'moment.reaction',
      topic: `moment:${momentId}`,
      data: { moment_id: momentId, reaction, added: true },
    });
  }

  async unreact(userId: string, momentId: string, reaction: string): Promise<void> {
    await this.visible(userId, momentId);
    await this.database.query(
      'DELETE FROM moment_reaction WHERE moment_id = $1 AND user_id = $2 AND reaction_type = $3',
      [momentId, userId, reaction],
    );
  }

  async deleteComment(userId: string, commentId: string): Promise<void> {
    const result = await this.database.query<{ author_id: string }>(
      'SELECT author_id FROM moment_comment WHERE id = $1 AND deleted_at IS NULL',
      [commentId],
    );
    if (!result.rows[0]) throw Errors.notFound('Comment not found');
    if (result.rows[0].author_id !== userId) throw Errors.forbidden('You can only delete your own comments');
    await this.database.query('UPDATE moment_comment SET deleted_at = now(), updated_at = now() WHERE id = $1', [commentId]);
  }
}
