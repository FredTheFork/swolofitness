import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { Database, uuidv7, type AppConfig } from '@swolo/platform';
import { AuditService } from '../common/audit/audit.service.js';
import { AppError, Errors } from '../common/app-error.js';
import { NotificationsService } from '../common/notifications/notifications.service.js';
import {
  clampLimit,
  decodeCursor,
  encodeCursor,
  page,
} from '../common/http/pagination.js';
import { MediaService } from '../media/media.service.js';
import { ProfileSummaryService } from '../profiles/profile-summary.service.js';
import { APP_CONFIG } from '../tokens.js';
import type {
  VenueAnnouncementDto,
  VenueClaimDto,
  VenueClaimListQueryDto,
  VenueCreateDto,
  VenueMergeDto,
  VenueReportDto,
  VenueSearchQueryDto,
  VenueUpdateDto,
  VenueVerificationDto,
} from './dto.js';

interface VenueRow {
  id: string;
  name: string;
  slug: string;
  venue_type: string;
  description: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  region: string | null;
  postal_code: string | null;
  country_code: string;
  timezone: string;
  latitude: number;
  longitude: number;
  contact_email: string | null;
  contact_phone: string | null;
  website_url: string | null;
  claim_status: string;
  verification_status: string;
  merged_into_id: string | null;
  distance_km: number | null;
  relevance: number;
  sort_key: string | number | null;
  is_favourite: boolean;
  favourite_visibility: string | null;
  viewer_can_manage: boolean;
}

interface VenueMapMarkerRow {
  kind: 'event' | 'club';
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  venue_id: string;
  venue_name: string;
  starts_at: Date | null;
}

interface ActivityRow {
  venue_id: string;
  id: string;
  parent_id: string | null;
  node_type: string;
  slug: string;
  name: string;
  path: string;
  icon_key: string | null;
  sort_order: number;
  is_active: boolean;
}

interface ClaimRow {
  id: string;
  venue_id: string;
  user_id: string;
  status: string;
  evidence_note: string | null;
  relationship: string | null;
  decision_note: string | null;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  created_at: Date;
  venue_name: string;
  username: string;
  display_name: string;
}

const SEARCH_COLUMNS = `
  v.id, v.name, v.slug::text AS slug, v.venue_type, v.description,
  v.address_line1, v.address_line2, v.city, v.region, v.postal_code,
  v.country_code, v.timezone,
  ST_Y(v.location::geometry)::float8 AS latitude,
  ST_X(v.location::geometry)::float8 AS longitude,
  v.contact_email::text AS contact_email, v.contact_phone, v.website_url,
  v.claim_status, v.verification_status, v.merged_into_id
`;

function distanceBand(km: number | null): string | null {
  if (km === null) return null;
  if (km <= 1) return 'under_1km';
  if (km <= 5) return 'under_5km';
  if (km <= 25) return 'under_25km';
  return null;
}

function slugify(name: string, city: string): string {
  const base = `${name} ${city}`
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56)
    .replace(/-+$/g, '');
  return base || 'venue';
}

function assertTimezone(timezone: string): void {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date());
  } catch {
    throw Errors.validation([
      { field: 'timezone', code: 'invalid_value', message: 'must be an IANA time zone' },
    ]);
  }
}

