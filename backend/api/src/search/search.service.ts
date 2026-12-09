import { Inject, Injectable } from '@nestjs/common';
import { Database } from '@swolo/platform';
import { Errors } from '../common/app-error.js';
import { MediaService } from '../media/media.service.js';
import { candidateEligibilitySql } from '../profiles/candidate-eligibility.js';
import { ProfileSummaryService, type ProfileSummary } from '../profiles/profile-summary.service.js';
import {
  SEARCH_TYPES,
  type SearchQueryDto,
  type SearchType,
} from './search.dto.js';

interface SearchItem {
  type: SearchType;
  id: string;
  title: string;
  subtitle: string | null;
  deep_link: string;
  city: string | null;
  country_code: string | null;
  distance_km: number | null;
  starts_at: string | null;
  score: number;
  popularity: number;
  sort_at: Date | null;
  profile?: ProfileSummary;
  avatar_url?: string | null;
  avatar_media_id?: string | null;
}

interface PeopleRow {
  id: string;
  username: string;
  display_name: string;
  bio: string | null;
  city: string | null;
  country_code: string | null;
  avatar_media_id: string | null;
  score: number;
  popularity: number;
  distance_km: number | null;
  sort_at: Date;
}

interface NamedRow {
  id: string;
  slug: string | null;
  title: string;
  subtitle: string | null;
  city: string | null;
  country_code: string | null;
  score: number;
  popularity: number;
  distance_km: number | null;
  sort_at: Date;
  avatar_media_id?: string | null;
}

interface EventRow {
  id: string;
  title: string;
  description: string | null;
  city: string | null;
  country_code: string | null;
  score: number;
  popularity: number;
  distance_km: number | null;
  starts_at: Date;
}

interface TrainerRow {
  id: string;
  professional_name: string;
  bio: string | null;
  specialities: string[];
  city: string | null;
  country_code: string | null;
  score: number;
  popularity: number;
  distance_km: number | null;
  sort_at: Date;
}

interface PostRow {
  id: string;
  body: string;
  author_id: string;
  username: string;
  city: string | null;
  country_code: string | null;
  score: number;
  popularity: number;
  sort_at: Date;
}

interface HashtagRow {
  id: string;
  slug: string;
  post_count: number;
  score: number;
}

interface ActivityRow {
  id: string;
  slug: string;
  name: string;
  path: string;
  score: number;
}

interface SearchContext {
  readonly viewerId: string;
  readonly q: string;
  readonly values: unknown[];
  readonly limit: number;
  readonly activityNodeId: string | undefined;
  readonly city: string | undefined;
  readonly countryCode: string | undefined;
  readonly latitude: number | undefined;
  readonly longitude: number | undefined;
  readonly radiusKm: number;
  readonly availability: string | undefined;
}

function add(context: SearchContext, value: unknown): string {
  context.values.push(value);
  return `$${String(context.values.length)}`;
}

function textFilter(context: SearchContext, expression: string): { where: string; rank: string } {
  if (context.q.length === 0) return { where: 'TRUE', rank: '0::float8' };
  const query = add(context, context.q);
  return {
    where: `(to_tsvector('simple', ${expression}) @@ websearch_to_tsquery('simple', ${query})
             OR ${expression} ILIKE '%' || ${query} || '%')`,
    rank: `(ts_rank(to_tsvector('simple', ${expression}), websearch_to_tsquery('simple', ${query}))
             + similarity(${expression}, ${query}))`,
  };
}

function cityFilter(context: SearchContext, expression: string): string {
  if (!context.city) return 'TRUE';
  return `${expression} ILIKE '%' || ${add(context, context.city)} || '%'`;
}

function countryFilter(context: SearchContext, expression: string): string {
  if (!context.countryCode) return 'TRUE';
  return `${expression} = ${add(context, context.countryCode.toUpperCase())}`;
}

function hasCoordinates(context: SearchContext): boolean {
  return context.latitude !== undefined && context.longitude !== undefined;
}

