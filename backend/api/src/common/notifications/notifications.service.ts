import { Inject, Injectable } from '@nestjs/common';
import { Database, uuidv7 } from '@swolo/platform';
import { Errors } from '../app-error.js';
import { FeatureFlagsService } from '../features/feature-flags.service.js';
import type { PoolClient } from 'pg';

type Queryable = Pick<PoolClient, 'query'>;

export interface NotificationInput {
  readonly recipientIds: readonly string[];
  readonly type: string;
  readonly subjectType: string;
  readonly subjectId: string;
  readonly payload: Record<string, unknown>;
  readonly category?: string;
  /** Optional per-occurrence key; defaults to the category. */
  readonly dedupeKey?: string;
  readonly preview?: string;
}

interface PreferenceRow {
  push_enabled: boolean;
  in_app_enabled: boolean;
  email_enabled: boolean;
  frequency: 'instant' | 'daily' | 'weekly';
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
  timezone: string;
  email: string | null;
}

interface NotificationRow {
  id: string;
  type: string;
  subject_type: string;
  subject_id: string | null;
  payload: Record<string, unknown>;
  dedupe_bucket: string;
  read_at: Date | null;
  created_at: Date;
  deliveries: Array<{
    channel: string;
    state: string;
    attempts: number;
    last_error: string | null;
    updated_at: string;
  }>;
}

const EMAIL_CATEGORIES = new Set(['safety', 'trainers', 'events', 'communities', 'matching']);

export function notificationCategory(type: string, fallback?: string): string {
  if (fallback) return fallback;
  if (type.startsWith('message.') || type.startsWith('conversation.')) return 'messages';
  if (type.startsWith('booking.') || type.startsWith('payment.') || type.startsWith('professional.')) {
    return 'trainers';
  }
  if (type.startsWith('event.') || type.startsWith('rsvp.') || type.startsWith('waitlist.')) {
    return 'events';
  }
  if (type.startsWith('club.') || type.startsWith('crew.') || type.startsWith('community.')) {
    return 'communities';
  }
  if (type.startsWith('safety.') || type.startsWith('moderation.') || type.startsWith('appeal.')) {
    return 'safety';
  }
  if (type.startsWith('matching.') || type.startsWith('recommendation.') || type.startsWith('partner.')) {
    return 'matching';
  }
  return 'social';
}

export function notificationDeepLink(
  type: string,
  subjectType: string,
  subjectId: string | null,
  payload: Record<string, unknown>,
): string {
  const value = (key: string): string | null => {
    const candidate = payload[key];
    return typeof candidate === 'string' ? candidate : null;
  };
  if (type.startsWith('message.') || type.startsWith('conversation.')) {
    const conversationId = value('conversation_id') ?? (subjectType === 'conversation' ? subjectId : null);
    if (conversationId) return `swolo://conversation/${encodeURIComponent(conversationId)}`;
  }
  if (type.startsWith('post.') || type.startsWith('comment.')) {
    const postId = value('post_id') ?? (subjectType === 'post' ? subjectId : null);
    if (postId) return `swolo://post/${encodeURIComponent(postId)}`;
  }
  if (type === 'moment.prompt') return 'swolo://moment';
  if (type.startsWith('moment.')) {
    const momentId = value('moment_id') ?? (subjectType === 'moment' ? subjectId : null);
    if (momentId) return `swolo://moment/${encodeURIComponent(momentId)}`;
  }
  if (type.startsWith('matching.') || type.startsWith('recommendation.')) {
    const memberId = value('candidate_id') ?? value('user_id');
    if (memberId) return `swolo://member/${encodeURIComponent(memberId)}`;
  }
  if (type === 'community.milestone') {
    const clubId = value('club_id');
    if (clubId) return `swolo://club/${encodeURIComponent(clubId)}`;
  }
  if (type.startsWith('club.')) {
    const clubId = value('club_id') ?? (subjectType === 'club' ? subjectId : null);
    if (clubId) return `swolo://club/${encodeURIComponent(clubId)}`;
  }
  if (type.startsWith('crew.')) {
    const crewId = value('crew_id') ?? (subjectType === 'crew' ? subjectId : null);
    if (crewId) return `swolo://crew/${encodeURIComponent(crewId)}`;
  }
  if (type.startsWith('event.') || type.startsWith('rsvp.') || type.startsWith('waitlist.')) {
    const eventId = value('event_id') ?? (subjectType === 'event' ? subjectId : null);
    if (eventId) return `swolo://event/${encodeURIComponent(eventId)}`;
  }
  if (type.startsWith('booking.') || type.startsWith('payment.')) {
    const bookingId = value('booking_id') ?? value('session_id');
    if (bookingId) return `swolo://booking/${encodeURIComponent(bookingId)}`;
  }
  if (type.startsWith('professional.')) {
    const professionalId = value('professional_id') ?? value('trainer_id') ?? value('user_id');
    if (professionalId) return `swolo://trainer/${encodeURIComponent(professionalId)}`;
  }
  if (type.startsWith('follow') || type.startsWith('connection')) {
    const userId = value('requester_id') ?? value('user_id') ?? value('actor_id');
    if (userId) return `swolo://member/${encodeURIComponent(userId)}`;
  }
  const fallback = value('deep_link');
  if (fallback) return fallback;
  return 'swolo://notifications';
}

