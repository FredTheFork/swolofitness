import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { Cache, Database, type AppConfig } from '@swolo/platform';
import { APP_CONFIG } from '../../tokens.js';
import { NotificationsService } from './notifications.service.js';

const SWEEP_INTERVAL_MS = 5 * 60 * 1000;
const LOCK_TTL_SECONDS = 4 * 60;

interface EventReminderRow {
  id: string;
  title: string;
  recipients: string[];
}

/**
 * Scheduled engagement notifications backed by real persisted data:
 * event reminders, attendance follow-up, active Moment prompts and a small
 * matching digest. Deduplication lives in notification rows, so a retry or a
 * second API replica can never send the same event twice. The Redis lock
 * reduces redundant work; the unique constraint is the correctness boundary.
 */
@Injectable()
export class EngagementScheduler implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(EngagementScheduler.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(Database) private readonly database: Database,
    @Inject(Cache) private readonly cache: Cache,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.nodeEnv === 'test') return;
    void this.sweep();
    this.timer = setInterval(() => void this.sweep(), SWEEP_INTERVAL_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  async sweep(): Promise<{
    reminders: number;
    followUps: number;
    prompts: number;
    matches: number;
    milestones: number;
  }> {
    const key = `swolo:${this.config.appEnv}:engagement:sweep`;
    const result = { reminders: 0, followUps: 0, prompts: 0, matches: 0, milestones: 0 };
    try {
      if (!(await this.cache.setIfAbsent(key, '1', LOCK_TTL_SECONDS))) return result;
      try {
        result.reminders = await this.eventReminders();
        result.followUps = await this.attendanceFollowUps();
        result.prompts = await this.momentPrompts();
        result.matches = await this.matchingDigest();
        result.milestones = await this.communityMilestones();
      } finally {
        await this.cache.delete(key);
      }
      if (Object.values(result).some((count) => count > 0)) {
        this.logger.log(result, 'scheduled engagement notifications dispatched');
      }
    } catch (error) {
      this.logger.warn(
        { err: error instanceof Error ? error.message : 'unknown' },
        'engagement notification sweep failed',
      );
    }
    return result;
  }

  private async eventReminders(): Promise<number> {
    const events = await this.database.query<EventReminderRow>(
      `SELECT e.id, e.title, array_agg(DISTINCT r.user_id)::text[] AS recipients
         FROM event e
         JOIN event_rsvp r ON r.event_id = e.id AND r.state = 'going'
        WHERE e.status = 'published'
          AND e.starts_at > now()
          AND e.starts_at <= now() + interval '24 hours'
        GROUP BY e.id, e.title
        LIMIT 100`,
    );
    for (const event of events.rows) {
      await this.notifications.notify({
        recipientIds: event.recipients,
        type: 'event.reminder',
        subjectType: 'event',
        subjectId: event.id,
        payload: { event_id: event.id, title: event.title },
        preview: `${event.title} starts within 24 hours`,
        category: 'events',
      });
    }
    return events.rows.length;
  }

  private async attendanceFollowUps(): Promise<number> {
    const events = await this.database.query<EventReminderRow>(
      `SELECT e.id, e.title, array_agg(DISTINCT a.user_id)::text[] AS recipients
         FROM event e
         JOIN event_attendance a ON a.event_id = e.id AND a.state IN ('confirmed', 'checked_in')
        WHERE e.ends_at < now() - interval '2 hours'
          AND e.ends_at > now() - interval '48 hours'
          AND e.status IN ('published', 'completed')
        GROUP BY e.id, e.title
        LIMIT 100`,
    );
    for (const event of events.rows) {
      await this.notifications.notify({
        recipientIds: event.recipients,
        type: 'event.attendance_followup',
        subjectType: 'event',
        subjectId: event.id,
        payload: { event_id: event.id, title: event.title },
        preview: `How was ${event.title}? Share the moment with the community.`,
        category: 'events',
      });
    }
    return events.rows.length;
  }

  private async momentPrompts(): Promise<number> {
    const prompt = await this.database.query<{ id: string; text: string }>(
      `SELECT id, text FROM moment_prompt
        WHERE audience = 'everyone'
          AND active_from <= now()
          AND (active_until IS NULL OR active_until > now())
        ORDER BY created_at, id`,
    );
    if (prompt.rows.length === 0) return 0;
    // Rotate deterministically through active prompts once per UTC day.
    const dayOfYear = Math.floor(
      (Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 0)) / 86_400_000,
    );
    const current = prompt.rows[dayOfYear % prompt.rows.length]!;
    const recipients = await this.database.query<{ user_id: string }>(
      `SELECT DISTINCT u.id AS user_id
         FROM app_user u
         JOIN moment m ON m.author_id = u.id
        WHERE u.status = 'active'
          AND m.deleted_at IS NULL
          AND m.created_at > now() - interval '60 days'
        LIMIT 2000`,
    );
    if (recipients.rows.length === 0) return 0;
    await this.notifications.notify({
      recipientIds: recipients.rows.map((row) => row.user_id),
      type: 'moment.prompt',
      subjectType: 'moment_prompt',
      subjectId: current.id,
      payload: { prompt_id: current.id, text: current.text },
      preview: current.text,
      category: 'social',
    });
    return 1;
  }

  private async communityMilestones(): Promise<number> {
    const rows = await this.database.query<{
      id: string;
      club_id: string;
      title: string;
      recipients: string[];
    }>(
      `SELECT m.id, m.club_id, m.title, array_agg(DISTINCT cm.user_id)::text[] AS recipients
         FROM community_milestone m
         JOIN club c ON c.id = m.club_id AND c.is_active AND c.deleted_at IS NULL
         JOIN club_member cm ON cm.club_id = m.club_id AND cm.status = 'active'
        WHERE m.achieved_at > now() - interval '24 hours'
        GROUP BY m.id, m.club_id, m.title
        LIMIT 100`,
    );
    for (const milestone of rows.rows) {
      await this.notifications.notify({
        recipientIds: milestone.recipients,
        type: 'community.milestone',
        subjectType: 'community_milestone',
        subjectId: milestone.id,
        payload: { club_id: milestone.club_id, title: milestone.title },
        preview: milestone.title,
        category: 'communities',
      });
    }
    return rows.rows.length;
  }

  private async matchingDigest(): Promise<number> {
    const rows = await this.database.query<{
      viewer_id: string;
      candidate_id: string;
      explanation: string;
    }>(
      `SELECT DISTINCT ON (r.viewer_id, r.candidate_id)
              r.viewer_id, r.candidate_id, r.explanation
         FROM recommendation r
         JOIN app_user viewer ON viewer.id = r.viewer_id AND viewer.status = 'active'
        WHERE r.context = 'people'
          AND r.expires_at > now()
          AND r.computed_at > now() - interval '7 days'
          AND r.score >= 0.6
          AND NOT EXISTS (
            SELECT 1 FROM notification n
             WHERE n.recipient_id = r.viewer_id
               AND n.type = 'matching.suggestion'
               AND n.subject_id = r.candidate_id
          )
        ORDER BY r.viewer_id, r.candidate_id, r.score DESC
        LIMIT 300`,
    );
    const byViewer = new Map<string, typeof rows.rows>();
    for (const row of rows.rows) {
      const list = byViewer.get(row.viewer_id) ?? [];
      if (list.length < 2) list.push(row);
      byViewer.set(row.viewer_id, list);
    }
    for (const [viewerId, suggestions] of byViewer) {
      for (const suggestion of suggestions) {
        await this.notifications.notify({
          recipientIds: [viewerId],
          type: 'matching.suggestion',
          subjectType: 'app_user',
          subjectId: suggestion.candidate_id,
          payload: {
            candidate_id: suggestion.candidate_id,
            explanation: suggestion.explanation,
          },
          preview: suggestion.explanation,
          category: 'matching',
        });
      }
    }
    return byViewer.size;
  }
}
