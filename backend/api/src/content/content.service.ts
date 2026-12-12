import { Inject, Injectable } from '@nestjs/common';
import { Database, uuidv7, type AppConfig } from '@swolo/platform';
import { AppError, Errors } from '../common/app-error.js';
import { AuditService } from '../common/audit/audit.service.js';
import { clampLimit, decodeCursor, encodeCursor } from '../common/http/pagination.js';
import { ModerationService } from '../common/moderation/moderation.service.js';
import { NotificationsService } from '../common/notifications/notifications.service.js';
import { RealtimePublisher } from '../common/realtime/realtime.publisher.js';
import { MediaService } from '../media/media.service.js';
import { MessagingService } from '../messaging/messaging.service.js';
import { ProfileSummaryService } from '../profiles/profile-summary.service.js';
import { APP_CONFIG } from '../tokens.js';
import type {
  CommentCreateDto,
  FeedQueryDto,
  PostCreateDto,
  PostEditDto,
  ShareCreateDto,
} from './content.dto.js';

interface PostRow {
  id: string;
  author_id: string;
  club_id: string | null;
  crew_id: string | null;
  event_id: string | null;
  venue_id: string | null;
  activity_node_id: string | null;
  body: string;
  visibility: string;
  moderation_state: string;
  edited_at: Date | null;
  created_at: Date;
  comment_count: string;
  shared_count: string;
  viewer_reacted: boolean;
  viewer_saved: boolean;
}

interface MediaRow {
  post_id: string;
  media_id: string;
  content_type: string;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  moderation_state: string;
}

interface CommentRow {
  id: string;
  post_id: string;
  author_id: string;
  parent_comment_id: string | null;
  body: string;
  moderation_state: string;
  created_at: Date;
  edited_at: Date | null;
}

const EDIT_WINDOW_MINUTES = 15;

function visibilitySql(alias: string, viewer: string, includeAnonymous = false): string {
  const viewerCheck = `${viewer}::uuid`;
  const publicClause = includeAnonymous
    ? `${alias}.visibility = 'public'`
    : `((${viewerCheck} IS NOT NULL AND ${alias}.visibility = 'public')
       OR ${viewerCheck} IS NULL)`;
  return `(
    ${publicClause}
    OR (${viewerCheck} IS NOT NULL AND ${alias}.author_id = ${viewerCheck})
    OR (${viewerCheck} IS NOT NULL AND ${alias}.visibility = 'followers'
        AND EXISTS (SELECT 1 FROM follow f WHERE f.follower_id = ${viewerCheck}
                    AND f.followee_id = ${alias}.author_id))
    OR (${viewerCheck} IS NOT NULL AND ${alias}.visibility = 'connections'
        AND EXISTS (SELECT 1 FROM connection cn
                    WHERE cn.user_a_id = least(${viewerCheck}, ${alias}.author_id)
                      AND cn.user_b_id = greatest(${viewerCheck}, ${alias}.author_id)))
    OR (${viewerCheck} IS NOT NULL AND ${alias}.visibility = 'club' AND ${alias}.club_id IS NOT NULL
        AND EXISTS (SELECT 1 FROM club_member cm
                    WHERE cm.club_id = ${alias}.club_id AND cm.user_id = ${viewerCheck}
                      AND cm.status = 'active'))
    OR (${viewerCheck} IS NOT NULL AND ${alias}.visibility = 'crew' AND ${alias}.crew_id IS NOT NULL
        AND EXISTS (SELECT 1 FROM crew_member cm
                    WHERE cm.crew_id = ${alias}.crew_id AND cm.user_id = ${viewerCheck}
                      AND cm.status = 'active'))
    OR (${viewerCheck} IS NOT NULL AND ${alias}.visibility = 'event' AND ${alias}.event_id IS NOT NULL
        AND (EXISTS (SELECT 1 FROM event e WHERE e.id = ${alias}.event_id AND e.organiser_id = ${viewerCheck})
          OR EXISTS (SELECT 1 FROM event_rsvp r WHERE r.event_id = ${alias}.event_id
                     AND r.user_id = ${viewerCheck} AND r.state IN ('going','maybe'))
          OR EXISTS (SELECT 1 FROM event_attendance a WHERE a.event_id = ${alias}.event_id
                     AND a.user_id = ${viewerCheck}
                     AND a.state IN ('confirmed','checked_in'))
          OR EXISTS (SELECT 1 FROM event_invitation i WHERE i.event_id = ${alias}.event_id
                     AND i.invitee_id = ${viewerCheck} AND i.status = 'accepted')))
  )`;
}