function zonedParts(timezone: string, at: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: string;
} {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  }).formatToParts(at);
  const value = (type: string): string => parts.find((part) => part.type === type)?.value ?? '0';
  return {
    year: Number(value('year')),
    month: Number(value('month')),
    day: Number(value('day')),
    hour: Number(value('hour')),
    minute: Number(value('minute')),
    weekday: value('weekday'),
  };
}

function offsetMs(timezone: string, at: Date): number {
  const parts = zonedParts(timezone, at);
  const seconds = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(at)
      .find((part) => part.type === 'second')?.value ?? '0',
  );
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    seconds,
  );
  return asUtc - at.getTime();
}

function localInstant(
  timezone: string,
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): Date {
  let instant = Date.UTC(year, month - 1, day, hour, minute);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    instant = Date.UTC(year, month - 1, day, hour, minute) - offsetMs(timezone, new Date(instant));
  }
  return new Date(instant);
}

function nextFrequency(timezone: string, frequency: 'instant' | 'daily' | 'weekly'): Date {
  if (frequency === 'instant') return new Date();
  const now = new Date();
  for (let dayOffset = 0; dayOffset <= 8; dayOffset += 1) {
    const local = zonedParts(timezone, now);
    const base = new Date(Date.UTC(local.year, local.month - 1, local.day + dayOffset));
    const target = localInstant(
      timezone,
      base.getUTCFullYear(),
      base.getUTCMonth() + 1,
      base.getUTCDate(),
      9,
      0,
    );
    if (target.getTime() <= now.getTime()) continue;
    if (frequency === 'daily') return target;
    const weekday = zonedParts(timezone, target).weekday;
    if (weekday === 'Mon') return target;
  }
  return new Date(now.getTime() + 7 * 86_400_000);
}

function quietEnd(timezone: string, end: string): Date {
  const [hour, minute] = end.split(':').map(Number);
  const local = zonedParts(timezone, new Date());
  const nowMinutes = local.hour * 60 + local.minute;
  const targetMinutes = (hour ?? 7) * 60 + (minute ?? 0);
  const dayOffset = targetMinutes > nowMinutes ? 0 : 1;
  const base = new Date(Date.UTC(local.year, local.month - 1, local.day + dayOffset));
  return localInstant(
    timezone,
    base.getUTCFullYear(),
    base.getUTCMonth() + 1,
    base.getUTCDate(),
    hour ?? 7,
    minute ?? 0,
  );
}

function localMinutes(timezone: string): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date());
    const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? 0);
    const minute = Number(parts.find((part) => part.type === 'minute')?.value ?? 0);
    return hour * 60 + minute;
  } catch {
    return new Date().getUTCHours() * 60 + new Date().getUTCMinutes();
  }
}

function quietNow(preference: PreferenceRow): boolean {
  if (!preference.quiet_hours_start || !preference.quiet_hours_end) return false;
  const parse = (value: string): number => {
    const [hour, minute] = value.split(':').map(Number);
    return (hour ?? 0) * 60 + (minute ?? 0);
  };
  const start = parse(preference.quiet_hours_start);
  const end = parse(preference.quiet_hours_end);
  const current = localMinutes(preference.timezone);
  return start <= end ? current >= start && current < end : current >= start || current < end;
}