function distanceExpression(context: SearchContext, location: string): string {
  if (!hasCoordinates(context)) return 'NULL::float8';
  const longitude = add(context, context.longitude);
  const latitude = add(context, context.latitude);
  return `ST_Distance(${location}, ST_SetSRID(ST_MakePoint(${longitude}::float8, ${latitude}::float8), 4326)::geography) / 1000.0`;
}

function distanceFilter(context: SearchContext, location: string): string {
  if (!hasCoordinates(context)) return 'TRUE';
  const longitude = add(context, context.longitude);
  const latitude = add(context, context.latitude);
  const radius = add(context, context.radiusKm);
  return `${location} IS NOT NULL AND ST_DWithin(${location}, ST_SetSRID(ST_MakePoint(${longitude}::float8, ${latitude}::float8), 4326)::geography, ${radius}::float8 * 1000)`;
}

function availabilityWindow(filter: string): {
  weekdays: number[];
  start: string;
  end: string;
} {
  if (filter === 'weekend') {
    return { weekdays: [6, 7], start: '00:00', end: '23:59' };
  }
  const weekend = filter.startsWith('weekend');
  const period = filter.split('_')[1];
  const weekdays = weekend ? [6, 7] : [1, 2, 3, 4, 5];
  if (period === 'morning') return { weekdays, start: '05:00', end: '12:00' };
  if (period === 'afternoon') return { weekdays, start: '12:00', end: '17:00' };
  return { weekdays, start: '17:00', end: '23:00' };
}

function availabilityFilter(context: SearchContext, userIdExpression: string): string {
  if (!context.availability) return 'TRUE';
  const window = availabilityWindow(context.availability);
  const weekdays = add(context, window.weekdays);
  const start = add(context, window.start);
  const end = add(context, window.end);
  return `EXISTS (
    SELECT 1 FROM availability_window aw
     WHERE aw.user_id = ${userIdExpression}
       AND aw.weekday = ANY(${weekdays}::int[])
       AND aw.start_local_time < ${end}::time
       AND aw.end_local_time > ${start}::time
       AND (aw.valid_from IS NULL OR aw.valid_from <= CURRENT_DATE)
       AND (aw.valid_to IS NULL OR aw.valid_to >= CURRENT_DATE))`;
}

function parseTypes(types?: string): SearchType[] {
  if (!types) return [...SEARCH_TYPES];
  const requested = types
    .split(',')
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
  const unknown = requested.filter(
    (value) => !(SEARCH_TYPES as readonly string[]).includes(value),
  );
  if (unknown.length > 0) {
    throw Errors.validation([
      {
        field: 'types',
        code: 'invalid_value',
        message: `unsupported search types: ${unknown.join(', ')}`,
      },
    ]);
  }
  return [...new Set(requested)] as SearchType[];
}

function encoded(value: string): string {
  return encodeURIComponent(value);
}

