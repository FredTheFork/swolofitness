import { Inject, Injectable } from '@nestjs/common';
import { Database } from '@swolo/platform';
import { Errors } from '../common/app-error.js';
import { MatchingService } from '../matching/matching.service.js';
import { ProfileSummaryService } from '../profiles/profile-summary.service.js';
import type { DiscoveryQueryDto } from './search.dto.js';

interface ViewerRow {
  user_id: string;
  city: string | null;
  country_code: string | null;
  latitude: number | null;
  longitude: number | null;
  activity_ids: string[];
  activity_names: string[];
}

interface ClubRow {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  member_count: number;
  operating_city: string | null;
  operating_country_code: string | null;
  avatar_media_id: string | null;
  matched_activities: string[];
  distance_km: number | null;
}

interface CrewRow {
  id: string;
  name: string;
  description: string | null;
  member_count: number;
  join_policy: string;
  activity_name: string;
  matched: boolean;
}

interface EventRow {
  id: string;
  title: string;
  starts_at: Date;
  timezone: string;
  city: string | null;
  country_code: string | null;
  organiser_id: string;
  distance_km: number | null;
  matched_activities: string[];
}

interface VenueRow {
  id: string;
  slug: string;
  name: string;
  city: string | null;
  country_code: string | null;
  distance_km: number | null;
  upcoming_events: number;
  matched: boolean;
}

interface TrainerRow {
  user_id: string;
  professional_name: string;
  specialities: string[];
  city: string | null;
  country_code: string | null;
  distance_km: number | null;
  matched: boolean;
}

interface ActivityRow {
  id: string;
  slug: string;
  name: string;
  matched: boolean;
  popularity: number;
}

function locationParams(
  viewer: ViewerRow,
  dto: DiscoveryQueryDto,
): { latitude: number; longitude: number; radius: number } | null {
  const latitude = dto.latitude ?? viewer.latitude;
  const longitude = dto.longitude ?? viewer.longitude;
  if (latitude === null || longitude === null) return null;
  return { latitude, longitude, radius: dto.radius_km ?? 30 };
}

function distanceSelect(
  location: string,
  coordinates: { latitude: number; longitude: number } | null,
  values: unknown[],
): string {
  if (!coordinates) return 'NULL::float8';
  values.push(coordinates.longitude, coordinates.latitude);
  return `ST_Distance(${location}, ST_SetSRID(ST_MakePoint($${String(values.length - 1)}::float8, $${String(values.length)}::float8), 4326)::geography) / 1000.0`;
}

function distanceWhere(
  location: string,
  coordinates: { latitude: number; longitude: number; radius: number } | null,
  values: unknown[],
): string {
  if (!coordinates) return 'TRUE';
  values.push(coordinates.longitude, coordinates.latitude, coordinates.radius * 1000);
  return `${location} IS NOT NULL AND ST_DWithin(${location}, ST_SetSRID(ST_MakePoint($${String(values.length - 2)}::float8, $${String(values.length - 1)}::float8), 4326)::geography, $${String(values.length)}::float8)`;
}

function cityFilter(column: string, dto: DiscoveryQueryDto, viewer: ViewerRow, values: unknown[]): string {
  const city = dto.city ?? viewer.city;
  if (!city) return 'TRUE';
  values.push(city);
  return `${column} ILIKE '%' || $${String(values.length)} || '%'`;
}

function countryFilter(
  column: string,
  dto: DiscoveryQueryDto,
  viewer: ViewerRow,
  values: unknown[],
): string {
  const country = dto.country_code ?? viewer.country_code;
  if (!country) return 'TRUE';
  values.push(country.toUpperCase());
  return `${column} = $${String(values.length)}`;
}

function activityOverlap(junctionTable: string, ownerColumn: string): string {
  return `COALESCE((
    SELECT jsonb_agg(DISTINCT t.name)
      FROM ${junctionTable} j
      JOIN activity_node n ON n.id = j.activity_node_id
      JOIN activity_translation t ON t.activity_node_id = n.id AND t.locale = 'en'
     WHERE j.${ownerColumn} = x.id AND j.activity_node_id = ANY($1::uuid[])
  ), '[]'::jsonb)`;
}

