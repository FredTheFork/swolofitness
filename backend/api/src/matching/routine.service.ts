import { Inject, Injectable } from '@nestjs/common';
import { Database, uuidv7 } from '@swolo/platform';
import { Errors } from '../common/app-error.js';
import { AuditService } from '../common/audit/audit.service.js';
import { zonedHour } from './time.js';
import type { RoutineUpdateDto } from './dto.js';

const SAMPLE_THRESHOLD = 5;
const HISTORY_DAYS = 90;
const REFRESH_HOURS = 24;

interface PrivacyRow {
  routine_learning_enabled: boolean;
  routine_matching_enabled: boolean;
  routine_visibility: 'nobody' | 'connections';
  timezone: string;
}

interface CheckinRow {
  created_at: Date;
  venue_id: string;
  venue_name: string;
}

interface SignalRow {
  id: string;
  kind: string;
  value: string;
  confidence: string | number;
  sample_size: number;
  computed_at: Date;
}

const KIND_TO_API: Record<string, string> = {
  typical_weekday: 'weekday',
  typical_time: 'time_window',
  typical_venue: 'venue',
  typical_activity: 'activity',
};

function bucketForHour(hour: number): string {
  if (hour >= 5 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 16) return 'midday';
  if (hour >= 16 && hour < 22) return 'evening';
  return 'night';
}

