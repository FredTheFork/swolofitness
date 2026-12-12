import { Inject, Injectable } from '@nestjs/common';
import { Database, type AppConfig } from '@swolo/platform';
import { AuditService } from '../common/audit/audit.service.js';
import { Errors } from '../common/app-error.js';
import { MediaService } from '../media/media.service.js';
import { APP_CONFIG } from '../tokens.js';
import { PrivacyService, type ProfilePrivacyRow } from './privacy.service.js';
import { ProfileSectionsService, type ProfileSections } from './profile-sections.service.js';
import type {
  ActivitiesDto,
  AvailabilityDto,
  FavouriteVenuesDto,
  TrainingPreferencesDto,
  PrivacyDto,
  ProfileUpdateDto,
} from './dto.js';

const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'support',
  'swolo',
  'staff',
  'moderator',
  'moderation',
  'official',
  'help',
  'security',
  'root',
  'system',
  'trainer',
]);

interface ProfileRow {
  user_id: string;
  username: string;
  display_name: string;
  bio: string | null;
  city: string | null;
  region: string | null;
  country_code: string | null;
  timezone: string;
  avatar_media_id: string | null;
  profile_completeness: number;
  onboarding_completed_at: Date | null;
  created_at: Date;
  status: string;
  profile_visibility: ProfilePrivacyRow['profile_visibility'];
  discoverable: boolean;
}

interface ActivityRow {
  activity_node_id: string;
  activity_node_slug: string;
  experience_level: string;
  is_favourite: boolean;
}

interface VenueRow {
  id: string;
  name: string;
  slug: string;
  venue_type: string;
  description: string | null;
  city: string;
  region: string | null;
  postal_code: string | null;
  country_code: string;
  latitude: number;
  longitude: number;
  timezone: string;
  verification_status: string;
  claim_status: string;
  activities: unknown;
  favourite_visibility?: string;
}