function later(left: Date, right: Date): Date {
  return left.getTime() >= right.getTime() ? left : right;
}

/**
 * Creates the durable in-app notification and its delivery rows. Push and
 * email are delivered asynchronously by workers; credentials are never needed
 * to persist the notification. Quiet hours defer push rather than dropping it.
 */
@Injectable()
export class NotificationsService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(FeatureFlagsService) private readonly flags: FeatureFlagsService,
  ) {}

  async notify(input: NotificationInput, client?: Queryable): Promise<void> {
    const recipients = [...new Set(input.recipientIds)];
    if (recipients.length === 0) return;
    const db = (client ?? this.database) as unknown as {
      query<T>(
        text: string,
        values?: readonly unknown[],
      ): Promise<{ rows: T[]; rowCount?: number | null }>;
    };
    const category = notificationCategory(input.type, input.category);
    const dedupeBucket = input.dedupeKey?.slice(0, 200) || category;
    const preferences = await db.query<PreferenceRow & { user_id: string }>(
      `SELECT np.user_id, np.push_enabled, np.in_app_enabled, np.email_enabled,
              np.frequency, np.quiet_hours_start, np.quiet_hours_end, np.timezone,
              u.email
         FROM notification_preference np
         JOIN app_user u ON u.id = np.user_id
         JOIN unnest($1::uuid[]) requested(user_id) ON requested.user_id = np.user_id
        WHERE np.category = $2`,
      [recipients, category],
    );
    const byUser = new Map(preferences.rows.map((row) => [row.user_id, row]));

    for (const recipient of recipients) {
      const preference =
        byUser.get(recipient) ??
        ({
          push_enabled: true,
          in_app_enabled: true,
          email_enabled: false,
          frequency: 'instant',
          quiet_hours_start: null,
          quiet_hours_end: null,
          timezone: 'UTC',
          email: null,
        } satisfies PreferenceRow);
      const emailWanted =
        preference.email_enabled &&
        preference.email !== null &&
        EMAIL_CATEGORIES.has(category);
      if (!preference.in_app_enabled && !preference.push_enabled && !emailWanted) continue;
      const deepLink = notificationDeepLink(
        input.type,
        input.subjectType,
        input.subjectId,
        input.payload,
      );
      const payload = {
        ...input.payload,
        ...(input.preview !== undefined ? { preview: input.preview } : {}),
        deep_link: deepLink,
        category,
      };
      const notificationId = uuidv7();
      await db.query(
        `INSERT INTO notification
           (id, recipient_id, type, subject_type, subject_id, payload, dedupe_bucket)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (recipient_id, type, subject_id, dedupe_bucket) DO NOTHING`,
        [
          notificationId,
          recipient,
          input.type,
          input.subjectType,
          input.subjectId,
          JSON.stringify(payload),
          dedupeBucket,
        ],
      );
      const inserted = await db.query<{ id: string }>(
        `SELECT id FROM notification
          WHERE recipient_id = $1 AND type = $2 AND subject_id = $3
            AND dedupe_bucket = $4`,
        [recipient, input.type, input.subjectId, dedupeBucket],
      );
      const id = inserted.rows[0]?.id;
      if (!id) continue;
      const schedule: Array<{ channel: 'in_app' | 'push' | 'email'; state: 'sent' | 'pending'; after: Date }> = [];
      if (preference.in_app_enabled) {
        schedule.push({ channel: 'in_app', state: 'sent', after: new Date() });
      }
      if (preference.push_enabled && (await this.flags.isEnabled('notifications.push', recipient))) {
        let after = nextFrequency(preference.timezone, preference.frequency);
        if (quietNow(preference) && preference.quiet_hours_end) {
          after = later(after, quietEnd(preference.timezone, preference.quiet_hours_end));
        }
        schedule.push({ channel: 'push', state: 'pending', after });
      }
      if (emailWanted) {
        schedule.push({
          channel: 'email',
          state: 'pending',
          after: nextFrequency(preference.timezone, preference.frequency),
        });
      }
      for (const delivery of schedule) {
        await db.query(
          `INSERT INTO notification_delivery
             (notification_id, channel, state, deliver_after)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (notification_id, channel) DO NOTHING`,
          [id, delivery.channel, delivery.state, delivery.after],
        );
      }
    }
  }

  async list(userId: string, limit: number, cursor?: string) {
    const values: unknown[] = [userId, limit + 1];
    const cursorClause = cursor
      ? 'AND (n.created_at, n.id) < ($3::timestamptz, $4::uuid)'
      : '';
    if (cursor) {
      const [createdAt, id] = cursor.split('|');
      values.push(createdAt, id);
    }
    const result = await this.database.query<NotificationRow>(
      `SELECT n.id, n.type, n.subject_type, n.subject_id, n.payload,
              n.dedupe_bucket, n.read_at, n.created_at,
              COALESCE((
                SELECT json_agg(json_build_object(
                  'channel', d.channel,
                  'state', d.state,
                  'attempts', d.attempts,
                  'last_error', d.last_error,
                  'updated_at', d.updated_at) ORDER BY d.channel)
                  FROM notification_delivery d
                 WHERE d.notification_id = n.id), '[]'::json) AS deliveries
         FROM notification n
        WHERE n.recipient_id = $1
          AND EXISTS (
            SELECT 1 FROM notification_delivery in_app
             WHERE in_app.notification_id = n.id AND in_app.channel = 'in_app')
          ${cursorClause}
        ORDER BY n.created_at DESC, n.id DESC
        LIMIT $2`,
      values,
    );
    const rows = result.rows.slice(0, limit);
    return {
      data: rows.map((row) => ({
        id: row.id,
        type: row.type,
        category: row.dedupe_bucket,
        subject_type: row.subject_type,
        subject_id: row.subject_id,
        payload: row.payload,
        deep_link:
          typeof row.payload.deep_link === 'string'
            ? row.payload.deep_link
            : notificationDeepLink(
                row.type,
                row.subject_type,
                row.subject_id,
                row.payload,
              ),
        read_at: row.read_at?.toISOString() ?? null,
        created_at: row.created_at.toISOString(),
        deliveries: row.deliveries,
      })),
      page: {
        next_cursor:
          rows.length > 0
            ? `${rows[rows.length - 1]!.created_at.toISOString()}|${rows[rows.length - 1]!.id}`
            : null,
        has_more: result.rows.length > limit,
        limit,
      },
    };
  }

  async unreadCount(userId: string): Promise<{ unread: number }> {
    const result = await this.database.query<{ unread: number }>(
      `SELECT count(*)::int AS unread FROM notification n
        WHERE n.recipient_id = $1 AND n.read_at IS NULL
          AND EXISTS (
            SELECT 1 FROM notification_delivery in_app
             WHERE in_app.notification_id = n.id AND in_app.channel = 'in_app')`,
      [userId],
    );
    return { unread: result.rows[0]?.unread ?? 0 };
  }

  async deliveries(userId: string, notificationId: string) {
    const notification = await this.database.query(
      'SELECT 1 FROM notification WHERE id = $1 AND recipient_id = $2',
      [notificationId, userId],
    );
    if (notification.rows.length === 0) throw Errors.notFound('Notification not found');
    const result = await this.database.query<{
      channel: string;
      state: string;
      attempts: number;
      provider_reference: string | null;
      last_error: string | null;
      deliver_after: Date;
      created_at: Date;
      updated_at: Date;
    }>(
      `SELECT channel, state, attempts, provider_reference, last_error,
              deliver_after, created_at, updated_at
         FROM notification_delivery WHERE notification_id = $1
        ORDER BY channel`,
      [notificationId],
    );
    return {
      data: result.rows.map((row) => ({
        channel: row.channel,
        state: row.state,
        attempts: row.attempts,
        provider_reference: row.provider_reference,
        last_error: row.last_error,
        deliver_after: row.deliver_after.toISOString(),
        created_at: row.created_at.toISOString(),
        updated_at: row.updated_at.toISOString(),
      })),
    };
  }

  async markAllRead(userId: string): Promise<void> {
    await this.database.query(
      'UPDATE notification SET read_at = now() WHERE recipient_id = $1 AND read_at IS NULL',
      [userId],
    );
  }

  async markRead(userId: string, notificationId: string): Promise<void> {
    await this.database.query(
      `UPDATE notification SET read_at = COALESCE(read_at, now())
        WHERE id = $1 AND recipient_id = $2`,
      [notificationId, userId],
    );
  }
}
