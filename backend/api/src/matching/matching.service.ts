import { Inject, Injectable } from '@nestjs/common';
import { Database, haversineKm, uuidv7 } from '@swolo/platform';
import { AuditService } from '../common/audit/audit.service.js';
import { Errors } from '../common/app-error.js';
import { NotificationsService } from '../common/notifications/notifications.service.js';
import {
  clampLimit,
  decodeCursor,
  encodeCursor,
  page,
} from '../common/http/pagination.js';
import { candidateEligibilitySql } from '../profiles/candidate-eligibility.js';
import { ProfileSummaryService } from '../profiles/profile-summary.service.js';
import {
  scorePair,
  type MatchActivity,
  type MatchProfile,
  type MatchRoutine,
} from './compatibility.js';
import {
  expandAvailability,
  isRealDate,
  isRealInstant,
  todayUtc,
} from './time.js';
import type {
  GroupRecommendationDto,
  InvitationListQueryDto,
  PartnerInvitationDto,
  PartnerSearchQueryDto,
  RecommendationQueryDto,
} from './dto.js';
interface ViewerRow {
  user_id: string;
  timezone: string;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  matching_opt_out: boolean;
  discoverable: boolean;
  routine_learning_enabled: boolean;
  routine_matching_enabled: boolean;
}

interface WeightRow {
  id: string;
  version: number;
  weights: unknown;
}

interface ContextRow {
  user_id: string;
  timezone: string;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
}

interface Scored {
  candidate: MatchProfile;
  score: number;
  factors: Record<string, number>;
  reasons: string[];
}

const CANDIDATE_LIMIT = 200;
const PERSIST_LIMIT = 60;
const COOLING_OFF_DAYS = 30;

function levelValue(level: string): 0 | 1 | 2 {
  if (level === 'advanced') return 2;
  if (level === 'intermediate') return 1;
  return 0;
}