@Injectable()
export class DiscoveryService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(MatchingService) private readonly matching: MatchingService,
    @Inject(ProfileSummaryService) private readonly profiles: ProfileSummaryService,
  ) {}

  private async viewer(userId: string): Promise<ViewerRow> {
    const result = await this.database.query<ViewerRow>(
      `SELECT p.user_id, COALESCE(pl.city, p.city) AS city,
              COALESCE(pl.country_code, p.country_code) AS country_code,
              ST_Y(pl.location::geometry)::float8 AS latitude,
              ST_X(pl.location::geometry)::float8 AS longitude,
              COALESCE(array_agg(DISTINCT i.activity_node_id)
                FILTER (WHERE i.activity_node_id IS NOT NULL), '{}') AS activity_ids,
              COALESCE(array_agg(DISTINCT t.name)
                FILTER (WHERE t.name IS NOT NULL), '{}') AS activity_names
         FROM profile p
         LEFT JOIN profile_location pl ON pl.user_id = p.user_id
         LEFT JOIN user_activity_interest i ON i.user_id = p.user_id
         LEFT JOIN activity_translation t ON t.activity_node_id = i.activity_node_id AND t.locale = 'en'
        WHERE p.user_id = $1
        GROUP BY p.user_id, p.city, p.country_code, pl.city, pl.country_code,
                 pl.location`,
      [userId],
    );
    const row = result.rows[0];
    if (!row) throw Errors.notFound('Profile not found');
    return row;
  }

  async discover(
    userId: string,
    dto: DiscoveryQueryDto,
    requestOrigin: string,
  ) {
    const viewer = await this.viewer(userId);
    const coordinates = locationParams(viewer, dto);
    const [people, clubs, crews, events, venues, trainers, activities] =
      await Promise.all([
        this.people(userId, requestOrigin),
        this.clubs(userId, viewer, dto, coordinates),
        this.crews(userId, viewer),
        this.events(userId, viewer, dto, coordinates, requestOrigin),
        this.venues(userId, viewer, dto, coordinates),
        this.trainers(userId, viewer, dto, coordinates, requestOrigin),
        this.activities(viewer),
      ]);
    return {
      generated_at: new Date().toISOString(),
      context: {
        city: dto.city ?? viewer.city,
        country_code: dto.country_code ?? viewer.country_code,
        has_location: coordinates !== null,
      },
      people,
      clubs,
      crews,
      events,
      venues,
      trainers,
      activities,
    };
  }

  private async people(viewerId: string, requestOrigin: string) {
    const page = await this.matching.recommendations(
      viewerId,
      { limit: 10 },
      requestOrigin,
    );
    return page.data;
  }

  private async clubs(
    viewerId: string,
    viewer: ViewerRow,
    dto: DiscoveryQueryDto,
    coordinates: { latitude: number; longitude: number; radius: number } | null,
  ) {
    const values: unknown[] = [viewer.activity_ids, viewerId];
    const distance = distanceSelect('x.location', coordinates, values);
    const whereDistance = distanceWhere('x.location', coordinates, values);
    const city = cityFilter('x.operating_city', dto, viewer, values);
    const country = countryFilter('x.operating_country_code', dto, viewer, values);
    values.push(10);
    const result = await this.database.query<ClubRow>(
      `SELECT x.id, x.slug::text AS slug, x.name, x.description, x.member_count,
              x.operating_city, x.operating_country_code, x.avatar_media_id,
              ${activityOverlap('club_activity', 'club_id')} AS matched_activities,
              ${distance} AS distance_km
         FROM club x
        WHERE x.is_active AND x.deleted_at IS NULL AND x.privacy_mode = 'public'
          AND NOT EXISTS (
            SELECT 1 FROM club_member m
             WHERE m.club_id = x.id AND m.user_id = $2 AND m.status = 'active')
          AND NOT EXISTS (
            SELECT 1 FROM block b
             WHERE (b.blocker_id = $2 AND b.blocked_id = x.created_by)
                OR (b.blocker_id = x.created_by AND b.blocked_id = $2))
          AND ${city} AND ${country} AND ${whereDistance}
        ORDER BY jsonb_array_length(${activityOverlap('club_activity', 'club_id')}) DESC,
                 x.member_count DESC, x.id
        LIMIT $${String(values.length)}`,
      values,
    );
    return result.rows.map((row) => ({
      id: row.id,
      title: row.name,
      subtitle: row.description,
      deep_link: `swolo://club/${encodeURIComponent(row.slug)}`,
      member_count: row.member_count,
      city: row.operating_city,
      country_code: row.operating_country_code,
      distance_km: row.distance_km === null ? null : Math.round(row.distance_km * 10) / 10,
      matched_activities: row.matched_activities,
      reasons:
        row.matched_activities.length > 0
          ? [`Shares ${row.matched_activities.slice(0, 2).join(' and ')} with you`]
          : ['Popular public club'],
    }));
  }

  private async crews(viewerId: string, viewer: ViewerRow) {
    const values: unknown[] = [viewer.activity_ids, viewerId, 8];
    const result = await this.database.query<CrewRow>(
      `SELECT x.id, x.name, x.description, x.member_count, x.join_policy,
              COALESCE((SELECT t.name FROM activity_translation t
                         WHERE t.activity_node_id = x.activity_node_id
                         ORDER BY (t.locale = 'en') DESC LIMIT 1), 'Activity') AS activity_name,
              (x.activity_node_id = ANY($1::uuid[])) AS matched
         FROM crew x
        WHERE x.is_active AND x.deleted_at IS NULL
          AND x.join_policy <> 'invite_only'
          AND NOT EXISTS (
            SELECT 1 FROM crew_member m
             WHERE m.crew_id = x.id AND m.user_id = $2
               AND m.status IN ('active', 'invited', 'requested'))
          AND NOT EXISTS (
            SELECT 1 FROM block b
             WHERE (b.blocker_id = $2 AND b.blocked_id = x.created_by)
                OR (b.blocker_id = x.created_by AND b.blocked_id = $2))
        ORDER BY matched DESC, x.member_count DESC, x.id
        LIMIT $3`,
      values,
    );
    return result.rows.map((row) => ({
      id: row.id,
      title: row.name,
      subtitle: row.description,
      deep_link: `swolo://crew/${encodeURIComponent(row.id)}`,
      member_count: row.member_count,
      join_policy: row.join_policy,
      activity_name: row.activity_name,
      reasons: [row.matched ? `Matches your ${row.activity_name} interest` : 'Active crew open to requests'],
    }));
  }

  private eventActivityOverlap(): string {
    return `COALESCE((
      SELECT jsonb_agg(DISTINCT t.name)
        FROM event e2
        JOIN activity_translation t ON t.activity_node_id = e2.activity_node_id AND t.locale = 'en'
       WHERE e2.id = x.id AND e2.activity_node_id = ANY($1::uuid[])
    ), '[]'::jsonb)`;
  }

  private async events(
    viewerId: string,
    viewer: ViewerRow,
    dto: DiscoveryQueryDto,
    coordinates: { latitude: number; longitude: number; radius: number } | null,
    requestOrigin: string,
  ) {
    const values: unknown[] = [viewer.activity_ids, viewerId];
    const distance = distanceSelect(
      'COALESCE(e.meeting_point, v.location)',
      coordinates,
      values,
    );
    const whereDistance = distanceWhere(
      'COALESCE(e.meeting_point, v.location)',
      coordinates,
      values,
    );
    const city = cityFilter('v.city', dto, viewer, values);
    const country = countryFilter('v.country_code', dto, viewer, values);
    values.push(10);
    const result = await this.database.query<EventRow>(
      `SELECT x.id, x.title, x.starts_at, x.timezone, v.city, v.country_code,
              x.organiser_id,
              ${this.eventActivityOverlap()} AS matched_activities,
              ${distance} AS distance_km
         FROM event x
         LEFT JOIN venue v ON v.id = x.venue_id
        WHERE x.status = 'published' AND x.visibility = 'public'
          AND x.starts_at > now() AND x.starts_at < now() + interval '45 days'
          AND NOT EXISTS (
            SELECT 1 FROM event_rsvp r
             WHERE r.event_id = x.id AND r.user_id = $2
               AND r.state IN ('going', 'interested', 'requested'))
          AND NOT EXISTS (
            SELECT 1 FROM block b
             WHERE (b.blocker_id = $2 AND b.blocked_id = x.organiser_id)
                OR (b.blocker_id = x.organiser_id AND b.blocked_id = $2))
          AND ${city} AND ${country} AND ${whereDistance}
        ORDER BY jsonb_array_length(${this.eventActivityOverlap()}) DESC,
                 x.starts_at, x.id
        LIMIT $${String(values.length)}`,
      values,
    );
    const hosts = await this.profiles.summaries(
      result.rows.map((row) => row.organiser_id),
      requestOrigin,
    );
    return result.rows.map((row) => {
      const host = hosts.get(row.organiser_id);
      return {
        id: row.id,
        title: row.title,
        starts_at: row.starts_at.toISOString(),
        timezone: row.timezone,
        city: row.city,
        country_code: row.country_code,
        deep_link: `swolo://event/${encodeURIComponent(row.id)}`,
        distance_km: row.distance_km === null ? null : Math.round(row.distance_km * 10) / 10,
        organiser: host ?? null,
        matched_activities: row.matched_activities,
        reasons: [
          ...(row.matched_activities.length > 0
            ? [`Matches your ${row.matched_activities.slice(0, 2).join(' and ')} interest`]
            : []),
          ...(row.distance_km !== null
            ? [`${String(Math.round(row.distance_km * 10) / 10)} km from you`]
            : []),
          'Upcoming public event',
        ],
      };
    });
  }

  private async venues(
    viewerId: string,
    viewer: ViewerRow,
    dto: DiscoveryQueryDto,
    coordinates: { latitude: number; longitude: number; radius: number } | null,
  ) {
    const values: unknown[] = [viewer.activity_ids];
    const distance = distanceSelect('x.location', coordinates, values);
    const whereDistance = distanceWhere('x.location', coordinates, values);
    const city = cityFilter('x.city', dto, viewer, values);
    const country = countryFilter('x.country_code', dto, viewer, values);
    values.push(viewerId);
    const viewerParam = values.length;
    values.push(8);
    const result = await this.database.query<VenueRow>(
      `SELECT x.id, x.slug::text AS slug, x.name, x.city, x.country_code,
              ${distance} AS distance_km,
              COALESCE((SELECT count(*)::int FROM event e
                         WHERE e.venue_id = x.id AND e.status = 'published'
                           AND e.starts_at > now()), 0) AS upcoming_events,
              EXISTS (
                SELECT 1 FROM venue_activity va
                 WHERE va.venue_id = x.id AND va.activity_node_id = ANY($1::uuid[])
              ) AS matched
         FROM venue x
        WHERE x.is_active AND x.deleted_at IS NULL AND x.merged_into_id IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM block b
             JOIN venue_claim vc ON vc.user_id = b.blocked_id
             WHERE vc.venue_id = x.id AND b.blocker_id = $${String(viewerParam)})
          AND ${city} AND ${country} AND ${whereDistance}
        ORDER BY matched DESC, upcoming_events DESC, distance_km NULLS LAST, x.name
        LIMIT $${String(values.length)}`,
      values,
    );
    return result.rows.map((row) => ({
      id: row.id,
      title: row.name,
      subtitle: row.city,
      deep_link: `swolo://venue/${encodeURIComponent(row.slug)}`,
      city: row.city,
      country_code: row.country_code,
      distance_km: row.distance_km === null ? null : Math.round(row.distance_km * 10) / 10,
      upcoming_events: row.upcoming_events,
      reasons: [
        ...(row.matched ? ['Hosts activities you follow'] : []),
        ...(row.distance_km !== null
          ? [`${String(Math.round(row.distance_km * 10) / 10)} km from you`]
          : []),
        'Active venue',
      ],
    }));
  }

  private async trainers(
    viewerId: string,
    viewer: ViewerRow,
    dto: DiscoveryQueryDto,
    coordinates: { latitude: number; longitude: number; radius: number } | null,
    requestOrigin: string,
  ) {
    const values: unknown[] = [viewer.activity_ids, viewerId];
    const distance = distanceSelect('p.location', coordinates, values);
    const whereDistance = distanceWhere('p.location', coordinates, values);
    const city = cityFilter('p.operating_city', dto, viewer, values);
    const country = countryFilter('p.operating_country_code', dto, viewer, values);
    values.push(8);
    const result = await this.database.query<TrainerRow>(
      `SELECT p.user_id, p.professional_name, p.specialities,
              p.operating_city AS city, p.operating_country_code AS country_code,
              ${distance} AS distance_km,
              EXISTS (
                SELECT 1 FROM professional_service s
                 WHERE s.user_id = p.user_id AND s.is_active
                   AND s.activity_node_id = ANY($1::uuid[])
              ) AS matched
         FROM professional_profile p
         JOIN app_user u ON u.id = p.user_id
        WHERE p.status = 'verified' AND u.status = 'active'
          AND NOT EXISTS (
            SELECT 1 FROM block b
             WHERE (b.blocker_id = $2 AND b.blocked_id = p.user_id)
                OR (b.blocker_id = p.user_id AND b.blocked_id = $2))
          AND ${city} AND ${country} AND ${whereDistance}
        ORDER BY matched DESC, distance_km NULLS LAST, p.professional_name
        LIMIT $${String(values.length)}`,
      values,
    );
    const summaries = await this.profiles.summaries(
      result.rows.map((row) => row.user_id),
      requestOrigin,
    );
    return result.rows.map((row) => ({
      id: row.user_id,
      title: row.professional_name,
      subtitle: row.specialities.join(' · ') || null,
      deep_link: `swolo://trainer/${encodeURIComponent(row.user_id)}`,
      profile: summaries.get(row.user_id) ?? null,
      city: row.city,
      country_code: row.country_code,
      distance_km: row.distance_km === null ? null : Math.round(row.distance_km * 10) / 10,
      reasons: [
        ...(row.matched ? ['Offers an activity you follow'] : []),
        'Verified professional',
      ],
    }));
  }

  private async activities(viewer: ViewerRow) {
    const result = await this.database.query<ActivityRow>(
      `SELECT a.id, a.slug::text AS slug, t.name,
              (a.id = ANY($1::uuid[])) AS matched,
              COALESCE((SELECT count(*)::int FROM event e
                         WHERE e.activity_node_id = a.id AND e.status = 'published'
                           AND e.starts_at > now()), 0) AS popularity
         FROM activity_node a
         JOIN activity_translation t ON t.activity_node_id = a.id AND t.locale = 'en'
        WHERE a.is_active AND a.merged_into_id IS NULL AND a.node_type = 'subcategory'
        ORDER BY matched DESC, popularity DESC, t.name
        LIMIT 12`,
      [viewer.activity_ids],
    );
    return result.rows.map((row) => ({
      id: row.id,
      title: row.name,
      deep_link: `swolo://activity/${encodeURIComponent(row.slug)}`,
      matched: row.matched,
      upcoming_events: row.popularity,
      reasons: [row.matched ? 'Matches your activity interests' : 'Popular activity'],
    }));
  }
}