@Injectable()
export class SearchService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(ProfileSummaryService) private readonly profiles: ProfileSummaryService,
    @Inject(MediaService) private readonly media: MediaService,
  ) {}

  async search(viewerId: string, dto: SearchQueryDto, requestOrigin: string) {
    if (
      (dto.latitude !== undefined) !== (dto.longitude !== undefined)
    ) {
      throw Errors.validation([
        {
          field: 'latitude',
          code: 'invalid_value',
          message: 'latitude and longitude must be supplied together',
        },
      ]);
    }
    const context: SearchContext = {
      viewerId,
      q: (dto.q ?? '').trim(),
      values: [viewerId],
      limit: dto.limit ?? 20,
      activityNodeId: dto.activity_node_id,
      city: dto.city?.trim(),
      countryCode: dto.country_code,
      latitude: dto.latitude,
      longitude: dto.longitude,
      radiusKm: dto.radius_km ?? 25,
      availability: dto.availability,
    };
    const types = parseTypes(dto.types);
    const pageSize = context.limit;
    const offset = dto.offset ?? 0;
    const perTypeLimit = Math.min(pageSize + offset, 200);

    const items: SearchItem[] = [];
    for (const type of types) {
      // Each entity query builds its own positional parameters. Reusing one
      // accumulating array leaks unused parameters into later statements,
      // which PostgreSQL cannot type and rejects under mixed searches. Global
      // tables (venues, activities, hashtags) have no viewer parameter.
      const usesViewer = !['venues', 'activities', 'hashtags'].includes(type);
      const typeContext: SearchContext = {
        ...context,
        values: usesViewer ? [viewerId] : [],
      };
      if (type === 'people') items.push(...(await this.people(typeContext, perTypeLimit)));
      if (type === 'clubs') items.push(...(await this.clubs(typeContext, perTypeLimit)));
      if (type === 'crews') items.push(...(await this.crews(typeContext, perTypeLimit)));
      if (type === 'events') items.push(...(await this.events(typeContext, perTypeLimit)));
      if (type === 'activities') items.push(...(await this.activities(typeContext, perTypeLimit)));
      if (type === 'venues') items.push(...(await this.venues(typeContext, perTypeLimit)));
      if (type === 'trainers') items.push(...(await this.trainers(typeContext, perTypeLimit)));
      if (type === 'posts') items.push(...(await this.posts(typeContext, perTypeLimit)));
      if (type === 'hashtags') items.push(...(await this.hashtags(typeContext, perTypeLimit)));
    }

    this.sort(items, dto.sort, context.q.length > 0);
    const selected = items.slice(offset, offset + pageSize);

    const profileIds = selected
      .filter((item) => item.type === 'people' || item.type === 'trainers')
      .map((item) => item.id);
    const summaries = await this.profiles.summaries(profileIds, requestOrigin);
    const avatarMediaIds = selected
      .map((item) => item.avatar_media_id)
      .filter((value): value is string => typeof value === 'string');
    const avatarUrls = new Map<string, string | null>();
    await Promise.all(
      [...new Set(avatarMediaIds)].map(async (mediaId) => {
        avatarUrls.set(mediaId, await this.media.urlIfReady(mediaId, requestOrigin));
      }),
    );

    return {
      data: selected.map((item) => {
        const profile = summaries.get(item.id);
        const avatarUrl =
          item.avatar_media_id !== undefined && item.avatar_media_id !== null
            ? avatarUrls.get(item.avatar_media_id) ?? null
            : null;
        return {
          type: item.type,
          id: item.id,
          title: item.title,
          subtitle: item.subtitle,
          deep_link: item.deep_link,
          city: item.city,
          country_code: item.country_code,
          distance_km:
            item.distance_km === null ? null : Math.round(item.distance_km * 10) / 10,
          starts_at: item.starts_at,
          score: Math.round(item.score * 1000) / 1000,
          ...(profile ? { profile } : {}),
          avatar_url: profile?.avatar_url ?? avatarUrl,
        };
      }),
      page: {
        next_cursor:
          items.length > offset + pageSize ? String(offset + pageSize) : null,
        has_more: items.length > offset + pageSize,
        limit: pageSize,
      },
      applied: {
        q: context.q,
        types,
        activity_node_id: context.activityNodeId ?? null,
        city: context.city ?? null,
        country_code: context.countryCode?.toUpperCase() ?? null,
        latitude: context.latitude ?? null,
        longitude: context.longitude ?? null,
        radius_km: hasCoordinates(context) ? context.radiusKm : null,
        availability: context.availability ?? null,
        sort: dto.sort ?? (context.q.length > 0 ? 'relevance' : 'popular'),
      },
    };
  }

  async activitySuggestions(dto: {
    q?: string;
    locale?: string;
    limit?: number;
  }) {
    const limit = dto.limit ?? 30;
    const q = (dto.q ?? '').trim();
    const locale = dto.locale ?? 'en';
    const values: unknown[] = [locale, limit];
    const text = q
      ? `AND (t.name ILIKE '%' || $3 || '%' OR a.slug::text ILIKE '%' || $3 || '%')`
      : '';
    if (q) values.push(q);
    const result = await this.database.query<{
      id: string;
      slug: string;
      path: string;
      name: string;
      node_type: string;
    }>(
      `SELECT a.id, a.slug::text AS slug, a.path, a.node_type, t.name
         FROM activity_node a
         JOIN activity_translation t ON t.activity_node_id = a.id
        WHERE a.is_active AND a.merged_into_id IS NULL
          AND t.locale IN ($1, 'en')
          ${text}
        ORDER BY (t.locale = $1) DESC, a.sort_order, t.name
        LIMIT $2`,
      values,
    );
    return {
      data: result.rows.map((row) => ({
        id: row.id,
        slug: row.slug,
        path: row.path,
        name: row.name,
        node_type: row.node_type,
        deep_link: `swolo://activity/${encoded(row.slug)}`,
      })),
    };
  }

  private async people(context: SearchContext, limit: number): Promise<SearchItem[]> {
    const text = textFilter(
      context,
      "coalesce(p.display_name, '') || ' ' || coalesce(p.username::text, '') || ' ' || coalesce(p.bio, '')",
    );
    const queryLimit = add(context, limit);
    const result = await this.database.query<PeopleRow>(
      `SELECT p.user_id AS id, p.username, p.display_name, p.bio, p.city, p.country_code,
              p.avatar_media_id,
              ${text.rank} AS score,
              (SELECT count(*)::int FROM follow f WHERE f.followee_id = p.user_id) AS popularity,
              ${distanceExpression(context, 'pl.location')} AS distance_km,
              p.created_at AS sort_at
         FROM profile p
         JOIN app_user u ON u.id = p.user_id
         JOIN profile_privacy pr ON pr.user_id = p.user_id
         LEFT JOIN profile_location pl ON pl.user_id = p.user_id
        WHERE p.user_id <> $1
          AND ${candidateEligibilitySql('$1', { requireMatchingOptIn: false })}
          AND NOT EXISTS (
            SELECT 1 FROM block b
             WHERE (b.blocker_id = $1 AND b.blocked_id = p.user_id)
                OR (b.blocker_id = p.user_id AND b.blocked_id = $1))
          AND ${text.where}
          AND ${cityFilter(context, 'p.city')}
          AND ${countryFilter(context, 'p.country_code')}
          AND ${distanceFilter(context, 'pl.location')}
          AND ${availabilityFilter(context, 'p.user_id')}
        ORDER BY score DESC, popularity DESC, p.user_id
        LIMIT ${queryLimit}`,
      context.values,
    );
    return result.rows.map((row) => ({
      type: 'people',
      id: row.id,
      title: row.display_name,
      subtitle: row.bio ?? `@${row.username}`,
      deep_link: `swolo://member/${encoded(row.id)}`,
      city: row.city,
      country_code: row.country_code,
      distance_km: row.distance_km,
      starts_at: null,
      score: Number(row.score),
      popularity: row.popularity,
      sort_at: row.sort_at,
      avatar_media_id: row.avatar_media_id,
    }));
  }

  private async clubs(context: SearchContext, limit: number): Promise<SearchItem[]> {
    const text = textFilter(
      context,
      "coalesce(c.name, '') || ' ' || coalesce(c.description, '')",
    );
    const queryLimit = add(context, limit);
    const result = await this.database.query<NamedRow>(
      `SELECT c.id, c.slug::text AS slug, c.name AS title, c.description AS subtitle,
              c.operating_city AS city, c.operating_country_code AS country_code,
              c.avatar_media_id,
              ${text.rank} AS score, c.member_count AS popularity,
              ${distanceExpression(context, 'c.location')} AS distance_km,
              c.created_at AS sort_at
         FROM club c
        WHERE c.is_active AND c.deleted_at IS NULL
          AND c.privacy_mode = 'public'
          AND NOT EXISTS (
            SELECT 1 FROM block b
             WHERE (b.blocker_id = $1 AND b.blocked_id = c.created_by)
                OR (b.blocker_id = c.created_by AND b.blocked_id = $1))
          AND ${text.where}
          AND ${cityFilter(context, 'c.operating_city')}
          AND ${countryFilter(context, 'c.operating_country_code')}
          AND ${distanceFilter(context, 'c.location')}
          AND ${
            context.activityNodeId
              ? `EXISTS (
                  SELECT 1 FROM club_activity ca
                   JOIN activity_node selected ON selected.id = ca.activity_node_id
                   JOIN activity_node target ON target.id = ${add(context, context.activityNodeId)}
                   WHERE ca.club_id = c.id
                     AND (selected.id = target.id OR selected.path LIKE target.path || '/%'))`
              : 'TRUE'
          }
        ORDER BY score DESC, popularity DESC, c.id
        LIMIT ${queryLimit}`,
      context.values,
    );
    return result.rows.map((row) => ({
      type: 'clubs',
      id: row.id,
      title: row.title,
      subtitle: row.subtitle,
      deep_link: `swolo://club/${encoded(row.slug ?? row.id)}`,
      city: row.city,
      country_code: row.country_code,
      distance_km: row.distance_km,
      starts_at: null,
      score: Number(row.score),
      popularity: row.popularity,
      sort_at: row.sort_at,
      avatar_media_id: row.avatar_media_id ?? null,
    }));
  }

  private async crews(context: SearchContext, limit: number): Promise<SearchItem[]> {
    const text = textFilter(
      context,
      "coalesce(c.name, '') || ' ' || coalesce(c.description, '')",
    );
    const queryLimit = add(context, limit);
    const result = await this.database.query<NamedRow>(
      `SELECT c.id, NULL::text AS slug, c.name AS title, c.description AS subtitle,
              NULL::text AS city, NULL::text AS country_code,
              ${text.rank} AS score, c.member_count AS popularity,
              NULL::float8 AS distance_km, c.created_at AS sort_at
         FROM crew c
        WHERE c.is_active AND c.deleted_at IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM block b
             WHERE (b.blocker_id = $1 AND b.blocked_id = c.created_by)
                OR (b.blocker_id = c.created_by AND b.blocked_id = $1))
          AND ${text.where}
          AND ${
            context.activityNodeId
              ? `EXISTS (
                  SELECT 1 FROM activity_node selected
                   JOIN activity_node target ON target.id = ${add(context, context.activityNodeId)}
                   WHERE selected.id = c.activity_node_id
                     AND (selected.id = target.id OR selected.path LIKE target.path || '/%'))`
              : 'TRUE'
          }
        ORDER BY score DESC, popularity DESC, c.id
        LIMIT ${queryLimit}`,
      context.values,
    );
    return result.rows.map((row) => ({
      type: 'crews',
      id: row.id,
      title: row.title,
      subtitle: row.subtitle,
      deep_link: `swolo://crew/${encoded(row.id)}`,
      city: row.city,
      country_code: row.country_code,
      distance_km: row.distance_km,
      starts_at: null,
      score: Number(row.score),
      popularity: row.popularity,
      sort_at: row.sort_at,
    }));
  }

  private async events(context: SearchContext, limit: number): Promise<SearchItem[]> {
    const text = textFilter(
      context,
      "coalesce(e.title, '') || ' ' || coalesce(e.description, '')",
    );
    const queryLimit = add(context, limit);
    const result = await this.database.query<EventRow>(
      `SELECT e.id, e.title, e.description,
              v.city, v.country_code,
              ${text.rank} AS score,
              COALESCE((SELECT count(*)::int FROM event_rsvp r
                         WHERE r.event_id = e.id AND r.state IN ('going', 'interested')),
                       0) AS popularity,
              ${distanceExpression(context, 'COALESCE(e.meeting_point, v.location)')} AS distance_km,
              e.starts_at
         FROM event e
         LEFT JOIN venue v ON v.id = e.venue_id
        WHERE e.status = 'published' AND e.visibility = 'public'
          AND e.starts_at > now()
          AND NOT EXISTS (
            SELECT 1 FROM block b
             WHERE (b.blocker_id = $1 AND b.blocked_id = e.organiser_id)
                OR (b.blocker_id = e.organiser_id AND b.blocked_id = $1))
          AND ${text.where}
          AND ${cityFilter(context, 'v.city')}
          AND ${countryFilter(context, 'v.country_code')}
          AND ${distanceFilter(context, 'COALESCE(e.meeting_point, v.location)')}
          AND ${
            context.activityNodeId
              ? `EXISTS (
                  SELECT 1 FROM activity_node selected
                   JOIN activity_node target ON target.id = ${add(context, context.activityNodeId)}
                   WHERE selected.id = e.activity_node_id
                     AND (selected.id = target.id OR selected.path LIKE target.path || '/%'))`
              : 'TRUE'
          }
        ORDER BY score DESC, e.starts_at, e.id
        LIMIT ${queryLimit}`,
      context.values,
    );
    return result.rows.map((row) => ({
      type: 'events',
      id: row.id,
      title: row.title,
      subtitle: row.description,
      deep_link: `swolo://event/${encoded(row.id)}`,
      city: row.city,
      country_code: row.country_code,
      distance_km: row.distance_km,
      starts_at: row.starts_at.toISOString(),
      score: Number(row.score),
      popularity: row.popularity,
      sort_at: row.starts_at,
    }));
  }

  private async venues(context: SearchContext, limit: number): Promise<SearchItem[]> {
    const text = textFilter(
      context,
      "coalesce(v.name, '') || ' ' || coalesce(v.city, '') || ' ' || coalesce(v.description, '')",
    );
    const queryLimit = add(context, limit);
    const result = await this.database.query<NamedRow>(
      `SELECT v.id, v.slug::text AS slug, v.name AS title, v.description AS subtitle,
              v.city, v.country_code,
              ${text.rank} AS score,
              COALESCE((SELECT count(*)::int FROM event e
                         WHERE e.venue_id = v.id AND e.status = 'published'
                           AND e.starts_at > now()), 0) AS popularity,
              ${distanceExpression(context, 'v.location')} AS distance_km,
              v.created_at AS sort_at
         FROM venue v
        WHERE v.is_active AND v.deleted_at IS NULL AND v.merged_into_id IS NULL
          AND ${text.where}
          AND ${cityFilter(context, 'v.city')}
          AND ${countryFilter(context, 'v.country_code')}
          AND ${distanceFilter(context, 'v.location')}
          AND ${
            context.activityNodeId
              ? `EXISTS (
                  SELECT 1 FROM venue_activity va
                   JOIN activity_node selected ON selected.id = va.activity_node_id
                   JOIN activity_node target ON target.id = ${add(context, context.activityNodeId)}
                   WHERE va.venue_id = v.id
                     AND (selected.id = target.id OR selected.path LIKE target.path || '/%'))`
              : 'TRUE'
          }
        ORDER BY score DESC, popularity DESC, v.name
        LIMIT ${queryLimit}`,
      context.values,
    );
    return result.rows.map((row) => ({
      type: 'venues',
      id: row.id,
      title: row.title,
      subtitle: row.subtitle,
      deep_link: `swolo://venue/${encoded(row.slug ?? row.id)}`,
      city: row.city,
      country_code: row.country_code,
      distance_km: row.distance_km,
      starts_at: null,
      score: Number(row.score),
      popularity: row.popularity,
      sort_at: row.sort_at,
    }));
  }

  private async trainers(context: SearchContext, limit: number): Promise<SearchItem[]> {
    const text = textFilter(
      context,
      "coalesce(p.professional_name, '') || ' ' || coalesce(p.bio, '') || ' ' || array_to_string(p.specialities, ' ')",
    );
    const queryLimit = add(context, limit);
    const result = await this.database.query<TrainerRow>(
      `SELECT p.user_id AS id, p.professional_name, p.bio, p.specialities,
              p.operating_city AS city, p.operating_country_code AS country_code,
              ${text.rank} AS score,
              (SELECT count(*)::int FROM professional_service s
                WHERE s.user_id = p.user_id AND s.is_active) AS popularity,
              ${distanceExpression(context, 'p.location')} AS distance_km,
              p.created_at AS sort_at
         FROM professional_profile p
         JOIN app_user u ON u.id = p.user_id
        WHERE p.status = 'verified'
          AND u.status = 'active'
          AND NOT EXISTS (
            SELECT 1 FROM block b
             WHERE (b.blocker_id = $1 AND b.blocked_id = p.user_id)
                OR (b.blocker_id = p.user_id AND b.blocked_id = $1))
          AND ${text.where}
          AND ${cityFilter(context, 'p.operating_city')}
          AND ${countryFilter(context, 'p.operating_country_code')}
          AND ${distanceFilter(context, 'p.location')}
          AND ${availabilityFilter(context, 'p.user_id')}
          AND ${
            context.activityNodeId
              ? `EXISTS (
                  SELECT 1 FROM professional_service s
                   JOIN activity_node selected ON selected.id = s.activity_node_id
                   JOIN activity_node target ON target.id = ${add(context, context.activityNodeId)}
                   WHERE s.user_id = p.user_id AND s.is_active
                     AND (selected.id = target.id OR selected.path LIKE target.path || '/%'))`
              : 'TRUE'
          }
        ORDER BY score DESC, popularity DESC, p.user_id
        LIMIT ${queryLimit}`,
      context.values,
    );
    return result.rows.map((row) => ({
      type: 'trainers',
      id: row.id,
      title: row.professional_name,
      subtitle:
        row.specialities.length > 0 ? row.specialities.join(' · ') : row.bio,
      deep_link: `swolo://trainer/${encoded(row.id)}`,
      city: row.city,
      country_code: row.country_code,
      distance_km: row.distance_km,
      starts_at: null,
      score: Number(row.score),
      popularity: row.popularity,
      sort_at: row.sort_at,
    }));
  }

  private async posts(context: SearchContext, limit: number): Promise<SearchItem[]> {
    const text = textFilter(context, "coalesce(p.body, '')");
    const queryLimit = add(context, limit);
    const result = await this.database.query<PostRow>(
      `SELECT p.id, p.body, p.author_id, author.username,
              venue.city, venue.country_code,
              ${text.rank} AS score,
              (SELECT count(*)::int FROM reaction r WHERE r.post_id = p.id) AS popularity,
              p.created_at AS sort_at
         FROM post p
         JOIN profile author ON author.user_id = p.author_id
         JOIN app_user u ON u.id = p.author_id
         LEFT JOIN venue ON venue.id = p.venue_id
        WHERE p.deleted_at IS NULL
          AND p.moderation_state IN ('approved', 'not_required')
          AND p.visibility = 'public'
          AND u.status = 'active'
          AND NOT EXISTS (
            SELECT 1 FROM block b
             WHERE (b.blocker_id = $1 AND b.blocked_id = p.author_id)
                OR (b.blocker_id = p.author_id AND b.blocked_id = $1))
          AND ${text.where}
          AND ${cityFilter(context, 'venue.city')}
          AND ${countryFilter(context, 'venue.country_code')}
          AND ${
            context.activityNodeId
              ? `EXISTS (
                  SELECT 1 FROM activity_node selected
                   JOIN activity_node target ON target.id = ${add(context, context.activityNodeId)}
                   WHERE selected.id = p.activity_node_id
                     AND (selected.id = target.id OR selected.path LIKE target.path || '/%'))`
              : 'TRUE'
          }
        ORDER BY score DESC, p.created_at DESC
        LIMIT ${queryLimit}`,
      context.values,
    );
    return result.rows.map((row) => ({
      type: 'posts',
      id: row.id,
      title: `@${row.username}`,
      subtitle: row.body.slice(0, 220),
      deep_link: `swolo://post/${encoded(row.id)}`,
      city: row.city,
      country_code: row.country_code,
      distance_km: null,
      starts_at: null,
      score: Number(row.score),
      popularity: row.popularity,
      sort_at: row.sort_at,
    }));
  }

  private async hashtags(context: SearchContext, limit: number): Promise<SearchItem[]> {
    const q = context.q.replace(/^#/, '');
    const qParam = q ? add(context, q) : null;
    const filter = qParam ? `AND h.slug::text ILIKE '%' || ${qParam} || '%'` : '';
    const score = qParam ? `similarity(h.slug::text, ${qParam})` : '0::float8';
    const queryLimit = add(context, limit);
    const result = await this.database.query<HashtagRow>(
      `SELECT h.id, h.slug::text AS slug, h.post_count,
              ${score} AS score
         FROM hashtag h
        WHERE h.post_count > 0 ${filter}
        ORDER BY score DESC, h.post_count DESC, h.slug
        LIMIT ${queryLimit}`,
      context.values,
    );
    return result.rows.map((row) => ({
      type: 'hashtags',
      id: row.id,
      title: `#${row.slug}`,
      subtitle: `${String(row.post_count)} posts`,
      deep_link: `swolo://hashtag/${encoded(row.slug)}`,
      city: null,
      country_code: null,
      distance_km: null,
      starts_at: null,
      score: Number(row.score),
      popularity: row.post_count,
      sort_at: null,
    }));
  }

  private async activities(context: SearchContext, limit: number): Promise<SearchItem[]> {
    const q = context.q;
    const qParam = q ? add(context, q) : null;
    const filter = qParam
      ? `AND (t.name ILIKE '%' || ${qParam} || '%' OR a.slug::text ILIKE '%' || ${qParam} || '%')`
      : '';
    const score = qParam ? `similarity(t.name, ${qParam})` : '0::float8';
    const queryLimit = add(context, limit);
    const result = await this.database.query<ActivityRow>(
      `SELECT a.id, a.slug::text AS slug, t.name, a.path, ${score} AS score
         FROM activity_node a
         JOIN activity_translation t ON t.activity_node_id = a.id
        WHERE a.is_active AND a.merged_into_id IS NULL
          AND t.locale IN ('en', 'en-GB')
          ${filter}
        ORDER BY score DESC, a.sort_order, t.name
        LIMIT ${queryLimit}`,
      context.values,
    );
    return result.rows.map((row) => ({
      type: 'activities',
      id: row.id,
      title: row.name,
      subtitle: row.path,
      deep_link: `swolo://activity/${encoded(row.slug)}`,
      city: null,
      country_code: null,
      distance_km: null,
      starts_at: null,
      score: Number(row.score),
      popularity: 0,
      sort_at: null,
    }));
  }

  private sort(items: SearchItem[], sort: SearchQueryDto['sort'], hasQuery: boolean): void {
    const mode = sort ?? (hasQuery ? 'relevance' : 'popular');
    items.sort((left, right) => {
      if (mode === 'distance') {
        const a = left.distance_km ?? Number.POSITIVE_INFINITY;
        const b = right.distance_km ?? Number.POSITIVE_INFINITY;
        if (a !== b) return a - b;
      }
      if (mode === 'newest') {
        const a = left.sort_at?.getTime() ?? 0;
        const b = right.sort_at?.getTime() ?? 0;
        if (a !== b) return b - a;
      }
      if (mode === 'popular') {
        if (left.popularity !== right.popularity) return right.popularity - left.popularity;
      }
      if (left.score !== right.score) return right.score - left.score;
      if (left.popularity !== right.popularity) return right.popularity - left.popularity;
      const byType = left.type.localeCompare(right.type);
      return byType !== 0 ? byType : left.id.localeCompare(right.id);
    });
  }
}
