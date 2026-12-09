import { Inject, Injectable } from '@nestjs/common';
import { Database, uuidv7 } from '@swolo/platform';
import { AppError, Errors } from '../common/app-error.js';
import { AuditService } from '../common/audit/audit.service.js';
import { RealtimePublisher } from '../common/realtime/realtime.publisher.js';
import { CommunityAccessService } from '../communities/community-access.service.js';
import type {
  ActiveStatusDto,
  CheckinCreateDto,
  CheckinListQueryDto,
} from './checkins.dto.js';

const DEFAULT_DURATION_MINUTES = 120;
const PROXIMITY_RADIUS_M = 500;
const MAX_CHECKINS_PER_DAY = 6;
const IMPLAUSIBLE_TRAVEL_MINUTES = 30;
const IMPLAUSIBLE_DISTANCE_M = 50_000;

interface CheckinRow {
  id: string;
  venue_id: string;
  venue_name: string;
  visibility: string;
  verification: string;
  note: string | null;
  created_at: Date;
  expires_at: Date;
  cancelled_at: Date | null;
  ended_at: Date | null;
  ended_reason: string | null;
  proximity_distance_m: number | null;
}

@Injectable()
export class CheckInsService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(CommunityAccessService) private readonly access: CommunityAccessService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(RealtimePublisher) private readonly realtime: RealtimePublisher,
  ) {}

  /** Closes every elapsed check-in and active status in one pass. */
  async sweepExpired(): Promise<number> {
    const checkins = await this.database.query<{ user_id: string; id: string }>(
      `UPDATE checkin
          SET ended_at = expires_at, ended_reason = 'expired', updated_at = now()
        WHERE ended_at IS NULL AND cancelled_at IS NULL AND expires_at <= now()
        RETURNING id, user_id`,
    );
    const statuses = await this.database.query<{ user_id: string }>(
      `UPDATE active_status SET closed_at = expires_at, updated_at = now()
        WHERE closed_at IS NULL AND expires_at <= now()
        RETURNING user_id`,
    );
    const users = [...new Set([
      ...checkins.rows.map((row) => row.user_id),
      ...statuses.rows.map((row) => row.user_id),
    ])];
    await this.realtime.publish(users, {
      type: 'checkin.expired',
      topic: 'discovery',
      data: { count: checkins.rowCount ?? 0 },
    });
    return users.length;
  }

  private async expire(userId: string): Promise<void> {
    await this.database.query(
      `UPDATE checkin
          SET ended_at = expires_at, ended_reason = 'expired', updated_at = now()
        WHERE user_id = $1 AND ended_at IS NULL AND cancelled_at IS NULL
          AND expires_at <= now()`,
      [userId],
    );
    await this.database.query(
      `UPDATE active_status SET closed_at = expires_at, updated_at = now()
        WHERE user_id = $1 AND closed_at IS NULL AND expires_at <= now()`,
      [userId],
    );
  }

  private payload(row: CheckinRow) {
    const now = Date.now();
    const ended = row.ended_at !== null || row.cancelled_at !== null || row.expires_at.getTime() <= now;
    return {
      id: row.id,
      venue: { id: row.venue_id, name: row.venue_name },
      visibility: row.visibility,
      verification: row.verification,
      note: row.note,
      active: !ended,
      created_at: row.created_at.toISOString(),
      expires_at: row.expires_at.toISOString(),
      ended_at: row.ended_at?.toISOString() ?? null,
      ended_reason:
        row.ended_reason ??
        (row.cancelled_at ? 'user_cancelled' : row.expires_at.getTime() <= now ? 'expired' : null),
      proximity_distance_m: row.proximity_distance_m,
    };
  }

  async create(userId: string, dto: CheckinCreateDto) {
    await this.expire(userId);
    const venue = await this.database.query<{
      id: string;
      name: string;
      lng: number;
      lat: number;
      is_active: boolean;
      deleted_at: Date | null;
    }>(
      `SELECT id, name, ST_X(location::geometry) AS lng, ST_Y(location::geometry) AS lat,
              is_active, deleted_at
         FROM venue WHERE id = $1`,
      [dto.venue_id],
    );
    const place = venue.rows[0];
    if (!place || !place.is_active || place.deleted_at) throw Errors.notFound('Venue not found');

    const active = await this.database.query<{ id: string; venue_id: string }>(
      `SELECT id, venue_id FROM checkin
        WHERE user_id = $1 AND ended_at IS NULL AND cancelled_at IS NULL
          AND expires_at > now() LIMIT 1`,
      [userId],
    );
    if (active.rows[0]) {
      if (active.rows[0].venue_id === dto.venue_id) {
        throw Errors.conflict('already_checked_in', 'You are already checked in here');
      }
      throw Errors.conflict('active_checkin', 'End your current check-in before starting another');
    }
    const recent = await this.database.query<{ count: string }>(
      `SELECT count(*)::text FROM checkin
        WHERE user_id = $1 AND created_at > now() - interval '24 hours'`,
      [userId],
    );
    if (Number(recent.rows[0]?.count ?? 0) >= MAX_CHECKINS_PER_DAY) {
      throw new AppError(429, 'checkin_rate_limited', 'Too many check-ins in the last 24 hours');
    }

    let distance: number | null = null;
    let locationSql = 'NULL::geography';
    if (dto.verification_method === 'proximity') {
      if (dto.latitude === undefined || dto.longitude === undefined) {
        throw Errors.validation([
          { field: 'latitude', code: 'required', message: 'proximity verification needs a foreground location fix' },
        ]);
      }
      const distanceResult = await this.database.query<{ metres: string }>(
        `SELECT ST_Distance(
           ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
           v.location
         )::text AS metres
         FROM venue v WHERE v.id = $3`,
        [dto.longitude, dto.latitude, dto.venue_id],
      );
      distance = Math.round(Number(distanceResult.rows[0]?.metres ?? Number.POSITIVE_INFINITY));
      if (!Number.isFinite(distance) || distance > PROXIMITY_RADIUS_M) {
        throw new AppError(422, 'too_far_from_venue', `You must be within ${String(PROXIMITY_RADIUS_M)} m of the venue`);
      }
      locationSql = `ST_SetSRID(ST_MakePoint(round($9::numeric, 4)::double precision, round($10::numeric, 4)::double precision), 4326)::geography`;
    } else if (dto.latitude !== undefined && dto.longitude !== undefined) {
      throw Errors.validation([
        { field: 'verification_method', code: 'invalid_value', message: 'manual check-in does not accept a location fix' },
      ]);
    }

    if (dto.latitude !== undefined && dto.longitude !== undefined) {
      const travel = await this.database.query<{ metres: string }>(
        `SELECT ST_Distance(
           ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
           c.location
         )::text AS metres
         FROM checkin c
        WHERE c.user_id = $3 AND c.location IS NOT NULL
          AND c.created_at > now() - ($4 || ' minutes')::interval
        ORDER BY c.created_at DESC LIMIT 1`,
        [dto.longitude, dto.latitude, userId, String(IMPLAUSIBLE_TRAVEL_MINUTES)],
      );
      if (Number(travel.rows[0]?.metres ?? 0) > IMPLAUSIBLE_DISTANCE_M) {
        throw new AppError(422, 'implausible_travel', 'That location is not plausible after your last check-in');
      }
    }

    const duration = dto.duration_minutes ?? DEFAULT_DURATION_MINUTES;
    const id = uuidv7();
    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO checkin
           (id, user_id, venue_id, location, visibility, verification,
            expires_at, duration_minutes, note, proximity_distance_m)
         VALUES ($1, $2, $3, ${locationSql}, $4, $5, now() + ($6::int * interval '1 minute'), $6::int, $7, $8)`,
        [
          id,
          userId,
          dto.venue_id,
          dto.visibility,
          dto.verification_method === 'proximity' ? 'proximity_verified' : 'self_reported',
          String(duration),
          dto.note ?? null,
          distance,
          ...(dto.verification_method === 'proximity' ? [dto.longitude, dto.latitude] : []),
        ],
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'checkin.create',
          targetType: 'venue',
          targetId: dto.venue_id,
          after: { visibility: dto.visibility, verification: dto.verification_method, duration },
        },
        client,
      );
    });
    await this.realtime.publish([userId], {
      type: 'checkin.created',
      topic: 'discovery',
      data: { checkin_id: id, venue_id: dto.venue_id, active: true },
    });
    return this.one(userId, id);
  }

  private async one(userId: string, checkinId: string) {
    const result = await this.database.query<CheckinRow>(
      `SELECT c.id, c.venue_id, v.name AS venue_name, c.visibility, c.verification,
              c.note, c.created_at, c.expires_at, c.cancelled_at, c.ended_at,
              c.ended_reason, c.proximity_distance_m
         FROM checkin c JOIN venue v ON v.id = c.venue_id
        WHERE c.id = $1 AND c.user_id = $2 AND c.deleted_at IS NULL`,
      [checkinId, userId],
    );
    if (!result.rows[0]) throw Errors.notFound('Check-in not found');
    return this.payload(result.rows[0]);
  }

  async mine(userId: string, query: CheckinListQueryDto) {
    await this.expire(userId);
    const limit = Math.min(query.limit ?? 30, 50);
    const values: unknown[] = [userId];
    let cursor = '';
    if (query.cursor) {
      values.push(query.cursor);
      cursor = `AND c.created_at < $${String(values.length)}::timestamptz`;
    }
    const state =
      query.state === 'active'
        ? "AND c.ended_at IS NULL AND c.cancelled_at IS NULL AND c.expires_at > now()"
        : '';
    values.push(limit + 1);
    const result = await this.database.query<CheckinRow>(
      `SELECT c.id, c.venue_id, v.name AS venue_name, c.visibility, c.verification,
              c.note, c.created_at, c.expires_at, c.cancelled_at, c.ended_at,
              c.ended_reason, c.proximity_distance_m
         FROM checkin c JOIN venue v ON v.id = c.venue_id
        WHERE c.user_id = $1 AND c.deleted_at IS NULL ${state} ${cursor}
        ORDER BY c.created_at DESC LIMIT $${String(values.length)}`,
      values,
    );
    const data = result.rows.slice(0, limit).map((row) => this.payload(row));
    return {
      data,
      page: {
        next_cursor: data.length > 0 ? data[data.length - 1]!.created_at : null,
        has_more: result.rows.length > limit,
        limit,
      },
    };
  }

  async cancel(userId: string, checkinId: string): Promise<void> {
    const result = await this.database.query(
      `UPDATE checkin
          SET cancelled_at = now(), ended_at = now(), ended_reason = 'user_cancelled', updated_at = now()
        WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
          AND ended_at IS NULL AND cancelled_at IS NULL`,
      [checkinId, userId],
    );
    if (result.rowCount === 0) throw Errors.notFound('Active check-in not found');
    await this.realtime.publish([userId], {
      type: 'checkin.cancelled',
      topic: 'discovery',
      data: { checkin_id: checkinId, active: false },
    });
  }

  /** Removes one history entry from the member's history and routine learning. */
  async deleteHistory(userId: string, checkinId: string): Promise<void> {
    await this.database.transaction(async (client) => {
      const result = await client.query(
        `UPDATE checkin
            SET deleted_at = now(), ended_at = COALESCE(ended_at, now()),
                ended_reason = COALESCE(ended_reason, 'user_deleted'), updated_at = now()
          WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
        [checkinId, userId],
      );
      if ((result.rowCount ?? 0) === 0) throw Errors.notFound('Check-in not found');
      // Mark the member's learned routine stale; the next read re-derives it
      // from the remaining check-ins and events. Disabling every signal here
      // would wrongly erase insights unrelated to this one check-in.
      await client.query(
        `UPDATE routine_signal
            SET computed_at = now() - interval '3 days', updated_at = now()
          WHERE user_id = $1`,
        [userId],
      );
    });
  }

  async atVenue(viewerId: string | null, venueId: string, limit = 20) {
    const viewer = viewerId;
    const result = await this.database.query<CheckinRow & { user_id: string }>(
      `SELECT c.id, c.user_id, c.venue_id, v.name AS venue_name, c.visibility,
              c.verification, c.note, c.created_at, c.expires_at, c.cancelled_at,
              c.ended_at, c.ended_reason, c.proximity_distance_m
         FROM checkin c JOIN venue v ON v.id = c.venue_id
        WHERE c.venue_id = $1 AND c.deleted_at IS NULL AND c.cancelled_at IS NULL
          AND c.expires_at > now()
          AND (
            c.visibility = 'public'
            OR ($2::uuid IS NOT NULL AND c.user_id = $2)
            OR ($2::uuid IS NOT NULL AND c.visibility = 'followers'
                AND EXISTS (SELECT 1 FROM follow f WHERE f.follower_id = $2 AND f.followee_id = c.user_id))
            OR ($2::uuid IS NOT NULL AND c.visibility = 'connections'
                AND EXISTS (SELECT 1 FROM connection cn
                            WHERE cn.user_a_id = least($2::uuid, c.user_id)
                              AND cn.user_b_id = greatest($2::uuid, c.user_id)))
          )
          AND ($2::uuid IS NULL OR NOT EXISTS (
            SELECT 1 FROM block b WHERE (b.blocker_id = $2 AND b.blocked_id = c.user_id)
               OR (b.blocker_id = c.user_id AND b.blocked_id = $2)))
        ORDER BY c.created_at DESC LIMIT $3`,
      [venueId, viewer, limit],
    );
    return { data: result.rows.map((row) => ({ ...this.payload(row), user_id: row.user_id })) };
  }

  async setActiveStatus(userId: string, dto: ActiveStatusDto) {
    if (dto.audience === 'club') {
      if (!dto.club_id) {
        throw Errors.validation([{ field: 'club_id', code: 'required', message: 'club audience needs a club' }]);
      }
      await this.access.requireMembership(dto.club_id, userId);
    }
    if (dto.venue_id) {
      const venue = await this.database.query('SELECT 1 FROM venue WHERE id = $1 AND is_active AND deleted_at IS NULL', [dto.venue_id]);
      if (venue.rows.length === 0) throw Errors.notFound('Venue not found');
    }
    const id = uuidv7();
    await this.database.transaction(async (client) => {
      if (dto.close_previous !== false) {
        await client.query(
          `UPDATE active_status SET closed_at = now(), updated_at = now()
            WHERE user_id = $1 AND closed_at IS NULL`,
          [userId],
        );
      }
      await client.query(
        `INSERT INTO active_status
           (id, user_id, kind, audience, club_id, venue_id, note, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, now() + ($8::int * interval '1 minute'))`,
        [id, userId, dto.kind, dto.audience, dto.club_id ?? null, dto.venue_id ?? null, dto.note ?? null, String(dto.ttl_minutes)],
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'active_status.set',
          targetType: 'app_user',
          targetId: userId,
          after: { kind: dto.kind, audience: dto.audience },
        },
        client,
      );
    });
    await this.realtime.publish([userId], {
      type: 'active_status.changed',
      topic: 'discovery',
      data: { status_id: id, kind: dto.kind },
    });
    return this.getActiveStatus(userId, userId);
  }

  async getActiveStatus(viewerId: string | null, userId: string) {
    await this.expire(userId);
    const result = await this.database.query<{
      id: string;
      user_id: string;
      kind: string;
      audience: string;
      club_id: string | null;
      venue_id: string | null;
      note: string | null;
      expires_at: Date;
    }>(
      `SELECT id, user_id, kind, audience, club_id, venue_id, note, expires_at
         FROM active_status
        WHERE user_id = $1 AND closed_at IS NULL AND expires_at > now()
        ORDER BY created_at DESC LIMIT 1`,
      [userId],
    );
    const row = result.rows[0];
    if (!row) return { data: null };
    if (row.user_id !== viewerId) {
      if (!viewerId) return { data: null };
      let allowed = row.audience === 'public' || row.audience === 'everyone';
      if (row.audience === 'followers') {
        const follow = await this.database.query(
          'SELECT 1 FROM follow WHERE follower_id = $1 AND followee_id = $2',
          [viewerId, userId],
        );
        allowed = follow.rows.length > 0;
      } else if (row.audience === 'connections') {
        const connection = await this.database.query(
          `SELECT 1 FROM connection WHERE user_a_id = least($1::uuid,$2::uuid)
             AND user_b_id = greatest($1::uuid,$2::uuid)`,
          [viewerId, userId],
        );
        allowed = connection.rows.length > 0;
      } else if (row.audience === 'club' && row.club_id) {
        const membership = await this.access.membership(row.club_id, viewerId);
        allowed = membership?.status === 'active';
      }
      if (!allowed) return { data: null };
      const blocked = await this.database.query(
        `SELECT 1 FROM block WHERE (blocker_id=$1 AND blocked_id=$2)
           OR (blocker_id=$2 AND blocked_id=$1)`,
        [viewerId, userId],
      );
      if (blocked.rows.length > 0) return { data: null };
    }
    return {
      data: {
        id: row.id,
        user_id: row.user_id,
        kind: row.kind,
        audience: row.audience,
        club_id: row.club_id,
        venue_id: row.venue_id,
        note: row.note,
        expires_at: row.expires_at.toISOString(),
      },
    };
  }

  async clearActiveStatus(userId: string): Promise<void> {
    await this.database.query(
      'UPDATE active_status SET closed_at = now(), updated_at = now() WHERE user_id = $1 AND closed_at IS NULL',
      [userId],
    );
    await this.realtime.publish([userId], {
      type: 'active_status.changed',
      topic: 'discovery',
      data: { user_id: userId, cleared: true },
    });
  }
}