@Injectable()
export class RoutineService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private async privacy(userId: string): Promise<PrivacyRow> {
    const result = await this.database.query<PrivacyRow>(
      `SELECT pr.routine_learning_enabled, pr.routine_matching_enabled,
              pr.routine_visibility, p.timezone
         FROM profile_privacy pr
         JOIN profile p ON p.user_id = pr.user_id
        WHERE pr.user_id = $1`,
      [userId],
    );
    const row = result.rows[0];
    if (!row) throw Errors.notFound('Profile not found');
    return row;
  }

  async get(userId: string) {
    const privacy = await this.privacy(userId);
    if (privacy.routine_learning_enabled) {
      await this.refreshIfStale(userId, privacy.timezone);
    }
    const signals = await this.database.query<SignalRow>(
      `SELECT id, kind, value, confidence, sample_size, computed_at
         FROM routine_signal
        WHERE user_id = $1 AND enabled AND sample_size >= $2
        ORDER BY kind, confidence DESC`,
      [userId, SAMPLE_THRESHOLD],
    );
    return {
      enabled: privacy.routine_learning_enabled,
      matching_enabled: privacy.routine_matching_enabled,
      visibility: privacy.routine_visibility,
      sample_threshold: SAMPLE_THRESHOLD,
      data: signals.rows.map((row) => ({
        id: row.id,
        kind: KIND_TO_API[row.kind] ?? row.kind,
        value: row.value,
        confidence: Number(row.confidence),
        sample_size: row.sample_size,
        computed_at: row.computed_at,
      })),
    };
  }

  private async refreshIfStale(userId: string, timezone: string): Promise<void> {
    const freshness = await this.database.query<{ stale: boolean }>(
      `SELECT COALESCE(max(computed_at), now() - interval '2 days')
              < now() - ($2 || ' hours')::interval AS stale
         FROM routine_signal WHERE user_id = $1`,
      [userId, String(REFRESH_HOURS)],
    );
    if (!freshness.rows[0]?.stale) return;
    await this.derive(userId, timezone);
  }

  /**
   * Derives only aggregate signals from records the member explicitly created:
   * check-ins they initiated and events they attended. No location history is
   * read here and no signal is produced below the sample threshold.
   */
  private async derive(userId: string, timezone: string): Promise<void> {
    const [checkins, activities, suppressed] = await Promise.all([
      this.database.query<CheckinRow>(
        `SELECT c.created_at, v.id AS venue_id, v.name AS venue_name
           FROM checkin c
           JOIN venue v ON v.id = c.venue_id
          WHERE c.user_id = $1 AND c.cancelled_at IS NULL AND c.deleted_at IS NULL
            AND c.created_at > now() - ($2 || ' days')::interval
          ORDER BY c.created_at`,
        [userId, String(HISTORY_DAYS)],
      ),
      this.database.query<{ activity_id: string; activity_name: string; attended_at: Date }>(
        `SELECT e.activity_node_id AS activity_id,
                COALESCE(t.name, n.slug::text) AS activity_name,
                e.starts_at AS attended_at
           FROM event_attendance a
           JOIN event e ON e.id = a.event_id
           JOIN activity_node n ON n.id = e.activity_node_id
           LEFT JOIN activity_translation t
             ON t.activity_node_id = n.id AND t.locale = 'en'
          WHERE a.user_id = $1 AND a.state IN ('confirmed', 'checked_in')
            AND e.starts_at > now() - ($2 || ' days')::interval`,
        [userId, String(HISTORY_DAYS)],
      ),
      this.database.query<{ kind: string; value: string }>(
        `SELECT kind, value FROM routine_signal
          WHERE user_id = $1 AND NOT enabled`,
        [userId],
      ),
    ]);
    const suppressedKeys = new Set(
      suppressed.rows.map((row) => `${row.kind}:${row.value}`),
    );

    const weekdayFormatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      weekday: 'long',
    });
    const total = checkins.rows.length;
    const counts = new Map<string, { kind: string; value: string; count: number }>();
    const bump = (kind: string, value: string): void => {
      const key = `${kind}:${value}`;
      const current = counts.get(key);
      if (current) current.count += 1;
      else counts.set(key, { kind, value, count: 1 });
    };

    for (const checkin of checkins.rows) {
      bump('typical_weekday', weekdayFormatter.format(checkin.created_at));
      bump('typical_time', bucketForHour(zonedHour(checkin.created_at.getTime(), timezone)));
      bump('typical_venue', checkin.venue_name);
    }
    const activityTotal = activities.rows.length;
    for (const activity of activities.rows) {
      bump('typical_activity', activity.activity_name);
    }

    const signals = [...counts.values()]
      .filter(
        (entry) =>
          entry.count >= SAMPLE_THRESHOLD &&
          !suppressedKeys.has(`${entry.kind}:${entry.value}`),
      )
      .map((entry) => {
        const base = entry.kind === 'typical_activity' ? activityTotal : total;
        return {
          kind: entry.kind,
          value: entry.value,
          confidence: Math.min(1, Math.round((entry.count / Math.max(1, base)) * 1000) / 1000),
          sampleSize: entry.count,
        };
      });

    await this.database.transaction(async (client) => {
      // Disabled rows are deliberate member removals; keep them so the next
      // derivation cannot resurrect the same derived routine signal.
      await client.query(
        'DELETE FROM routine_signal WHERE user_id = $1 AND enabled',
        [userId],
      );
      for (const signal of signals) {
        await client.query(
          `INSERT INTO routine_signal
             (id, user_id, kind, value, confidence, sample_size, computed_at)
           VALUES ($1, $2, $3, $4, $5, $6, now())`,
          [uuidv7(), userId, signal.kind, signal.value, signal.confidence, signal.sampleSize],
        );
      }
      await this.audit.record(
        {
          actorType: 'system',
          action: 'routine.derive',
          targetType: 'app_user',
          targetId: userId,
          after: { signals: signals.length, checkins: total, attended: activityTotal },
        },
        client,
      );
    });
  }

  async update(userId: string, dto: RoutineUpdateDto) {
    const fields: string[] = [];
    const values: unknown[] = [userId];
    if (dto.enabled !== undefined) {
      values.push(dto.enabled);
      fields.push(`routine_learning_enabled = $${String(values.length)}`);
    }
    if (dto.matching_enabled !== undefined) {
      values.push(dto.matching_enabled);
      fields.push(`routine_matching_enabled = $${String(values.length)}`);
    }
    if (dto.visibility !== undefined) {
      values.push(dto.visibility);
      fields.push(`routine_visibility = $${String(values.length)}`);
    }
    if (fields.length > 0) {
      await this.database.query(
        `UPDATE profile_privacy SET ${fields.join(', ')} WHERE user_id = $1`,
        values,
      );
    }
    return this.get(userId);
  }

  async reset(userId: string): Promise<void> {
    await this.database.transaction(async (client) => {
      // Reset stops learning as well as deleting the derived rows. Otherwise the
      // next read would immediately rebuild the same signals from retained
      // check-ins, which would make "reset" effectively do nothing.
      await client.query(
        `UPDATE profile_privacy
            SET routine_learning_enabled = false,
                routine_matching_enabled = false
          WHERE user_id = $1`,
        [userId],
      );
      await client.query('DELETE FROM routine_signal WHERE user_id = $1', [userId]);
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'routine.reset',
          targetType: 'app_user',
          targetId: userId,
        },
        client,
      );
    });
  }

  async removeSignal(userId: string, signalId: string): Promise<void> {
    // Retain the row as disabled rather than deleting it: derivation is
    // aggregate and would otherwise recreate the exact signal from the same
    // retained check-ins immediately after removal.
    const result = await this.database.query(
      `UPDATE routine_signal
          SET enabled = false, updated_at = now()
        WHERE id = $1 AND user_id = $2 AND enabled`,
      [signalId, userId],
    );
    if (result.rowCount === 0) throw Errors.notFound('Routine signal not found');
    await this.audit.record({
      actorType: 'member',
      actorId: userId,
      action: 'routine.signal_removed',
      targetType: 'routine_signal',
      targetId: signalId,
    });
  }
}