@Injectable()
export class ProfilesService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(Database) private readonly database: Database,
    @Inject(PrivacyService) private readonly privacy: PrivacyService,
    @Inject(ProfileSectionsService) private readonly sections: ProfileSectionsService,
    @Inject(MediaService) private readonly media: MediaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private async loadOne(
    column: 'p.username' | 'p.user_id',
    value: string,
  ): Promise<ProfileRow> {
    const result = await this.database.query<ProfileRow>(
      `SELECT p.user_id, p.username, p.display_name, p.bio, p.city, p.region,
              p.country_code, p.timezone, p.avatar_media_id, p.profile_completeness,
              p.onboarding_completed_at, p.created_at,
              u.status, pr.profile_visibility, pr.discoverable
         FROM profile p
         JOIN app_user u ON u.id = p.user_id
         JOIN profile_privacy pr ON pr.user_id = p.user_id
        WHERE ${column} = $1`,
      [value],
    );
    const row = result.rows[0];
    if (
      !row ||
      row.status === 'deleted' ||
      row.status === 'banned' ||
      row.status === 'suspended' ||
      row.status === 'deactivated'
    ) {
      throw Errors.notFound('Profile not found');
    }
    return row;
  }

  private async load(handle: string): Promise<ProfileRow> {
    return this.loadOne('p.username', handle.toLowerCase());
  }

  private async loadById(userId: string): Promise<ProfileRow> {
    return this.loadOne('p.user_id', userId);
  }

  private async activities(userId: string): Promise<ActivityRow[]> {
    const result = await this.database.query<ActivityRow>(
      `SELECT i.activity_node_id, n.slug::text AS activity_node_slug,
              i.experience_level, i.is_favourite
         FROM user_activity_interest i
         JOIN activity_node n ON n.id = i.activity_node_id
        WHERE i.user_id = $1
        ORDER BY i.is_favourite DESC, n.sort_order, n.slug`,
      [userId],
    );
    return result.rows;
  }

  private async privacyRow(userId: string): Promise<ProfilePrivacyRow> {
    return this.privacy.privacyFor(userId);
  }

  async getByHandle(
    handle: string,
    viewerId: string | null,
    requestOrigin: string,
    includeSections = true,
  ) {
    return this.present(await this.load(handle), viewerId, requestOrigin, includeSections);
  }

  async getById(
    userId: string,
    viewerId: string | null,
    requestOrigin: string,
    includeSections = true,
  ) {
    return this.present(await this.loadById(userId), viewerId, requestOrigin, includeSections);
  }

  private async present(
    row: ProfileRow,
    viewerId: string | null,
    requestOrigin: string,
    includeSections: boolean,
  ) {
    const privacy = await this.privacyRow(row.user_id);
    await this.privacy.requireProfileAccess(viewerId, row.user_id, privacy);

    const [activities, sections, avatar] = await Promise.all([
      this.activities(row.user_id),
      includeSections ? this.sections.forUser(row.user_id, viewerId) : Promise.resolve(null),
      this.media.urlIfReady(row.avatar_media_id, requestOrigin),
    ]);

    return this.mapProfile(row, activities, avatar, sections);
  }

  private mapProfile(
    row: ProfileRow,
    activities: ActivityRow[],
    avatar: string | null,
    sections: ProfileSections | null,
  ) {
    return {
      user_id: row.user_id,
      username: row.username,
      display_name: row.display_name,
      bio: row.bio,
      avatar_url: avatar,
      city: row.city,
      region: row.region,
      country_code: row.country_code,
      timezone: row.timezone,
      profile_completeness: row.profile_completeness,
      visibility: row.profile_visibility,
      activities: activities.map((activity) => ({
        activity_node_id: activity.activity_node_id,
        activity_node_slug: activity.activity_node_slug,
        experience_level: activity.experience_level,
        is_favourite: activity.is_favourite,
      })),
      created_at: row.created_at.toISOString(),
      ...(sections ? { sections } : {}),
    };
  }

  async ownProfile(userId: string, requestOrigin: string) {
    const result = await this.database.query<{ username: string }>(
      'SELECT username FROM profile WHERE user_id = $1',
      [userId],
    );
    const username = result.rows[0]?.username;
    if (!username) throw Errors.notFound('Profile not found');
    return this.getByHandle(username, userId, requestOrigin);
  }

  private ensureTimezone(timezone: string): void {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date());
    } catch {
      throw Errors.validation([
        { field: 'timezone', code: 'invalid_value', message: 'must be an IANA time zone' },
      ]);
    }
  }

  private async attachAvatar(userId: string, mediaId: string | null): Promise<void> {
    if (mediaId !== null && !(await this.media.ownsReadyAvatarMedia(userId, mediaId))) {
      throw Errors.validation([
        {
          field: 'avatar_media_id',
          code: 'invalid_value',
          message: 'must reference your own ready avatar image (JPEG, PNG or WebP)',
        },
      ]);
    }
    if (mediaId) {
      await this.database.query(
        `INSERT INTO media_usage (media_id, owner_type, owner_id)
         VALUES ($1, 'profile_avatar', $2)
         ON CONFLICT (media_id, owner_type, owner_id) DO NOTHING`,
        [mediaId, userId],
      );
    }
    await this.database.query(
      `DELETE FROM media_usage
        WHERE owner_type = 'profile_avatar' AND owner_id = $1
          AND ($2::uuid IS NULL OR media_id <> $2)`,
      [userId, mediaId],
    );
  }

  async updateProfile(userId: string, dto: ProfileUpdateDto, requestOrigin: string) {
    const existing = await this.database.query<ProfileRow>(
      `SELECT p.user_id, p.username, p.display_name, p.bio, p.city, p.region,
              p.country_code, p.timezone, p.avatar_media_id, p.profile_completeness,
              p.onboarding_completed_at, p.created_at, u.status,
              pr.profile_visibility, pr.discoverable
         FROM profile p JOIN app_user u ON u.id = p.user_id
         JOIN profile_privacy pr ON pr.user_id = p.user_id
        WHERE p.user_id = $1`,
      [userId],
    );
    const row = existing.rows[0];
    if (!row) throw Errors.notFound('Profile not found');
    if (dto.timezone) this.ensureTimezone(dto.timezone);
    if (dto.display_name !== undefined && dto.display_name.trim().length === 0) {
      throw Errors.validation([
        { field: 'display_name', code: 'invalid_value', message: 'must not be blank' },
      ]);
    }

    const has = (key: keyof ProfileUpdateDto) =>
      Object.prototype.hasOwnProperty.call(dto, key) && dto[key] !== undefined;
    const displayName = has('display_name') ? dto.display_name : row.display_name;
    if (typeof displayName !== 'string' || displayName.trim().length === 0) {
      throw Errors.validation([
        { field: 'display_name', code: 'required', message: 'must not be empty' },
      ]);
    }
    const hasAvatar = has('avatar_media_id');
    const avatarMediaId = hasAvatar ? (dto.avatar_media_id ?? null) : row.avatar_media_id;
    if (hasAvatar) await this.attachAvatar(userId, avatarMediaId);

    await this.database.query(
      `UPDATE profile
          SET display_name = $2,
              bio = $3,
              city = $4,
              region = $5,
              country_code = $6,
              timezone = $7,
              avatar_media_id = $8,
              updated_at = now()
        WHERE user_id = $1`,
      [
        userId,
        displayName,
        has('bio') ? (dto.bio ?? null) : row.bio,
        has('city') ? (dto.city ?? null) : row.city,
        has('region') ? (dto.region ?? null) : row.region,
        has('country_code') ? (dto.country_code ?? null) : row.country_code,
        has('timezone') ? (dto.timezone ?? null) : row.timezone,
        avatarMediaId,
      ],
    );
    await this.recomputeCompleteness(userId);
    await this.maybeCompleteOnboarding(userId);
    await this.audit.record({
      actorType: 'member',
      actorId: userId,
      action: 'profile.updated',
      targetType: 'profile',
      targetId: userId,
    });
    return this.ownProfile(userId, requestOrigin);
  }

  async changeUsername(userId: string, username: string, requestOrigin: string) {
    const next = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,30}$/.test(next)) {
      throw Errors.validation([
        {
          field: 'username',
          code: 'invalid_value',
          message: 'must be 3–30 lowercase letters, numbers or underscores',
        },
      ]);
    }
    if (RESERVED_USERNAMES.has(next)) {
      throw Errors.conflict('username_reserved', 'That username is reserved');
    }
    const current = await this.database.query<{ username: string }>(
      'SELECT username FROM profile WHERE user_id = $1',
      [userId],
    );
    const previous = current.rows[0]?.username;
    if (!previous) throw Errors.notFound('Profile not found');
    if (previous === next) return this.ownProfile(userId, requestOrigin);

    try {
      await this.database.transaction(async (client) => {
        await client.query('UPDATE profile SET username = $2, updated_at = now() WHERE user_id = $1', [
          userId,
          next,
        ]);
        await client.query(
          `INSERT INTO username_history (user_id, previous_username, new_username)
           VALUES ($1, $2, $3)`,
          [userId, previous, next],
        );
        await this.audit.record(
          {
            actorType: 'member',
            actorId: userId,
            action: 'profile.username_changed',
            targetType: 'profile',
            targetId: userId,
            before: { username: previous },
            after: { username: next },
          },
          client,
        );
      });
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: unknown }).code === '23505'
      ) {
        throw Errors.conflict('username_taken', 'That username is already in use');
      }
      throw error;
    }
    return this.ownProfile(userId, requestOrigin);
  }

  async recomputeCompleteness(userId: string): Promise<void> {
    await this.database.query(
      `UPDATE profile p
          SET profile_completeness = (
            SELECT LEAST(100,
              CASE WHEN p.display_name <> '' THEN 15 ELSE 0 END +
              CASE WHEN coalesce(p.bio, '') <> '' THEN 10 ELSE 0 END +
              CASE WHEN coalesce(p.city, '') <> '' THEN 10 ELSE 0 END +
              CASE WHEN p.country_code IS NOT NULL THEN 10 ELSE 0 END +
              CASE WHEN p.avatar_media_id IS NOT NULL THEN 15 ELSE 0 END +
              CASE WHEN EXISTS (SELECT 1 FROM user_activity_interest i WHERE i.user_id = p.user_id) THEN 20 ELSE 0 END +
              CASE WHEN EXISTS (SELECT 1 FROM availability_window a WHERE a.user_id = p.user_id) THEN 10 ELSE 0 END +
              CASE WHEN EXISTS (SELECT 1 FROM user_training_preference t WHERE t.user_id = p.user_id) THEN 10 ELSE 0 END
            )
          )
        WHERE p.user_id = $1`,
      [userId],
    );
  }

  async maybeCompleteOnboarding(userId: string): Promise<void> {
    await this.database.query(
      `UPDATE profile p
          SET onboarding_completed_at = now(), updated_at = now()
        WHERE p.user_id = $1
          AND p.onboarding_completed_at IS NULL
          AND p.display_name <> ''`,
      [userId],
    );
  }

  async getPrivacy(userId: string) {
    const settings = await this.privacy.privacyFor(userId);
    return {
      profile_visibility: settings.profile_visibility,
      discoverable: settings.discoverable,
      follower_approval_required: settings.follower_approval_required,
      messaging_policy: settings.messaging_policy,
      availability_visibility: settings.availability_visibility,
      checkin_visibility: settings.checkin_visibility,
      presence_visibility: settings.presence_visibility,
      matching_opt_out: settings.matching_opt_out,
      routine_learning_enabled: settings.routine_learning_enabled,
    };
  }

  async setPrivacy(userId: string, dto: PrivacyDto) {
    await this.database.query(
      `INSERT INTO profile_privacy
         (user_id, profile_visibility, discoverable, follower_approval_required,
          messaging_policy, availability_visibility, checkin_visibility,
          presence_visibility, matching_opt_out, routine_learning_enabled)
       VALUES ($1, COALESCE($2, 'public'), $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (user_id) DO UPDATE
         SET profile_visibility = COALESCE($2, profile_privacy.profile_visibility),
             discoverable = $3,
             follower_approval_required = $4,
             messaging_policy = $5,
             availability_visibility = $6,
             checkin_visibility = $7,
             presence_visibility = $8,
             matching_opt_out = $9,
             routine_learning_enabled = $10,
             updated_at = now()`,
      [
        userId,
        dto.profile_visibility ?? null,
        dto.discoverable,
        dto.follower_approval_required,
        dto.messaging_policy,
        dto.availability_visibility,
        dto.checkin_visibility,
        dto.presence_visibility,
        dto.matching_opt_out,
        dto.routine_learning_enabled,
      ],
    );
    if (dto.routine_learning_enabled) {
      await this.database.query(
        `INSERT INTO consent_record (user_id, consent_type, version, granted, source)
         SELECT $1, 'routine_learning', '2026-12-07', true, 'app'
         WHERE NOT EXISTS (
           SELECT 1 FROM consent_record WHERE user_id = $1 AND consent_type = 'routine_learning' AND granted
         )`,
        [userId],
      );
    }
    await this.audit.record({
      actorType: 'member',
      actorId: userId,
      action: 'privacy.updated',
      targetType: 'profile_privacy',
      targetId: userId,
      after: dto,
    });
    return this.getPrivacy(userId);
  }

  async getActivities(userId: string) {
    return { data: await this.activities(userId) };
  }

  async setActivities(userId: string, dto: ActivitiesDto) {
    const ids = new Set<string>();
    for (const item of dto.data) {
      if (ids.has(item.activity_node_id)) {
        throw Errors.validation([
          {
            field: 'data',
            code: 'duplicate',
            message: `activity ${item.activity_node_id} appears twice`,
          },
        ]);
      }
      ids.add(item.activity_node_id);
    }
    const nodes = await this.database.query<{ id: string }>(
      'SELECT id FROM activity_node WHERE id = ANY($1::uuid[]) AND is_active',
      [dto.data.map((item) => item.activity_node_id)],
    );
    if (nodes.rows.length !== ids.size) {
      throw Errors.validation([
        { field: 'data', code: 'invalid_value', message: 'contains an unknown or inactive activity' },
      ]);
    }

    await this.database.transaction(async (client) => {
      await client.query('DELETE FROM user_activity_interest WHERE user_id = $1', [userId]);
      for (const item of dto.data) {
        await client.query(
          `INSERT INTO user_activity_interest
             (user_id, activity_node_id, experience_level, is_favourite)
           VALUES ($1, $2, $3, $4)`,
          [userId, item.activity_node_id, item.experience_level, item.is_favourite ?? false],
        );
      }
    });
    await this.recomputeCompleteness(userId);
    await this.maybeCompleteOnboarding(userId);
    return this.getActivities(userId);
  }

  async getPreferences(userId: string) {
    const result = await this.database.query<{
      intensity: string;
      environment: string[];
      group_size_preference: string;
      social_intent: string;
      frequency: string;
      partner_preference: string;
      community_preference: string;
    }>(
      `SELECT intensity, environment, group_size_preference, social_intent, frequency,
              partner_preference, community_preference
         FROM user_training_preference WHERE user_id = $1`,
      [userId],
    );
    return (
      result.rows[0] ?? {
        intensity: 'any',
        environment: [],
        group_size_preference: 'any',
        social_intent: 'both',
        frequency: 'weekly',
        partner_preference: 'both',
        community_preference: 'both',
      }
    );
  }

  async setPreferences(userId: string, dto: TrainingPreferencesDto) {
    await this.database.query(
      `INSERT INTO user_training_preference
         (user_id, intensity, environment, group_size_preference, social_intent, frequency,
          partner_preference, community_preference)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (user_id) DO UPDATE
         SET intensity = EXCLUDED.intensity,
             environment = EXCLUDED.environment,
             group_size_preference = EXCLUDED.group_size_preference,
             social_intent = EXCLUDED.social_intent,
             frequency = EXCLUDED.frequency,
             partner_preference = EXCLUDED.partner_preference,
             community_preference = EXCLUDED.community_preference,
             updated_at = now()`,
      [
        userId,
        dto.intensity ?? 'any',
        dto.environment ?? [],
        dto.group_size_preference ?? 'any',
        dto.social_intent ?? 'both',
        dto.frequency ?? 'weekly',
        dto.partner_preference ?? 'both',
        dto.community_preference ?? 'both',
      ],
    );
    await this.recomputeCompleteness(userId);
    return this.getPreferences(userId);
  }

  private weekdayNumber(day: string): number {
    return (
      ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].indexOf(day) + 1
    );
  }

  private weekdayName(day: number): string {
    return (
      ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'][day - 1] ??
      'monday'
    );
  }

  async getAvailability(userId: string) {
    const result = await this.database.query<{
      id: string;
      weekday: number;
      start_local_time: string;
      end_local_time: string;
      timezone: string;
      kind: string;
      valid_from: string | null;
      valid_to: string | null;
    }>(
      `SELECT id, weekday,
              to_char(start_local_time, 'HH24:MI') AS start_local_time,
              to_char(end_local_time, 'HH24:MI') AS end_local_time,
              timezone, kind,
              to_char(valid_from, 'YYYY-MM-DD') AS valid_from,
              to_char(valid_to, 'YYYY-MM-DD') AS valid_to
         FROM availability_window
        WHERE user_id = $1
        ORDER BY weekday, start_local_time`,
      [userId],
    );
    return {
      data: result.rows.map((row) => ({
        ...row,
        weekday: this.weekdayName(row.weekday),
      })),
    };
  }

  async setAvailability(userId: string, dto: AvailabilityDto) {
    for (const window of dto.data) {
      this.ensureTimezone(window.timezone);
      if (window.end_local_time <= window.start_local_time) {
        throw Errors.validation([
          {
            field: 'data.end_local_time',
            code: 'invalid_value',
            message: 'must be after start_local_time',
          },
        ]);
      }
      if (window.valid_from && window.valid_to && window.valid_to < window.valid_from) {
        throw Errors.validation([
          {
            field: 'data.valid_to',
            code: 'invalid_value',
            message: 'must not be before valid_from',
          },
        ]);
      }
    }
    await this.database.transaction(async (client) => {
      await client.query('DELETE FROM availability_window WHERE user_id = $1', [userId]);
      for (const window of dto.data) {
        await client.query(
          `INSERT INTO availability_window
             (user_id, weekday, start_local_time, end_local_time, timezone, kind, valid_from, valid_to)
           VALUES ($1, $2, $3::time, $4::time, $5, $6, $7::date, $8::date)`,
          [
            userId,
            this.weekdayNumber(window.weekday),
            window.start_local_time,
            window.end_local_time,
            window.timezone,
            window.kind ?? 'recurring',
            window.valid_from ?? null,
            window.valid_to ?? null,
          ],
        );
      }
    });
    await this.recomputeCompleteness(userId);
    return this.getAvailability(userId);
  }

  async getFavouriteVenues(userId: string) {
    const result = await this.database.query<VenueRow>(
      `SELECT v.id, v.name, v.slug::text AS slug, v.venue_type, v.description, v.city,
              v.region, v.postal_code, v.country_code,
              ST_Y(v.location::geometry) AS latitude,
              ST_X(v.location::geometry) AS longitude,
              v.timezone, v.verification_status, v.claim_status,
              f.visibility AS favourite_visibility,
              COALESCE((
                SELECT json_agg(json_build_object(
                  'id', n.id, 'node_type', n.node_type, 'slug', n.slug::text,
                  'name', t.name, 'path', n.path, 'sort_order', n.sort_order, 'is_active', n.is_active
                ) ORDER BY n.sort_order)
                 FROM venue_activity va
                 JOIN activity_node n ON n.id = va.activity_node_id
                 LEFT JOIN activity_translation t ON t.activity_node_id = n.id AND t.locale = 'en'
                WHERE va.venue_id = v.id
              ), '[]'::json) AS activities
         FROM user_favourite_venue f
         JOIN venue v ON v.id = f.venue_id
        WHERE f.user_id = $1 AND v.is_active AND v.deleted_at IS NULL
        ORDER BY v.name`,
      [userId],
    );
    return {
      data: result.rows.map((row) => ({
        ...row,
        latitude: Number(row.latitude),
        longitude: Number(row.longitude),
        venue_type: row.venue_type,
        city: row.city ?? '',
        distance_band: null,
        favourite_visibility: row.favourite_visibility ?? 'private',
      })),
    };
  }

  async setFavouriteVenues(userId: string, dto: FavouriteVenuesDto) {
    const unique = [...new Set(dto.venue_ids)];
    const venues = await this.database.query<{ id: string }>(
      'SELECT id FROM venue WHERE id = ANY($1::uuid[]) AND is_active AND deleted_at IS NULL',
      [unique],
    );
    if (venues.rows.length !== unique.length) {
      throw Errors.validation([
        { field: 'venue_ids', code: 'invalid_value', message: 'contains an unknown venue' },
      ]);
    }
    const existing = await this.database.query<{ venue_id: string; visibility: string }>(
      'SELECT venue_id, visibility FROM user_favourite_venue WHERE user_id = $1',
      [userId],
    );
    const visibilityByVenue = new Map(
      existing.rows.map((row) => [row.venue_id, row.visibility]),
    );
    await this.database.transaction(async (client) => {
      await client.query('DELETE FROM user_favourite_venue WHERE user_id = $1', [userId]);
      for (const venueId of unique) {
        const visibility = dto.visibility ?? visibilityByVenue.get(venueId) ?? 'private';
        await client.query(
          `INSERT INTO user_favourite_venue (user_id, venue_id, visibility)
           VALUES ($1, $2, $3)`,
          [userId, venueId, visibility],
        );
      }
    });
    return this.getFavouriteVenues(userId);
  }
}