@Injectable()
export class VenuesService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(Database) private readonly database: Database,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(MediaService) private readonly media: MediaService,
    @Inject(ProfileSummaryService) private readonly summaries: ProfileSummaryService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
  ) {}

  // ------------------------------------------------------------------ search

  async search(query: VenueSearchQueryDto, viewerId: string | null) {
    const limit = clampLimit(query.limit);
    const hasLatitude = query.latitude !== undefined;
    const hasLongitude = query.longitude !== undefined;
    if (hasLatitude !== hasLongitude) {
      throw Errors.validation([
        {
          field: hasLatitude ? 'longitude' : 'latitude',
          code: 'invalid_value',
          message: 'latitude and longitude must be supplied together',
        },
      ]);
    }
    const hasPoint = hasLatitude && hasLongitude;
    if (query.radius_km !== undefined && !hasPoint) {
      throw Errors.validation([
        { field: 'radius_km', code: 'invalid_value', message: 'requires latitude and longitude' },
      ]);
    }
    const sort =
      query.sort ?? (hasPoint ? 'distance' : query.q ? 'relevance' : 'name');
    if (sort === 'distance' && !hasPoint) {
      throw Errors.validation([
        { field: 'sort', code: 'invalid_value', message: 'distance requires a coordinate' },
      ]);
    }
    if (sort === 'relevance' && !query.q) {
      throw Errors.validation([
        { field: 'sort', code: 'invalid_value', message: 'relevance requires a text query' },
      ]);
    }

    const values: unknown[] = [];
    const conditions = [
      'v.deleted_at IS NULL',
      'v.is_active',
      'v.merged_into_id IS NULL',
    ];

    let queryIndex: number | null = null;
    if (query.q) {
      values.push(query.q);
      const index = values.length;
      queryIndex = index;
      conditions.push(
        `(v.name ILIKE '%' || $${String(index)} || '%'
          OR COALESCE(v.city, '') ILIKE '%' || $${String(index)} || '%'
          OR COALESCE(v.postal_code, '') ILIKE '%' || $${String(index)} || '%'
          OR COALESCE(v.description, '') ILIKE '%' || $${String(index)} || '%')`,
      );
    }
    if (query.venue_type) {
      values.push(query.venue_type);
      conditions.push(`v.venue_type = $${String(values.length)}`);
    }
    if (query.country_code) {
      values.push(query.country_code);
      conditions.push(`v.country_code = $${String(values.length)}`);
    }
    if (query.activity_node_id) {
      values.push(query.activity_node_id);
      conditions.push(
        `EXISTS (SELECT 1 FROM venue_activity va
                  WHERE va.venue_id = v.id AND va.activity_node_id = $${String(values.length)})`,
      );
    }

    let pointExpression = 'NULL::geography';
    if (hasPoint) {
      values.push(query.longitude, query.latitude);
      const longitudeIndex = values.length - 1;
      const latitudeIndex = values.length;
      pointExpression = `ST_SetSRID(ST_MakePoint($${String(longitudeIndex)}::float8, $${String(latitudeIndex)}::float8), 4326)::geography`;
      values.push((query.radius_km ?? 25) * 1000);
      conditions.push(
        `ST_DWithin(v.location, ${pointExpression}, $${String(values.length)}::float8)`,
      );
    }

    const distanceExpression = hasPoint
      ? `ST_Distance(v.location, ${pointExpression}) / 1000.0`
      : 'NULL::float8';
    const relevanceExpression =
      queryIndex !== null ? `similarity(v.name, $${String(queryIndex)})` : '0::float8';

    let favouriteExpression = 'false';
    let favouriteVisibilityExpression = 'NULL::text';
    let managerExpression = 'false';
    if (viewerId) {
      values.push(viewerId);
      const viewerIndex = values.length;
      favouriteExpression = `EXISTS (SELECT 1 FROM user_favourite_venue f
        WHERE f.venue_id = v.id AND f.user_id = $${String(viewerIndex)}::uuid)`;
      favouriteVisibilityExpression = `(SELECT f.visibility FROM user_favourite_venue f
        WHERE f.venue_id = v.id AND f.user_id = $${String(viewerIndex)}::uuid
        LIMIT 1)`;
      managerExpression = `EXISTS (SELECT 1 FROM venue_manager m
        WHERE m.venue_id = v.id AND m.user_id = $${String(viewerIndex)}::uuid)`;
    }

    const order =
      sort === 'distance'
        ? 'ORDER BY distance_km ASC NULLS LAST, id ASC'
        : sort === 'relevance'
          ? 'ORDER BY relevance DESC, id DESC'
          : 'ORDER BY lower(name) ASC, id ASC';

    const cursorValues = decodeCursor(query.cursor, 2);
    let cursorCondition = '';
    if (cursorValues) {
      values.push(cursorValues[0], cursorValues[1]);
      const cursorIndex = values.length - 1;
      const key = `$${String(cursorIndex)}`;
      const id = `$${String(cursorIndex + 1)}::uuid`;
      if (sort === 'distance') {
        cursorCondition = `WHERE (distance_km, id) > (${key}::float8, ${id})`;
      } else if (sort === 'relevance') {
        cursorCondition = `WHERE (relevance, id) < (${key}::float8, ${id})`;
      } else {
        cursorCondition = `WHERE (lower(name), id) > (${key}, ${id})`;
      }
    }

    values.push(limit + 1);
    const result = await this.database.query<VenueRow>(
      `WITH found AS (
         SELECT ${SEARCH_COLUMNS},
                ${distanceExpression} AS distance_km,
                ${relevanceExpression} AS relevance,
                ${sort === 'distance' ? distanceExpression : sort === 'relevance' ? relevanceExpression : 'lower(v.name)'} AS sort_key,
                ${favouriteExpression} AS is_favourite,
                ${favouriteVisibilityExpression} AS favourite_visibility,
                ${managerExpression} AS viewer_can_manage
           FROM venue v
          WHERE ${conditions.join(' AND ')}
       )
       SELECT * FROM found
       ${cursorCondition}
       ${order}
       LIMIT $${String(values.length)}`,
      values,
    );

    const activities = await this.activitiesFor(result.rows.map((row) => row.id));
    const mapped = result.rows.map((row) => this.mapVenue(row, activities.get(row.id) ?? []));
    const paged = page(mapped, limit, (venue) => {
      const row = result.rows.find((candidate) => candidate.id === venue.id);
      return encodeCursor([row?.sort_key ?? null, venue.id]);
    });
    return {
      data: paged.data,
      page: paged.page,
      // Event and public-club locations for the returned venues. The venue
      // records themselves are already map markers in `data`; this read model
      // adds the activity/club pins without exposing any member location.
      markers: await this.mapMarkersFor(paged.data.map((venue) => venue.id)),
    };
  }

  private async mapMarkersFor(
    venueIds: readonly string[],
  ): Promise<VenueMapMarkerRow[]> {
    const ids = [...new Set(venueIds)];
    if (ids.length === 0) return [];
    const result = await this.database.query<VenueMapMarkerRow>(
      `SELECT 'event'::text AS kind, e.id, e.title AS name,
              ST_Y(v.location::geometry)::float8 AS latitude,
              ST_X(v.location::geometry)::float8 AS longitude,
              v.id AS venue_id, v.name AS venue_name, e.starts_at
         FROM event e
         JOIN venue v ON v.id = e.venue_id
        WHERE e.venue_id = ANY($1::uuid[])
          AND e.status = 'published' AND e.visibility = 'public'
          AND e.starts_at > now()
        UNION ALL
       SELECT 'club'::text AS kind, c.id, c.name,
              ST_Y(v.location::geometry)::float8 AS latitude,
              ST_X(v.location::geometry)::float8 AS longitude,
              v.id AS venue_id, v.name AS venue_name, NULL::timestamptz AS starts_at
         FROM club_venue cv
         JOIN club c ON c.id = cv.club_id
         JOIN venue v ON v.id = cv.venue_id
        WHERE cv.venue_id = ANY($1::uuid[])
          AND c.is_active AND c.deleted_at IS NULL AND c.privacy_mode = 'public'
        LIMIT 100`,
      [ids],
    );
    return result.rows;
  }

  private async activitiesFor(venueIds: readonly string[]): Promise<Map<string, unknown[]>> {
    const map = new Map<string, unknown[]>();
    if (venueIds.length === 0) return map;
    const result = await this.database.query<ActivityRow>(
      `SELECT va.venue_id, n.id, n.parent_id, n.node_type, n.slug::text AS slug,
              COALESCE(t.name, n.slug::text) AS name, n.path, n.icon_key,
              n.sort_order, n.is_active
         FROM venue_activity va
         JOIN activity_node n ON n.id = va.activity_node_id
         LEFT JOIN activity_translation t
           ON t.activity_node_id = n.id AND t.locale = 'en'
        WHERE va.venue_id = ANY($1::uuid[])
        ORDER BY n.sort_order, n.slug`,
      [venueIds],
    );
    for (const row of result.rows) {
      const list = map.get(row.venue_id) ?? [];
      list.push({
        id: row.id,
        parent_id: row.parent_id,
        node_type: row.node_type,
        slug: row.slug,
        name: row.name,
        path: row.path,
        icon_key: row.icon_key,
        sort_order: row.sort_order,
        is_active: row.is_active,
        redirected_from: null,
      });
      map.set(row.venue_id, list);
    }
    return map;
  }

  private mapVenue(row: VenueRow, activities: unknown[]) {
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      venue_type: row.venue_type,
      description: row.description,
      address_line1: row.address_line1,
      address_line2: row.address_line2,
      city: row.city ?? '',
      region: row.region,
      postal_code: row.postal_code,
      country_code: row.country_code,
      timezone: row.timezone,
      latitude: row.latitude,
      longitude: row.longitude,
      contact_email: row.contact_email,
      contact_phone: row.contact_phone,
      website_url: row.website_url,
      verification_status: row.verification_status,
      claim_status: row.claim_status,
      activities,
      distance_band: distanceBand(row.distance_km === null ? null : Number(row.distance_km)),
      is_favourite: row.is_favourite,
      favourite_visibility: row.favourite_visibility,
      viewer_can_manage: row.viewer_can_manage,
    };
  }

  // ------------------------------------------------------------------ detail

  async getById(
    venueId: string,
    viewerId: string | null,
    requestOrigin: string,
  ): Promise<Record<string, unknown>> {
    const venue = await this.loadVenue(venueId, viewerId);
    if (venue.merged_into_id) {
      // A merged duplicate resolves to the surviving canonical record, so old
      // links and saved references keep working after a merge.
      return this.getById(venue.merged_into_id, viewerId, requestOrigin);
    }

    const activities = await this.activitiesFor([venue.id]);
    const [clubs, trainers, events, community] = await Promise.all([
      this.clubsAt(venue.id, viewerId),
      this.trainersAt(venue.id, requestOrigin),
      this.upcomingEventsAt(venue.id),
      this.communityAt(venue.id, requestOrigin),
    ]);

    return {
      ...this.mapVenue(venue, activities.get(venue.id) ?? []),
      clubs,
      trainers,
      upcoming_events: events,
      community,
      // Kept at the top level for clients that only render announcements and
      // do not need the rest of the community block.
      announcements: community.announcements,
    };
  }

  private async loadVenue(venueId: string, viewerId: string | null): Promise<VenueRow> {
    const values: unknown[] = [venueId];
    const favourite = viewerId
      ? `EXISTS (SELECT 1 FROM user_favourite_venue f
                  WHERE f.venue_id = v.id AND f.user_id = $2::uuid)`
      : 'false';
    const favouriteVisibility = viewerId
      ? `(SELECT f.visibility FROM user_favourite_venue f
          WHERE f.venue_id = v.id AND f.user_id = $2::uuid LIMIT 1)`
      : 'NULL::text';
    const manager = viewerId
      ? `EXISTS (SELECT 1 FROM venue_manager m
                  WHERE m.venue_id = v.id AND m.user_id = $2::uuid)`
      : 'false';
    if (viewerId) values.push(viewerId);
    const result = await this.database.query<VenueRow>(
      `SELECT ${SEARCH_COLUMNS}, NULL::float8 AS distance_km, 0::float8 AS relevance,
              NULL::text AS sort_key, ${favourite} AS is_favourite,
              ${favouriteVisibility} AS favourite_visibility,
              ${manager} AS viewer_can_manage
                  FROM venue v
        WHERE v.id = $1 AND v.deleted_at IS NULL
          AND (v.is_active OR v.merged_into_id IS NOT NULL)`,
        values,
    );
    const venue = result.rows[0];
    if (!venue) throw Errors.notFound('Venue not found');
    return venue;
  }

  /**
   * Read model for venue detail. Venues owns the venue row; clubs, trainers,
   * events and check-ins remain owned by their modules. This is a read-only
   * aggregate in the same documented category as profile sections, never a
   * write path into another module's tables.
   */
  private async clubsAt(venueId: string, viewerId: string | null) {
    const result = await this.database.query<{
      id: string;
      name: string;
      slug: string;
      privacy_mode: string;
      member_count: number;
      operating_city: string | null;
      is_primary: boolean;
      viewer_membership: string | null;
    }>(
      `SELECT c.id, c.name, c.slug::text AS slug, c.privacy_mode, c.member_count,
              c.operating_city, cv.is_primary,
              (SELECT m.status FROM club_member m
                WHERE m.club_id = c.id AND m.user_id = $2::uuid) AS viewer_membership
         FROM club_venue cv
         JOIN club c ON c.id = cv.club_id
        WHERE cv.venue_id = $1 AND c.is_active
          AND (c.privacy_mode = 'public'
               OR EXISTS (SELECT 1 FROM club_member member
                           WHERE member.club_id = c.id AND member.user_id = $2::uuid
                             AND member.status = 'active'))
        ORDER BY cv.is_primary DESC, c.name
        LIMIT 20`,
      [venueId, viewerId],
    );
    return result.rows;
  }

  private async trainersAt(venueId: string, requestOrigin: string) {
    const result = await this.database.query<{
      user_id: string;
      professional_name: string;
      specialities: string[];
      status: string;
    }>(
      `SELECT DISTINCT p.user_id, p.professional_name, p.specialities, p.status
         FROM professional_service s
         JOIN professional_profile p ON p.user_id = s.user_id
        WHERE s.venue_id = $1 AND s.is_active AND p.status = 'verified'
        ORDER BY p.professional_name
        LIMIT 20`,
      [venueId],
    );
    const summaries = await this.summaries.summaries(
      result.rows.map((row) => row.user_id),
      requestOrigin,
    );
    return result.rows.map((row) => ({
      profile: summaries.get(row.user_id) ?? null,
      professional_name: row.professional_name,
      specialities: row.specialities,
      verification_status: row.status,
    }));
  }

  private async upcomingEventsAt(venueId: string) {
    const result = await this.database.query<{
      id: string;
      title: string;
      starts_at: Date;
      ends_at: Date;
      capacity: number | null;
      join_policy: string;
      activity_slug: string;
      activity_name: string;
      organiser_username: string;
      organiser_display_name: string;
    }>(
      `SELECT e.id, e.title, e.starts_at, e.ends_at, e.capacity, e.join_policy,
              n.slug::text AS activity_slug,
              COALESCE(t.name, n.slug::text) AS activity_name,
              p.username AS organiser_username, p.display_name AS organiser_display_name
         FROM event e
         JOIN activity_node n ON n.id = e.activity_node_id
         LEFT JOIN activity_translation t
           ON t.activity_node_id = n.id AND t.locale = 'en'
         JOIN profile p ON p.user_id = e.organiser_id
        WHERE e.venue_id = $1 AND e.status = 'published'
          AND e.visibility = 'public' AND e.starts_at > now()
        ORDER BY e.starts_at
        LIMIT 10`,
      [venueId],
    );
    return result.rows;
  }

  private async communityAt(venueId: string, requestOrigin: string) {
    const [active, checkins, posts, announcements] = await Promise.all([
      this.database.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM checkin
          WHERE venue_id = $1 AND cancelled_at IS NULL AND expires_at > now()
            AND visibility = 'public'`,
        [venueId],
      ),
      this.database.query<{
        id: string;
        created_at: Date;
        verification: string;
        user_id: string;
        username: string;
        display_name: string;
      }>(
        `SELECT c.id, c.created_at, c.verification, p.user_id, p.username, p.display_name
           FROM checkin c
           JOIN profile p ON p.user_id = c.user_id
          WHERE c.venue_id = $1 AND c.cancelled_at IS NULL AND c.expires_at > now()
            AND c.visibility = 'public'
          ORDER BY c.created_at DESC
          LIMIT 20`,
        [venueId],
      ),
      this.database.query<{
        id: string;
        body: string;
        created_at: Date;
        author_id: string;
        username: string;
        display_name: string;
      }>(
        `SELECT po.id, po.body, po.created_at, p.user_id AS author_id,
                p.username, p.display_name
           FROM post po
           JOIN profile p ON p.user_id = po.author_id
          WHERE po.venue_id = $1 AND po.deleted_at IS NULL
            AND po.visibility = 'public'
            AND po.moderation_state IN ('approved', 'not_required')
          ORDER BY po.created_at DESC
          LIMIT 10`,
        [venueId],
      ),
      this.database.query<{
        id: string;
        title: string;
        body: string;
        created_at: Date;
        expires_at: Date | null;
        author_id: string;
        username: string;
        display_name: string;
      }>(
        `SELECT a.id, a.title, a.body, a.created_at, a.expires_at, p.user_id AS author_id,
                p.username, p.display_name
           FROM venue_announcement a
           JOIN profile p ON p.user_id = a.author_id
          WHERE a.venue_id = $1 AND (a.expires_at IS NULL OR a.expires_at > now())
          ORDER BY a.created_at DESC
          LIMIT 10`,
        [venueId],
      ),
    ]);

    const summaryMap = await this.summaries.summaries(
      [...checkins.rows.map((row) => row.user_id), ...posts.rows.map((row) => row.author_id)],
      requestOrigin,
    );
    return {
      active_checkin_count: active.rows[0]?.count ?? 0,
      recent_checkins: checkins.rows.map((row) => ({
        id: row.id,
        created_at: row.created_at,
        verification: row.verification,
        profile: summaryMap.get(row.user_id) ?? null,
      })),
      recent_posts: posts.rows.map((row) => ({
        id: row.id,
        body: row.body,
        created_at: row.created_at,
        author: summaryMap.get(row.author_id) ?? null,
      })),
      announcements: announcements.rows,
    };
  }

  // ------------------------------------------------------------------ create

  async create(userId: string, dto: VenueCreateDto, requestOrigin: string) {
    assertTimezone(dto.timezone);
    const duplicate = await this.findDuplicate(dto.name, dto.latitude, dto.longitude, null);
    if (duplicate) {
      throw new AppError(409, 'possible_duplicate', 'A similar venue already exists nearby', [
        {
          field: 'name',
          code: 'possible_duplicate',
          message: `Existing venue ${duplicate.id} (${duplicate.name}) is ${duplicate.distance_km.toFixed(1)} km away`,
        },
      ]);
    }

    const activityIds = await this.validateActivityIds(dto.activity_node_ids ?? []);
    const venueId = uuidv7();
    const slug = `${slugify(dto.name, dto.city)}-${randomUUID().slice(0, 6)}`;

    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO venue
           (id, slug, name, venue_type, description, address_line1, address_line2,
            city, region, postal_code, country_code, timezone, location,
            contact_email, contact_phone, website_url, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
                 ST_SetSRID(ST_MakePoint($13::float8, $14::float8), 4326)::geography,
                 $15, $16, $17, $18)`,
        [
          venueId,
          slug,
          dto.name,
          dto.venue_type,
          dto.description ?? null,
          dto.address_line1 ?? null,
          dto.address_line2 ?? null,
          dto.city,
          dto.region ?? null,
          dto.postal_code ?? null,
          dto.country_code,
          dto.timezone,
          dto.longitude,
          dto.latitude,
          dto.contact_email?.toLowerCase() ?? null,
          dto.contact_phone ?? null,
          dto.website_url ?? null,
          userId,
        ],
      );
      await this.replaceActivities(client, venueId, activityIds);
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'venue.create',
          targetType: 'venue',
          targetId: venueId,
          after: { name: dto.name, city: dto.city, venue_type: dto.venue_type },
        },
        client,
      );
    });

    return this.getById(venueId, userId, requestOrigin);
  }

  private async findDuplicate(
    name: string,
    latitude: number,
    longitude: number,
    excludeVenueId: string | null,
  ): Promise<{ id: string; name: string; distance_km: number } | null> {
    const result = await this.database.query<{ id: string; name: string; distance_km: number }>(
      `SELECT v.id, v.name,
              ST_Distance(v.location,
                ST_SetSRID(ST_MakePoint($2::float8, $3::float8), 4326)::geography) / 1000.0 AS distance_km
         FROM venue v
        WHERE v.deleted_at IS NULL AND v.merged_into_id IS NULL
          AND ($4::uuid IS NULL OR v.id <> $4::uuid)
          AND ST_DWithin(v.location,
                ST_SetSRID(ST_MakePoint($2::float8, $3::float8), 4326)::geography, 300)
          AND (lower(v.name) = lower($1) OR similarity(v.name, $1) > 0.75)
        ORDER BY distance_km
        LIMIT 1`,
      [name, longitude, latitude, excludeVenueId],
    );
    return result.rows[0] ?? null;
  }

  private async validateActivityIds(ids: readonly string[]): Promise<string[]> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return [];
    const result = await this.database.query<{ id: string }>(
      'SELECT id FROM activity_node WHERE id = ANY($1::uuid[]) AND is_active',
      [unique],
    );
    if (result.rows.length !== unique.length) {
      throw Errors.validation([
        { field: 'activity_node_ids', code: 'invalid_value', message: 'contains an unknown activity' },
      ]);
    }
    return unique;
  }

  private async replaceActivities(
    client: Pick<PoolClient, 'query'>,
    venueId: string,
    activityIds: readonly string[],
  ): Promise<void> {
    await client.query('DELETE FROM venue_activity WHERE venue_id = $1', [venueId]);
    for (const activityId of activityIds) {
      await client.query(
        'INSERT INTO venue_activity (venue_id, activity_node_id) VALUES ($1, $2)',
        [venueId, activityId],
      );
    }
  }

  // ------------------------------------------------------------------ update

  async update(
    userId: string,
    venueId: string,
    dto: VenueUpdateDto,
    requestOrigin: string,
  ) {
    const venue = await this.loadVenue(venueId, userId);
    if (venue.merged_into_id) throw Errors.conflict('venue_merged', 'This venue has been merged');
    const allowed = await this.canManage(userId, venueId, venue);
    if (!allowed) throw Errors.forbidden('Only a venue manager may edit this venue');
    assertTimezone(dto.timezone ?? venue.timezone);

    let activityIds: string[] | null = null;
    if (dto.activity_node_ids !== undefined) {
      activityIds = await this.validateActivityIds(dto.activity_node_ids);
    }

    const fields: string[] = [];
    const values: unknown[] = [];
    const set = (column: string, value: unknown): void => {
      if (value === undefined) return;
      values.push(value);
      fields.push(`${column} = $${String(values.length)}`);
    };

    set('name', dto.name);
    set('venue_type', dto.venue_type);
    set('description', dto.description);
    set('address_line1', dto.address_line1);
    set('address_line2', dto.address_line2);
    set('city', dto.city);
    set('region', dto.region);
    set('postal_code', dto.postal_code);
    set('country_code', dto.country_code);
    set('timezone', dto.timezone);
    set('contact_email', dto.contact_email?.toLowerCase());
    set('contact_phone', dto.contact_phone);
    set('website_url', dto.website_url);

    if (dto.latitude !== undefined && dto.longitude === undefined) {
      throw Errors.validation([
        { field: 'longitude', code: 'invalid_value', message: 'is required with latitude' },
      ]);
    }
    if (dto.longitude !== undefined && dto.latitude === undefined) {
      throw Errors.validation([
        { field: 'latitude', code: 'invalid_value', message: 'is required with longitude' },
      ]);
    }
    if (dto.latitude !== undefined && dto.longitude !== undefined) {
      values.push(dto.longitude, dto.latitude);
      fields.push(
        `location = ST_SetSRID(ST_MakePoint($${String(values.length - 1)}::float8, $${String(values.length)}::float8), 4326)::geography`,
      );
    }

    if (fields.length === 0 && activityIds === null) {
      return this.getById(venueId, userId, requestOrigin);
    }

    await this.database.transaction(async (client) => {
      if (fields.length > 0) {
        values.push(venueId);
        await client.query(
          `UPDATE venue SET ${fields.join(', ')} WHERE id = $${String(values.length)}`,
          values,
        );
      }
      if (activityIds !== null) {
        await client.query('DELETE FROM venue_activity WHERE venue_id = $1', [venueId]);
        for (const activityId of activityIds) {
          await client.query(
            'INSERT INTO venue_activity (venue_id, activity_node_id) VALUES ($1, $2)',
            [venueId, activityId],
          );
        }
      }
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'venue.update',
          targetType: 'venue',
          targetId: venueId,
          before: { name: venue.name, city: venue.city },
          after: { name: dto.name ?? venue.name, city: dto.city ?? venue.city },
        },
        client,
      );
    });

    return this.getById(venueId, userId, requestOrigin);
  }

  private async canManage(userId: string, venueId: string, venue: VenueRow): Promise<boolean> {
    if (venue.viewer_can_manage) return true;
    // An unclaimed venue created through the app remains editable by its creator
    // until a representative claim is approved.
    if (venue.claim_status === 'unclaimed') {
      const result = await this.database.query(
        'SELECT 1 FROM venue WHERE id = $1 AND created_by = $2',
        [venueId, userId],
      );
      return result.rows.length > 0;
    }
    return false;
  }

  // ------------------------------------------------------------------- claim

  async claim(userId: string, venueId: string, dto: VenueClaimDto) {
    const venue = await this.loadVenue(venueId, userId);
    if (venue.merged_into_id) throw Errors.conflict('venue_merged', 'This venue has been merged');
    if (venue.viewer_can_manage) {
      throw Errors.conflict('venue_already_claimed', 'You already manage this venue');
    }
    if (venue.claim_status === 'claimed') {
      throw Errors.conflict('venue_already_claimed', 'This venue already has an approved representative');
    }

    const mediaIds = [...new Set(dto.media_ids ?? [])];
    if (mediaIds.length > 0) {
      const media = await this.database.query<{ id: string }>(
        `SELECT id FROM media_asset
          WHERE id = ANY($1::uuid[]) AND owner_id = $2 AND purpose = 'venue_claim'
            AND status IN ('uploaded', 'ready') AND deleted_at IS NULL`,
        [mediaIds, userId],
      );
      if (media.rows.length !== mediaIds.length) {
        throw Errors.validation([
          {
            field: 'media_ids',
            code: 'invalid_value',
            message: 'must reference your own uploaded venue_claim media',
          },
        ]);
      }
    }

    const claimId = uuidv7();
    try {
      await this.database.transaction(async (client) => {
        await client.query(
          `INSERT INTO venue_claim
             (id, venue_id, user_id, evidence_note, relationship)
           VALUES ($1, $2, $3, $4, $5)`,
          [claimId, venueId, userId, dto.evidence, dto.relationship],
        );
        for (const mediaId of mediaIds) {
          await client.query(
            `INSERT INTO media_usage (media_id, owner_type, owner_id)
             VALUES ($1, 'venue_claim', $2::uuid)`,
            [mediaId, claimId],
          );
        }
        await client.query(
          `UPDATE venue SET claim_status = 'pending'
            WHERE id = $1 AND claim_status = 'unclaimed'`,
          [venueId],
        );
        await this.audit.record(
          {
            actorType: 'member',
            actorId: userId,
            action: 'venue.claim.submit',
            targetType: 'venue_claim',
            targetId: claimId,
            after: { venue_id: venueId, relationship: dto.relationship },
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
        throw Errors.conflict('claim_pending', 'You already have a pending claim for this venue');
      }
      throw error;
    }

    return {
      id: claimId,
      venue_id: venueId,
      status: 'pending',
      created_at: new Date().toISOString(),
    };
  }

  async report(userId: string, venueId: string, dto: VenueReportDto) {
    const venue = await this.database.query(
      'SELECT 1 FROM venue WHERE id = $1 AND deleted_at IS NULL',
      [venueId],
    );
    if (venue.rows.length === 0) throw Errors.notFound('Venue not found');
    const reportId = uuidv7();
    await this.database.query(
      `INSERT INTO venue_report (id, venue_id, reporter_id, reason, detail)
       VALUES ($1, $2, $3, $4, $5)`,
      [reportId, venueId, userId, dto.reason_code, dto.detail ?? null],
    );
    await this.audit.record({
      actorType: 'member',
      actorId: userId,
      action: 'venue.report',
      targetType: 'venue',
      targetId: venueId,
      after: { report_id: reportId, reason: dto.reason_code },
    });
    return { id: reportId, status: 'open', created_at: new Date().toISOString() };
  }

  // ----------------------------------------------------------- announcements

  async addAnnouncement(
    userId: string,
    venueId: string,
    dto: VenueAnnouncementDto,
  ) {
    const venue = await this.loadVenue(venueId, userId);
    if (venue.merged_into_id) throw Errors.conflict('venue_merged', 'This venue has been merged');
    if (!(await this.canManage(userId, venueId, venue))) {
      throw Errors.forbidden('Only a venue manager may post an announcement');
    }
    const id = uuidv7();
    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO venue_announcement (id, venue_id, author_id, title, body, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, venueId, userId, dto.title, dto.body, dto.expires_at ?? null],
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'venue.announcement.create',
          targetType: 'venue_announcement',
          targetId: id,
          after: { venue_id: venueId, title: dto.title },
        },
        client,
      );
    });
    return {
      id,
      venue_id: venueId,
      title: dto.title,
      body: dto.body,
      created_at: new Date().toISOString(),
      expires_at: dto.expires_at ?? null,
    };
  }

  // ------------------------------------------------------------- staff admin

  async listClaims(query: VenueClaimListQueryDto, requestOrigin: string) {
    const limit = clampLimit(query.limit);
    const status = query.status ?? 'pending';
    const values: unknown[] = [];
    const conditions = ['1 = 1'];
    if (status !== 'all') {
      values.push(status);
      conditions.push(`c.status = $${String(values.length)}`);
    }
    const cursor = decodeCursor(query.cursor, 2);
    if (cursor) {
      values.push(cursor[0], cursor[1]);
      conditions.push(
        `(c.created_at, c.id) > ($${String(values.length - 1)}::timestamptz, $${String(values.length)}::uuid)`,
      );
    }
    values.push(limit + 1);
    const result = await this.database.query<ClaimRow>(
      `SELECT c.id, c.venue_id, c.user_id, c.status, c.evidence_note, c.relationship,
              c.decision_note, c.reviewed_by, c.reviewed_at, c.created_at,
              v.name AS venue_name, p.username, p.display_name
         FROM venue_claim c
         JOIN venue v ON v.id = c.venue_id
         JOIN profile p ON p.user_id = c.user_id
        WHERE ${conditions.join(' AND ')}
        ORDER BY c.created_at ASC, c.id ASC
        LIMIT $${String(values.length)}`,
      values,
    );
    const summaries = await this.summaries.summaries(
      result.rows.map((row) => row.user_id),
      requestOrigin,
    );
    const mapped = result.rows.map((row) => ({
      id: row.id,
      venue_id: row.venue_id,
      venue_name: row.venue_name,
      claimant: summaries.get(row.user_id) ?? null,
      status: row.status,
      evidence: row.evidence_note,
      relationship: row.relationship,
      decision_note: row.decision_note,
      reviewed_by: row.reviewed_by,
      reviewed_at: row.reviewed_at,
      created_at: row.created_at,
    }));
    return page(mapped, limit, (claim) =>
      encodeCursor([
        claim.created_at instanceof Date ? claim.created_at.toISOString() : claim.created_at,
        claim.id,
      ]),
    );
  }

  async decideClaim(
    staffId: string,
    claimId: string,
    decision: 'approve' | 'reject',
    note: string | undefined,
  ) {
    await this.database.transaction(async (client) => {
      const result = await client.query<{
        id: string;
        venue_id: string;
        user_id: string;
        status: string;
        venue_name: string;
        claim_status: string;
      }>(
        `SELECT c.id, c.venue_id, c.user_id, c.status, v.name AS venue_name,
                v.claim_status
           FROM venue_claim c
           JOIN venue v ON v.id = c.venue_id
          WHERE c.id = $1
          FOR UPDATE OF c`,
        [claimId],
      );
      const claim = result.rows[0];
      if (!claim) throw Errors.notFound('Claim not found');
      if (claim.status !== 'pending') {
        throw Errors.conflict('claim_resolved', 'This claim has already been reviewed');
      }

      const nextStatus = decision === 'approve' ? 'approved' : 'rejected';
      await client.query(
        `UPDATE venue_claim
            SET status = $2, reviewed_by = $3, reviewed_at = now(), decision_note = $4
          WHERE id = $1`,
        [claimId, nextStatus, staffId, note ?? null],
      );

      if (decision === 'approve') {
        await client.query(
          `INSERT INTO venue_manager (venue_id, user_id, role, granted_by)
           VALUES ($1, $2, 'owner', $3)
           ON CONFLICT (venue_id, user_id) DO UPDATE SET role = 'owner'`,
          [claim.venue_id, claim.user_id, staffId],
        );
        await client.query(
          "UPDATE venue SET claim_status = 'claimed' WHERE id = $1",
          [claim.venue_id],
        );
        // A venue has one approved representative. Any concurrent claim must
        // not remain looking pending after that decision.
        await client.query(
          `UPDATE venue_claim
              SET status = 'rejected', reviewed_by = $3, reviewed_at = now(),
                  decision_note = 'Another representative claim was approved'
            WHERE venue_id = $1 AND status = 'pending' AND id <> $2`,
          [claim.venue_id, claimId, staffId],
        );
      } else {
        const pending = await client.query(
          "SELECT 1 FROM venue_claim WHERE venue_id = $1 AND status = 'pending'",
          [claim.venue_id],
        );
        if (pending.rows.length === 0) {
          await client.query(
            "UPDATE venue SET claim_status = 'unclaimed' WHERE id = $1 AND claim_status = 'pending'",
            [claim.venue_id],
          );
        }
      }

      await this.notifications.notify(
        {
          recipientIds: [claim.user_id],
          type: 'venue_claim.decision',
          subjectType: 'venue_claim',
          subjectId: claimId,
          payload: { decision: nextStatus, venue_id: claim.venue_id, venue_name: claim.venue_name },
          category: 'communities',
          dedupeKey: `${claimId}:${nextStatus}`,
        },
        client as never,
      );
      await this.audit.record(
        {
          actorType: 'staff',
          actorId: staffId,
          action: 'venue.claim.decide',
          targetType: 'venue_claim',
          targetId: claimId,
          before: { status: claim.status, venue_claim_status: claim.claim_status },
          after: { status: nextStatus, note: note ?? null },
          ...(note ? { reason: note } : {}),
        },
        client,
      );
    });
    return { id: claimId, status: decision === 'approve' ? 'approved' : 'rejected' };
  }

  async setVerification(staffId: string, venueId: string, dto: VenueVerificationDto) {
    const before = await this.database.query<{ verification_status: string }>(
      'SELECT verification_status FROM venue WHERE id = $1 AND deleted_at IS NULL',
      [venueId],
    );
    if (!before.rows[0]) throw Errors.notFound('Venue not found');
    await this.database.transaction(async (client) => {
      await client.query('UPDATE venue SET verification_status = $2 WHERE id = $1', [
        venueId,
        dto.status,
      ]);
      await this.audit.record(
        {
          actorType: 'staff',
          actorId: staffId,
          action: 'venue.verify',
          targetType: 'venue',
          targetId: venueId,
          before: { verification_status: before.rows[0]?.verification_status },
          after: { verification_status: dto.status },
          ...(dto.note ? { reason: dto.note } : {}),
        },
        client,
      );
    });
    return { id: venueId, verification_status: dto.status };
  }

  async duplicateCandidates() {
    const result = await this.database.query<{
      source_id: string;
      source_name: string;
      source_city: string | null;
      target_id: string;
      target_name: string;
      target_city: string | null;
      distance_km: number;
      score: number;
    }>(
      `SELECT a.id AS source_id, a.name AS source_name, a.city AS source_city,
              b.id AS target_id, b.name AS target_name, b.city AS target_city,
              ST_Distance(a.location, b.location) / 1000.0 AS distance_km,
              similarity(a.name, b.name) AS score
         FROM venue a
         JOIN venue b ON a.id < b.id
        WHERE a.deleted_at IS NULL AND b.deleted_at IS NULL
          AND a.merged_into_id IS NULL AND b.merged_into_id IS NULL
          AND a.is_active AND b.is_active
          AND ST_DWithin(a.location, b.location, 200)
          AND similarity(a.name, b.name) > 0.5
        ORDER BY score DESC, distance_km ASC
        LIMIT 50`,
    );
    return { data: result.rows };
  }

  async mergeVenues(staffId: string, dto: VenueMergeDto) {
    if (dto.source_venue_id === dto.target_venue_id) {
      throw Errors.validation([
        { field: 'target_venue_id', code: 'invalid_value', message: 'must differ from the source' },
      ]);
    }
    const mergeId = uuidv7();
    await this.database.transaction(async (client) => {
      const venues = await client.query<{
        id: string;
        name: string;
        merged_into_id: string | null;
      }>(
        `SELECT id, name, merged_into_id FROM venue
          WHERE id = ANY($1::uuid[]) AND deleted_at IS NULL
          FOR UPDATE`,
        [[dto.source_venue_id, dto.target_venue_id]],
      );
      const source = venues.rows.find((row) => row.id === dto.source_venue_id);
      const target = venues.rows.find((row) => row.id === dto.target_venue_id);
      if (!source || !target) throw Errors.notFound('Venue not found');
      if (source.merged_into_id) throw Errors.conflict('venue_merged', 'This venue is already merged');
      if (target.merged_into_id) {
        throw Errors.conflict('venue_merged', 'The target venue is itself merged');
      }

      // Move associations that have their own unique key before marking the
      // source inactive, so no favourite, activity or manager is lost.
      await client.query(
        `INSERT INTO venue_activity (venue_id, activity_node_id)
         SELECT $2::uuid, activity_node_id FROM venue_activity WHERE venue_id = $1
         ON CONFLICT DO NOTHING`,
        [dto.source_venue_id, dto.target_venue_id],
      );
      await client.query('DELETE FROM venue_activity WHERE venue_id = $1', [dto.source_venue_id]);
      await client.query(
        `INSERT INTO club_venue (club_id, venue_id, is_primary)
         SELECT club_id, $2::uuid, is_primary FROM club_venue WHERE venue_id = $1
         ON CONFLICT DO NOTHING`,
        [dto.source_venue_id, dto.target_venue_id],
      );
      await client.query('DELETE FROM club_venue WHERE venue_id = $1', [dto.source_venue_id]);
      await client.query(
        `INSERT INTO user_favourite_venue (user_id, venue_id, visibility)
         SELECT user_id, $2::uuid, visibility FROM user_favourite_venue WHERE venue_id = $1
         ON CONFLICT DO NOTHING`,
        [dto.source_venue_id, dto.target_venue_id],
      );
      await client.query('DELETE FROM user_favourite_venue WHERE venue_id = $1', [
        dto.source_venue_id,
      ]);
      await client.query(
        `INSERT INTO venue_manager (venue_id, user_id, role, granted_by)
         SELECT $2::uuid, user_id, role, granted_by FROM venue_manager WHERE venue_id = $1
         ON CONFLICT DO NOTHING`,
        [dto.source_venue_id, dto.target_venue_id],
      );
      await client.query('DELETE FROM venue_manager WHERE venue_id = $1', [dto.source_venue_id]);

      await client.query('UPDATE event SET venue_id = $2 WHERE venue_id = $1', [
        dto.source_venue_id,
        dto.target_venue_id,
      ]);
      await client.query('UPDATE post SET venue_id = $2 WHERE venue_id = $1', [
        dto.source_venue_id,
        dto.target_venue_id,
      ]);
      await client.query('UPDATE professional_service SET venue_id = $2 WHERE venue_id = $1', [
        dto.source_venue_id,
        dto.target_venue_id,
      ]);
      await client.query('UPDATE checkin SET venue_id = $2 WHERE venue_id = $1', [
        dto.source_venue_id,
        dto.target_venue_id,
      ]);
      await client.query('UPDATE venue_announcement SET venue_id = $2 WHERE venue_id = $1', [
        dto.source_venue_id,
        dto.target_venue_id,
      ]);
      // Pending claims against a duplicate must not remain actionable after the
      // merge. The canonical venue keeps its own management and claim history.
      await client.query(
        `UPDATE venue_claim
            SET status = 'rejected', reviewed_by = $2, reviewed_at = now(),
                decision_note = 'Venue merged into another profile'
          WHERE venue_id = $1 AND status = 'pending'`,
        [dto.source_venue_id, staffId],
      );
      await client.query(
        `UPDATE venue
            SET merged_into_id = $2, is_active = false, claim_status = 'rejected'
          WHERE id = $1`,
        [dto.source_venue_id, dto.target_venue_id],
      );
      await client.query(
        `INSERT INTO venue_merge (id, source_venue_id, target_venue_id, merged_by, reason)
         VALUES ($1, $2, $3, $4, $5)`,
        [mergeId, dto.source_venue_id, dto.target_venue_id, staffId, dto.reason],
      );
      await this.audit.record(
        {
          actorType: 'staff',
          actorId: staffId,
          action: 'venue.merge',
          targetType: 'venue',
          targetId: dto.target_venue_id,
          before: { source_name: source.name, target_name: target.name },
          after: { merged_into_id: dto.target_venue_id },
          reason: dto.reason,
        },
        client,
      );
    });
    return {
      id: mergeId,
      source_venue_id: dto.source_venue_id,
      target_venue_id: dto.target_venue_id,
      merged_at: new Date().toISOString(),
    };
  }
}
