import { Inject, Injectable } from '@nestjs/common';
import { Database, uuidv7 } from '@swolo/platform';
import type { PoolClient } from 'pg';
import type { AppConfig } from '@swolo/platform';
import { APP_CONFIG } from '../tokens.js';
import { AuditService } from '../common/audit/audit.service.js';
import { Errors } from '../common/app-error.js';
import { FeatureFlagsService } from '../common/features/feature-flags.service.js';
import { clampLimit, decodeCursor, encodeCursor, page } from '../common/http/pagination.js';
import { OutboxService } from '../common/outbox/outbox.service.js';
import { MediaService } from '../media/media.service.js';
import { ProfileSummaryService } from '../profiles/profile-summary.service.js';
import { ClubsService } from '../communities/clubs.service.js';
import { CommunityAccessService } from '../communities/community-access.service.js';
import {
  type EventAlbumCreateDto,
  type EventAlbumItemDto,
  type EventAttendanceDto,
  type EventCancelDto,
  type EventCreateDto,
  type EventFeedbackDto,
  type EventRecapDto,
  type EventReportDto,
  type EventRsvpDto,
  type EventSearchQueryDto,
  type EventSeriesCreateDto,
  type EventSeriesUpdateDto,
  type EventUpdateDto,
  type ParticipantVisibilityDto,
} from './dto.js';

interface EventRow {
  id: string;
  series_id: string | null;
  organiser_id: string;
  club_id: string | null;
  crew_id: string | null;
  venue_id: string | null;
  activity_node_id: string;
  title: string;
  description: string | null;
  starts_at: Date;
  ends_at: Date;
  instance_local_date: string;
  timezone: string;
  capacity: number | null;
  waitlist_enabled: boolean;
  join_policy: string;
  visibility: string;
  status: string;
  is_open_invite: boolean;
  experience_level: string | null;
  intensity: string | null;
  equipment: string | null;
  accessibility_notes: string | null;
  accessibility_verified: boolean;
  price_amount_minor: number | null;
  price_currency_code: string | null;
  product_id: string | null;
  cancellation_policy: string | null;
  recap: string | null;
  allow_maybe: boolean;
  attendance_confirmation_required: boolean;
  beginner_friendly: boolean;
  all_abilities_welcome: boolean;
  welcome_message: string | null;
  emergency_contact_note: string | null;
  organiser_contact_note: string | null;
  cancelled_at: Date | null;
  cancelled_reason: string | null;
  series_overrides: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
  duration_minutes: number;
  local_start_time: string;
  latitude: number | null;
  longitude: number | null;
  activity_name: string;
  activity_slug: string;
  venue_name: string | null;
  venue_slug: string | null;
  venue_city: string | null;
  venue_country_code: string | null;
  venue_verification_status: string | null;
  venue_claim_status: string | null;
  going_count: number;
  waitlist_count: number;
  viewer_rsvp_state: string | null;
  viewer_waitlist_position: number | null;
  viewer_attendance_state: string | null;
}

interface VenueRow {
  id: string;
  name: string;
  slug: string;
  venue_type: string;
  description: string | null;
  city: string | null;
  region: string | null;
  postal_code: string | null;
  country_code: string;
  timezone: string;
  latitude: number;
  longitude: number;
  verification_status: string;
  claim_status: string;
}

const EVENT_SELECT = `
  SELECT e.*,
         COALESCE((SELECT t.name FROM activity_translation t
                    WHERE t.activity_node_id = a.id
                    ORDER BY (t.locale = 'en-GB') DESC, t.locale LIMIT 1), a.slug::text) AS activity_name,
         a.slug::text AS activity_slug,
         v.name AS venue_name, v.slug::text AS venue_slug, v.city AS venue_city,
         v.country_code AS venue_country_code, v.verification_status AS venue_verification_status,
         v.claim_status AS venue_claim_status,
         EXTRACT(EPOCH FROM (e.ends_at - e.starts_at))::int / 60 AS duration_minutes,
         to_char(e.starts_at AT TIME ZONE e.timezone, 'HH24:MI') AS local_start_time,
         ST_Y(e.meeting_point::geometry)::float8 AS latitude,
         ST_X(e.meeting_point::geometry)::float8 AS longitude,
         (SELECT count(*)::int FROM (
            SELECT r.user_id FROM event_rsvp r WHERE r.event_id = e.id AND r.state = 'going'
            UNION
            SELECT a.user_id FROM event_attendance a
             WHERE a.event_id = e.id AND a.state IN ('confirmed', 'checked_in')
          ) participants) AS going_count,
         (SELECT count(*)::int FROM event_waitlist_entry w
           WHERE w.event_id = e.id AND w.state IN ('waiting', 'offered')) AS waitlist_count,
         (SELECT r.state FROM event_rsvp r WHERE r.event_id = e.id AND r.user_id = $1) AS viewer_rsvp_state,
         (SELECT w.position FROM event_waitlist_entry w
           WHERE w.event_id = e.id AND w.user_id = $1 AND w.state IN ('waiting', 'offered')) AS viewer_waitlist_position,
         (SELECT a2.state FROM event_attendance a2 WHERE a2.event_id = e.id AND a2.user_id = $1) AS viewer_attendance_state
    FROM event e
    JOIN activity_node a ON a.id = e.activity_node_id
    LEFT JOIN venue v ON v.id = e.venue_id
`;

function assertTimezone(timezone: string): void {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: timezone }).format(new Date());
  } catch {
    throw Errors.validation([{ field: 'timezone', code: 'invalid_value', message: 'must be a valid IANA timezone' }]);
  }
}

function parseDate(value: string, field: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw Errors.validation([{ field, code: 'invalid_value', message: 'must be an ISO-8601 timestamp' }]);
  }
  return date;
}

function localDateString(date: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function localTimeString(date: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

function isoDate(value: string, field: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw Errors.validation([{ field, code: 'invalid_value', message: 'must be YYYY-MM-DD' }]);
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    throw Errors.validation([{ field, code: 'invalid_value', message: 'must be a valid date' }]);
  }
  return date;
}

interface Recurrence {
  readonly dates: string[];
  readonly interval: number;
  readonly frequency: 'DAILY' | 'WEEKLY';
}

function instanceDate(value: string | Date): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : value;
}

function parseRrule(rrule: string, startsOn: string, endsOn: string | undefined): Recurrence {
  const entries = new Map<string, string>();
  for (const part of rrule.replace(/^RRULE:/i, '').split(';')) {
    const [key, value] = part.split('=');
    if (key && value) entries.set(key.toUpperCase(), value.toUpperCase());
  }
  const frequency = entries.get('FREQ');
  if (frequency !== 'DAILY' && frequency !== 'WEEKLY') {
    throw Errors.validation([{ field: 'rrule', code: 'unsupported', message: 'only FREQ=DAILY and FREQ=WEEKLY are supported' }]);
  }
  const interval = Math.max(1, Math.min(52, Number(entries.get('INTERVAL') ?? 1)));
  if (!Number.isInteger(interval)) {
    throw Errors.validation([{ field: 'rrule', code: 'invalid_value', message: 'INTERVAL must be an integer' }]);
  }
  const count = entries.has('COUNT')
    ? Math.min(366, Math.max(1, Number(entries.get('COUNT'))))
    : 366;
  if (!Number.isFinite(count)) {
    throw Errors.validation([{ field: 'rrule', code: 'invalid_value', message: 'COUNT must be a number' }]);
  }
  const until = entries.get('UNTIL');
  const untilDate = until ? new Date(`${until.slice(0, 4)}-${until.slice(4, 6)}-${until.slice(6, 8)}T23:59:59Z`) : null;
  if (untilDate && Number.isNaN(untilDate.getTime())) {
    throw Errors.validation([{ field: 'rrule', code: 'invalid_value', message: 'UNTIL is invalid' }]);
  }
  const byDay = entries.get('BYDAY')?.split(',').filter(Boolean);
  const dayNames = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const weekdays = new Set(
    (byDay && byDay.length > 0
      ? byDay
      : [dayNames[new Date(`${startsOn}T00:00:00Z`).getUTCDay()]!]
    ).map((day) => dayNames.indexOf(day.slice(-2))),
  );
  if ([...weekdays].some((day) => day < 0)) {
    throw Errors.validation([{ field: 'rrule', code: 'invalid_value', message: 'BYDAY is invalid' }]);
  }
  const start = isoDate(startsOn, 'starts_on');
  const end = endsOn ? isoDate(endsOn, 'ends_on') : new Date(start.getTime() + 366 * 86_400_000);
  if (end < start) throw Errors.validation([{ field: 'ends_on', code: 'invalid_value', message: 'must not be before starts_on' }]);
  const dates: string[] = [];
  for (let cursor = new Date(start); cursor <= end && dates.length < count; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    if (untilDate && cursor > untilDate) break;
    const day = cursor.getUTCDay();
    if (frequency === 'WEEKLY') {
      if (!weekdays.has(day)) continue;
      const weeks = Math.floor((cursor.getTime() - start.getTime()) / (7 * 86_400_000));
      if (weeks % interval !== 0) continue;
    } else if (Math.floor((cursor.getTime() - start.getTime()) / 86_400_000) % interval !== 0) {
      continue;
    }
    dates.push(cursor.toISOString().slice(0, 10));
    if (dates.length >= 366) break;
  }
  if (dates.length === 0) {
    throw Errors.validation([{ field: 'rrule', code: 'invalid_value', message: 'does not produce any instances' }]);
  }
  return { dates, interval, frequency };
}