@Injectable()
export class MatchingService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(ProfileSummaryService) private readonly summaries: ProfileSummaryService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
  ) {}

  // ------------------------------------------------------------ configuration

  private async weights(): Promise<{ id: string; weights: Record<string, number> }> {
    const result = await this.database.query<WeightRow>(
      `SELECT id, version, weights FROM match_weight_set
        WHERE is_active ORDER BY version DESC LIMIT 1`,
    );
    const row = result.rows[0];
    if (!row || typeof row.weights !== 'object' || row.weights === null) {
      throw Errors.dependency('Matching configuration is unavailable');
    }
    const weights: Record<string, number> = {};
    for (const [key, value] of Object.entries(row.weights as Record<string, unknown>)) {
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        weights[key] = value;
      }
    }
    if (Object.keys(weights).length === 0) {
      throw Errors.dependency('Matching configuration is invalid');
    }
    return { id: row.id, weights };
  }

  private async viewer(userId: string): Promise<ViewerRow> {
    const result = await this.database.query<ViewerRow>(
      `SELECT p.user_id, p.timezone, p.city,
              ST_Y(pl.location::geometry)::float8 AS latitude,
              ST_X(pl.location::geometry)::float8 AS longitude,
              pr.matching_opt_out, pr.discoverable, pr.routine_learning_enabled,
              pr.routine_matching_enabled
         FROM profile p
         JOIN profile_privacy pr ON pr.user_id = p.user_id
         LEFT JOIN profile_location pl ON pl.user_id = p.user_id
        WHERE p.user_id = $1`,
      [userId],
    );
    const row = result.rows[0];
    if (!row) throw Errors.notFound('Profile not found');
    return row;
  }

  // ------------------------------------------------------------- feature load

  private async loadContexts(
    userIds: readonly string[],
    includeRoutine: boolean,
  ): Promise<Map<string, MatchProfile>> {
    const unique = [...new Set(userIds)];
    const result = new Map<string, MatchProfile>();
    if (unique.length === 0) return result;

    const [base, activities, preferences, availability, venues, clubs, connections, routines] =
      await Promise.all([
        this.database.query<ContextRow>(
          `SELECT p.user_id, p.timezone, p.city,
                  ST_Y(pl.location::geometry)::float8 AS latitude,
                  ST_X(pl.location::geometry)::float8 AS longitude
             FROM profile p
             LEFT JOIN profile_location pl ON pl.user_id = p.user_id
            WHERE p.user_id = ANY($1::uuid[])`,
          [unique],
        ),
        this.database.query<{
          user_id: string;
          id: string;
          name: string;
          experience_level: string;
        }>(
          `SELECT i.user_id, n.id, COALESCE(t.name, n.slug::text) AS name, i.experience_level
             FROM user_activity_interest i
             JOIN activity_node n ON n.id = i.activity_node_id
             LEFT JOIN activity_translation t
               ON t.activity_node_id = n.id AND t.locale = 'en'
            WHERE i.user_id = ANY($1::uuid[])`,
          [unique],
        ),
        this.database.query<{
          user_id: string;
          intensity: string;
          social_intent: string;
          partner_preference: string;
          group_size_preference: string;
        }>(
          `SELECT user_id, intensity, social_intent, partner_preference, group_size_preference
             FROM user_training_preference WHERE user_id = ANY($1::uuid[])`,
          [unique],
        ),
        this.database.query<{
          user_id: string;
          weekday: number;
          start: string;
          end: string;
          timezone: string;
          valid_from: string | null;
          valid_to: string | null;
        }>(
          `SELECT user_id, weekday, start_local_time::text AS start,
                  end_local_time::text AS end, timezone,
                  valid_from::text AS valid_from, valid_to::text AS valid_to
             FROM availability_window
            WHERE user_id = ANY($1::uuid[])
              AND (valid_to IS NULL OR valid_to >= current_date)
              AND (valid_from IS NULL OR valid_from <= current_date + 30)`,
          [unique],
        ),
        this.database.query<{ user_id: string; id: string; name: string }>(
          `SELECT f.user_id, v.id, v.name
             FROM user_favourite_venue f
             JOIN venue v ON v.id = f.venue_id
            WHERE f.user_id = ANY($1::uuid[])
              AND f.visibility = 'public'
              AND v.is_active AND v.deleted_at IS NULL`,
          [unique],
        ),
        this.database.query<{ user_id: string; id: string; name: string }>(
          `SELECT m.user_id, c.id, c.name
             FROM club_member m
             JOIN club c ON c.id = m.club_id
            WHERE m.user_id = ANY($1::uuid[])
              AND m.status = 'active' AND c.is_active AND c.privacy_mode = 'public'`,
          [unique],
        ),
        this.database.query<{ user_a_id: string; user_b_id: string }>(
          `SELECT user_a_id, user_b_id FROM connection
            WHERE user_a_id = ANY($1::uuid[]) OR user_b_id = ANY($1::uuid[])`,
          [unique],
        ),
        includeRoutine
          ? this.database.query<{ user_id: string; kind: string; value: string }>(
              `SELECT r.user_id, r.kind, r.value
                 FROM routine_signal r
                 JOIN profile_privacy pr ON pr.user_id = r.user_id
                WHERE r.user_id = ANY($1::uuid[])
                  AND r.enabled AND r.sample_size >= 5
                  AND pr.routine_learning_enabled AND pr.routine_matching_enabled
                  AND r.kind IN (
                    'typical_weekday', 'typical_venue', 'typical_time', 'typical_activity'
                  )`,
              [unique],
            )
          : Promise.resolve({ rows: [] as { user_id: string; kind: string; value: string }[] }),
      ]);

    const activityMap = new Map<string, MatchActivity[]>();
    for (const row of activities.rows) {
      const list = activityMap.get(row.user_id) ?? [];
      list.push({ id: row.id, name: row.name, level: levelValue(row.experience_level) });
      activityMap.set(row.user_id, list);
    }
    const preferenceMap = new Map([...preferences.rows].map((row) => [row.user_id, row]));
    const availabilityMap = new Map<string, MatchProfile['availability'][number][]>();
    for (const row of availability.rows) {
      const list = availabilityMap.get(row.user_id) ?? [];
      list.push({
        weekday: row.weekday,
        start: row.start.slice(0, 5),
        end: row.end.slice(0, 5),
        timezone: row.timezone,
        validFrom: row.valid_from,
        validTo: row.valid_to,
      });
      availabilityMap.set(row.user_id, list);
    }
    const venueMap = new Map<string, { id: string; name: string }[]>();
    for (const row of venues.rows) {
      const list = venueMap.get(row.user_id) ?? [];
      list.push({ id: row.id, name: row.name });
      venueMap.set(row.user_id, list);
    }
    const clubMap = new Map<string, { id: string; name: string }[]>();
    for (const row of clubs.rows) {
      const list = clubMap.get(row.user_id) ?? [];
      list.push({ id: row.id, name: row.name });
      clubMap.set(row.user_id, list);
    }
    const connectionMap = new Map<string, Set<string>>();
    for (const row of connections.rows) {
      for (const [a, b] of [
        [row.user_a_id, row.user_b_id],
        [row.user_b_id, row.user_a_id],
      ] as const) {
        const set = connectionMap.get(a) ?? new Set<string>();
        set.add(b);
        connectionMap.set(a, set);
      }
    }
    const weekdayNames = [
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday',
    ];
    const routineMap = new Map<
      string,
      { weekdays: number[]; venues: string[]; times: string[]; activities: string[] }
    >();
    for (const row of routines.rows) {
      const entry = routineMap.get(row.user_id) ?? {
        weekdays: [],
        venues: [],
        times: [],
        activities: [],
      };
      if (row.kind === 'typical_weekday') {
        const day = weekdayNames.indexOf(row.value) + 1;
        if (day > 0) entry.weekdays.push(day);
      } else if (row.kind === 'typical_venue') {
        entry.venues.push(row.value);
      } else if (row.kind === 'typical_time') {
        entry.times.push(row.value);
      } else if (row.kind === 'typical_activity') {
        entry.activities.push(row.value);
      }
      routineMap.set(row.user_id, entry);
    }

    for (const row of base.rows) {
      const preference = preferenceMap.get(row.user_id);
      const routine = routineMap.get(row.user_id);
      const routineProfile: MatchRoutine | null =
        routine && includeRoutine
          ? {
              weekdays: routine.weekdays,
              venues: routine.venues,
              times: routine.times,
              activities: routine.activities,
            }
          : null;
      result.set(row.user_id, {
        userId: row.user_id,
        city: row.city,
        location:
          row.latitude !== null && row.longitude !== null
            ? { latitude: Number(row.latitude), longitude: Number(row.longitude) }
            : null,
        activities: activityMap.get(row.user_id) ?? [],
        preferences: preference
          ? {
              intensity: preference.intensity,
              socialIntent: preference.social_intent,
              partnerPreference: preference.partner_preference,
              groupSizePreference: preference.group_size_preference,
            }
          : null,
        availability: availabilityMap.get(row.user_id) ?? [],
        venues: venueMap.get(row.user_id) ?? [],
        clubs: clubMap.get(row.user_id) ?? [],
        connectionIds: connectionMap.get(row.user_id) ?? new Set<string>(),
        routine: routineProfile,
      });
    }
    return result;
  }

  private async candidateIds(viewer: MatchProfile): Promise<string[]> {
    const activityIds = viewer.activities.map((activity) => activity.id);
    const venueIds = viewer.venues.map((venue) => venue.id);
    const clubIds = viewer.clubs.map((club) => club.id);
    const hasLocation = viewer.location !== null;
    const result = await this.database.query<{ user_id: string }>(
      `SELECT p.user_id
         FROM profile p
         JOIN app_user u ON u.id = p.user_id
         JOIN profile_privacy pr ON pr.user_id = p.user_id
        WHERE p.user_id <> $1
          AND ${candidateEligibilitySql()}
          AND NOT EXISTS (
            SELECT 1 FROM block b
             WHERE (b.blocker_id = $1 AND b.blocked_id = p.user_id)
                OR (b.blocker_id = p.user_id AND b.blocked_id = $1))
          AND NOT EXISTS (
            SELECT 1 FROM connection c
             WHERE c.user_a_id = least($1::uuid, p.user_id)
               AND c.user_b_id = greatest($1::uuid, p.user_id))
          AND NOT EXISTS (
            SELECT 1 FROM connection_request cr
             WHERE cr.status = 'pending'
               AND ((cr.requester_id = $1 AND cr.recipient_id = p.user_id)
                 OR (cr.requester_id = p.user_id AND cr.recipient_id = $1)))
          AND NOT EXISTS (
            SELECT 1 FROM recommendation_feedback rf
              JOIN recommendation r ON r.id = rf.recommendation_id
             WHERE rf.viewer_id = $1 AND r.candidate_id = p.user_id
               AND rf.cooling_off_until IS NOT NULL AND rf.cooling_off_until > now())
          AND (
            (cardinality($2::uuid[]) > 0 AND EXISTS (
              SELECT 1 FROM user_activity_interest i
               WHERE i.user_id = p.user_id AND i.activity_node_id = ANY($2::uuid[])))
            OR (cardinality($3::uuid[]) > 0 AND EXISTS (
              SELECT 1 FROM user_favourite_venue f
               WHERE f.user_id = p.user_id AND f.venue_id = ANY($3::uuid[])
                 AND f.visibility = 'public'))
            OR (cardinality($4::uuid[]) > 0 AND EXISTS (
              SELECT 1 FROM club_member cm
               WHERE cm.user_id = p.user_id AND cm.status = 'active'
                 AND cm.club_id = ANY($4::uuid[])))
            OR ($5::boolean AND EXISTS (
              SELECT 1 FROM profile_location pl
               WHERE pl.user_id = p.user_id AND pl.location IS NOT NULL
                 AND ST_DWithin(pl.location,
                   ST_SetSRID(ST_MakePoint($6::float8, $7::float8), 4326)::geography,
                   25000)))
          )
        ORDER BY p.profile_completeness DESC, p.user_id
        LIMIT ${String(CANDIDATE_LIMIT)}`,
      [
        viewer.userId,
        activityIds,
        venueIds,
        clubIds,
        hasLocation,
        viewer.location?.longitude ?? null,
        viewer.location?.latitude ?? null,
      ],
    );
    return result.rows.map((row) => row.user_id);
  }

  private scoreCandidates(
    viewer: MatchProfile,
    candidates: readonly MatchProfile[],
    weights: Readonly<Record<string, number>>,
    options: { fromDate?: string; days?: number; atMs?: number | null } = {},
  ): Scored[] {
    return candidates
      .map((candidate) => {
        const result = scorePair(viewer, candidate, weights, options);
        return {
          candidate,
          score: result.score,
          factors: result.factors,
          reasons: result.reasons,
        };
      })
      .filter((item) => item.score > 0)
      .sort(
        (a, b) =>
          b.score - a.score || a.candidate.userId.localeCompare(b.candidate.userId),
      );
  }

  private async persist(
    viewerId: string,
    scored: readonly Scored[],
    weightSetId: string,
    context: 'people' | 'partner',
  ): Promise<Map<string, string>> {
    const bucket = todayUtc();
    const ids = new Map<string, string>();
    await this.database.transaction(async (client) => {
      for (const item of scored.slice(0, PERSIST_LIMIT)) {
        const result = await client.query<{ id: string; candidate_id: string }>(
          `INSERT INTO recommendation
             (viewer_id, candidate_id, weight_set_id, score, factors, explanation,
              bucket, expires_at, context)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7::date,
                   now() + interval '24 hours', $8)
           ON CONFLICT (viewer_id, candidate_id, bucket, context) DO UPDATE
             SET score = EXCLUDED.score,
                 factors = EXCLUDED.factors,
                 explanation = EXCLUDED.explanation,
                 weight_set_id = EXCLUDED.weight_set_id,
                 computed_at = now(),
                 expires_at = EXCLUDED.expires_at
           RETURNING id, candidate_id`,
          [
            viewerId,
            item.candidate.userId,
            weightSetId,
            item.score,
            JSON.stringify(item.factors),
            item.reasons.join(' ').slice(0, 1000),
            bucket,
            context,
          ],
        );
        const row = result.rows[0];
        if (row) ids.set(row.candidate_id, row.id);
      }
    });
    return ids;
  }

  // -------------------------------------------------------------- people recs

  async recommendations(
    viewerId: string,
    query: RecommendationQueryDto,
    requestOrigin: string,
  ) {
    const privacy = await this.viewer(viewerId);
    const weights = await this.weights();
    const viewerContext = (await this.loadContexts([viewerId], true)).get(viewerId);
    if (!viewerContext) throw Errors.notFound('Profile not found');

    const candidateIds = await this.candidateIds(viewerContext);
    const contexts = await this.loadContexts(candidateIds, true);
    const scored = this.scoreCandidates(
      viewerContext,
      [...contexts.values()],
      weights.weights,
    );
    const ids = await this.persist(viewerId, scored, weights.id, 'people');
    const withIds = scored
      .map((item) => ({ ...item, recommendationId: ids.get(item.candidate.userId) }))
      .filter((item): item is Scored & { recommendationId: string } =>
        Boolean(item.recommendationId),
      );

    const cursor = decodeCursor(query.cursor, 2);
    let visible = withIds;
    if (cursor) {
      const score = Number(cursor[0]);
      const candidateId = String(cursor[1]);
      visible = withIds.filter(
        (item) =>
          item.score < score ||
          (item.score === score && item.candidate.userId > candidateId),
      );
    }
    const limit = clampLimit(query.limit, 50);
    const hasMore = visible.length > limit;
    const slice = visible.slice(0, limit);
    const summaries = await this.summaries.summaries(
      slice.map((item) => item.candidate.userId),
      requestOrigin,
    );
    const followState = await this.followStates(
      viewerId,
      slice.map((item) => item.candidate.userId),
    );
    const last = slice.at(-1);
    return {
      data: slice.flatMap((item) => {
        const profile = summaries.get(item.candidate.userId);
        if (!profile) return [];
        return [
          {
            id: item.recommendationId,
            profile,
            score: item.score,
            reasons: item.reasons,
            factors: item.factors,
            viewer_following: followState.following.has(item.candidate.userId),
            viewer_follow_pending: followState.pending.has(item.candidate.userId),
          },
        ];
      }),
      page: {
        next_cursor:
          hasMore && last
            ? encodeCursor([last.score, last.candidate.userId])
            : null,
        has_more: hasMore,
        limit,
      },
      // The viewer's own matching visibility is reported so a client can
      // explain why they may not appear to others.
      viewer_visible: privacy.matching_opt_out === false && privacy.discoverable,
    };
  }

  async feedback(viewerId: string, recommendationId: string, kind: string): Promise<void> {
    const recommendation = await this.database.query(
      'SELECT 1 FROM recommendation WHERE id = $1 AND viewer_id = $2',
      [recommendationId, viewerId],
    );
    if (recommendation.rows.length === 0) throw Errors.notFound('Recommendation not found');
    const cooling = ['dismiss', 'not_for_me', 'hide'].includes(kind);
    await this.database.query(
      `INSERT INTO recommendation_feedback
         (id, recommendation_id, viewer_id, feedback, cooling_off_until)
       VALUES ($1, $2, $3, $4,
               CASE WHEN $5::boolean THEN now() + ($6 || ' days')::interval ELSE NULL END)
       ON CONFLICT (recommendation_id, viewer_id) DO UPDATE
         SET feedback = EXCLUDED.feedback,
             cooling_off_until = EXCLUDED.cooling_off_until`,
      [
        uuidv7(),
        recommendationId,
        viewerId,
        kind,
        cooling,
        String(COOLING_OFF_DAYS),
      ],
    );
    await this.audit.record({
      actorType: 'member',
      actorId: viewerId,
      action: 'recommendation.feedback',
      targetType: 'recommendation',
      targetId: recommendationId,
      after: { feedback: kind },
    });
  }

  // -------------------------------------------------------------- partner search

  async partnerSearch(
    viewerId: string,
    query: PartnerSearchQueryDto,
    requestOrigin: string,
  ) {
    await this.requireActivity(query.activity_node_id);
    if (query.venue_id) await this.requireVenue(query.venue_id);
    const viewerContext = (await this.loadContexts([viewerId], true)).get(viewerId);
    if (!viewerContext) throw Errors.notFound('Profile not found');
    const weights = await this.weights();
    const level = query.level ?? 'any';
    if (query.date && !isRealDate(query.date)) {
      throw Errors.validation([
        { field: 'date', code: 'invalid_value', message: 'must be a real calendar date' },
      ]);
    }
    if (query.starts_at && !isRealInstant(query.starts_at)) {
      throw Errors.validation([
        { field: 'starts_at', code: 'invalid_value', message: 'must be a real instant' },
      ]);
    }
    const startsAt = query.starts_at ? new Date(query.starts_at) : null;
    // Expand the UTC day before and after a requested instant: members west of
    // UTC can have their local weekday on the previous UTC date (for example
    // Monday 18:00 in Los Angeles is Tuesday 02:00 UTC). Three days cover every
    // IANA offset without guessing each candidate's zone in SQL.
    const fromDate = startsAt
      ? new Date(startsAt.getTime() - 86_400_000).toISOString().slice(0, 10)
      : query.date ?? todayUtc();
    const days = startsAt ? 3 : 14;

    const result = await this.database.query<{ user_id: string }>(
      `SELECT p.user_id
         FROM profile p
         JOIN app_user u ON u.id = p.user_id
         JOIN profile_privacy pr ON pr.user_id = p.user_id
        WHERE p.user_id <> $1
          AND ${candidateEligibilitySql()}
          AND EXISTS (
            SELECT 1 FROM user_activity_interest i
             WHERE i.user_id = p.user_id AND i.activity_node_id = $2
               AND ($3 = 'any' OR i.experience_level = $3))
          AND ($4::uuid IS NULL OR EXISTS (
            SELECT 1 FROM user_favourite_venue f
             WHERE f.user_id = p.user_id AND f.venue_id = $4
               AND f.visibility = 'public'))
          AND NOT EXISTS (
            SELECT 1 FROM block b
             WHERE (b.blocker_id = $1 AND b.blocked_id = p.user_id)
                OR (b.blocker_id = p.user_id AND b.blocked_id = $1))
          AND NOT EXISTS (
            SELECT 1 FROM connection c
             WHERE c.user_a_id = least($1::uuid, p.user_id)
               AND c.user_b_id = greatest($1::uuid, p.user_id))
          AND NOT EXISTS (
            SELECT 1 FROM recommendation_feedback rf
              JOIN recommendation r ON r.id = rf.recommendation_id
             WHERE rf.viewer_id = $1 AND r.candidate_id = p.user_id
               AND rf.cooling_off_until IS NOT NULL AND rf.cooling_off_until > now())
        ORDER BY p.profile_completeness DESC, p.user_id
        LIMIT ${String(CANDIDATE_LIMIT)}`,
      [viewerId, query.activity_node_id, level, query.venue_id ?? null],
    );
    const contexts = await this.loadContexts(
      result.rows.map((row) => row.user_id),
      true,
    );
    // A proposed start time is only useful if the other member is actually
    // available at that instant. Day-level overlap would match a 07:00 runner
    // to an 18:00 request; filter on the requested timestamp instead.
    const requestedMs = startsAt?.getTime() ?? null;
    const available = [...contexts.values()].filter((candidate) => {
      if (requestedMs === null) return true;
      return expandAvailability(candidate.availability, fromDate, 3).some(
        (interval) => requestedMs >= interval.startMs && requestedMs < interval.endMs,
      );
    });
    const scored = this.scoreCandidates(viewerContext, available, weights.weights, {
      fromDate,
      days,
      atMs: requestedMs,
    });
    const ids = await this.persist(viewerId, scored, weights.id, 'partner');
    const withIds = scored
      .map((item) => ({ ...item, recommendationId: ids.get(item.candidate.userId) }))
      .filter((item): item is Scored & { recommendationId: string } =>
        Boolean(item.recommendationId),
      );
    const cursor = decodeCursor(query.cursor, 2);
    let visible = withIds;
    if (cursor) {
      const score = Number(cursor[0]);
      const candidateId = String(cursor[1]);
      visible = withIds.filter(
        (item) =>
          item.score < score ||
          (item.score === score && item.candidate.userId > candidateId),
      );
    }
    const limit = clampLimit(query.limit, 50);
    const hasMore = visible.length > limit;
    const slice = visible.slice(0, limit);
    const last = slice.at(-1);
    const summaries = await this.summaries.summaries(
      slice.map((item) => item.candidate.userId),
      requestOrigin,
    );
    const followState = await this.followStates(
      viewerId,
      slice.map((item) => item.candidate.userId),
    );
    return {
      data: slice.flatMap((item) => {
        const profile = summaries.get(item.candidate.userId);
        if (!profile) return [];
        return [
          {
            id: item.recommendationId,
            profile,
            score: item.score,
            reasons: item.reasons,
            factors: item.factors,
            viewer_following: followState.following.has(item.candidate.userId),
            viewer_follow_pending: followState.pending.has(item.candidate.userId),
          },
        ];
      }),
      page: {
        next_cursor:
          hasMore && last ? encodeCursor([last.score, last.candidate.userId]) : null,
        has_more: hasMore,
        limit,
      },
    };
  }

  // ------------------------------------------------------------------- groups

  async groupRecommendations(
    viewerId: string,
    dto: GroupRecommendationDto,
    requestOrigin: string,
  ) {
    const activity = await this.requireActivity(dto.activity_node_id);
    const venue = dto.venue_id ? await this.requireVenue(dto.venue_id) : null;
    if (dto.starts_at && !isRealInstant(dto.starts_at)) {
      throw Errors.validation([
        { field: 'starts_at', code: 'invalid_value', message: 'must be a real instant' },
      ]);
    }
    const startsAt = dto.starts_at ? new Date(dto.starts_at) : null;
    const size = dto.size ?? 4;
    const viewerContext = (await this.loadContexts([viewerId], true)).get(viewerId);
    if (!viewerContext) throw Errors.notFound('Profile not found');
    const weights = await this.weights();
    const requestedMs = startsAt?.getTime() ?? null;
    if (requestedMs !== null) {
      const fromDate = new Date(requestedMs - 86_400_000).toISOString().slice(0, 10);
      const viewerAvailable = expandAvailability(viewerContext.availability, fromDate, 3).some(
        (interval) => requestedMs >= interval.startMs && requestedMs < interval.endMs,
      );
      if (!viewerAvailable) return { data: [] };
    }

    const result = await this.database.query<{ user_id: string }>(
      `SELECT p.user_id
         FROM profile p
         JOIN app_user u ON u.id = p.user_id
         JOIN profile_privacy pr ON pr.user_id = p.user_id
        WHERE p.user_id <> $1
          AND ${candidateEligibilitySql()}
          AND EXISTS (
            SELECT 1 FROM user_activity_interest i
             WHERE i.user_id = p.user_id AND i.activity_node_id = $2)
          AND NOT EXISTS (
            SELECT 1 FROM block b
             WHERE (b.blocker_id = $1 AND b.blocked_id = p.user_id)
                OR (b.blocker_id = p.user_id AND b.blocked_id = $1))
        ORDER BY p.profile_completeness DESC, p.user_id
        LIMIT 30`,
      [viewerId, dto.activity_node_id],
    );
    const contexts = await this.loadContexts(
      result.rows.map((row) => row.user_id),
      true,
    );
    // A suggested group must actually be free at the proposed instant. Expand
    // three UTC days so a local weekday west of UTC is not missed.
    const contextsAtRequestedTime =
      requestedMs === null
        ? contexts
        : new Map(
            [...contexts].filter(([, candidate]) => {
              const fromDate = new Date(requestedMs - 86_400_000)
                .toISOString()
                .slice(0, 10);
              return expandAvailability(candidate.availability, fromDate, 3).some(
                (interval) => requestedMs >= interval.startMs && requestedMs < interval.endMs,
              );
            }),
          );
    // A group must be safe for every pair, not only for the viewer. Load the
    // block edges among the candidate pool once and never place two mutually
    // blocking members in the same suggested group.
    const blockRows = await this.database.query<{ blocker_id: string; blocked_id: string }>(
      `SELECT blocker_id, blocked_id
         FROM block
        WHERE blocker_id = ANY($1::uuid[]) OR blocked_id = ANY($1::uuid[])`,
      [[viewerId, ...contextsAtRequestedTime.keys()]],
    );
    const blockedPairs = new Set(
      blockRows.rows.map((row) =>
        [row.blocker_id, row.blocked_id].sort().join('|'),
      ),
    );
    const pairBlocked = (left: string, right: string): boolean =>
      blockedPairs.has([left, right].sort().join('|'));
    const pool = [...contextsAtRequestedTime.values()]
      .map((candidate) => ({
        candidate,
        score: scorePair(viewerContext, candidate, weights.weights).score,
      }))
      .filter((entry) => entry.score >= 0.3)
      .sort((a, b) => b.score - a.score)
      .slice(0, 16)
      .map((entry) => entry.candidate);

    const groups: {
      members: MatchProfile[];
      score: number;
      reasons: string[];
    }[] = [];
    const seen = new Set<string>();
    for (const seed of pool.slice(0, 8)) {
      const members: MatchProfile[] = [viewerContext, seed];
      while (members.length < size) {
        const choices = pool
          .filter(
            (candidate) =>
              !members.some(
                (member) =>
                  member.userId === candidate.userId ||
                  pairBlocked(member.userId, candidate.userId),
              ),
          )
          .map((candidate) => {
            const scores = members.map(
              (member) => scorePair(member, candidate, weights.weights).score,
            );
            return {
              candidate,
              average: scores.reduce((sum, value) => sum + value, 0) / scores.length,
            };
          })
          .sort((a, b) => b.average - a.average);
        const best = choices[0];
        if (!best || best.average < 0.28) break;
        members.push(best.candidate);
      }
      if (members.length < 3) continue;
      const key = members
        .map((member) => member.userId)
        .sort()
        .join('|');
      if (seen.has(key)) continue;
      seen.add(key);

      let scoreTotal = 0;
      let pairs = 0;
      for (let i = 0; i < members.length; i += 1) {
        for (let j = i + 1; j < members.length; j += 1) {
          const left = members[i];
          const right = members[j];
          if (!left || !right) continue;
          scoreTotal += scorePair(left, right, weights.weights).score;
          pairs += 1;
        }
      }
      const reasons = buildGroupReasons(viewerContext, members, {
        activityName: activity.name,
        venue,
        startsAt,
        weights: weights.weights,
      });
      groups.push({
        members,
        score: pairs > 0 ? Math.round((scoreTotal / pairs) * 10_000) / 10_000 : 0,
        reasons,
      });
    }

    groups.sort((a, b) => b.score - a.score);
    const selected = groups.slice(0, 3);
    const memberIds = selected.flatMap((group) => group.members.map((member) => member.userId));
    const summaries = await this.summaries.summaries(memberIds, requestOrigin);
    return {
      data: selected.map((group) => ({
        score: group.score,
        reasons: group.reasons,
        members: group.members
          .map((member) => summaries.get(member.userId))
          .filter((summary): summary is NonNullable<typeof summary> => Boolean(summary)),
        activity: { id: activity.id, name: activity.name },
      })),
    };
  }

  private async followStates(
    viewerId: string,
    candidateIds: readonly string[],
  ): Promise<{ following: Set<string>; pending: Set<string> }> {
    if (candidateIds.length === 0) {
      return { following: new Set(), pending: new Set() };
    }
    const [following, pending] = await Promise.all([
      this.database.query<{ followee_id: string }>(
        `SELECT followee_id FROM follow
          WHERE follower_id = $1 AND followee_id = ANY($2::uuid[])`,
        [viewerId, candidateIds],
      ),
      this.database.query<{ target_id: string }>(
        `SELECT target_id FROM follow_request
          WHERE requester_id = $1 AND target_id = ANY($2::uuid[]) AND status = 'pending'`,
        [viewerId, candidateIds],
      ),
    ]);
    return {
      following: new Set(following.rows.map((row) => row.followee_id)),
      pending: new Set(pending.rows.map((row) => row.target_id)),
    };
  }

  private async requireActivity(activityId: string): Promise<{ id: string; name: string }> {
    const result = await this.database.query<{ id: string; name: string }>(
      `SELECT n.id, COALESCE(t.name, n.slug::text) AS name
         FROM activity_node n
         LEFT JOIN activity_translation t
           ON t.activity_node_id = n.id AND t.locale = 'en'
        WHERE n.id = $1 AND n.is_active`,
      [activityId],
    );
    const row = result.rows[0];
    if (!row) {
      throw Errors.validation([
        { field: 'activity_node_id', code: 'invalid_value', message: 'unknown activity' },
      ]);
    }
    return row;
  }

  private async requireVenue(venueId: string): Promise<{ id: string; name: string }> {
    const result = await this.database.query<{ id: string; name: string }>(
      'SELECT id, name FROM venue WHERE id = $1 AND is_active AND deleted_at IS NULL',
      [venueId],
    );
    const row = result.rows[0];
    if (!row) {
      throw Errors.validation([
        { field: 'venue_id', code: 'invalid_value', message: 'unknown venue' },
      ]);
    }
    return row;
  }

  // -------------------------------------------------------------- invitations

  async createInvitation(
    senderId: string,
    dto: PartnerInvitationDto,
    requestOrigin: string,
  ) {
    if (senderId === dto.recipient_id) {
      throw Errors.validation([
        { field: 'recipient_id', code: 'invalid_value', message: 'you cannot invite yourself' },
      ]);
    }
    const recipient = await this.database.query<{
      status: string;
      discoverable: boolean;
      matching_opt_out: boolean;
      messaging_policy: string;
    }>(
      `SELECT u.status, pr.discoverable, pr.matching_opt_out, pr.messaging_policy
         FROM app_user u
         JOIN profile_privacy pr ON pr.user_id = u.id
        WHERE u.id = $1`,
      [dto.recipient_id],
    );
    const target = recipient.rows[0];
    if (!target || target.status !== 'active' || !target.discoverable) {
      throw Errors.notFound('Member not found');
    }
    const blocked = await this.database.query(
      `SELECT 1 FROM block
        WHERE (blocker_id = $1 AND blocked_id = $2)
           OR (blocker_id = $2 AND blocked_id = $1)`,
      [senderId, dto.recipient_id],
    );
    if (blocked.rows.length > 0) throw Errors.forbidden('This member is not available');

    const connected = await this.database.query(
      `SELECT 1 FROM connection
        WHERE user_a_id = least($1::uuid, $2::uuid)
          AND user_b_id = greatest($1::uuid, $2::uuid)`,
      [senderId, dto.recipient_id],
    );
    const isConnected = connected.rows.length > 0;
    if (target.matching_opt_out && !isConnected) {
      throw Errors.forbidden('This member is not currently accepting training invitations');
    }
    if (target.messaging_policy === 'nobody') {
      throw Errors.forbidden('This member does not accept invitations');
    }
    if (target.messaging_policy === 'connections' && !isConnected) {
      throw Errors.forbidden('This member accepts invitations from connections only');
    }
    if (target.messaging_policy === 'followers') {
      const follows = await this.database.query(
        'SELECT 1 FROM follow WHERE follower_id = $1 AND followee_id = $2',
        [senderId, dto.recipient_id],
      );
      if (follows.rows.length === 0 && !isConnected) {
        throw Errors.forbidden('This member accepts invitations from followers only');
      }
    }

    const activity = await this.requireActivity(dto.activity_node_id);
    const venue = dto.venue_id ? await this.requireVenue(dto.venue_id) : null;
    const startsAt = new Date(dto.starts_at);
    if (!isRealInstant(dto.starts_at) || startsAt.getTime() <= Date.now()) {
      throw Errors.validation([
        { field: 'starts_at', code: 'invalid_value', message: 'must be in the future' },
      ]);
    }
    if (startsAt.getTime() > Date.now() + 90 * 86_400_000) {
      throw Errors.validation([
        { field: 'starts_at', code: 'invalid_value', message: 'must be within 90 days' },
      ]);
    }

    const invitationId = uuidv7();
    try {
      await this.database.transaction(async (client) => {
        await client.query(
          `INSERT INTO partner_invitation
             (id, sender_id, recipient_id, activity_node_id, venue_id, starts_at,
              level, note, expires_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $6)`,
          [
            invitationId,
            senderId,
            dto.recipient_id,
            dto.activity_node_id,
            dto.venue_id ?? null,
            startsAt.toISOString(),
            dto.level ?? 'any',
            dto.note ?? null,
          ],
        );
        await this.audit.record(
          {
            actorType: 'member',
            actorId: senderId,
            action: 'partner_invitation.create',
            targetType: 'partner_invitation',
            targetId: invitationId,
            after: {
              recipient_id: dto.recipient_id,
              activity_node_id: dto.activity_node_id,
              starts_at: startsAt.toISOString(),
            },
          },
          client,
        );
      });
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: string }).code === '23505'
      ) {
        throw Errors.conflict(
          'invitation_exists',
          'You have already invited this member to that activity at that time',
        );
      }
      throw error;
    }

    await this.notifications.notify({
      recipientIds: [dto.recipient_id],
      type: 'social.partner_invitation',
      subjectType: 'partner_invitation',
      subjectId: invitationId,
      payload: { sender_id: senderId, starts_at: startsAt.toISOString() },
      category: 'social',
    });

    const summaries = await this.summaries.summaries(
      [senderId, dto.recipient_id],
      requestOrigin,
    );
    return {
      id: invitationId,
      sender: summaries.get(senderId) ?? null,
      recipient: summaries.get(dto.recipient_id) ?? null,
      activity,
      venue,
      starts_at: startsAt.toISOString(),
      level: dto.level ?? 'any',
      note: dto.note ?? null,
      status: 'pending',
      created_at: new Date().toISOString(),
    };
  }

  async invitations(
    userId: string,
    query: InvitationListQueryDto,
    requestOrigin: string,
  ) {
    await this.database.query(
      `UPDATE partner_invitation SET status = 'expired'
        WHERE status = 'pending' AND expires_at < now()
          AND (sender_id = $1 OR recipient_id = $1)`,
      [userId],
    );
    const incoming = (query.direction ?? 'incoming') === 'incoming';
    const limit = clampLimit(query.limit, 50);
    const values: unknown[] = [userId];
    let cursorCondition = '';
    const cursor = decodeCursor(query.cursor, 2);
    if (cursor) {
      values.push(cursor[0], cursor[1]);
      cursorCondition = `AND (i.created_at, i.id) < ($${String(values.length - 1)}::timestamptz, $${String(values.length)}::uuid)`;
    }
    values.push(limit + 1);
    const result = await this.database.query<{
      id: string;
      sender_id: string;
      recipient_id: string;
      status: string;
      starts_at: Date;
      level: string;
      note: string | null;
      created_at: Date;
      activity_id: string;
      activity_name: string;
      venue_id: string | null;
      venue_name: string | null;
    }>(
      `SELECT i.id, i.sender_id, i.recipient_id, i.status, i.starts_at, i.level, i.note,
              i.created_at, n.id AS activity_id,
              COALESCE(t.name, n.slug::text) AS activity_name,
              v.id AS venue_id, v.name AS venue_name
         FROM partner_invitation i
         JOIN activity_node n ON n.id = i.activity_node_id
         LEFT JOIN activity_translation t
           ON t.activity_node_id = n.id AND t.locale = 'en'
         LEFT JOIN venue v ON v.id = i.venue_id
        WHERE i.${incoming ? 'recipient_id' : 'sender_id'} = $1
          AND NOT EXISTS (
            SELECT 1 FROM block b
             WHERE (b.blocker_id = $1 AND b.blocked_id = i.${incoming ? 'sender_id' : 'recipient_id'})
                OR (b.blocker_id = i.${incoming ? 'sender_id' : 'recipient_id'} AND b.blocked_id = $1))
        ${cursorCondition}
        ORDER BY i.created_at DESC, i.id DESC
        LIMIT $${String(values.length)}`,
      values,
    );
    const counterparts = result.rows.map((row) =>
      incoming ? row.sender_id : row.recipient_id,
    );
    const summaries = await this.summaries.summaries(counterparts, requestOrigin);
    const mapped = result.rows.map((row) => {
      const counterpart = incoming ? row.sender_id : row.recipient_id;
      return {
        id: row.id,
        direction: incoming ? 'incoming' : 'outgoing',
        profile: summaries.get(counterpart) ?? null,
        activity: { id: row.activity_id, name: row.activity_name },
        venue: row.venue_id ? { id: row.venue_id, name: row.venue_name } : null,
        starts_at: row.starts_at,
        level: row.level,
        note: row.note,
        status: row.status,
        created_at: row.created_at,
      };
    });
    return page(mapped, limit, (item) =>
      encodeCursor([
        item.created_at instanceof Date ? item.created_at.toISOString() : item.created_at,
        item.id,
      ]),
    );
  }

  async respondInvitation(
    userId: string,
    invitationId: string,
    accept: boolean,
  ): Promise<void> {
    await this.database.transaction(async (client) => {
      const result = await client.query<{
        id: string;
        sender_id: string;
        status: string;
        expires_at: Date;
      }>(
        `SELECT id, sender_id, status, expires_at
           FROM partner_invitation WHERE id = $1 FOR UPDATE`,
        [invitationId],
      );
      const invitation = result.rows[0];
      if (!invitation || invitation.sender_id === userId) {
        throw Errors.notFound('Invitation not found');
      }
      const blocked = await client.query(
        `SELECT 1 FROM block
          WHERE (blocker_id = $1 AND blocked_id = $2)
             OR (blocker_id = $2 AND blocked_id = $1)`,
        [invitation.sender_id, userId],
      );
      if (blocked.rows.length > 0) {
        throw Errors.notFound('Invitation not found');
      }
      const owned = await client.query(
        'SELECT 1 FROM partner_invitation WHERE id = $1 AND recipient_id = $2',
        [invitationId, userId],
      );
      if (owned.rows.length === 0) throw Errors.notFound('Invitation not found');
      if (invitation.status !== 'pending') {
        throw Errors.conflict('invitation_resolved', 'This invitation has already been answered');
      }
      if (invitation.expires_at.getTime() < Date.now()) {
        await client.query("UPDATE partner_invitation SET status = 'expired' WHERE id = $1", [
          invitationId,
        ]);
        throw Errors.conflict('invitation_expired', 'This invitation has expired');
      }
      await client.query(
        `UPDATE partner_invitation SET status = $2, responded_at = now() WHERE id = $1`,
        [invitationId, accept ? 'accepted' : 'declined'],
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: accept ? 'partner_invitation.accept' : 'partner_invitation.decline',
          targetType: 'partner_invitation',
          targetId: invitationId,
        },
        client,
      );
    });
    const sender = await this.database.query<{ sender_id: string }>(
      'SELECT sender_id FROM partner_invitation WHERE id = $1',
      [invitationId],
    );
    const senderId = sender.rows[0]?.sender_id;
    if (senderId) {
      await this.notifications.notify({
        recipientIds: [senderId],
        type: 'social.partner_invitation_response',
        subjectType: 'partner_invitation',
        subjectId: invitationId,
        payload: { accepted: accept, responder_id: userId },
        category: 'social',
      });
    }
  }

  async withdrawInvitation(userId: string, invitationId: string): Promise<void> {
    const result = await this.database.query(
      `UPDATE partner_invitation SET status = 'withdrawn', responded_at = now()
        WHERE id = $1 AND sender_id = $2 AND status = 'pending'`,
      [invitationId, userId],
    );
    if (result.rowCount === 0) {
      throw Errors.notFound('Pending invitation not found');
    }
  }

}