@Injectable()
export class ContentService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(ProfileSummaryService) private readonly profiles: ProfileSummaryService,
    @Inject(MediaService) private readonly media: MediaService,
    @Inject(ModerationService) private readonly moderation: ModerationService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(RealtimePublisher) private readonly realtime: RealtimePublisher,
    @Inject(MessagingService) private readonly messaging: MessagingService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private async feed(
    userId: string | null,
    where: string,
    values: unknown[],
    query: FeedQueryDto,
    order = 'p.created_at DESC, p.id DESC',
  ) {
    const limit = clampLimit(query.limit, 30);
    const cursor = decodeCursor(query.cursor, 2);
    const viewer = `$1::uuid`;
    const params: unknown[] = [userId, ...values];
    let cursorClause = '';
    if (cursor) {
      params.push(cursor[0], cursor[1]);
      cursorClause = `AND (p.created_at, p.id) < ($${String(params.length - 1)}::timestamptz, $${String(params.length)}::uuid)`;
    }
    params.push(limit + 1);
    const hidden = userId
      ? `AND NOT EXISTS (SELECT 1 FROM post_hide h WHERE h.post_id = p.id AND h.user_id = $1::uuid)`
      : '';
    const result = await this.database.query<PostRow>(
      `SELECT p.id, p.author_id, p.club_id, p.crew_id, p.event_id, p.venue_id,
              p.activity_node_id, p.body, p.visibility, p.moderation_state,
              p.edited_at, p.created_at,
              (SELECT count(*)::text FROM comment c
                WHERE c.post_id = p.id AND c.deleted_at IS NULL) AS comment_count,
              (SELECT count(*)::text FROM post_share s WHERE s.post_id = p.id) AS shared_count,
              ${userId ? `EXISTS (SELECT 1 FROM reaction r WHERE r.post_id = p.id AND r.user_id = $1::uuid)` : 'false'} AS viewer_reacted,
              ${userId ? `EXISTS (SELECT 1 FROM save sa WHERE sa.post_id = p.id AND sa.user_id = $1::uuid)` : 'false'} AS viewer_saved
         FROM post p
        WHERE p.deleted_at IS NULL
          AND p.moderation_state <> 'rejected'
          AND ${visibilitySql('p', viewer, true)}
          AND (${where})
          ${hidden}
          ${cursorClause}
        ORDER BY ${order}
                  LIMIT $${String(params.length)}`,
      params,
    );
    const rows = result.rows.slice(0, limit);
    return {
      data: await this.serialize(rows, userId),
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

  async home(userId: string, query: FeedQueryDto) {
    const where = `
      p.author_id = $1::uuid
      OR EXISTS (SELECT 1 FROM follow f WHERE f.follower_id = $1::uuid AND f.followee_id = p.author_id)
      OR EXISTS (SELECT 1 FROM connection c
                 WHERE c.user_a_id = least($1::uuid, p.author_id)
                   AND c.user_b_id = greatest($1::uuid, p.author_id))
      OR (p.club_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM club_member cm WHERE cm.club_id = p.club_id
            AND cm.user_id = $1::uuid AND cm.status = 'active'))
      OR (p.crew_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM crew_member cm WHERE cm.crew_id = p.crew_id
            AND cm.user_id = $1::uuid AND cm.status = 'active'))`;
    return this.feed(userId, where, [], query);
  }

  /**
   * Posts the viewer saved, newest first. Same item shape, privacy rules and
   * keyset pagination as the feed. Saves of posts the author later deleted or
   * hid from this viewer are omitted by the shared feed query.
   */
  async saved(userId: string, query: FeedQueryDto) {
    return this.feed(
      userId,
      `EXISTS (SELECT 1 FROM save sv WHERE sv.post_id = p.id AND sv.user_id = $1::uuid)
       AND NOT EXISTS (
         SELECT 1 FROM block b
          WHERE (b.blocker_id = $1::uuid AND b.blocked_id = p.author_id)
             OR (b.blocker_id = p.author_id AND b.blocked_id = $1::uuid))`,
      [],
      query,
    );
  }

  async following(userId: string, query: FeedQueryDto) {
    return this.feed(
      userId,
      `p.author_id = $1::uuid OR EXISTS (
         SELECT 1 FROM follow f WHERE f.follower_id = $1::uuid AND f.followee_id = p.author_id)`,
      [],
      query,
    );
  }

  async club(userId: string, clubId: string, query: FeedQueryDto) {
    const member = await this.database.query(
      `SELECT 1 FROM club_member WHERE club_id = $1 AND user_id = $2 AND status = 'active'`,
      [clubId, userId],
    );
    if (member.rows.length === 0) throw Errors.forbidden('Active club membership is required');
    return this.feed(userId, `p.club_id = $2::uuid`, [clubId], query);
  }

  async crew(userId: string, crewId: string, query: FeedQueryDto) {
    const member = await this.database.query(
      `SELECT 1 FROM crew_member WHERE crew_id = $1 AND user_id = $2 AND status = 'active'`,
      [crewId, userId],
    );
    if (member.rows.length === 0) throw Errors.forbidden('Active crew membership is required');
    return this.feed(userId, `p.crew_id = $2::uuid`, [crewId], query);
  }

  async venue(userId: string | null, venueId: string, query: FeedQueryDto) {
    return this.feed(userId, `p.venue_id = $2::uuid`, [venueId], query);
  }

  async profile(userId: string | null, profileUserId: string, query: FeedQueryDto) {
    return this.feed(userId, `p.author_id = $2::uuid`, [profileUserId], query);
  }

  async event(userId: string, eventId: string, query: FeedQueryDto) {
    const event = await this.database.query<{ organiser_id: string; club_id: string | null; visibility: string }>(
      'SELECT organiser_id, club_id, visibility FROM event WHERE id = $1',
      [eventId],
    );
    const row = event.rows[0];
    if (!row) throw Errors.notFound('Event not found');
    const participant = await this.database.query(
      `SELECT 1 FROM event_rsvp WHERE event_id = $1 AND user_id = $2 AND state IN ('going','maybe')
       UNION SELECT 1 FROM event_attendance WHERE event_id = $1 AND user_id = $2
          AND state IN ('confirmed','checked_in')`,
      [eventId, userId],
    );
    if (row.organiser_id !== userId && participant.rows.length === 0) {
      throw Errors.forbidden('Event participation is required');
    }
    return this.feed(userId, `p.event_id = $2::uuid`, [eventId], query);
  }

  async hashtag(userId: string | null, slug: string, query: FeedQueryDto) {
    return this.feed(
      userId,
      `EXISTS (SELECT 1 FROM post_hashtag ph
                JOIN hashtag h ON h.id = ph.hashtag_id
                WHERE ph.post_id = p.id AND h.slug = $2::citext)`,
      [slug.replace(/^#/, '')],
      query,
    );
  }

  async get(userId: string | null, postId: string) {
    const result = await this.database.query<PostRow>(
      `SELECT p.id, p.author_id, p.club_id, p.crew_id, p.event_id, p.venue_id,
              p.activity_node_id, p.body, p.visibility, p.moderation_state,
              p.edited_at, p.created_at,
              (SELECT count(*)::text FROM comment c
                WHERE c.post_id = p.id AND c.deleted_at IS NULL) AS comment_count,
              (SELECT count(*)::text FROM post_share s WHERE s.post_id = p.id) AS shared_count,
              ${userId ? `EXISTS (SELECT 1 FROM reaction r WHERE r.post_id = p.id AND r.user_id = $1::uuid)` : 'false'} AS viewer_reacted,
              ${userId ? `EXISTS (SELECT 1 FROM save sa WHERE sa.post_id = p.id AND sa.user_id = $1::uuid)` : 'false'} AS viewer_saved
         FROM post p
        WHERE p.id = $2 AND p.deleted_at IS NULL AND p.moderation_state <> 'rejected'
          AND ${visibilitySql('p', '$1', true)}`,
      [userId, postId],
    );
    const row = result.rows[0];
    if (!row) throw Errors.notFound('Post not found');
    return (await this.serialize([row], userId))[0];
  }

  private async serialize(rows: readonly PostRow[], viewer: string | null) {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.id);
    const media = await this.database.query<MediaRow>(
      `SELECT pm.post_id, ma.id AS media_id, ma.content_type, ma.width, ma.height,
              ma.duration_ms, ma.moderation_state
         FROM post_media pm JOIN media_asset ma ON ma.id = pm.media_id
        WHERE pm.post_id = ANY($1::uuid[]) AND ma.status = 'ready' AND ma.deleted_at IS NULL
        ORDER BY pm.post_id, pm.position`,
      [ids],
    );
    const variantRows = await this.database.query<{
      media_id: string;
      variant: string;
      width: number | null;
      height: number | null;
    }>(
      `SELECT media_id, variant, width, height FROM media_variant
        WHERE media_id = ANY($1::uuid[]) ORDER BY media_id, variant`,
      [media.rows.map((item) => item.media_id)],
    );
    const variantsByMedia = new Map<
      string,
      { kind: string; url: string; width: number | null; height: number | null }[]
    >();
    for (const variant of variantRows.rows) {
      const list = variantsByMedia.get(variant.media_id) ?? [];
      list.push({
        kind: variant.variant,
        url: this.media.signedUrl(variant.media_id, 3600, undefined, variant.variant),
        width: variant.width,
        height: variant.height,
      });
      variantsByMedia.set(variant.media_id, list);
    }
    const tags = await this.database.query<{ post_id: string; slug: string }>(
      `SELECT ph.post_id, h.slug::text FROM post_hashtag ph
        JOIN hashtag h ON h.id = ph.hashtag_id WHERE ph.post_id = ANY($1::uuid[])`,
      [ids],
    );
    const reactions = await this.database.query<{ post_id: string; reaction_type: string; count: string }>(
      `SELECT post_id, reaction_type, count(*)::text FROM reaction
        WHERE post_id = ANY($1::uuid[]) GROUP BY post_id, reaction_type`,
      [ids],
    );
    const summaries = await this.profiles.summaries(
      [...new Set(rows.map((row) => row.author_id))],
      this.config.appOrigin,
    );
    const mediaByPost = new Map<string, MediaRow[]>();
    for (const item of media.rows) {
      mediaByPost.set(item.post_id, [...(mediaByPost.get(item.post_id) ?? []), item]);
    }
    const tagsByPost = new Map<string, string[]>();
    for (const tag of tags.rows) tagsByPost.set(tag.post_id, [...(tagsByPost.get(tag.post_id) ?? []), tag.slug]);
    const counts = new Map<string, Record<string, number>>();
    for (const reaction of reactions.rows) {
      const current = counts.get(reaction.post_id) ?? {};
      current[reaction.reaction_type] = Number(reaction.count);
      counts.set(reaction.post_id, current);
    }
    const muted = viewer
      ? await this.database.query<{ muted_user_id: string }>(
          'SELECT muted_user_id FROM mute WHERE user_id = $1',
          [viewer],
        )
      : { rows: [] };
    const mutedIds = new Set(muted.rows.map((row) => row.muted_user_id));
    return rows.map((row) => {
      const author = summaries.get(row.author_id) ?? null;
      return {
        id: row.id,
        author: author
          ? { ...author, muted: mutedIds.has(row.author_id) }
          : null,
        body: row.body,
        visibility: row.visibility,
        media: (mediaByPost.get(row.id) ?? []).map((item) => ({
          id: item.media_id,
          content_type: item.content_type,
          width: item.width,
          height: item.height,
          duration_ms: item.duration_ms,
          moderation_state: item.moderation_state,
          purpose: 'post',
          status: 'ready',
          url: this.media.signedUrl(item.media_id),
          variants: variantsByMedia.get(item.media_id) ?? [],
        })),
        club_id: row.club_id,
        crew_id: row.crew_id,
        event_id: row.event_id,
        venue_id: row.venue_id,
        activity_node_id: row.activity_node_id,
        hashtags: tagsByPost.get(row.id) ?? [],
        reaction_counts: counts.get(row.id) ?? {},
        comment_count: Number(row.comment_count),
        shared_count: Number(row.shared_count),
        viewer_reacted: row.viewer_reacted,
        viewer_saved: row.viewer_saved,
        created_at: row.created_at.toISOString(),
        edited_at: row.edited_at?.toISOString() ?? null,
      };
    });
  }

  async create(userId: string, dto: PostCreateDto) {
    if (dto.body.trim().length === 0 && (dto.media_ids ?? []).length === 0) {
      throw Errors.validation([
        { field: 'body', code: 'required', message: 'a post needs text or at least one media item' },
      ]);
    }
    if (dto.visibility === 'club') {
      if (!dto.club_id) throw Errors.validation([{ field: 'club_id', code: 'required', message: 'club visibility needs a club' }]);
      const member = await this.database.query(
        `SELECT 1 FROM club_member WHERE club_id = $1 AND user_id = $2 AND status = 'active'`,
        [dto.club_id, userId],
      );
      if (member.rows.length === 0) throw Errors.forbidden('Active club membership is required');
    }
    if (dto.visibility === 'crew') {
      if (!dto.crew_id) throw Errors.validation([{ field: 'crew_id', code: 'required', message: 'crew visibility needs a crew' }]);
      const member = await this.database.query(
        `SELECT 1 FROM crew_member WHERE crew_id = $1 AND user_id = $2 AND status = 'active'`,
        [dto.crew_id, userId],
      );
      if (member.rows.length === 0) throw Errors.forbidden('Active crew membership is required');
    }
    if (dto.visibility === 'event') {
      if (!dto.event_id) throw Errors.validation([{ field: 'event_id', code: 'required', message: 'event visibility needs an event' }]);
      const event = await this.database.query<{ organiser_id: string }>(
        'SELECT organiser_id FROM event WHERE id = $1',
        [dto.event_id],
      );
      if (event.rows[0]?.organiser_id !== userId) {
        const participant = await this.database.query(
          `SELECT 1 FROM event_rsvp WHERE event_id = $1 AND user_id = $2 AND state IN ('going','maybe')
           UNION SELECT 1 FROM event_attendance WHERE event_id = $1 AND user_id = $2
              AND state IN ('confirmed','checked_in')`,
          [dto.event_id, userId],
        );
        if (participant.rows.length === 0) throw Errors.forbidden('Event participation is required');
      }
    }
    if (dto.venue_id) {
      const venue = await this.database.query('SELECT 1 FROM venue WHERE id = $1 AND is_active AND deleted_at IS NULL', [dto.venue_id]);
      if (venue.rows.length === 0) throw Errors.notFound('Venue not found');
    }
    if (dto.activity_node_id) {
      const activity = await this.database.query('SELECT 1 FROM activity_node WHERE id = $1', [dto.activity_node_id]);
      if (activity.rows.length === 0) throw Errors.notFound('Activity not found');
    }
    for (const target of dto.mention_user_ids ?? []) {
      const member = await this.database.query('SELECT 1 FROM app_user WHERE id = $1 AND status = $2', [target, 'active']);
      if (member.rows.length === 0) throw Errors.validation([{ field: 'mention_user_ids', code: 'invalid_value', message: 'mentioned member not found' }]);
    }
    const text = this.moderation.screenText(dto.body);
    if (text.state === 'rejected') throw new AppError(422, 'content_rejected', 'This content is not allowed');
    await this.moderation.assertPublishable(userId, dto.body, dto.media_ids ?? []);
    const postId = uuidv7();
    const hashtags = this.hashtags(dto.body, dto.hashtags ?? []);
    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO post
           (id, author_id, club_id, crew_id, event_id, venue_id, activity_node_id,
            body, visibility, moderation_state)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'approved')`,
        [
          postId,
          userId,
          dto.club_id ?? null,
          dto.crew_id ?? null,
          dto.event_id ?? null,
          dto.venue_id ?? null,
          dto.activity_node_id ?? null,
          dto.body.trim(),
          dto.visibility,
        ],
      );
      for (const [position, mediaId] of (dto.media_ids ?? []).entries()) {
        await client.query(
          'INSERT INTO post_media (post_id, media_id, position) VALUES ($1, $2, $3)',
          [postId, mediaId, position],
        );
        await client.query(
          `INSERT INTO media_usage (id, media_id, owner_type, owner_id)
           VALUES ($1, $2, 'post', $3) ON CONFLICT DO NOTHING`,
          [uuidv7(), mediaId, postId],
        );
      }
      for (const tag of hashtags) {
        await client.query(
          `INSERT INTO hashtag (id, slug) VALUES ($1, $2)
           ON CONFLICT (slug) DO NOTHING`,
          [uuidv7(), tag],
        );
        const tagRow = await client.query<{ id: string }>('SELECT id FROM hashtag WHERE slug = $1', [tag]);
        const linked = await client.query(
          `INSERT INTO post_hashtag (post_id, hashtag_id) VALUES ($1, $2)
           ON CONFLICT DO NOTHING`,
          [postId, tagRow.rows[0]!.id],
        );
        if ((linked.rowCount ?? 0) > 0) {
          await client.query('UPDATE hashtag SET post_count = post_count + 1 WHERE id = $1', [tagRow.rows[0]!.id]);
        }
      }
      for (const target of dto.mention_user_ids ?? []) {
        await client.query(
          `INSERT INTO mention (id, source_type, source_id, target_user_id)
           VALUES ($1, 'post', $2, $3) ON CONFLICT DO NOTHING`,
          [uuidv7(), postId, target],
        );
      }
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'post.create',
          targetType: 'post',
          targetId: postId,
          after: { visibility: dto.visibility, media: dto.media_ids?.length ?? 0 },
        },
        client,
      );
    });
    await this.notifications.notify({
      recipientIds: dto.mention_user_ids ?? [],
      type: 'post.mention',
      subjectType: 'post',
      subjectId: postId,
      payload: { post_id: postId, author_id: userId },
      preview: dto.body.slice(0, 120),
      category: 'social',
    });
    await this.realtime.publish([userId, ...(dto.mention_user_ids ?? [])], {
      type: 'post.created',
      topic: 'feed',
      data: { post_id: postId },
    });
    return this.get(userId, postId);
  }

  private hashtags(body: string, explicit: readonly string[]): string[] {
    const found = [...body.matchAll(/(?:^|\s)#([a-zA-Z0-9_]{1,60})/g)]
      .map((match) => match[1]!.toLowerCase());
    return [...new Set([...found, ...explicit.map((tag) => tag.toLowerCase())])].slice(0, 10);
  }

  async edit(userId: string, postId: string, dto: PostEditDto) {
    const result = await this.database.query<{ author_id: string; body: string; created_at: Date }>(
      'SELECT author_id, body, created_at FROM post WHERE id = $1 AND deleted_at IS NULL',
      [postId],
    );
    const post = result.rows[0];
    if (!post) throw Errors.notFound('Post not found');
    if (post.author_id !== userId) throw Errors.forbidden('You can only edit your own posts');
    if ((Date.now() - post.created_at.getTime()) / 60_000 > EDIT_WINDOW_MINUTES) {
      throw Errors.conflict('edit_window_closed', 'This post can no longer be edited');
    }
    if (this.moderation.screenText(dto.body).state === 'rejected') {
      throw new AppError(422, 'content_rejected', 'This content is not allowed');
    }
    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO post_revision (id, post_id, edited_by, previous_body)
         VALUES ($1, $2, $3, $4)`,
        [uuidv7(), postId, userId, post.body],
      );
      await client.query(
        `UPDATE post SET body = $2, edited_at = now(), updated_at = now() WHERE id = $1`,
        [postId, dto.body.trim()],
      );
    });
    return this.get(userId, postId);
  }

  async delete(userId: string, postId: string): Promise<void> {
    const result = await this.database.query('SELECT 1 FROM post WHERE id = $1 AND author_id = $2 AND deleted_at IS NULL', [postId, userId]);
    if (result.rows.length === 0) throw Errors.notFound('Post not found');
    await this.database.query('UPDATE post SET deleted_at = now(), updated_at = now() WHERE id = $1', [postId]);
    await this.realtime.publish([userId], { type: 'post.deleted', topic: 'feed', data: { post_id: postId } });
  }

  async comment(userId: string, postId: string, dto: CommentCreateDto) {
    await this.get(userId, postId);
    if (dto.parent_comment_id) {
      const parent = await this.database.query(
        'SELECT 1 FROM comment WHERE id = $1 AND post_id = $2 AND deleted_at IS NULL',
        [dto.parent_comment_id, postId],
      );
      if (parent.rows.length === 0) throw Errors.validation([{ field: 'parent_comment_id', code: 'invalid_value', message: 'reply target is not on this post' }]);
    }
    if (this.moderation.screenText(dto.body).state === 'rejected') {
      throw new AppError(422, 'content_rejected', 'This comment is not allowed');
    }
    const commentId = uuidv7();
    const result = await this.database.query<CommentRow>(
      `INSERT INTO comment
         (id, post_id, author_id, parent_comment_id, body, moderation_state)
       VALUES ($1, $2, $3, $4, $5, 'approved')
       RETURNING id, post_id, author_id, parent_comment_id, body, moderation_state,
                 created_at, edited_at`,
      [commentId, postId, userId, dto.parent_comment_id ?? null, dto.body.trim()],
    );
    const post = await this.database.query<{ author_id: string }>('SELECT author_id FROM post WHERE id = $1', [postId]);
    if (post.rows[0]?.author_id !== userId) {
      await this.notifications.notify({
        recipientIds: [post.rows[0]!.author_id],
        type: 'post.comment',
        subjectType: 'comment',
        subjectId: commentId,
        payload: { post_id: postId, comment_id: commentId, author_id: userId },
        preview: dto.body.slice(0, 120),
        category: 'social',
      });
    }
    await this.realtime.publish([post.rows[0]?.author_id ?? userId, userId], {
      type: 'post.comment.created',
      topic: `post:${postId}`,
      data: { post_id: postId, comment_id: commentId },
    });
    return this.commentPayload(result.rows[0]!);
  }

  async comments(userId: string | null, postId: string) {
    await this.get(userId, postId);
    const result = await this.database.query<CommentRow>(
      `SELECT id, post_id, author_id, parent_comment_id, body, moderation_state,
              created_at, edited_at
         FROM comment WHERE post_id = $1 AND deleted_at IS NULL
        ORDER BY created_at ASC, id ASC LIMIT 200`,
      [postId],
    );
    const summaries = await this.profiles.summaries(
      [...new Set(result.rows.map((row) => row.author_id))],
      this.config.appOrigin,
    );
    return {
      data: result.rows.map((row) => ({
        ...this.commentPayload(row),
        author: summaries.get(row.author_id) ?? null,
      })),
    };
  }

  private commentPayload(row: CommentRow) {
    return {
      id: row.id,
      post_id: row.post_id,
      parent_comment_id: row.parent_comment_id,
      body: row.body,
      moderation_state: row.moderation_state,
      created_at: row.created_at.toISOString(),
      edited_at: row.edited_at?.toISOString() ?? null,
    };
  }

  async deleteComment(userId: string, commentId: string): Promise<void> {
    const result = await this.database.query<{ author_id: string }>(
      'SELECT author_id FROM comment WHERE id = $1 AND deleted_at IS NULL',
      [commentId],
    );
    if (!result.rows[0]) throw Errors.notFound('Comment not found');
    if (result.rows[0].author_id !== userId) throw Errors.forbidden('You can only delete your own comments');
    await this.database.query('UPDATE comment SET deleted_at = now(), updated_at = now() WHERE id = $1', [commentId]);
  }

  async react(userId: string, postId: string, reaction: string): Promise<void> {
    await this.get(userId, postId);
    await this.database.query(
      `INSERT INTO reaction (post_id, user_id, reaction_type) VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING`,
      [postId, userId, reaction],
    );
  }

  async unreact(userId: string, postId: string, reaction: string): Promise<void> {
    await this.get(userId, postId);
    await this.database.query(
      'DELETE FROM reaction WHERE post_id = $1 AND user_id = $2 AND reaction_type = $3',
      [postId, userId, reaction],
    );
  }

  async save(userId: string, postId: string): Promise<void> {
    await this.get(userId, postId);
    await this.database.query(
      'INSERT INTO save (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [postId, userId],
    );
  }

  async unsave(userId: string, postId: string): Promise<void> {
    await this.database.query('DELETE FROM save WHERE post_id = $1 AND user_id = $2', [postId, userId]);
  }

  async hide(userId: string, postId: string): Promise<void> {
    await this.get(userId, postId);
    await this.database.query(
      'INSERT INTO post_hide (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [postId, userId],
    );
  }

  async share(userId: string, postId: string, dto: ShareCreateDto) {
    const post = await this.get(userId, postId);
    let messageId: string | null = null;
    if (dto.destination_conversation_id) {
      const message = await this.messaging.send(userId, dto.destination_conversation_id, {
        client_message_id: uuidv7(),
        kind: 'text',
        body: `Shared a SWOLO post: ${this.config.appOrigin}/posts/${postId}`,
      });
      messageId = message?.id ?? null;
    }
    await this.database.query(
      `INSERT INTO post_share (id, post_id, user_id, destination_conversation_id)
       VALUES ($1, $2, $3, $4)`,
      [uuidv7(), postId, userId, dto.destination_conversation_id ?? null],
    );
    const count = await this.database.query<{ count: string }>('SELECT count(*)::text FROM post_share WHERE post_id = $1', [postId]);
    await this.realtime.publish([userId], {
      type: 'post.shared',
      topic: `post:${postId}`,
      data: { post_id: postId, share_count: Number(count.rows[0]?.count ?? 0), message_id: messageId },
    });
    return {
      post_id: postId,
      share_count: Number(count.rows[0]?.count ?? 0),
      message_id: messageId,
      post: post?.id ?? postId,
    };
  }
}