@Injectable()
export class EventsService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly access: CommunityAccessService,
    private readonly clubs: ClubsService,
    private readonly profiles: ProfileSummaryService,
    private readonly media: MediaService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly features: FeatureFlagsService,
  ) {}

  private async eventRow(eventId: string, userId: string | null): Promise<EventRow> {
    const result = await this.database.query<EventRow>(`${EVENT_SELECT} WHERE e.id = $2`, [userId, eventId]);
    if (!result.rows[0]) throw Errors.notFound('Event not found');
    return result.rows[0];
  }

  private async followState(userId: string | null, otherId: string): Promise<{ following: boolean; connected: boolean }> {
    if (!userId) return { following: false, connected: false };
    const [follow, connection] = await Promise.all([
      this.database.query('SELECT 1 FROM follow WHERE follower_id = $1 AND followee_id = $2', [userId, otherId]),
      this.database.query(
        `SELECT 1 FROM connection
          WHERE (user_a_id = least($1::uuid, $2::uuid) AND user_b_id = greatest($1::uuid, $2::uuid))`,
        [userId, otherId],
      ),
    ]);
    return { following: follow.rows.length > 0, connected: connection.rows.length > 0 };
  }

  private async canViewEvent(event: EventRow, userId: string | null): Promise<boolean> {
    if (event.organiser_id === userId) return true;
    if (event.status === 'cancelled' && event.visibility === 'public') return true;
    if (event.visibility === 'public') return true;
    if (!userId) return false;
    const blocked = await this.database.query(
      `SELECT 1 FROM block WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1)`,
      [userId, event.organiser_id],
    );
    if (blocked.rows.length > 0) return false;
    if (event.visibility === 'followers') return (await this.followState(userId, event.organiser_id)).following;
    if (event.visibility === 'connections') return (await this.followState(userId, event.organiser_id)).connected;
    if (event.visibility === 'club' && event.club_id) {
      const member = await this.access.membership(event.club_id, userId);
      return member?.status === 'active';
    }
    if (event.visibility === 'crew' && event.crew_id) {
      try {
        await this.access.requireCrewAccess(event.crew_id, userId);
        return true;
      } catch {
        return false;
      }
    }
    if (event.visibility === 'invite_only') {
      const invitation = await this.database.query(
        `SELECT 1 FROM event_invitation WHERE event_id = $1 AND invitee_id = $2 AND status IN ('pending','accepted')`,
        [event.id, userId],
      );
      if (invitation.rows.length > 0) return true;
      const rsvp = await this.database.query(
        `SELECT 1 FROM event_rsvp WHERE event_id = $1 AND user_id = $2 AND state IN ('going','maybe')`,
        [event.id, userId],
      );
      return rsvp.rows.length > 0;
    }
    return false;
  }

  private async requireViewEvent(eventId: string, userId: string | null): Promise<EventRow> {
    const event = await this.eventRow(eventId, userId);
    if (!(await this.canViewEvent(event, userId))) throw Errors.notFound('Event not found');
    return event;
  }

  private async isOrganiser(event: EventRow, userId: string): Promise<boolean> {
    if (event.organiser_id === userId) return true;
    if (event.club_id) return this.access.hasPermission(event.club_id, userId, 'club.events.manage');
    if (event.crew_id) {
      const member = await this.database.query<{ role: string; status: string }>(
        `SELECT role, status FROM crew_member WHERE crew_id = $1 AND user_id = $2`,
        [event.crew_id, userId],
      );
      return member.rows[0]?.role === 'leader' && member.rows[0]?.status === 'active';
    }
    return false;
  }

  private async requireOrganiser(event: EventRow, userId: string): Promise<void> {
    if (!(await this.isOrganiser(event, userId))) {
      throw Errors.forbidden('Only the event organiser or a club event manager can do this');
    }
  }

  private async eventResponse(event: EventRow, requestOrigin: string) {
    const organiser = await this.profiles.summary(event.organiser_id, requestOrigin);
    let venue: VenueRow | null = null;
    if (event.venue_id) {
      const result = await this.database.query<VenueRow>(
        `SELECT id, name, slug::text AS slug, venue_type, description, city, region, postal_code,
                country_code, timezone, ST_Y(location::geometry)::float8 AS latitude,
                ST_X(location::geometry)::float8 AS longitude, verification_status, claim_status
           FROM venue WHERE id = $1`,
        [event.venue_id],
      );
      venue = result.rows[0] ?? null;
    }
    const club = event.club_id
      ? await this.database.query<{ id: string; name: string; slug: string; privacy_mode: string }>(
          'SELECT id, name, slug::text AS slug, privacy_mode FROM club WHERE id = $1',
          [event.club_id],
        )
      : null;
    const crew = event.crew_id
      ? await this.database.query<{ id: string; name: string; join_policy: string }>(
          'SELECT id, name, join_policy FROM crew WHERE id = $1',
          [event.crew_id],
        )
      : null;
    const viewerAttendance = event.viewer_attendance_state;
    return {
      id: event.id,
      series_id: event.series_id,
      title: event.title,
      description: event.description,
      activity_node_id: event.activity_node_id,
      activity: {
        id: event.activity_node_id,
        name: event.activity_name,
        slug: event.activity_slug,
      },
      organiser,
      organiser_contact_note: event.organiser_contact_note,
      club_id: event.club_id,
      club: club?.rows[0] ?? null,
      crew_id: event.crew_id,
      crew: crew?.rows[0] ?? null,
      venue,
      meeting_point:
        event.latitude !== null && event.longitude !== null
          ? { latitude: event.latitude, longitude: event.longitude, approximate: true }
          : null,
      starts_at: event.starts_at.toISOString(),
      ends_at: event.ends_at.toISOString(),
      timezone: event.timezone,
      local_start_time: event.local_start_time,
      duration_minutes: event.duration_minutes,
      capacity: event.capacity,
      waitlist_enabled: event.waitlist_enabled,
      going_count: event.going_count,
      waitlist_count: event.waitlist_count,
      visibility: event.visibility,
      join_policy: event.join_policy,
      status: event.status,
      is_open_invite: event.is_open_invite,
      is_paid: event.price_amount_minor !== null && event.price_amount_minor > 0,
      price:
        event.price_amount_minor !== null
          ? { amount_minor: event.price_amount_minor, currency: event.price_currency_code ?? 'GBP' }
          : null,
      level: event.experience_level,
      intensity: event.intensity,
      equipment: event.equipment,
      accessibility_notes: event.accessibility_notes,
      accessibility_verified: event.accessibility_verified,
      cancellation_policy: event.cancellation_policy,
      recap: event.recap,
      allow_maybe: event.allow_maybe,
      attendance_confirmation_required: event.attendance_confirmation_required,
      beginner_friendly: event.beginner_friendly,
      all_abilities_welcome: event.all_abilities_welcome,
      welcome_message: event.welcome_message,
      emergency_contact_note: event.emergency_contact_note,
      viewer_rsvp_state: event.viewer_waitlist_position ? null : event.viewer_rsvp_state,
      viewer_waitlist_position: event.viewer_waitlist_position,
      viewer_attendance_state: viewerAttendance,
      cancelled_at: event.cancelled_at?.toISOString() ?? null,
      cancelled_reason: event.cancelled_reason,
      created_at: event.created_at.toISOString(),
      updated_at: event.updated_at.toISOString(),
    };
  }

  async search(
    userId: string | null,
    query: EventSearchQueryDto,
    requestOrigin: string,
  ) {
    const limit = clampLimit(query.limit);
    const cursor = decodeCursor(query.cursor, 2);
    const values: unknown[] = [userId];
    const where = [
      `e.status IN ('published', 'completed')`,
      `(
        e.visibility = 'public'
        OR e.organiser_id = $1
        OR (e.visibility = 'followers' AND EXISTS (
          SELECT 1 FROM follow f WHERE f.follower_id = $1 AND f.followee_id = e.organiser_id
        ))
        OR (e.visibility = 'connections' AND EXISTS (
          SELECT 1 FROM connection c WHERE c.user_a_id = least($1::uuid, e.organiser_id)
            AND c.user_b_id = greatest($1::uuid, e.organiser_id)
        ))
        OR (e.visibility = 'club' AND e.club_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM club_member m WHERE m.club_id = e.club_id AND m.user_id = $1 AND m.status = 'active'
        ))
        OR (e.visibility = 'crew' AND e.crew_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM crew_member m WHERE m.crew_id = e.crew_id AND m.user_id = $1 AND m.status = 'active'
        ))
        OR (e.visibility = 'invite_only' AND (
          EXISTS (SELECT 1 FROM event_invitation i WHERE i.event_id = e.id AND i.invitee_id = $1
                   AND i.status IN ('pending','accepted'))
          OR EXISTS (SELECT 1 FROM event_rsvp r WHERE r.event_id = e.id AND r.user_id = $1
                     AND r.state IN ('going','maybe'))
        ))
      )`,
    ];
    if (query.q) {
      values.push(`%${query.q.trim()}%`);
      where.push(`(e.title ILIKE $${values.length} OR e.description ILIKE $${values.length})`);
    }
    if (query.activity_node_id) {
      values.push(query.activity_node_id);
      where.push(
        `(e.activity_node_id = $${values.length} OR EXISTS (
          SELECT 1 FROM activity_node child WHERE child.parent_id = $${values.length}
            AND child.id = e.activity_node_id
        ))`,
      );
    }
    if (query.club_id) {
      values.push(query.club_id);
      where.push(`e.club_id = $${values.length}`);
    }
    if (query.crew_id) {
      values.push(query.crew_id);
      where.push(`e.crew_id = $${values.length}`);
    }
    if (query.open_invite !== undefined) {
      values.push(query.open_invite);
      where.push(`e.is_open_invite = $${values.length}`);
    }
    if (query.activity_node_id) {
      // activity filtering is already applied
    }
    if (query.from) {
      values.push(parseDate(query.from, 'from'));
      where.push(`e.starts_at >= $${values.length}`);
    }
    if (query.to) {
      values.push(parseDate(query.to, 'to'));
      where.push(`e.starts_at < $${values.length}`);
    }
    const now = new Date();
    if (query.period === 'past') {
      where.push(`e.starts_at < now()`);
    } else if (!query.from) {
      values.push(now);
      where.push(`e.starts_at >= $${values.length}`);
    }
    const hasLocation =
      query.latitude !== undefined && query.longitude !== undefined && query.radius_km !== undefined;
    if (hasLocation) {
      values.push(query.longitude, query.latitude, query.radius_km);
      where.push(
        `e.meeting_point IS NOT NULL AND ST_DWithin(e.meeting_point,
          ST_SetSRID(ST_MakePoint($${values.length - 2}, $${values.length - 1}), 4326)::geography,
          $${values.length} * 1000)`,
      );
    }
    if (cursor) {
      values.push(cursor[0] as string, cursor[1] as string);
      where.push(`(e.starts_at, e.id) > ($${values.length - 1}::timestamptz, $${values.length}::uuid)`);
    }
    values.push(limit + 1);
    const rows = await this.database.query<EventRow>(
      `${EVENT_SELECT} WHERE ${where.join(' AND ')}
       ORDER BY e.starts_at, e.id LIMIT $${values.length}`,
      values,
    );
    const paged = page(rows.rows, limit, (row) => encodeCursor([row.starts_at.toISOString(), row.id]));
    return {
      data: await Promise.all(
        paged.data.map((row) => this.eventResponse(row, requestOrigin)),
      ),
      page: paged.page,
    };
  }

  async detail(eventId: string, userId: string | null, requestOrigin: string) {
    const event = await this.requireViewEvent(eventId, userId);
    return this.eventResponse(event, requestOrigin);
  }

  private async validateEventShape(
    userId: string,
    dto: EventCreateDto,
    existing?: EventRow,
  ): Promise<{
    startsAt: Date;
    endsAt: Date;
    duration: number;
    startsAtIso: string;
  }> {
    assertTimezone(dto.timezone);
    const startsAt = parseDate(dto.starts_at, 'starts_at');
    if (!existing && startsAt.getTime() < Date.now() - 5 * 60_000) {
      throw Errors.validation([{ field: 'starts_at', code: 'invalid_value', message: 'must be in the future' }]);
    }
    const duration = dto.duration_minutes ?? 60;
    const endsAt = new Date(startsAt.getTime() + duration * 60_000);
    if (duration < 15 || duration > 1440) {
      throw Errors.validation([{ field: 'duration_minutes', code: 'invalid_value', message: 'must be between 15 and 1440' }]);
    }
    const activity = await this.database.query('SELECT 1 FROM activity_node WHERE id = $1 AND is_active', [
      dto.activity_node_id,
    ]);
    if (activity.rows.length === 0) {
      throw Errors.validation([{ field: 'activity_node_id', code: 'invalid_value', message: 'Unknown activity' }]);
    }
    if (dto.venue_id) {
      const venue = await this.database.query('SELECT 1 FROM venue WHERE id = $1 AND deleted_at IS NULL', [dto.venue_id]);
      if (venue.rows.length === 0) {
        throw Errors.validation([{ field: 'venue_id', code: 'invalid_value', message: 'Unknown venue' }]);
      }
    }
    if (dto.meeting_point_latitude !== undefined || dto.meeting_point_longitude !== undefined) {
      if (dto.meeting_point_latitude === undefined || dto.meeting_point_longitude === undefined) {
        throw Errors.validation([
          { field: 'meeting_point_latitude', code: 'invalid_value', message: 'latitude and longitude must be supplied together' },
        ]);
      }
    }
    if (dto.club_id) {
      const member = await this.access.membership(dto.club_id, userId);
      if (!member || member.status !== 'active') throw Errors.forbidden('Active club membership is required');
      if (!(await this.access.hasPermission(dto.club_id, userId, 'club.events.manage'))) {
        throw Errors.forbidden('Your club role cannot create events');
      }
    }
    if (dto.crew_id) {
      const crew = await this.access.requireCrewAccess(dto.crew_id, userId);
      if (crew.role !== 'leader') throw Errors.forbidden('Only the crew leader can create crew events');
    }
    if (dto.visibility === 'club' && !dto.club_id) {
      throw Errors.validation([{ field: 'club_id', code: 'required', message: 'club visibility requires club_id' }]);
    }
    if (dto.visibility === 'crew' && !dto.crew_id) {
      throw Errors.validation([{ field: 'crew_id', code: 'required', message: 'crew visibility requires crew_id' }]);
    }
    if (dto.join_policy === 'members_only' && !dto.club_id && !dto.crew_id) {
      throw Errors.validation([{ field: 'join_policy', code: 'invalid_value', message: 'members_only requires a club or crew' }]);
    }
    if (dto.allow_maybe === false && dto.join_policy === 'open' && dto.capacity === undefined) {
      // allowed; maybe is simply rejected by RSVP
    }
    if (dto.price_currency_code && dto.price_amount_minor === undefined) {
      throw Errors.validation([{ field: 'price_amount_minor', code: 'required', message: 'price amount is required' }]);
    }
    if (dto.price_amount_minor !== undefined && !dto.price_currency_code) {
      throw Errors.validation([{ field: 'price_currency_code', code: 'required', message: 'currency is required with a price' }]);
    }
    return { startsAt, endsAt, duration, startsAtIso: startsAt.toISOString() };
  }

  async create(
    userId: string,
    dto: EventCreateDto,
    requestOrigin: string,
    options: { readonly seriesId?: string; readonly instanceDate?: string } = {},
  ) {
    const shape = await this.validateEventShape(userId, dto);
    const eventId = uuidv7();
    const localDate = options.instanceDate ?? localDateString(shape.startsAt, dto.timezone);
    await this.database.transaction(async (client) => {
      const hasPoint = dto.meeting_point_latitude !== undefined;
      await client.query(
        `INSERT INTO event
           (id, series_id, organiser_id, club_id, crew_id, venue_id, activity_node_id,
            title, description, starts_at, ends_at, instance_local_date, timezone,
            meeting_point, capacity, waitlist_enabled, join_policy, visibility, status,
            is_open_invite, experience_level, intensity, equipment, accessibility_notes,
            accessibility_verified, price_amount_minor, price_currency_code, cancellation_policy,
            allow_maybe, attendance_confirmation_required, beginner_friendly, all_abilities_welcome,
            welcome_message, emergency_contact_note, organiser_contact_note)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
                 CASE WHEN $14::boolean THEN ST_SetSRID(ST_MakePoint($15, $16), 4326)::geography ELSE NULL END,
                 $17, $18, $19, $20, 'published', $21, $22, $23, $24, $25, $26, $27, $28, $29,
                 $30, $31, $32, $33, $34, $35, $36)`,
        [
          eventId,
          options.seriesId ?? null,
          userId,
          dto.club_id ?? null,
          dto.crew_id ?? null,
          dto.venue_id ?? null,
          dto.activity_node_id,
          dto.title,
          dto.description ?? null,
          shape.startsAt,
          shape.endsAt,
          localDate,
          dto.timezone,
          hasPoint,
          dto.meeting_point_longitude ?? 0,
          dto.meeting_point_latitude ?? 0,
          dto.capacity ?? null,
          dto.waitlist_enabled ?? true,
          dto.join_policy,
          dto.visibility,
          dto.is_open_invite ?? false,
          dto.level ?? null,
          dto.intensity ?? null,
          dto.equipment ?? null,
          dto.accessibility_notes ?? null,
          dto.accessibility_verified ?? false,
          dto.price_amount_minor ?? null,
          dto.price_currency_code ?? null,
          dto.cancellation_policy ?? null,
          dto.allow_maybe ?? true,
          dto.attendance_confirmation_required ?? true,
          dto.beginner_friendly ?? false,
          dto.all_abilities_welcome ?? false,
          dto.welcome_message ?? null,
          dto.emergency_contact_note ?? null,
          dto.organiser_contact_note ?? null,
        ],
      );
      await client.query(
        `INSERT INTO event_participant_visibility (event_id, user_id, visible_to_others)
         VALUES ($1, $2, true) ON CONFLICT DO NOTHING`,
        [eventId, userId],
      );
      await client.query(
        `INSERT INTO event_change_log (id, event_id, changed_by, before_state, after_state, reason)
         VALUES ($1, $2, $3, NULL, $4, 'Event created')`,
        [uuidv7(), eventId, userId, JSON.stringify({ title: dto.title, starts_at: shape.startsAtIso })],
      );
      if (dto.club_id) {
        await this.createEventChannel(client, dto.club_id, eventId, dto.title, userId);
      }
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'events.event.created',
          targetType: 'event',
          targetId: eventId,
          after: { title: dto.title, visibility: dto.visibility },
        },
        client,
      );
      await this.outbox.publish(
        {
          aggregateType: 'event',
          aggregateId: eventId,
          eventType: 'event.created',
          payload: { event_id: eventId, organiser_id: userId },
        },
        client,
      );
    });
    if (dto.club_id) await this.clubs.syncMilestones(dto.club_id);
    return this.eventResponse(await this.eventRow(eventId, userId), requestOrigin);
  }

  private async createEventChannel(
    client: PoolClient,
    clubId: string,
    eventId: string,
    title: string,
    userId: string,
  ): Promise<void> {
    const conversationId = uuidv7();
    const channelId = uuidv7();
    const name = `event-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 42)}-${eventId.slice(-5)}`;
    await client.query(
      `INSERT INTO conversation (id, created_by, kind, title) VALUES ($1, $2, 'event', $3)`,
      [conversationId, userId, title],
    );
    await client.query(
      `INSERT INTO conversation_member (conversation_id, user_id, role) VALUES ($1, $2, 'owner')`,
      [conversationId, userId],
    );
    await client.query(
      `INSERT INTO community_channel
         (id, club_id, conversation_id, name, kind, visibility, description, event_id, created_by)
       VALUES ($1, $2, $3, $4, 'event', 'members', $5, $6, $7)`,
      [channelId, clubId, conversationId, name, `Discussion for ${title}`, eventId, userId],
    );
  }

  async update(
    userId: string,
    eventId: string,
    dto: EventUpdateDto,
    requestOrigin: string,
    options: { readonly notify?: boolean } = {},
  ) {
    const current = await this.requireViewEvent(eventId, userId);
    await this.requireOrganiser(current, userId);
    const merged = {
      ...current,
      ...dto,
      title: dto.title ?? current.title,
      description: dto.description ?? current.description ?? undefined,
      activity_node_id: dto.activity_node_id ?? current.activity_node_id,
      starts_at: dto.starts_at ?? current.starts_at.toISOString(),
      timezone: dto.timezone ?? current.timezone,
      duration_minutes: dto.duration_minutes ?? current.duration_minutes,
      capacity: dto.capacity ?? current.capacity ?? undefined,
      waitlist_enabled: dto.waitlist_enabled ?? current.waitlist_enabled,
      visibility: dto.visibility ?? current.visibility,
      join_policy: dto.join_policy ?? current.join_policy,
      club_id: dto.club_id ?? current.club_id ?? undefined,
      crew_id: dto.crew_id ?? current.crew_id ?? undefined,
      venue_id: dto.venue_id ?? current.venue_id ?? undefined,
      level: dto.level ?? current.experience_level ?? undefined,
      intensity: dto.intensity ?? current.intensity ?? undefined,
      equipment: dto.equipment ?? current.equipment ?? undefined,
      accessibility_notes: dto.accessibility_notes ?? current.accessibility_notes ?? undefined,
      accessibility_verified: dto.accessibility_verified ?? current.accessibility_verified,
      cancellation_policy: dto.cancellation_policy ?? current.cancellation_policy ?? undefined,
      allow_maybe: dto.allow_maybe ?? current.allow_maybe,
      attendance_confirmation_required: dto.attendance_confirmation_required ?? current.attendance_confirmation_required,
      beginner_friendly: dto.beginner_friendly ?? current.beginner_friendly,
      all_abilities_welcome: dto.all_abilities_welcome ?? current.all_abilities_welcome,
      price_amount_minor: dto.price_amount_minor ?? current.price_amount_minor ?? undefined,
      price_currency_code: dto.price_currency_code ?? current.price_currency_code ?? undefined,
    } as EventCreateDto;
    const shape = await this.validateEventShape(userId, merged, current);
    const material =
      current.starts_at.toISOString() !== shape.startsAtIso ||
      current.venue_id !== (merged.venue_id ?? null) ||
      current.capacity !== (merged.capacity ?? null);
    await this.database.transaction(async (client) => {
      await client.query('SELECT 1 FROM event WHERE id = $1 FOR UPDATE', [eventId]);
      if (merged.capacity !== undefined && merged.capacity !== null) {
        const occupied = await this.participantCount(client, eventId);
        if (occupied > merged.capacity) {
          throw Errors.conflict(
            'capacity_below_going_count',
            'Capacity cannot be lower than the number of confirmed participants',
          );
        }
      }
      await client.query(
        `UPDATE event SET
           title = $2, description = $3, activity_node_id = $4, venue_id = $5,
           starts_at = $6, ends_at = $7, instance_local_date = $8, timezone = $9,
           meeting_point = CASE WHEN $10::boolean
             THEN ST_SetSRID(ST_MakePoint($11, $12), 4326)::geography ELSE meeting_point END,
           capacity = $13, waitlist_enabled = $14, join_policy = $15, visibility = $16,
           is_open_invite = $17, experience_level = $18, intensity = $19, equipment = $20,
           accessibility_notes = $21, accessibility_verified = $22, price_amount_minor = $23,
           price_currency_code = $24, cancellation_policy = $25, allow_maybe = $26,
           attendance_confirmation_required = $27, beginner_friendly = $28,
           all_abilities_welcome = $29, welcome_message = $30, emergency_contact_note = $31,
           organiser_contact_note = $32, series_overrides = series_overrides || $33::jsonb,
           updated_at = now()
         WHERE id = $1`,
        [
          eventId,
          merged.title,
          merged.description ?? null,
          merged.activity_node_id,
          merged.venue_id ?? null,
          shape.startsAt,
          shape.endsAt,
          localDateString(shape.startsAt, merged.timezone),
          merged.timezone,
          merged.meeting_point_latitude !== undefined,
          merged.meeting_point_longitude ?? 0,
          merged.meeting_point_latitude ?? 0,
          merged.capacity ?? null,
          merged.waitlist_enabled ?? true,
          merged.join_policy,
          merged.visibility,
          merged.is_open_invite ?? false,
          merged.level ?? null,
          merged.intensity ?? null,
          merged.equipment ?? null,
          merged.accessibility_notes ?? null,
          merged.accessibility_verified ?? false,
          merged.price_amount_minor ?? null,
          merged.price_currency_code ?? null,
          merged.cancellation_policy ?? null,
          merged.allow_maybe ?? true,
          merged.attendance_confirmation_required ?? true,
          merged.beginner_friendly ?? false,
          merged.all_abilities_welcome ?? false,
          merged.welcome_message ?? null,
          merged.emergency_contact_note ?? null,
          merged.organiser_contact_note ?? null,
          JSON.stringify(material ? { detached: true } : {}),
        ],
      );
      await client.query(
        `INSERT INTO event_change_log (id, event_id, changed_by, before_state, after_state, reason)
         VALUES ($1, $2, $3, $4, $5, 'Event updated')`,
        [
          uuidv7(),
          eventId,
          userId,
          JSON.stringify({
            starts_at: current.starts_at.toISOString(),
            venue_id: current.venue_id,
            capacity: current.capacity,
          }),
          JSON.stringify({ starts_at: shape.startsAtIso, venue_id: merged.venue_id ?? null, capacity: merged.capacity ?? null }),
        ],
      );
      if (material && options.notify !== false) {
        await this.notifyParticipants(client, eventId, 'event.changed', 'Event details changed', {
          starts_at: shape.startsAtIso,
          venue_id: merged.venue_id ?? null,
        });
      }
    });
    return this.eventResponse(await this.eventRow(eventId, userId), requestOrigin);
  }

  private async notifyParticipants(
    client: Queryable,
    eventId: string,
    type: string,
    message: string,
    payload: Record<string, unknown> = {},
  ): Promise<void> {
    const rows = await client.query<{ user_id: string }>(
      `SELECT user_id FROM event_rsvp WHERE event_id = $1 AND state IN ('going','requested','maybe')
       UNION SELECT user_id FROM event_waitlist_entry WHERE event_id = $1 AND state IN ('waiting','offered')`,
      [eventId],
    );
    for (const row of rows.rows) {
      await this.access.notify(client, row.user_id, type, 'event', eventId, { event_id: eventId, message, ...payload }, uuidv7());
    }
  }

  async createSeries(userId: string, dto: EventSeriesCreateDto, requestOrigin: string) {
    assertTimezone(dto.timezone);
    const shape = await this.validateEventShape(userId, dto.event);
    const recurrence = parseRrule(dto.rrule, dto.starts_on, dto.ends_on);
    const localTime = localTimeString(shape.startsAt, dto.timezone);
    const seriesId = uuidv7();
    const startsOn = dto.starts_on;
    const endsOn = dto.ends_on ?? recurrence.dates.at(-1)!;
    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO event_series
           (id, organiser_id, club_id, crew_id, activity_node_id, title, rrule, timezone,
            local_start_time, duration_minutes, starts_on, ends_on, venue_id, description, capacity,
            waitlist_enabled, join_policy, visibility, is_open_invite, experience_level, intensity,
            equipment, accessibility_notes, price_amount_minor, price_currency_code,
            cancellation_policy, allow_maybe, beginner_friendly, all_abilities_welcome)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16,
                 $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29)`,
        [
          seriesId,
          userId,
          dto.event.club_id ?? null,
          dto.event.crew_id ?? null,
          dto.event.activity_node_id,
          dto.event.title,
          dto.rrule,
          dto.timezone,
          localTime,
          shape.duration,
          startsOn,
          endsOn,
          dto.event.venue_id ?? null,
          dto.event.description ?? null,
          dto.event.capacity ?? null,
          dto.event.waitlist_enabled ?? true,
          dto.event.join_policy,
          dto.event.visibility,
          dto.event.is_open_invite ?? false,
          dto.event.level ?? null,
          dto.event.intensity ?? null,
          dto.event.equipment ?? null,
          dto.event.accessibility_notes ?? null,
          dto.event.price_amount_minor ?? null,
          dto.event.price_currency_code ?? null,
          dto.event.cancellation_policy ?? null,
          dto.event.allow_maybe ?? true,
          dto.event.beginner_friendly ?? false,
          dto.event.all_abilities_welcome ?? false,
        ],
      );
      const localTimes = new Map<string, Date>();
      const rows = await client.query<{ local_date: string; starts_at: Date }>(
        `SELECT d::text AS local_date, ((d::date + $2::time) AT TIME ZONE $3) AS starts_at
           FROM unnest($1::date[]) AS d`,
        [recurrence.dates, localTime, dto.timezone],
      );
      for (const row of rows.rows) localTimes.set(row.local_date, row.starts_at);
    });
    // Materialise instances in a second transaction-aware helper so validation
    // failures leave no series behind.
    let created = 0;
    try {
      for (const date of recurrence.dates) {
        const start = await this.localInstant(date, localTime, dto.timezone);
        const instance = { ...dto.event, starts_at: start.toISOString() };
        await this.create(userId, instance, requestOrigin, { seriesId, instanceDate: date });
        created += 1;
      }
    } catch (error) {
      await this.database.query('DELETE FROM event WHERE series_id = $1', [seriesId]);
      await this.database.query('DELETE FROM event_series WHERE id = $1', [seriesId]);
      throw error;
    }
    await this.database.query('UPDATE event_series SET updated_at = now() WHERE id = $1', [seriesId]);
    return {
      id: seriesId,
      rrule: dto.rrule,
      timezone: dto.timezone,
      starts_on: dto.starts_on,
      ends_on: endsOn,
      instances_created: created,
      local_start_time: localTime,
    };
  }

  private async localInstant(localDate: string, localTime: string, timezone: string): Promise<Date> {
    const result = await this.database.query<{ starts_at: Date }>(
      `SELECT (($1::date + $2::time) AT TIME ZONE $3) AS starts_at`,
      [localDate, localTime, timezone],
    );
    return result.rows[0]!.starts_at;
  }

  async updateSeries(userId: string, seriesId: string, dto: EventSeriesUpdateDto, requestOrigin: string) {
    const series = await this.database.query<{
      id: string;
      organiser_id: string;
      club_id: string | null;
      crew_id: string | null;
      starts_on: string | Date;
      ends_on: string | Date | null;
      rrule: string;
      timezone: string;
      local_start_time: string;
      title: string;
      capacity: number | null;
    }>('SELECT * FROM event_series WHERE id = $1', [seriesId]);
    const row = series.rows[0];
    if (!row) throw Errors.notFound('Event series not found');
    if (row.organiser_id !== userId) {
      if (!row.club_id || !(await this.access.hasPermission(row.club_id, userId, 'club.events.manage'))) {
        throw Errors.forbidden('Only the series organiser can edit it');
      }
    }
    const startsOn = instanceDate(row.starts_on);
    const existingEndsOn = row.ends_on ? instanceDate(row.ends_on) : null;
    const values: unknown[] = [seriesId];
    const sets: string[] = [];
    const add = (column: string, value: unknown) => {
      values.push(value);
      sets.push(`${column} = $${values.length}`);
    };
    if (dto.rrule !== undefined) {
      parseRrule(dto.rrule, startsOn, dto.ends_on ?? existingEndsOn ?? undefined);
      add('rrule', dto.rrule);
    }
    if (dto.ends_on !== undefined) add('ends_on', dto.ends_on);
    if (dto.capacity !== undefined) add('capacity', dto.capacity);
    if (dto.description !== undefined) add('description', dto.description);
    if (dto.title !== undefined) add('title', dto.title);
    if (dto.venue_id !== undefined) add('venue_id', dto.venue_id);
    if (dto.level !== undefined) add('experience_level', dto.level);
    if (dto.intensity !== undefined) add('intensity', dto.intensity);
    if (dto.accessibility_notes !== undefined) add('accessibility_notes', dto.accessibility_notes);
    if (dto.cancellation_policy !== undefined) add('cancellation_policy', dto.cancellation_policy);
    if (dto.allow_maybe !== undefined) add('allow_maybe', dto.allow_maybe);
    if (dto.beginner_friendly !== undefined) add('beginner_friendly', dto.beginner_friendly);
    if (dto.all_abilities_welcome !== undefined) add('all_abilities_welcome', dto.all_abilities_welcome);
    const future = await this.database.query<EventRow>(
      `${EVENT_SELECT}
        WHERE e.series_id = $2 AND e.starts_at > now() AND e.status = 'published'
        ORDER BY e.starts_at`,
      [userId, seriesId],
    );
    const ruleChanged =
      (dto.rrule !== undefined && dto.rrule !== row.rrule)
      || (dto.ends_on !== undefined && dto.ends_on !== existingEndsOn);
    const recurrence = ruleChanged
      ? parseRrule(dto.rrule ?? row.rrule, startsOn, dto.ends_on ?? existingEndsOn ?? undefined)
      : null;
    const retained = recurrence
      ? future.rows.filter((instance) => recurrence.dates.includes(instanceDate(instance.instance_local_date)))
      : future.rows;
    if (dto.capacity !== undefined) {
      // Validate every future instance before changing the series or any
      // instance, so a capacity reduction cannot leave a half-applied series.
      for (const instance of retained) {
        const occupied = await this.database.query<{ count: string }>(
          `SELECT (
             (SELECT count(*) FROM event_rsvp WHERE event_id = $1 AND state = 'going')
             + (SELECT count(*) FROM event_attendance WHERE event_id = $1 AND state IN ('confirmed','checked_in'))
           )::text AS count`,
          [instance.id],
        );
        if (Number(occupied.rows[0]?.count ?? 0) > dto.capacity) {
          throw Errors.conflict(
            'capacity_below_going_count',
            'Capacity cannot be lower than the number of attendees for a future session',
          );
        }
      }
    }

    // Materialise newly added recurrence dates before touching the series or
    // existing instances. A failed create removes only the instances it made.
    let created = 0;
    const createdIds: string[] = [];
    if (recurrence) {
      const allDates = await this.database.query<{ instance_local_date: string }>(
        'SELECT instance_local_date FROM event WHERE series_id = $1',
        [seriesId],
      );
      const existingDates = new Set(allDates.rows.map((instance) => instanceDate(instance.instance_local_date)));
      let template = future.rows[0];
      if (!template) {
        const fallback = await this.database.query<EventRow>(
          `${EVENT_SELECT} WHERE e.series_id = $2 ORDER BY e.starts_at LIMIT 1`,
          [userId, seriesId],
        );
        template = fallback.rows[0];
      }
      if (!template && recurrence.dates.length === 0) {
        throw Errors.conflict('series_has_no_instances', 'This series has no session to copy settings from');
      }
      try {
        for (const date of recurrence.dates) {
          if (existingDates.has(date)) continue;
          const start = await this.localInstant(date, row.local_start_time, row.timezone);
          if (start <= new Date()) continue;
          if (!template) throw Errors.conflict('series_has_no_instances', 'This series has no session to copy settings from');
          const instance = {
            title: dto.title ?? template.title,
            description: dto.description ?? template.description ?? undefined,
            activity_node_id: template.activity_node_id,
            venue_id: dto.venue_id ?? template.venue_id ?? undefined,
            meeting_point_latitude: template.latitude ?? undefined,
            meeting_point_longitude: template.longitude ?? undefined,
            starts_at: start.toISOString(),
            timezone: row.timezone,
            duration_minutes: template.duration_minutes,
            capacity: dto.capacity ?? template.capacity ?? undefined,
            waitlist_enabled: template.waitlist_enabled,
            visibility: template.visibility,
            join_policy: template.join_policy,
            club_id: template.club_id ?? undefined,
            crew_id: template.crew_id ?? undefined,
            level: dto.level ?? template.experience_level ?? undefined,
            intensity: dto.intensity ?? template.intensity ?? undefined,
            equipment: template.equipment ?? undefined,
            accessibility_notes: dto.accessibility_notes ?? template.accessibility_notes ?? undefined,
            accessibility_verified: template.accessibility_verified,
            is_open_invite: template.is_open_invite,
            price_amount_minor: template.price_amount_minor ?? undefined,
            price_currency_code: template.price_currency_code ?? undefined,
            cancellation_policy: dto.cancellation_policy ?? template.cancellation_policy ?? undefined,
            allow_maybe: dto.allow_maybe ?? template.allow_maybe,
            attendance_confirmation_required: template.attendance_confirmation_required,
            beginner_friendly: dto.beginner_friendly ?? template.beginner_friendly,
            all_abilities_welcome: dto.all_abilities_welcome ?? template.all_abilities_welcome,
            welcome_message: template.welcome_message ?? undefined,
            emergency_contact_note: template.emergency_contact_note ?? undefined,
            organiser_contact_note: template.organiser_contact_note ?? undefined,
          } as EventCreateDto;
          const createdEvent = await this.create(userId, instance, requestOrigin, { seriesId, instanceDate: date });
          createdIds.push(createdEvent.id);
          created += 1;
        }
      } catch (error) {
        if (createdIds.length > 0) {
          await this.database.query('DELETE FROM event WHERE id = ANY($1::uuid[])', [createdIds]);
        }
        throw error;
      }
    }

    if (sets.length > 0) {
      sets.push('updated_at = now()');
      await this.database.query(`UPDATE event_series SET ${sets.join(', ')} WHERE id = $1`, values);
    }
    let updated = 0;
    for (const instance of retained) {
      const patch: EventUpdateDto = {};
      if (dto.capacity !== undefined) patch.capacity = dto.capacity;
      if (dto.description !== undefined) patch.description = dto.description;
      if (dto.title !== undefined) patch.title = dto.title;
      if (dto.venue_id !== undefined) patch.venue_id = dto.venue_id;
      if (dto.level !== undefined) patch.level = dto.level;
      if (dto.intensity !== undefined) patch.intensity = dto.intensity;
      if (dto.accessibility_notes !== undefined) patch.accessibility_notes = dto.accessibility_notes;
      if (dto.cancellation_policy !== undefined) patch.cancellation_policy = dto.cancellation_policy;
      if (dto.allow_maybe !== undefined) patch.allow_maybe = dto.allow_maybe;
      if (dto.beginner_friendly !== undefined) patch.beginner_friendly = dto.beginner_friendly;
      if (dto.all_abilities_welcome !== undefined) patch.all_abilities_welcome = dto.all_abilities_welcome;
      if (Object.keys(patch).length > 0) {
        await this.update(userId, instance.id, patch, requestOrigin, {
          notify: dto.notify_participants !== false,
        });
      }
      updated += 1;
    }
    let cancelled = 0;
    if (recurrence) {
      for (const instance of future.rows) {
        if (recurrence.dates.includes(instanceDate(instance.instance_local_date))) continue;
        const changed = await this.database.query(
          `UPDATE event SET status = 'cancelled', cancelled_at = now(),
              cancelled_reason = 'Series schedule changed', updated_at = now()
            WHERE id = $1 AND status = 'published'`,
          [instance.id],
        );
        if (changed.rowCount === 0) continue;
        await this.database.query(
          `INSERT INTO event_change_log (id, event_id, changed_by, before_state, after_state, reason)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            uuidv7(),
            instance.id,
            userId,
            JSON.stringify({ status: 'published' }),
            JSON.stringify({ status: 'cancelled' }),
            'Series schedule changed',
          ],
        );
        if (dto.notify_participants !== false) {
          await this.notifyParticipants(
            this.database as unknown as Queryable,
            instance.id,
            'event.cancelled',
            'This session was removed from the series schedule',
            { reason: 'series_schedule_changed' },
          );
        }
        cancelled += 1;
      }
    }
    return {
      id: seriesId,
      rrule: dto.rrule ?? row.rrule,
      timezone: row.timezone,
      starts_on: startsOn,
      ends_on: dto.ends_on ?? existingEndsOn,
      instances_created: created,
      instances_updated: updated,
      instances_cancelled: cancelled,
    };
  }

  async cancel(userId: string, eventId: string, dto: EventCancelDto): Promise<void> {
    const event = await this.requireViewEvent(eventId, userId);
    await this.requireOrganiser(event, userId);
    await this.database.transaction(async (client) => {
      const targets = dto.scope === 'series' && event.series_id
        ? await client.query<EventRow>(
            `SELECT * FROM event WHERE series_id = $1 AND status IN ('published','draft')
              AND starts_at >= now()`,
            [event.series_id],
          )
        : { rows: [event] };
      for (const target of targets.rows) {
        await client.query(
          `UPDATE event SET status = 'cancelled', cancelled_at = now(), cancelled_reason = $2, updated_at = now()
            WHERE id = $1`,
          [target.id, dto.reason],
        );
        await client.query(
          `INSERT INTO event_change_log (id, event_id, changed_by, before_state, after_state, reason)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            uuidv7(),
            target.id,
            userId,
            JSON.stringify({ status: target.status }),
            JSON.stringify({ status: 'cancelled' }),
            dto.reason,
          ],
        );
        await this.notifyParticipants(client, target.id, 'event.cancelled', 'Event cancelled', {
          reason: dto.reason,
        });
      }
    });
  }

  async rsvp(userId: string, eventId: string, dto: EventRsvpDto) {
    const result = await this.database.transaction(async (client) => {
      await client.query('SELECT 1 FROM event WHERE id = $1 FOR UPDATE', [eventId]);
      const event = await client.query<EventRow>(
        `${EVENT_SELECT} WHERE e.id = $2`,
        [userId, eventId],
      );
      const row = event.rows[0];
      if (!row) throw Errors.notFound('Event not found');
      if (!(await this.canViewEvent(row, userId))) throw Errors.notFound('Event not found');
      if (row.status === 'cancelled') throw Errors.conflict('event_cancelled', 'This event was cancelled');
      if (row.status === 'completed') throw Errors.conflict('event_completed', 'This event already happened');
      if (dto.state === 'maybe' && !row.allow_maybe) {
        throw Errors.validation([{ field: 'state', code: 'invalid_value', message: 'Maybe is not enabled for this event' }]);
      }
      if (dto.state === 'requested' && row.join_policy === 'open') {
        throw Errors.validation([{ field: 'state', code: 'invalid_value', message: 'This event has open joining' }]);
      }
      let targetState = dto.state;
      if (row.join_policy === 'request' && dto.state === 'going') targetState = 'requested';
      if (row.join_policy === 'invite_only' && dto.state === 'going') {
        const invitation = await client.query(
          `SELECT 1 FROM event_invitation WHERE event_id = $1 AND invitee_id = $2
            AND status IN ('pending','accepted')`,
          [eventId, userId],
        );
        if (invitation.rows.length === 0) throw Errors.forbidden('This event is invitation only');
      }
      if (row.join_policy === 'members_only' && dto.state === 'going') {
        if (row.club_id) await this.access.requireMembership(row.club_id, userId, ['active'], client);
        else if (row.crew_id) await this.access.requireCrewAccess(row.crew_id, userId);
      }
      await client.query(
        `INSERT INTO event_participant_visibility (event_id, user_id, visible_to_others)
         VALUES ($1, $2, true) ON CONFLICT DO NOTHING`,
        [eventId, userId],
      );
      if (targetState === 'going' && row.capacity !== null) {
        const occupied = await this.participantCount(client, eventId, userId);
        if (occupied >= row.capacity) {
          if (!row.waitlist_enabled) throw Errors.conflict('event_full', 'This event is full');
          const existingWait = await client.query<{ position: number }>(
            `SELECT position FROM event_waitlist_entry
              WHERE event_id = $1 AND user_id = $2 AND state IN ('waiting','offered')`,
            [eventId, userId],
          );
          const position = existingWait.rows[0]?.position ?? await this.nextWaitlistPosition(client, eventId);
          await client.query(
            `INSERT INTO event_waitlist_entry (id, event_id, user_id, position, state)
             VALUES ($1, $2, $3, $4, 'waiting')
             ON CONFLICT (event_id, user_id) DO UPDATE SET state = 'waiting', updated_at = now()`,
            [uuidv7(), eventId, userId, position],
          );
          await client.query(
            `DELETE FROM event_rsvp WHERE event_id = $1 AND user_id = $2`,
            [eventId, userId],
          );
          return {
            state: 'waitlisted',
            going_count: occupied,
            waitlist_position: position,
            offer_expires_at: null,
          };
        }
      }
      if (targetState === 'going' && (row.price_amount_minor ?? 0) > 0) {
        // A priced event is never confirmed by an RSVP alone. A full event has
        // already returned the waitlist path above, so no order is created for
        // a place that does not exist.
        const gate = await this.requirePaidEventOrder(client, row, userId);
        if (gate.state === 'payment_required') {
          return {
            state: 'payment_required',
            going_count: await this.participantCount(client, eventId),
            waitlist_position: null,
            offer_expires_at: null,
            payment: gate.payment,
          };
        }
      }
      if (targetState !== 'going') {
        await client.query(
          `UPDATE event_waitlist_entry SET state = 'withdrawn', updated_at = now()
            WHERE event_id = $1 AND user_id = $2 AND state IN ('waiting','offered')`,
          [eventId, userId],
        );
      }
      await client.query(
        `INSERT INTO event_rsvp (id, event_id, user_id, state)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (event_id, user_id) DO UPDATE SET state = EXCLUDED.state, updated_at = now()`,
        [uuidv7(), eventId, userId, targetState],
      );
      if (targetState !== 'going') {
        await this.promoteWaitlist(client, eventId);
      }
      if (targetState === 'going') {
        await client.query(
          `UPDATE event_waitlist_entry SET state = 'promoted', updated_at = now()
            WHERE event_id = $1 AND user_id = $2 AND state IN ('waiting','offered')`,
          [eventId, userId],
        );
        await this.access.notify(
          client,
          row.organiser_id,
          'event.rsvp.going',
          'event',
          eventId,
          { event_id: eventId, user_id: userId },
          userId,
        );
      }
      return {
        state: targetState,
        going_count: await this.participantCount(client, eventId),
        waitlist_position: null,
        offer_expires_at: null,
      };
    });
    return result;
  }

  async respondToRequest(userId: string, eventId: string, targetUserId: string, accept: boolean): Promise<void> {
    const event = await this.requireViewEvent(eventId, userId);
    await this.requireOrganiser(event, userId);
    await this.database.transaction(async (client) => {
      // Lock the event before counting so a concurrent direct RSVP cannot race
      // this approval past capacity.
      const eventRow = await client.query<{
        capacity: number | null;
        waitlist_enabled: boolean;
        price_amount_minor: number | null;
      }>(
        `SELECT capacity, waitlist_enabled, price_amount_minor FROM event WHERE id = $1 FOR UPDATE`,
        [eventId],
      );
      const settings = eventRow.rows[0];
      if (!settings) throw Errors.notFound('Event not found');
      const target = await client.query<{ state: string }>(
        `SELECT state FROM event_rsvp WHERE event_id = $1 AND user_id = $2 FOR UPDATE`,
        [eventId, targetUserId],
      );
      if (target.rows[0]?.state !== 'requested') throw Errors.notFound('Join request not found');
      if (!accept) {
        await client.query(
          `UPDATE event_rsvp SET state = 'not_going', updated_at = now() WHERE event_id = $1 AND user_id = $2`,
          [eventId, targetUserId],
        );
        await this.access.notify(client, targetUserId, 'event.request.rejected', 'event', eventId, {}, uuidv7());
        return;
      }
      const goingCount = await this.participantCount(client, eventId, targetUserId);
      if ((settings.price_amount_minor ?? 0) > 0) {
        const paid = await client.query(
          `SELECT 1 FROM payment_order
            WHERE event_id = $1 AND buyer_id = $2 AND state = 'paid' LIMIT 1`,
          [eventId, targetUserId],
        );
        if (paid.rows.length === 0) {
          throw Errors.conflict(
            'payment_required',
            'This participant must pay before their place can be confirmed',
          );
        }
      }
      if (settings.capacity !== null && goingCount >= settings.capacity) {
        if (!settings.waitlist_enabled) throw Errors.conflict('event_full', 'This event is full');
        const position = await this.nextWaitlistPosition(client, eventId);
        await client.query('DELETE FROM event_rsvp WHERE event_id = $1 AND user_id = $2', [eventId, targetUserId]);
        await client.query(
          `INSERT INTO event_waitlist_entry (id, event_id, user_id, position, state)
           VALUES ($1, $2, $3, $4, 'waiting')
           ON CONFLICT (event_id, user_id) DO UPDATE
             SET state = 'waiting', position = EXCLUDED.position, updated_at = now()`,
          [uuidv7(), eventId, targetUserId, position],
        );
        await this.access.notify(client, targetUserId, 'event.waitlisted', 'event', eventId, { position }, uuidv7());
        return;
      }
      await client.query(
        `UPDATE event_rsvp SET state = 'going', updated_at = now() WHERE event_id = $1 AND user_id = $2`,
        [eventId, targetUserId],
      );
      await this.access.notify(client, targetUserId, 'event.request.accepted', 'event', eventId, {}, uuidv7());
    });
  }

  /**
   * Returns `paid` when the buyer already has a captured order, otherwise
   * creates (or reuses) the pending order and reports that payment is needed.
   * The free-event path never calls this method.
   */
  private async requirePaidEventOrder(
    client: Queryable,
    event: {
      readonly id: string;
      readonly title: string;
      readonly price_amount_minor: number | null;
      readonly price_currency_code: string | null;
      readonly product_id: string | null;
    },
    userId: string,
  ): Promise<
    | { state: 'paid' }
    | {
        state: 'payment_required';
        payment: { order_id: string; amount_minor: number; currency: string; status: 'pending' };
      }
  > {
    const amountMinor = event.price_amount_minor ?? 0;
    const currency = event.price_currency_code ?? 'GBP';
    if (!(await this.features.isEnabled('payments.marketplace', userId))) {
      throw Errors.conflict('payments_unavailable', 'Paid events are not available yet');
    }
    const existing = await client.query<{ id: string; state: string; amount_minor: string; currency_code: string }>(
      `SELECT id, state, amount_minor::text AS amount_minor, currency_code
         FROM payment_order
        WHERE event_id = $1 AND buyer_id = $2
        ORDER BY created_at DESC LIMIT 1`,
      [event.id, userId],
    );
    const live = existing.rows[0];
    if (live?.state === 'paid') return { state: 'paid' };
    if (live?.state === 'pending') {
      return {
        state: 'payment_required',
        payment: {
          order_id: live.id,
          amount_minor: Number(live.amount_minor),
          currency: live.currency_code.trim(),
          status: 'pending',
        },
      };
    }
    let productId = event.product_id;
    if (!productId) {
      const product = await client.query<{ id: string }>(
        `INSERT INTO product (id, owner_type, owner_id, kind, name, amount_minor, currency_code)
         VALUES ($1, 'event', $2, 'event_ticket', $3, $4, $5)
         ON CONFLICT (owner_type, owner_id, kind) DO UPDATE
           SET name = EXCLUDED.name, amount_minor = EXCLUDED.amount_minor,
               currency_code = EXCLUDED.currency_code, is_active = true, updated_at = now()
         RETURNING id`,
        [uuidv7(), event.id, event.title.slice(0, 160), amountMinor, currency],
      );
      productId = product.rows[0]!.id;
      await client.query('UPDATE event SET product_id = $2 WHERE id = $1', [event.id, productId]);
    }
    const created = await client.query<{ id: string }>(
      `INSERT INTO payment_order
         (id, buyer_id, product_id, event_id, idempotency_key, amount_minor,
          currency_code, rail, state, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'external', 'pending', $8::jsonb)
       ON CONFLICT (buyer_id, idempotency_key) DO UPDATE SET updated_at = now()
       RETURNING id`,
      [
        uuidv7(),
        userId,
        productId,
        event.id,
        `event_rsvp:${event.id}`,
        amountMinor,
        currency,
        JSON.stringify({ source: 'event_rsvp', event_id: event.id }),
      ],
    );
    return {
      state: 'payment_required',
      payment: {
        order_id: created.rows[0]!.id,
        amount_minor: amountMinor,
        currency,
        status: 'pending',
      },
    };
  }

  private async participantCount(
    client: Queryable,
    eventId: string,
    excludeUserId?: string,
  ): Promise<number> {
    const result = await client.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM (
         SELECT r.user_id FROM event_rsvp r
          WHERE r.event_id = $1 AND r.state = 'going' AND ($2::uuid IS NULL OR r.user_id <> $2)
         UNION
         SELECT a.user_id FROM event_attendance a
          WHERE a.event_id = $1 AND a.state IN ('confirmed', 'checked_in')
            AND ($2::uuid IS NULL OR a.user_id <> $2)
       ) participants`,
      [eventId, excludeUserId ?? null],
    );
    return result.rows[0]!.count;
  }

  private async nextWaitlistPosition(client: Queryable, eventId: string): Promise<number> {
    const result = await client.query<{ position: number }>(
      `SELECT COALESCE(max(position), 0) + 1 AS position FROM event_waitlist_entry WHERE event_id = $1`,
      [eventId],
    );
    return result.rows[0]!.position;
  }

  async withdraw(userId: string, eventId: string): Promise<void> {
    await this.database.transaction(async (client) => {
      await client.query('DELETE FROM event_rsvp WHERE event_id = $1 AND user_id = $2', [eventId, userId]);
      await client.query(
        `UPDATE event_waitlist_entry SET state = 'withdrawn', updated_at = now()
          WHERE event_id = $1 AND user_id = $2 AND state IN ('waiting','offered')`,
        [eventId, userId],
      );
      await this.promoteWaitlist(client, eventId);
    });
  }

  async joinWaitlist(userId: string, eventId: string) {
    return this.database.transaction(async (client) => {
      await client.query('SELECT 1 FROM event WHERE id = $1 FOR UPDATE', [eventId]);
      const event = await client.query<EventRow>(`${EVENT_SELECT} WHERE e.id = $2`, [userId, eventId]);
      const row = event.rows[0];
      if (!row) throw Errors.notFound('Event not found');
      if (!(await this.canViewEvent(row, userId))) throw Errors.notFound('Event not found');
      if (row.status === 'cancelled' || row.status === 'completed') {
        throw Errors.conflict('event_closed', 'This event is no longer accepting participants');
      }
      if (!row.waitlist_enabled) throw Errors.conflict('waitlist_disabled', 'This event has no waitlist');
      const existing = await client.query<{ position: number; state: string; offer_expires_at: Date | null }>(
        `SELECT position, state, offer_expires_at FROM event_waitlist_entry WHERE event_id = $1 AND user_id = $2`,
        [eventId, userId],
      );
      if (existing.rows[0] && ['waiting', 'offered'].includes(existing.rows[0].state)) {
        return {
          position: existing.rows[0].position,
          offer_expires_at: existing.rows[0].offer_expires_at?.toISOString() ?? null,
        };
      }
      const position = await this.nextWaitlistPosition(client, eventId);
      await client.query(
        `INSERT INTO event_waitlist_entry (id, event_id, user_id, position, state)
         VALUES ($1, $2, $3, $4, 'waiting')
         ON CONFLICT (event_id, user_id) DO UPDATE
           SET state = 'waiting', position = EXCLUDED.position, updated_at = now()`,
        [uuidv7(), eventId, userId, position],
      );
      return { position, offer_expires_at: null };
    });
  }

  async leaveWaitlist(userId: string, eventId: string): Promise<void> {
    await this.database.transaction(async (client) => {
      await client.query(
        `UPDATE event_waitlist_entry SET state = 'withdrawn', updated_at = now()
          WHERE event_id = $1 AND user_id = $2 AND state IN ('waiting','offered')`,
        [eventId, userId],
      );
      await this.promoteWaitlist(client, eventId);
    });
  }

  private async promoteWaitlist(client: PoolClient, eventId: string): Promise<void> {
    const event = await client.query<{
      id: string;
      title: string;
      capacity: number | null;
      waitlist_enabled: boolean;
      status: string;
      price_amount_minor: number | null;
      price_currency_code: string | null;
      product_id: string | null;
    }>(
      `SELECT id, title, capacity, waitlist_enabled, status,
              price_amount_minor, price_currency_code, product_id
         FROM event WHERE id = $1 FOR UPDATE`,
      [eventId],
    );
    const row = event.rows[0];
    if (!row?.capacity || !row.waitlist_enabled || row.status !== 'published') return;
    while (true) {
      if ((await this.participantCount(client, eventId)) >= row.capacity) break;
      const next = await client.query<{ id: string; user_id: string; position: number }>(
        `SELECT id, user_id, position FROM event_waitlist_entry
          WHERE event_id = $1 AND state = 'waiting'
          ORDER BY position FOR UPDATE SKIP LOCKED LIMIT 1`,
        [eventId],
      );
      const candidate = next.rows[0];
      if (!candidate) break;
      if ((row.price_amount_minor ?? 0) > 0) {
        // A promoted place on a paid event is an offer, not a free ticket. The
        // order is created and the place is held for 24 hours; the RSVP becomes
        // `going` only after the payment is captured.
        if (!(await this.features.isEnabled('payments.marketplace', candidate.user_id))) break;
        const offer = await this.requirePaidEventOrder(client, row, candidate.user_id);
        if (offer.state === 'payment_required') {
          await client.query(
            `UPDATE event_waitlist_entry
                SET state = 'offered', offer_expires_at = now() + interval '24 hours',
                    updated_at = now()
              WHERE id = $1`,
            [candidate.id],
          );
          await this.access.notify(
            client,
            candidate.user_id,
            'event.waitlist.payment_required',
            'event',
            eventId,
            {
              event_id: eventId,
              position: candidate.position,
              order_id: offer.payment.order_id,
              amount_minor: offer.payment.amount_minor,
              currency: offer.payment.currency,
            },
            uuidv7(),
          );
          break;
        }
      }
      await client.query(
        `UPDATE event_waitlist_entry SET state = 'promoted', updated_at = now() WHERE id = $1`,
        [candidate.id],
      );
      await client.query(
        `INSERT INTO event_rsvp (id, event_id, user_id, state) VALUES ($1, $2, $3, 'going')
         ON CONFLICT (event_id, user_id) DO UPDATE SET state = 'going', updated_at = now()`,
        [uuidv7(), eventId, candidate.user_id],
      );
      await this.access.notify(
        client,
        candidate.user_id,
        'event.waitlist.promoted',
        'event',
        eventId,
        { event_id: eventId, position: candidate.position },
        uuidv7(),
      );
    }
  }

  async recordAttendance(userId: string, eventId: string, dto: EventAttendanceDto) {
    const event = await this.requireViewEvent(eventId, userId);
    const organiser = await this.isOrganiser(event, userId);
    const targetUserId = dto.user_id ?? userId;
    if (!organiser && targetUserId !== userId) throw Errors.forbidden('You can only record your own attendance');
    if (!organiser && !['confirmed', 'cancelled'].includes(dto.state)) {
      throw Errors.forbidden('Only an organiser can check in or mark a no-show');
    }
    if (!organiser) {
      const rsvp = await this.database.query(`SELECT 1 FROM event_rsvp WHERE event_id = $1 AND user_id = $2 AND state = 'going'`, [eventId, targetUserId]);
      if (rsvp.rows.length === 0) throw Errors.forbidden('Only going participants can confirm attendance');
    }
    const result = await this.database.query<{ recorded_at: Date }>(
      `INSERT INTO event_attendance (id, event_id, user_id, recorded_by, state)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (event_id, user_id) DO UPDATE
         SET state = EXCLUDED.state, recorded_by = EXCLUDED.recorded_by, recorded_at = now(), updated_at = now()
       RETURNING recorded_at`,
      [uuidv7(), eventId, targetUserId, userId, dto.state],
    );
    await this.database.query(
      `INSERT INTO event_participant_visibility (event_id, user_id, visible_to_others)
       VALUES ($1, $2, true) ON CONFLICT DO NOTHING`,
      [eventId, targetUserId],
    );
    if (event.club_id) await this.clubs.syncMilestones(event.club_id);
    await this.database.query(
      `INSERT INTO event_change_log (id, event_id, changed_by, before_state, after_state, reason)
       VALUES ($1, $2, $3, NULL, $4, 'Attendance recorded')`,
      [uuidv7(), eventId, userId, JSON.stringify({ user_id: targetUserId, state: dto.state })],
    );
    return {
      event_id: eventId,
      user_id: targetUserId,
      state: dto.state,
      recorded_at: result.rows[0]!.recorded_at.toISOString(),
      recorded_by: userId,
    };
  }

  async confirmAttendance(userId: string, eventId: string) {
    return this.recordAttendance(userId, eventId, { state: 'confirmed' });
  }

  async attendance(userId: string, eventId: string, requestOrigin: string) {
    const event = await this.requireViewEvent(eventId, userId);
    await this.requireOrganiser(event, userId);
    const result = await this.database.query<{
      user_id: string;
      state: string;
      recorded_at: Date;
      recorded_by: string;
    }>(
      `SELECT user_id, state, recorded_at, recorded_by FROM event_attendance WHERE event_id = $1 ORDER BY recorded_at`,
      [eventId],
    );
    const summaries = await this.profiles.summaries(result.rows.map((row) => row.user_id), requestOrigin);
    return {
      data: result.rows.map((row) => ({
        user: summaries.get(row.user_id),
        state: row.state,
        recorded_at: row.recorded_at.toISOString(),
        recorded_by: row.recorded_by,
      })),
      summary: {
        going: event.going_count,
        confirmed: result.rows.filter((row) => row.state === 'confirmed').length,
        checked_in: result.rows.filter((row) => row.state === 'checked_in').length,
        no_show: result.rows.filter((row) => row.state === 'no_show').length,
        cancelled: result.rows.filter((row) => row.state === 'cancelled').length,
      },
    };
  }

  async participants(userId: string, eventId: string, requestOrigin: string, query: { cursor?: string; limit?: number }) {
    const event = await this.requireViewEvent(eventId, userId);
    const organiser = await this.isOrganiser(event, userId);
    const limit = clampLimit(query.limit);
    const cursor = decodeCursor(query.cursor, 2);
    const values: unknown[] = [eventId, userId];
    const where = [
      `v.event_id = $1`,
      organiser
        ? `(EXISTS (SELECT 1 FROM event_rsvp r WHERE r.event_id = v.event_id AND r.user_id = v.user_id AND r.state IN ('going','requested'))
            OR EXISTS (SELECT 1 FROM event_attendance a WHERE a.event_id = v.event_id AND a.user_id = v.user_id))`
        : `((EXISTS (SELECT 1 FROM event_rsvp r WHERE r.event_id = v.event_id AND r.user_id = v.user_id AND r.state = 'going')
              AND NOT EXISTS (SELECT 1 FROM event_attendance a
                               WHERE a.event_id = v.event_id AND a.user_id = v.user_id
                                 AND a.state IN ('no_show','cancelled')))
            OR EXISTS (SELECT 1 FROM event_attendance a WHERE a.event_id = v.event_id AND a.user_id = v.user_id
                       AND a.state IN ('confirmed','checked_in')))`,
    ];
    if (!organiser) where.push(`v.visible_to_others = true`);
    where.push(
      `NOT EXISTS (
        SELECT 1 FROM block b
         WHERE (b.blocker_id = $2 AND b.blocked_id = v.user_id)
            OR (b.blocked_id = $2 AND b.blocker_id = v.user_id)
      )`,
    );
    if (cursor) {
      values.push(cursor[0], cursor[1]);
      where.push(`(v.user_id, v.event_id) > ($${values.length - 1}::uuid, $${values.length}::uuid)`);
    }
    values.push(limit + 1);
    const result = await this.database.query<{ user_id: string; visible_to_others: boolean; attendance_state: string | null }>(
      `SELECT v.user_id, v.visible_to_others,
              (SELECT a.state FROM event_attendance a WHERE a.event_id = v.event_id AND a.user_id = v.user_id) AS attendance_state
         FROM event_participant_visibility v
        WHERE ${where.join(' AND ')}
        ORDER BY v.user_id LIMIT $${values.length}`,
      values,
    );
    const paged = page(result.rows, limit, (row) => encodeCursor([row.user_id, eventId]));
    const summaries = await this.profiles.summaries(paged.data.map((row) => row.user_id), requestOrigin);
    return {
      data: paged.data.map((row) => ({
        user: summaries.get(row.user_id),
        visible_to_others: row.visible_to_others,
        attendance_state: organiser || row.user_id === userId ? row.attendance_state : null,
      })),
      page: paged.page,
      totals: { going: event.going_count, waitlist: event.waitlist_count },
    };
  }

  async setVisibility(userId: string, eventId: string, dto: ParticipantVisibilityDto): Promise<void> {
    await this.requireViewEvent(eventId, userId);
    await this.requireParticipant(userId, eventId);
    await this.database.query(
      `INSERT INTO event_participant_visibility (event_id, user_id, visible_to_others)
       VALUES ($1, $2, $3)
       ON CONFLICT (event_id, user_id) DO UPDATE SET visible_to_others = EXCLUDED.visible_to_others`,
      [eventId, userId, dto.visible_to_others],
    );
  }

  async setRecap(userId: string, eventId: string, dto: EventRecapDto, requestOrigin: string) {
    const event = await this.requireViewEvent(eventId, userId);
    await this.requireOrganiser(event, userId);
    if (event.ends_at > new Date()) {
      throw Errors.conflict('event_not_finished', 'A recap can be published after the event ends');
    }
    await this.database.transaction(async (client) => {
      await client.query('UPDATE event SET recap = $2, updated_at = now() WHERE id = $1', [eventId, dto.recap]);
      const existing = await client.query<{ id: string }>(
        `SELECT id FROM post
          WHERE event_id = $1 AND author_id = $2 AND visibility = 'event' AND deleted_at IS NULL
          ORDER BY created_at LIMIT 1`,
        [eventId, userId],
      );
      if (existing.rows[0]) {
        await client.query('UPDATE post SET body = $2, updated_at = now() WHERE id = $1', [
          existing.rows[0].id,
          dto.recap,
        ]);
      } else {
        await client.query(
          `INSERT INTO post (id, author_id, kind, club_id, crew_id, event_id, body, visibility, moderation_state)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'event', 'not_required')`,
          [uuidv7(), userId, event.club_id ? 'announcement' : 'post', event.club_id, event.crew_id, eventId, dto.recap],
        );
      }
      await this.notifyParticipants(client, eventId, 'event.recap', 'Event recap published', {});
    });
    return this.eventResponse(await this.eventRow(eventId, userId), requestOrigin);
  }

  private async requireParticipant(userId: string, eventId: string): Promise<void> {
    const participant = await this.database.query(
      `SELECT 1 FROM event_rsvp WHERE event_id = $1 AND user_id = $2 AND state = 'going'
       UNION SELECT 1 FROM event_attendance WHERE event_id = $1 AND user_id = $2
          AND state IN ('confirmed', 'checked_in')`,
      [eventId, userId],
    );
    if (participant.rows.length === 0) {
      const event = await this.eventRow(eventId, userId);
      if (!(await this.isOrganiser(event, userId))) {
        throw Errors.forbidden('Only event participants can use this feature');
      }
    }
  }

  async albums(userId: string, eventId: string) {
    await this.requireViewEvent(eventId, userId);
    await this.requireParticipant(userId, eventId);
    const albums = await this.database.query<{ id: string; title: string; description: string | null; created_by: string; created_at: Date }>(
      `SELECT id, title, description, created_by, created_at FROM event_album WHERE event_id = $1 ORDER BY created_at`,
      [eventId],
    );
    return {
      data: await Promise.all(
        albums.rows.map(async (album) => {
          const items = await this.database.query<{ id: string; media_id: string; position: number }>(
            `SELECT id, media_id, position FROM event_album_item WHERE album_id = $1 ORDER BY position, created_at`,
            [album.id],
          );
          return {
            id: album.id,
            title: album.title,
            description: album.description,
            created_by: album.created_by,
            created_at: album.created_at.toISOString(),
            items: await Promise.all(
              items.rows.map(async (item) => ({
                id: item.id,
                media_id: item.media_id,
                position: item.position,
                url: await this.media.urlIfReady(item.media_id, ''),
              })),
            ),
          };
        }),
      ),
    };
  }

  async createAlbum(userId: string, eventId: string, dto: EventAlbumCreateDto) {
    await this.requireViewEvent(eventId, userId);
    await this.requireParticipant(userId, eventId);
    const id = uuidv7();
    await this.database.query(
      `INSERT INTO event_album (id, event_id, created_by, title, description) VALUES ($1, $2, $3, $4, $5)`,
      [id, eventId, userId, dto.title, dto.description ?? null],
    );
    return { id, title: dto.title, description: dto.description ?? null, items: [] };
  }

  async addAlbumItem(userId: string, eventId: string, albumId: string, dto: EventAlbumItemDto) {
    await this.requireViewEvent(eventId, userId);
    await this.requireParticipant(userId, eventId);
    const album = await this.database.query('SELECT 1 FROM event_album WHERE id = $1 AND event_id = $2', [albumId, eventId]);
    if (album.rows.length === 0) throw Errors.notFound('Album not found');
    const media = await this.database.query('SELECT 1 FROM media_asset WHERE id = $1 AND owner_id = $2 AND status = $3', [dto.media_id, userId, 'ready']);
    if (media.rows.length === 0) throw Errors.validation([{ field: 'media_id', code: 'invalid_value', message: 'must be a ready media asset you own' }]);
    await this.database.query(
      `INSERT INTO event_album_item (id, album_id, media_id, added_by, position)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (album_id, media_id) DO NOTHING`,
      [uuidv7(), albumId, dto.media_id, userId, dto.position ?? 0],
    );
    return { album_id: albumId, media_id: dto.media_id };
  }

  async feedback(userId: string, eventId: string, dto: EventFeedbackDto) {
    const event = await this.requireViewEvent(eventId, userId);
    await this.requireParticipant(userId, eventId);
    if (event.ends_at > new Date()) {
      throw Errors.conflict('event_not_finished', 'Feedback opens after the event ends');
    }
    await this.database.query(
      `INSERT INTO event_feedback (id, event_id, user_id, rating, body)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (event_id, user_id) DO UPDATE SET rating = EXCLUDED.rating, body = EXCLUDED.body, updated_at = now()`,
      [uuidv7(), eventId, userId, dto.rating, dto.body ?? null],
    );
    return { event_id: eventId, rating: dto.rating };
  }

  async feedbackSummary(userId: string, eventId: string) {
    const event = await this.requireViewEvent(eventId, userId);
    await this.requireParticipant(userId, eventId);
    const organiser = await this.isOrganiser(event, userId);
    const result = await this.database.query<{ rating: number; body: string | null; created_at: Date }>(
      `SELECT rating, body, created_at FROM event_feedback WHERE event_id = $1 ORDER BY created_at DESC`,
      [eventId],
    );
    const average = result.rows.length
      ? result.rows.reduce((sum, row) => sum + row.rating, 0) / result.rows.length
      : null;
    return {
      event_id: eventId,
      average: average === null ? null : Math.round(average * 10) / 10,
      count: result.rows.length,
      data: organiser
        ? result.rows.map((row) => ({ rating: row.rating, body: row.body, created_at: row.created_at.toISOString() }))
        : [],
      viewer_is_organiser: organiser,
    };
  }

  async changes(userId: string, eventId: string) {
    await this.requireViewEvent(eventId, userId);
    const result = await this.database.query<{ id: string; changed_by: string; after_state: unknown; before_state: unknown; reason: string | null; created_at: Date }>(
      `SELECT id, changed_by, after_state, before_state, reason, created_at
         FROM event_change_log WHERE event_id = $1 ORDER BY created_at DESC`,
      [eventId],
    );
    return {
      data: result.rows.map((row) => ({
        id: row.id,
        changed_by: row.changed_by,
        before: row.before_state,
        after: row.after_state,
        reason: row.reason,
        created_at: row.created_at.toISOString(),
      })),
    };
  }

  async report(userId: string, eventId: string, dto: EventReportDto): Promise<void> {
    await this.requireViewEvent(eventId, userId);
    await this.database.query(
      `INSERT INTO event_report (id, event_id, reporter_id, reason, detail) VALUES ($1, $2, $3, $4, $5)`,
      [uuidv7(), eventId, userId, dto.reason, dto.detail ?? null],
    );
    await this.access.notify(this.database, eventRowOrganiser(await this.eventRow(eventId, userId)), 'event.report', 'event', eventId, { reason: dto.reason }, uuidv7());
  }

  async invite(userId: string, eventId: string, inviteeId: string): Promise<void> {
    const event = await this.requireViewEvent(eventId, userId);
    await this.requireOrganiser(event, userId);
    if (inviteeId === userId) throw Errors.validation([{ field: 'invitee_id', code: 'invalid_value', message: 'You cannot invite yourself' }]);
    const user = await this.database.query('SELECT 1 FROM app_user WHERE id = $1 AND deleted_at IS NULL', [inviteeId]);
    if (user.rows.length === 0) throw Errors.notFound('User not found');
    await this.database.query(
      `INSERT INTO event_invitation (id, event_id, inviter_id, invitee_id, status, expires_at)
       VALUES ($1, $2, $3, $4, 'pending', now() + interval '14 days')
       ON CONFLICT (event_id, invitee_id) DO UPDATE SET status = 'pending', inviter_id = EXCLUDED.inviter_id, expires_at = EXCLUDED.expires_at, updated_at = now()`,
      [uuidv7(), eventId, userId, inviteeId],
    );
    await this.access.notify(this.database, inviteeId, 'event.invitation', 'event', eventId, { event_id: eventId, title: event.title }, uuidv7());
  }

  async respondToInvitation(userId: string, eventId: string, accept: boolean): Promise<void> {
    const invitation = await this.database.query<{ id: string; expires_at: Date }>(
      `SELECT id, expires_at FROM event_invitation
        WHERE event_id = $1 AND invitee_id = $2 AND status = 'pending'`,
      [eventId, userId],
    );
    const row = invitation.rows[0];
    if (!row) throw Errors.notFound('Invitation not found');
    if (row.expires_at <= new Date()) {
      await this.database.query(
        `UPDATE event_invitation SET status = 'expired', updated_at = now() WHERE id = $1`,
        [row.id],
      );
      throw Errors.conflict('invitation_expired', 'This invitation has expired');
    }
    // Run the RSVP before consuming the invitation. If the event is full with
    // no waitlist, cancelled or otherwise not joinable, the invitation stays
    // pending and can be retried once the blocker clears.
    if (accept) await this.rsvp(userId, eventId, { state: 'going' });
    const updated = await this.database.query(
      `UPDATE event_invitation SET status = $3, updated_at = now()
        WHERE id = $1 AND invitee_id = $2 AND status = 'pending'`,
      [row.id, userId, accept ? 'accepted' : 'declined'],
    );
    if (updated.rowCount === 0) {
      throw Errors.conflict('invitation_not_pending', 'This invitation was already handled');
    }
  }

  async suggestions(userId: string, eventId: string, requestOrigin: string) {
    const event = await this.requireViewEvent(eventId, userId);
    const values: unknown[] = [userId, event.id, event.activity_node_id];
    let locationClause = '';
    if (event.latitude !== null && event.longitude !== null) {
      values.push(event.longitude, event.latitude, event.starts_at);
      locationClause = `AND ST_DWithin(e.meeting_point,
        ST_SetSRID(ST_MakePoint($${values.length - 2}, $${values.length - 1}), 4326)::geography, 50000)`;
    } else {
      values.push(event.starts_at);
    }
    const startsAtIndex = values.length;
    values.push(10);
    const result = await this.database.query<EventRow>(
      `${EVENT_SELECT}
        WHERE e.id <> $2 AND e.status = 'published' AND e.visibility = 'public'
          AND e.starts_at >= $${startsAtIndex}
          AND e.activity_node_id = $3
          ${locationClause}
        ORDER BY e.starts_at LIMIT $${values.length}`,
      values,
    );
    return {
      data: await Promise.all(result.rows.map((row) => this.eventResponse(row, requestOrigin))),
    };
  }

  async batch(userId: string, ids: readonly string[], requestOrigin: string) {
    if (ids.length === 0) return { data: [] };
    const result = await this.database.query<EventRow>(
      `${EVENT_SELECT} WHERE e.id = ANY($2::uuid[])`,
      [userId, ids],
    );
    const visible = [];
    for (const row of result.rows) {
      if (await this.canViewEvent(row, userId)) visible.push(await this.eventResponse(row, requestOrigin));
    }
    return { data: visible };
  }

  async seriesDetail(userId: string, seriesId: string, requestOrigin: string) {
    const series = await this.database.query<{
      id: string;
      organiser_id: string;
      club_id: string | null;
      rrule: string;
      timezone: string;
      starts_on: string | Date;
      ends_on: string | Date | null;
      title: string;
    }>('SELECT id, organiser_id, club_id, rrule, timezone, starts_on, ends_on, title FROM event_series WHERE id = $1', [seriesId]);
    const row = series.rows[0];
    if (!row) throw Errors.notFound('Event series not found');
    if (row.organiser_id !== userId && row.club_id) {
      await this.access.requireMembership(row.club_id, userId);
    }
    const instances = await this.database.query<EventRow>(
      `${EVENT_SELECT} WHERE e.series_id = $2 ORDER BY e.starts_at`,
      [userId, seriesId],
    );
    const visible: unknown[] = [];
    for (const instance of instances.rows) {
      if (instance.organiser_id === userId || (await this.canViewEvent(instance, userId))) {
        visible.push(await this.eventResponse(instance, requestOrigin));
      }
    }
    if (visible.length === 0 && row.organiser_id !== userId) {
      throw Errors.notFound('Event series not found');
    }
    return {
      id: row.id,
      title: row.title,
      rrule: row.rrule,
      timezone: row.timezone,
      starts_on: instanceDate(row.starts_on),
      ends_on: row.ends_on ? instanceDate(row.ends_on) : null,
      instances: visible,
    };
  }
}

type Queryable = Pick<PoolClient, 'query'>;

function eventRowOrganiser(event: EventRow): string {
  return event.organiser_id;
}