function buildGroupReasons(
  viewer: MatchProfile,
  members: readonly MatchProfile[],
  context: {
    activityName: string;
    venue: { id: string; name: string } | null;
    startsAt: Date | null;
    weights: Readonly<Record<string, number>>;
  },
): string[] {
  const reasons = [`Everyone is interested in ${context.activityName}.`];
  if (context.venue) {
    const saved = members.filter((member) =>
      member.venues.some((venue) => venue.id === context.venue?.id),
    ).length;
    if (saved > 0) {
      reasons.push(`${String(saved)} of ${String(members.length)} members have ${context.venue.name} saved.`);
    }
  }
  if (context.startsAt) {
    const requestedMs = context.startsAt.getTime();
    const fromDate = new Date(requestedMs - 86_400_000).toISOString().slice(0, 10);
    const all = [viewer, ...members];
    const available = all.filter((member) =>
      expandAvailability(member.availability, fromDate, 3).some(
        (interval) => requestedMs >= interval.startMs && requestedMs < interval.endMs,
      ),
    ).length;
    if (available > 0) {
      reasons.push(
        `The suggested time overlaps availability for ${String(available)} of ${String(all.length)} group members.`,
      );
    }
  }
  if (
    viewer.location &&
    members.every(
      (member) =>
        !member.location ||
        haversineKm(
          viewer.location?.latitude ?? 0,
          viewer.location?.longitude ?? 0,
          member.location.latitude,
          member.location.longitude,
        ) <= 25,
    )
  ) {
    reasons.push('All members are based in the same area.');
  }
  const pairwise = members
    .slice(1)
    .flatMap((member) => scorePair(viewer, member, context.weights).reasons);
  const distinct = pairwise.filter((reason) => !reasons.includes(reason));
  if (distinct[0]) reasons.push(distinct[0]);
  return reasons.slice(0, 5);
}
