import { Inject, Injectable } from '@nestjs/common';
import { Database, uuidv7, type AppConfig } from '@swolo/platform';
import { AuditService } from '../common/audit/audit.service.js';
import { Errors } from '../common/app-error.js';
import { clampLimit, decodeCursor, encodeCursor } from '../common/http/pagination.js';
import { NotificationsService } from '../common/notifications/notifications.service.js';
import { MediaService } from '../media/media.service.js';
import { ProfileSummaryService } from '../profiles/profile-summary.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { APP_CONFIG } from '../tokens.js';
import type {
  AvailabilityExceptionDto,
  AvailabilityReplaceDto,
  BookingCreateDto,
  BookingQueryDto,
  BookingRescheduleDto,
  BookingReviewDto,
  PageQueryDto,
  ProfessionalApplicationDto,
  ProfessionalDecisionDto,
  ProfessionalProfileUpdateDto,
  ProfessionalServiceCreateDto,
  ProfessionalServiceUpdateDto,
  QualificationDecisionDto,
  QualificationInputDto,
  SessionCreateDto,
  SessionQueryDto,
} from './dto.js';

interface ProfessionalRow {
  user_id: string;
  professional_name: string;
  headline: string | null;
  bio: string | null;
  specialities: string[];
  years_experience: number | null;
  operating_city: string | null;
  operating_country_code: string | null;
  business_name: string | null;
  business_email: string | null;
  business_phone: string | null;
  operating_areas: string[];
  status: string;
  status_reason: string | null;
  verified_at: Date | null;
  verified_until: Date | null;
  suspended_at: Date | null;
  revoked_at: Date | null;
  insurance_media_id: string | null;
  insurance_expires_on: Date | null;
  created_at: Date;
  username: string;
  display_name: string;
  avatar_media_id: string | null;
}

interface ServiceRow {
  id: string;
  user_id: string;
  activity_node_id: string;
  venue_id: string | null;
  product_id: string | null;
  title: string;
  description: string | null;
  kind: string;
  duration_minutes: number;
  capacity: number;
  cancellation_policy: string;
  beginner_friendly: boolean;
  experience_level: string;
  training_environment: string | null;
  photo_media_id: string | null;
  is_active: boolean;
  amount_minor: string | null;
  currency_code: string | null;
}

interface BookingRow {
  id: string;
  service_id: string;
  client_id: string;
  trainer_id: string;
  order_id: string | null;
  session_id: string | null;
  starts_at: Date;
  ends_at: Date;
  status: string;
  price_amount_minor: string;
  currency_code: string;
  cancellation_reason: string | null;
  client_note: string | null;
  waitlist_position: number | null;
  service_kind: string;
  created_at: Date;
}

function mapMoney(amount: string | number, currency: string) {
  return { amount_minor: Number(amount), currency };
}

function statusIsPublic(status: string, verifiedUntil: Date | null): boolean {
  return status === 'verified' && (!verifiedUntil || verifiedUntil > new Date());
}

@Injectable()
export class ProfessionalService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(Database) private readonly database: Database,
    @Inject(MediaService) private readonly media: MediaService,
    @Inject(ProfileSummaryService) private readonly profiles: ProfileSummaryService,
    @Inject(PaymentsService) private readonly payments: PaymentsService,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /**
   * Releases trainer time held by a booking that was never paid for. The
   * payment window is 30 minutes from creation; expired holds stop occupying
   * the trainer's calendar and their pending order is cancelled so a late
   * payment cannot settle against a released booking.
   */
  async sweepExpiredPaymentHolds(now: Date = new Date()): Promise<number> {
    const expired = await this.database.query<{
      id: string;
      client_id: string;
      trainer_id: string;
      session_id: string | null;
    }>(
      `UPDATE booking
          SET status = 'expired', cancelled_by = 'system',
              cancellation_reason = 'payment_window_expired', updated_at = now()
        WHERE status = 'pending_payment' AND payment_due_at <= $1
        RETURNING id, client_id, trainer_id, session_id`,
      [now.toISOString()],
    );
    if (expired.rows.length === 0) return 0;
    const ids = expired.rows.map((row) => row.id);
    await this.database.query(
      `UPDATE payment_order SET state = 'cancelled', updated_at = now()
        WHERE booking_id = ANY($1::uuid[]) AND state = 'pending'`,
      [ids],
    );
    for (const row of expired.rows) {
      await this.notifications.notify({
        recipientIds: [row.client_id, row.trainer_id],
        type: 'booking.payment_expired',
        subjectType: 'booking',
        subjectId: row.id,
        category: 'trainers',
        payload: {
          booking_id: row.id,
          ...(row.session_id ? { session_id: row.session_id } : {}),
        },
        preview: 'An unpaid booking hold was released',
      });
    }
    return expired.rows.length;
  }

  private async requireProfile(userId: string): Promise<ProfessionalRow> {
    const profile = await this.profileRow(userId);
    if (!profile) throw Errors.notFound('Professional profile not found');
    return profile;
  }

  private async profileRow(userId: string): Promise<ProfessionalRow | null> {
    const result = await this.database.query<ProfessionalRow>(
      `SELECT p.user_id, p.professional_name, p.headline, p.bio, p.specialities,
              p.years_experience, p.operating_city, p.operating_country_code,
              p.business_name, p.business_email, p.business_phone, p.operating_areas,
              p.status, p.status_reason, p.verified_at, p.verified_until,
              p.suspended_at, p.revoked_at, p.insurance_media_id,
              p.insurance_expires_on, p.created_at,
              pr.username, pr.display_name, pr.avatar_media_id
         FROM professional_profile p
         JOIN profile pr ON pr.user_id = p.user_id
        WHERE p.user_id = $1`,
      [userId],
    );
    return result.rows[0] ?? null;
  }

  private async activityNodes(ids: readonly string[]) {
    if (ids.length === 0) return [];
    const result = await this.database.query<{
      id: string;
      slug: string;
      path: string;
      node_type: string;
      name: string;
    }>(
      `SELECT n.id, n.slug::text, n.path, n.node_type,
              COALESCE(t.name, n.slug::text) AS name
         FROM activity_node n
         LEFT JOIN activity_translation t
           ON t.activity_node_id = n.id AND t.locale = 'en'
        WHERE n.id = ANY($1::uuid[]) AND n.is_active = true`,
      [ids],
    );
    return result.rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      path: row.path,
      node_type: row.node_type,
      name: row.name,
    }));
  }

  private async listPhotos(userId: string, requestOrigin: string) {
    const result = await this.database.query<{ id: string; media_id: string; position: number }>(
      `SELECT id, media_id, position FROM professional_photo
        WHERE user_id = $1 ORDER BY position`,
      [userId],
    );
    return Promise.all(
      result.rows.map(async (row) => ({
        id: row.id,
        position: row.position,
        url: await this.media.urlIfReady(row.media_id, requestOrigin),
      })),
    );
  }

  private async listQualifications(userId: string, requestOrigin: string, includeEvidence: boolean) {
    const result = await this.database.query<{
      id: string;
      title: string;
      issuer: string;
      issued_on: Date | null;
      expires_on: Date | null;
      evidence_media_id: string | null;
      status: string;
      reviewed_at: Date | null;
    }>(
      `SELECT id, title, issuer, issued_on, expires_on, evidence_media_id, status, reviewed_at
         FROM professional_qualification WHERE user_id = $1 ORDER BY created_at DESC`,
      [userId],
    );
    return Promise.all(
      result.rows.map(async (row) => ({
        id: row.id,
        title: row.title,
        issuer: row.issuer,
        issued_at: row.issued_on?.toISOString().slice(0, 10) ?? null,
        expires_at: row.expires_on?.toISOString().slice(0, 10) ?? null,
        status:
          row.expires_on && row.expires_on <= new Date() && row.status === 'verified'
            ? 'expired'
            : row.status,
        reviewed_at: row.reviewed_at?.toISOString() ?? null,
        ...(includeEvidence
          ? { evidence_url: await this.media.urlIfReady(row.evidence_media_id, requestOrigin) }
          : {}),
      })),
    );
  }

  private async serviceRows(userId: string): Promise<ServiceRow[]> {
    const result = await this.database.query<ServiceRow>(
      `SELECT s.id, s.user_id, s.activity_node_id, s.venue_id, s.product_id, s.title,
              s.description, s.kind, s.duration_minutes, s.capacity, s.cancellation_policy,
              s.beginner_friendly, s.experience_level, s.training_environment,
              s.photo_media_id, s.is_active, p.amount_minor::text,
              p.currency_code
         FROM professional_service s
         LEFT JOIN product p ON p.id = s.product_id
        WHERE s.user_id = $1
        ORDER BY s.created_at`,
      [userId],
    );
    return result.rows;
  }

  private async servicePayload(
    row: ServiceRow,
    requestOrigin: string,
    viewerId: string,
    platform?: 'ios' | 'android',
  ) {
    const activity = (await this.activityNodes([row.activity_node_id]))[0] ?? null;
    const rail = await this.payments.railForProduct(
      viewerId,
      'service',
      platform,
      row.user_id,
    );
    let venue: { id: string; name: string } | null = null;
    if (row.venue_id) {
      const result = await this.database.query<{ id: string; name: string }>(
        'SELECT id, name FROM venue WHERE id = $1',
        [row.venue_id],
      );
      venue = result.rows[0] ?? null;
    }
    return {
      id: row.id,
      trainer_id: row.user_id,
      kind: row.kind,
      activity_node_id: row.activity_node_id,
      activity,
      title: row.title,
      description: row.description,
      duration_minutes: row.duration_minutes,
      capacity: row.capacity,
      venue,
      price:
        row.amount_minor !== null && row.currency_code
          ? mapMoney(row.amount_minor, row.currency_code)
          : null,
      purchase_rail: rail,
      cancellation_policy: row.cancellation_policy,
      beginner_friendly: row.beginner_friendly,
      experience_level: row.experience_level,
      training_environment: row.training_environment,
      photo_url: await this.media.urlIfReady(row.photo_media_id, requestOrigin),
      is_active: row.is_active,
    };
  }

  private async communities(userId: string) {
    const clubs = await this.database.query<{
      id: string;
      slug: string;
      name: string;
      role: string;
      member_count: number;
    }>(
      `SELECT c.id, c.slug::text, c.name, m.role, c.member_count
         FROM club c JOIN club_member m ON m.club_id = c.id
        WHERE m.user_id = $1 AND m.status = 'active' AND m.role = 'owner'
          AND c.deleted_at IS NULL
        ORDER BY c.name`,
      [userId],
    );
    const crews = await this.database.query<{
      id: string;
      name: string;
      role: string;
      member_count: number;
    }>(
      `SELECT c.id, c.name, m.role, c.member_count
         FROM crew c JOIN crew_member m ON m.crew_id = c.id
        WHERE m.user_id = $1 AND m.status = 'active' AND m.role = 'leader'
          AND c.deleted_at IS NULL
        ORDER BY c.name`,
      [userId],
    );
    return { clubs: clubs.rows, crews: crews.rows };
  }

  private async upcomingSessions(userId: string) {
    const result = await this.database.query<{
      id: string;
      service_id: string;
      service_title: string;
      starts_at: Date;
      ends_at: Date;
      capacity: number;
      booked: string;
      venue_id: string | null;
    }>(
      `SELECT s.id, s.service_id, sv.title AS service_title, s.starts_at, s.ends_at,
              s.capacity, s.venue_id,
              (SELECT count(*)::text FROM booking b
                WHERE b.session_id = s.id AND b.status IN ('pending','confirmed')) AS booked
         FROM professional_session s
         JOIN professional_service sv ON sv.id = s.service_id
        WHERE s.trainer_id = $1 AND s.status = 'scheduled' AND s.starts_at > now()
        ORDER BY s.starts_at
        LIMIT 20`,
      [userId],
    );
    return result.rows.map((row) => ({
      id: row.id,
      service_id: row.service_id,
      service_title: row.service_title,
      starts_at: row.starts_at.toISOString(),
      ends_at: row.ends_at.toISOString(),
      capacity: row.capacity,
      booked: Number(row.booked),
      spaces_remaining: Math.max(0, row.capacity - Number(row.booked)),
      venue_id: row.venue_id,
    }));
  }

  private async profilePayload(
    profile: ProfessionalRow,
    requestOrigin: string,
    viewerId: string,
    includePrivate: boolean,
    platform?: 'ios' | 'android',
  ) {
    const [specialities, photos, qualifications, services, communities, sessions, reviews, recentReviews] =
      await Promise.all([
        this.activityNodes(profile.specialities),
        this.listPhotos(profile.user_id, requestOrigin),
        this.listQualifications(profile.user_id, requestOrigin, includePrivate),
        this.serviceRows(profile.user_id),
        this.communities(profile.user_id),
        this.upcomingSessions(profile.user_id),
        this.reviewSummary(profile.user_id),
        this.reviewList(profile.user_id, 5),
      ]);
    const servicePayloads = await Promise.all(
      services
        .filter((service) => includePrivate || service.is_active)
        .map((service) => this.servicePayload(service, requestOrigin, viewerId, platform)),
    );
    return {
      user_id: profile.user_id,
      username: profile.username,
      display_name: profile.display_name,
      professional_name: profile.professional_name,
      headline: profile.headline,
      bio: profile.bio,
      status: profile.status,
      status_reason: includePrivate ? profile.status_reason : null,
      verified: statusIsPublic(profile.status, profile.verified_until),
      verified_at: profile.verified_at?.toISOString() ?? null,
      verified_until: profile.verified_until?.toISOString() ?? null,
      verification_expired:
        profile.status === 'verified' &&
        profile.verified_until !== null &&
        profile.verified_until <= new Date(),
      experience_years: profile.years_experience,
      operating_city: profile.operating_city,
      operating_country_code: profile.operating_country_code,
      business_name: profile.business_name,
      operating_areas: profile.operating_areas,
      ...(includePrivate
        ? {
            business_email: profile.business_email,
            business_phone: profile.business_phone,
          }
        : {}),
      avatar_url: await this.media.urlIfReady(profile.avatar_media_id, requestOrigin),
      specialities,
      photos,
      qualifications,
      insurance_expires_on: includePrivate
        ? profile.insurance_expires_on?.toISOString().slice(0, 10) ?? null
        : null,
      services: servicePayloads,
      communities,
      upcoming_sessions: sessions,
      reviews,
      recent_reviews: recentReviews.data,
      created_at: profile.created_at.toISOString(),
    };
  }

  private async reviewSummary(userId: string) {
    const result = await this.database.query<{
      count: string;
      average: string | null;
    }>(
      `SELECT count(*)::text AS count, avg(r.rating)::text AS average
         FROM booking_review r
         JOIN booking b ON b.id = r.booking_id
        WHERE b.trainer_id = $1`,
      [userId],
    );
    const row = result.rows[0];
    return {
      count: Number(row?.count ?? 0),
      average: row?.average === null || row?.average === undefined ? null : Number(row.average),
    };
  }

  async apply(userId: string, dto: ProfessionalApplicationDto, requestOrigin: string) {
    if (!dto.professional_terms_accepted) {
      throw Errors.validation([
        {
          field: 'professional_terms_accepted',
          code: 'required',
          message: 'professional terms must be accepted',
        },
      ]);
    }
    const activities = await this.database.query<{ id: string }>(
      'SELECT id FROM activity_node WHERE id = ANY($1::uuid[]) AND is_active = true',
      [dto.specialities],
    );
    if (activities.rows.length !== new Set(dto.specialities).size) {
      throw Errors.validation([
        { field: 'specialities', code: 'invalid_value', message: 'contains an unknown activity' },
      ]);
    }
    if (dto.insurance_media_id && !(await this.media.ownsReadyMedia(userId, dto.insurance_media_id))) {
      throw Errors.validation([
        { field: 'insurance_media_id', code: 'invalid_value', message: 'media is not owned by you' },
      ]);
    }
    for (const qualification of dto.qualifications ?? []) {
      if (!(await this.media.ownsReadyMedia(userId, qualification.evidence_media_id))) {
        throw Errors.validation([
          {
            field: 'qualifications.evidence_media_id',
            code: 'invalid_value',
            message: 'evidence media is not owned by you',
          },
        ]);
      }
    }
    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO professional_profile
           (user_id, professional_name, headline, bio, specialities, years_experience,
            operating_city, operating_country_code, business_name, business_email,
            business_phone, operating_areas, status, insurance_media_id,
            insurance_expires_on, professional_terms_accepted_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'pending', $13, $14, now())
         ON CONFLICT (user_id) DO UPDATE
           SET professional_name = EXCLUDED.professional_name,
               headline = EXCLUDED.headline,
               bio = EXCLUDED.bio,
               specialities = EXCLUDED.specialities,
               years_experience = EXCLUDED.years_experience,
               operating_city = EXCLUDED.operating_city,
               operating_country_code = EXCLUDED.operating_country_code,
               business_name = EXCLUDED.business_name,
               business_email = EXCLUDED.business_email,
               business_phone = EXCLUDED.business_phone,
               operating_areas = EXCLUDED.operating_areas,
               insurance_media_id = EXCLUDED.insurance_media_id,
               insurance_expires_on = EXCLUDED.insurance_expires_on,
               professional_terms_accepted_at = now(),
               status = 'pending',
               status_reason = NULL,
               suspended_at = NULL,
               revoked_at = NULL,
               updated_at = now()`,
        [
          userId,
          dto.professional_name,
          dto.headline ?? null,
          dto.bio,
          dto.specialities,
          dto.experience_years,
          dto.operating_city ?? null,
          dto.operating_country_code,
          dto.business_name ?? null,
          dto.business_email ?? null,
          dto.business_phone ?? null,
          dto.operating_areas ?? [],
          dto.insurance_media_id ?? null,
          dto.insurance_expires_on ?? null,
        ],
      );
      for (const qualification of dto.qualifications ?? []) {
        await this.insertQualification(client, userId, qualification);
      }
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'professional.apply',
          targetType: 'professional_profile',
          targetId: userId,
          after: { name: dto.professional_name, specialities: dto.specialities.length },
        },
        client,
      );
    });
    return this.getMine(userId, requestOrigin);
  }

  private async insertQualification(
    client: { query: (text: string, values?: readonly unknown[]) => Promise<unknown> },
    userId: string,
    qualification: QualificationInputDto,
  ): Promise<void> {
    await client.query(
      `INSERT INTO professional_qualification
         (id, user_id, title, issuer, issued_on, expires_on, evidence_media_id, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')`,
      [
        uuidv7(),
        userId,
        qualification.title,
        qualification.issuer,
        qualification.issued_at ?? null,
        qualification.expires_at ?? null,
        qualification.evidence_media_id,
      ],
    );
  }

  async submitQualification(userId: string, dto: QualificationInputDto) {
    await this.requireProfile(userId);
    if (!(await this.media.ownsReadyMedia(userId, dto.evidence_media_id))) {
      throw Errors.validation([
        { field: 'evidence_media_id', code: 'invalid_value', message: 'media is not owned by you' },
      ]);
    }
    await this.database.transaction((client) => this.insertQualification(client, userId, dto));
    return { status: 'pending' };
  }

  async getMine(userId: string, requestOrigin: string) {
    const profile = await this.requireProfile(userId);
    return this.profilePayload(profile, requestOrigin, userId, true);
  }

  async getPublic(handle: string, viewerId: string, requestOrigin: string, platform?: string) {
    const result = await this.database.query<{ user_id: string }>(
      'SELECT user_id FROM profile WHERE username = $1',
      [handle],
    );
    const userId = result.rows[0]?.user_id;
    if (!userId) throw Errors.notFound('Trainer not found');
    const profile = await this.profileRow(userId);
    if (!profile) throw Errors.notFound('Trainer not found');
    const isOwner = viewerId === userId;
    if (!isOwner && !statusIsPublic(profile.status, profile.verified_until)) {
      throw Errors.notFound('Trainer not found');
    }
    return this.profilePayload(
      profile,
      requestOrigin,
      viewerId,
      isOwner,
      platform === 'ios' || platform === 'android' ? platform : undefined,
    );
  }

  async publicAvailability(handle: string, serviceId: string, days = 14) {
    const profile = await this.database.query<ProfessionalRow>(
      `SELECT p.user_id, p.professional_name, p.headline, p.bio, p.specialities,
              p.years_experience, p.operating_city, p.operating_country_code,
              p.business_name, p.business_email, p.business_phone, p.operating_areas,
              p.status, p.status_reason, p.verified_at, p.verified_until,
              p.suspended_at, p.revoked_at, p.insurance_media_id,
              p.insurance_expires_on, p.created_at,
              pr.username, pr.display_name, pr.avatar_media_id
         FROM professional_profile p JOIN profile pr ON pr.user_id = p.user_id
        WHERE pr.username = $1`,
      [handle],
    );
    const trainer = profile.rows[0];
    if (!trainer || !statusIsPublic(trainer.status, trainer.verified_until)) {
      throw Errors.notFound('Trainer not found');
    }
    const service = await this.database.query<{
      id: string;
      duration_minutes: number;
      kind: string;
    }>(
      `SELECT id, duration_minutes, kind FROM professional_service
        WHERE id = $1 AND user_id = $2 AND is_active = true`,
      [serviceId, trainer.user_id],
    );
    const selected = service.rows[0];
    if (!selected) throw Errors.notFound('Service not found');
    if (selected.kind !== 'one_to_one') {
      throw Errors.validation([
        {
          field: 'service_id',
          code: 'invalid_value',
          message: 'group services are booked from their scheduled sessions',
        },
      ]);
    }
    const result = await this.database.query<{
      starts_at: Date;
      ends_at: Date;
      timezone: string;
    }>(
      `SELECT slot AS starts_at,
              slot + ($2::int * interval '1 minute') AS ends_at,
              w.timezone
         FROM professional_availability w
         CROSS JOIN LATERAL (
           SELECT ((now() AT TIME ZONE w.timezone)::date + offset_days) AS local_date
             FROM generate_series(0, $3::int - 1) AS offset_days
         ) d
         CROSS JOIN LATERAL generate_series(
           (d.local_date + w.start_local_time) AT TIME ZONE w.timezone,
           ((d.local_date + w.end_local_time) AT TIME ZONE w.timezone)
             - ($2::int * interval '1 minute'),
           interval '30 minutes'
         ) AS slot
        WHERE w.user_id = $1
          AND EXTRACT(ISODOW FROM d.local_date) = w.weekday
          AND (w.valid_from IS NULL OR w.valid_from <= d.local_date)
          AND (w.valid_to IS NULL OR w.valid_to >= d.local_date)
          AND slot > now()
          AND NOT EXISTS (
            SELECT 1 FROM professional_availability_exception e
             WHERE e.user_id = w.user_id
               AND tstzrange(e.starts_at, e.ends_at, '[)')
                   && tstzrange(slot, slot + ($2::int * interval '1 minute'), '[)')
          )
          AND NOT EXISTS (
            SELECT 1 FROM booking b
             WHERE b.trainer_id = w.user_id
               AND b.status IN ('pending', 'confirmed')
               AND tstzrange(b.starts_at, b.ends_at, '[)')
                   && tstzrange(slot, slot + ($2::int * interval '1 minute'), '[)')
          )
          AND NOT EXISTS (
            SELECT 1 FROM professional_session s
             WHERE s.trainer_id = w.user_id
               AND s.status = 'scheduled'
               AND tstzrange(s.starts_at, s.ends_at, '[)')
                   && tstzrange(slot, slot + ($2::int * interval '1 minute'), '[)')
          )
        ORDER BY slot
        LIMIT 200`,
      [trainer.user_id, selected.duration_minutes, days],
    );
    return {
      service_id: serviceId,
      duration_minutes: selected.duration_minutes,
      data: result.rows.map((row) => ({
        starts_at: row.starts_at.toISOString(),
        ends_at: row.ends_at.toISOString(),
        timezone: row.timezone,
      })),
    };
  }

  async updateProfile(
    userId: string,
    dto: ProfessionalProfileUpdateDto,
    requestOrigin: string,
  ) {
    await this.requireProfile(userId);
    if (dto.specialities) {
      const activities = await this.database.query<{ id: string }>(
        'SELECT id FROM activity_node WHERE id = ANY($1::uuid[]) AND is_active = true',
        [dto.specialities],
      );
      if (activities.rows.length !== new Set(dto.specialities).size) {
        throw Errors.validation([
          { field: 'specialities', code: 'invalid_value', message: 'contains an unknown activity' },
        ]);
      }
    }
    await this.database.query(
      `UPDATE professional_profile
          SET professional_name = COALESCE($2, professional_name),
              headline = COALESCE($3, headline),
              bio = COALESCE($4, bio),
              specialities = COALESCE($5, specialities),
              years_experience = COALESCE($6, years_experience),
              operating_city = COALESCE($7, operating_city),
              operating_country_code = COALESCE($8, operating_country_code),
              business_name = COALESCE($9, business_name),
              business_email = COALESCE($10, business_email),
              business_phone = COALESCE($11, business_phone),
              operating_areas = COALESCE($12, operating_areas),
              updated_at = now()
        WHERE user_id = $1`,
      [
        userId,
        dto.professional_name ?? null,
        dto.headline ?? null,
        dto.bio ?? null,
        dto.specialities ?? null,
        dto.experience_years ?? null,
        dto.operating_city ?? null,
        dto.operating_country_code ?? null,
        dto.business_name ?? null,
        dto.business_email ?? null,
        dto.business_phone ?? null,
        dto.operating_areas ?? null,
      ],
    );
    return this.getMine(userId, requestOrigin);
  }

  async addPhoto(userId: string, mediaId: string, requestOrigin: string) {
    await this.requireProfile(userId);
    if (!(await this.media.ownsReadyMedia(userId, mediaId))) {
      throw Errors.validation([
        { field: 'media_id', code: 'invalid_value', message: 'media is not owned by you' },
      ]);
    }
    const position = await this.database.query<{ next: number | null }>(
      `SELECT min(candidate) AS next
         FROM generate_series(0, 9) candidate
        WHERE NOT EXISTS (
          SELECT 1 FROM professional_photo
           WHERE user_id = $1 AND position = candidate
        )`,
      [userId],
    );
    const next = position.rows[0]?.next;
    if (next === null || next === undefined) {
      throw Errors.conflict('photo_limit', 'A professional profile can have at most 10 photos');
    }
    await this.database.query(
      `INSERT INTO professional_photo (id, user_id, media_id, position)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, media_id) DO NOTHING`,
      [uuidv7(), userId, mediaId, next],
    );
    return { data: await this.listPhotos(userId, requestOrigin) };
  }

  async removePhoto(userId: string, photoId: string) {
    await this.requireProfile(userId);
    await this.database.query('DELETE FROM professional_photo WHERE id = $1 AND user_id = $2', [
      photoId,
      userId,
    ]);
  }

  async listMyServices(userId: string, requestOrigin: string, platform?: string) {
    await this.requireProfile(userId);
    const rows = await this.serviceRows(userId);
    return {
      data: await Promise.all(
        rows.map((row) =>
          this.servicePayload(
            row,
            requestOrigin,
            userId,
            platform === 'ios' || platform === 'android' ? platform : undefined,
          ),
        ),
      ),
    };
  }

  async createService(
    userId: string,
    dto: ProfessionalServiceCreateDto,
    requestOrigin: string,
    platform?: string,
  ) {
    await this.requireProfile(userId);
    await this.validateServiceReferences(userId, dto);
    if (dto.kind === 'one_to_one' && dto.capacity !== 1) {
      throw Errors.validation([
        {
          field: 'capacity',
          code: 'invalid_value',
          message: 'one-to-one services must have a capacity of 1',
        },
      ]);
    }
    if (dto.kind !== 'one_to_one' && dto.capacity < 2) {
      throw Errors.validation([
        {
          field: 'capacity',
          code: 'invalid_value',
          message: 'group services must allow at least 2 participants',
        },
      ]);
    }
    const serviceId = uuidv7();
    const productId = uuidv7();
    const amount = dto.price?.amount_minor ?? 0;
    const currency = dto.price?.currency ?? 'GBP';
    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO product
           (id, owner_type, owner_id, kind, name, amount_minor, currency_code, is_active)
         VALUES ($1, 'service', $2, 'service', $3, $4, $5, true)`,
        [productId, serviceId, dto.title, amount, currency],
      );
      await client.query(
        `INSERT INTO professional_service
           (id, user_id, activity_node_id, venue_id, product_id, title, description, kind,
            duration_minutes, capacity, cancellation_policy, beginner_friendly,
            experience_level, training_environment, photo_media_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          serviceId,
          userId,
          dto.activity_node_id,
          dto.venue_id ?? null,
          productId,
          dto.title,
          dto.description ?? null,
          dto.kind,
          dto.duration_minutes,
          dto.capacity,
          dto.cancellation_policy,
          dto.beginner_friendly ?? false,
          dto.experience_level ?? 'all_levels',
          dto.training_environment ?? null,
          dto.photo_media_id ?? null,
        ],
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'professional.service.create',
          targetType: 'professional_service',
          targetId: serviceId,
          after: { kind: dto.kind, amount_minor: amount, currency },
        },
        client,
      );
    });
    const rows = await this.serviceRows(userId);
    const row = rows.find((candidate) => candidate.id === serviceId);
    if (!row) throw new Error('Service create returned no row');
    return this.servicePayload(
      row,
      requestOrigin,
      userId,
      platform === 'ios' || platform === 'android' ? platform : undefined,
    );
  }

  async updateService(
    userId: string,
    serviceId: string,
    dto: ProfessionalServiceUpdateDto,
    requestOrigin: string,
  ) {
    const existing = await this.database.query<ServiceRow>(
      `SELECT s.id, s.user_id, s.activity_node_id, s.venue_id, s.product_id, s.title,
              s.description, s.kind, s.duration_minutes, s.capacity, s.cancellation_policy,
              s.beginner_friendly, s.experience_level, s.training_environment,
              s.photo_media_id, s.is_active, p.amount_minor::text, p.currency_code
         FROM professional_service s LEFT JOIN product p ON p.id = s.product_id
        WHERE s.id = $1 AND s.user_id = $2`,
      [serviceId, userId],
    );
    const row = existing.rows[0];
    if (!row) throw Errors.notFound('Service not found');
    await this.validateServiceReferences(userId, dto);
    await this.database.transaction(async (client) => {
      await client.query(
        `UPDATE professional_service
            SET kind = COALESCE($3, kind),
                activity_node_id = COALESCE($4, activity_node_id),
                venue_id = COALESCE($5, venue_id),
                title = COALESCE($6, title),
                description = COALESCE($7, description),
                duration_minutes = COALESCE($8, duration_minutes),
                capacity = COALESCE($9, capacity),
                cancellation_policy = COALESCE($10, cancellation_policy),
                beginner_friendly = COALESCE($11, beginner_friendly),
                experience_level = COALESCE($12, experience_level),
                training_environment = COALESCE($13, training_environment),
                photo_media_id = COALESCE($14, photo_media_id),
                is_active = COALESCE($15, is_active),
                updated_at = now()
          WHERE id = $1 AND user_id = $2`,
        [
          serviceId,
          userId,
          dto.kind ?? null,
          dto.activity_node_id ?? null,
          dto.venue_id ?? null,
          dto.title ?? null,
          dto.description ?? null,
          dto.duration_minutes ?? null,
          dto.capacity ?? null,
          dto.cancellation_policy ?? null,
          dto.beginner_friendly ?? null,
          dto.experience_level ?? null,
          dto.training_environment ?? null,
          dto.photo_media_id ?? null,
          dto.is_active ?? null,
        ],
      );
      if (row.product_id) {
        await client.query(
          `UPDATE product
              SET name = COALESCE($2, name),
                  amount_minor = COALESCE($3, amount_minor),
                  currency_code = COALESCE($4, currency_code),
                  is_active = COALESCE($5, is_active),
                  updated_at = now()
            WHERE id = $1`,
          [
            row.product_id,
            dto.title ?? null,
            dto.price?.amount_minor ?? null,
            dto.price?.currency ?? null,
            dto.is_active ?? null,
          ],
        );
      }
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'professional.service.update',
          targetType: 'professional_service',
          targetId: serviceId,
          after: dto,
        },
        client,
      );
    });
    const rows = await this.serviceRows(userId);
    const updated = rows.find((candidate) => candidate.id === serviceId);
    if (!updated) throw new Error('Service update returned no row');
    return this.servicePayload(updated, requestOrigin, userId);
  }

  async deleteService(userId: string, serviceId: string) {
    await this.database.transaction(async (client) => {
      const updated = await client.query(
        `UPDATE professional_service
            SET is_active = false, updated_at = now()
          WHERE id = $1 AND user_id = $2
          RETURNING product_id`,
        [serviceId, userId],
      );
      const productId = (updated.rows[0] as { product_id: string | null } | undefined)?.product_id;
      if (!updated.rows[0]) throw Errors.notFound('Service not found');
      if (productId) {
        await client.query('UPDATE product SET is_active = false, updated_at = now() WHERE id = $1', [
          productId,
        ]);
      }
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'professional.service.delete',
          targetType: 'professional_service',
          targetId: serviceId,
        },
        client,
      );
    });
  }

  private async validateServiceReferences(
    userId: string,
    dto: ProfessionalServiceCreateDto | ProfessionalServiceUpdateDto,
  ): Promise<void> {
    if (dto.activity_node_id) {
      const activity = await this.database.query(
        'SELECT 1 FROM activity_node WHERE id = $1 AND is_active = true',
        [dto.activity_node_id],
      );
      if (!activity.rows[0]) {
        throw Errors.validation([
          { field: 'activity_node_id', code: 'invalid_value', message: 'unknown activity' },
        ]);
      }
    }
    if (dto.venue_id) {
      const venue = await this.database.query('SELECT 1 FROM venue WHERE id = $1', [dto.venue_id]);
      if (!venue.rows[0]) {
        throw Errors.validation([
          { field: 'venue_id', code: 'invalid_value', message: 'unknown venue' },
        ]);
      }
    }
    if (dto.photo_media_id && !(await this.media.ownsReadyMedia(userId, dto.photo_media_id))) {
      throw Errors.validation([
        { field: 'photo_media_id', code: 'invalid_value', message: 'media is not owned by you' },
      ]);
    }
  }

  async getAvailability(userId: string) {
    await this.requireProfile(userId);
    const [windows, exceptions] = await Promise.all([
      this.database.query<{
        id: string;
        weekday: number;
        start_local_time: string;
        end_local_time: string;
        timezone: string;
        valid_from: Date | null;
        valid_to: Date | null;
      }>(
        `SELECT id, weekday, start_local_time::text, end_local_time::text, timezone,
                valid_from, valid_to
           FROM professional_availability WHERE user_id = $1
          ORDER BY weekday, start_local_time`,
        [userId],
      ),
      this.database.query<{
        id: string;
        starts_at: Date;
        ends_at: Date;
        reason: string | null;
      }>(
        `SELECT id, starts_at, ends_at, reason FROM professional_availability_exception
          WHERE user_id = $1 AND ends_at > now() ORDER BY starts_at`,
        [userId],
      ),
    ]);
    return {
      data: windows.rows.map((row) => ({
        id: row.id,
        weekday: row.weekday,
        start_local_time: row.start_local_time.slice(0, 5),
        end_local_time: row.end_local_time.slice(0, 5),
        timezone: row.timezone,
        valid_from: row.valid_from?.toISOString().slice(0, 10) ?? null,
        valid_to: row.valid_to?.toISOString().slice(0, 10) ?? null,
      })),
      exceptions: exceptions.rows.map((row) => ({
        id: row.id,
        starts_at: row.starts_at.toISOString(),
        ends_at: row.ends_at.toISOString(),
        reason: row.reason,
      })),
    };
  }

  async replaceAvailability(userId: string, dto: AvailabilityReplaceDto) {
    await this.requireProfile(userId);
    const seen = new Map<string, { start: number; end: number }>();
    for (const window of dto.windows) {
      try {
        new Intl.DateTimeFormat('en-GB', { timeZone: window.timezone }).format(new Date());
      } catch {
        throw Errors.validation([
          { field: 'windows.timezone', code: 'invalid_value', message: 'unknown timezone' },
        ]);
      }
      const start = Number(window.start_local_time.slice(0, 2)) * 60 + Number(window.start_local_time.slice(3));
      const end = Number(window.end_local_time.slice(0, 2)) * 60 + Number(window.end_local_time.slice(3));
      if (end <= start) {
        throw Errors.validation([
          {
            field: 'windows.end_local_time',
            code: 'invalid_value',
            message: 'must be after the start time',
          },
        ]);
      }
      const key = `${String(window.weekday)}:${window.timezone}`;
      const previous = seen.get(key);
      if (previous && start < previous.end && end > previous.start) {
        throw Errors.validation([
          { field: 'windows', code: 'invalid_value', message: 'availability windows overlap' },
        ]);
      }
      seen.set(key, { start, end });
    }
    await this.database.transaction(async (client) => {
      await client.query('DELETE FROM professional_availability WHERE user_id = $1', [userId]);
      for (const window of dto.windows) {
        await client.query(
          `INSERT INTO professional_availability
             (id, user_id, weekday, start_local_time, end_local_time, timezone, valid_from, valid_to)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            uuidv7(),
            userId,
            window.weekday,
            window.start_local_time,
            window.end_local_time,
            window.timezone,
            window.valid_from ?? null,
            window.valid_to ?? null,
          ],
        );
      }
    });
    return this.getAvailability(userId);
  }

  async addAvailabilityException(userId: string, dto: AvailabilityExceptionDto) {
    await this.requireProfile(userId);
    if (new Date(dto.ends_at) <= new Date(dto.starts_at)) {
      throw Errors.validation([
        { field: 'ends_at', code: 'invalid_value', message: 'must be after starts_at' },
      ]);
    }
    await this.database.query(
      `INSERT INTO professional_availability_exception
         (id, user_id, starts_at, ends_at, reason)
       VALUES ($1, $2, $3, $4, $5)`,
      [uuidv7(), userId, dto.starts_at, dto.ends_at, dto.reason ?? null],
    );
    return this.getAvailability(userId);
  }

  async deleteAvailabilityException(userId: string, exceptionId: string) {
    await this.database.query(
      'DELETE FROM professional_availability_exception WHERE id = $1 AND user_id = $2',
      [exceptionId, userId],
    );
  }

  private async assertAvailable(userId: string, startsAt: Date, endsAt: Date): Promise<void> {
    if (startsAt <= new Date()) {
      throw Errors.validation([
        { field: 'starts_at', code: 'invalid_value', message: 'must be in the future' },
      ]);
    }
    const exception = await this.database.query(
      `SELECT 1 FROM professional_availability_exception
        WHERE user_id = $1 AND tstzrange(starts_at, ends_at, '[)') && tstzrange($2, $3, '[)')`,
      [userId, startsAt.toISOString(), endsAt.toISOString()],
    );
    if (exception.rows[0]) {
      throw Errors.conflict('unavailable', 'The trainer is unavailable at that time');
    }
    const window = await this.database.query(
      `SELECT 1 FROM professional_availability
        WHERE user_id = $1
          AND weekday = EXTRACT(ISODOW FROM $2::timestamptz AT TIME ZONE timezone)
          AND ($2::timestamptz AT TIME ZONE timezone)::time >= start_local_time
          AND ($3::timestamptz AT TIME ZONE timezone)::time <= end_local_time
          AND (valid_from IS NULL OR valid_from <= ($2::timestamptz AT TIME ZONE timezone)::date)
          AND (valid_to IS NULL OR valid_to >= ($2::timestamptz AT TIME ZONE timezone)::date)`,
      [userId, startsAt.toISOString(), endsAt.toISOString()],
    );
    if (!window.rows[0]) {
      throw Errors.conflict('outside_availability', 'That time is outside the trainer availability');
    }
  }

  async createSessions(userId: string, dto: SessionCreateDto) {
    await this.requireProfile(userId);
    const services = await this.database.query<{
      id: string;
      duration_minutes: number;
      capacity: number;
      kind: string;
      venue_id: string | null;
    }>(
      `SELECT id, duration_minutes, capacity, kind, venue_id
         FROM professional_service WHERE id = $1 AND user_id = $2 AND is_active = true`,
      [dto.service_id, userId],
    );
    const service = services.rows[0];
    if (!service) throw Errors.notFound('Service not found');
    if (service.kind === 'one_to_one') {
      throw Errors.validation([
        { field: 'service_id', code: 'invalid_value', message: 'one-to-one services are booked directly' },
      ]);
    }
    if ((dto.capacity ?? service.capacity) > service.capacity) {
      throw Errors.validation([
        {
          field: 'capacity',
          code: 'invalid_value',
          message: 'session capacity cannot exceed the service capacity',
        },
      ]);
    }
    const starts = new Date(dto.starts_at);
    const count = dto.recurrence === 'weekly' ? dto.repeat_weeks ?? 1 : 1;
    const seriesId = count > 1 ? uuidv7() : null;
    const created: string[] = [];
    await this.database.transaction(async (client) => {
      for (let index = 0; index < count; index += 1) {
        const start = new Date(starts.getTime() + index * 7 * 86_400_000);
        const end = new Date(start.getTime() + service.duration_minutes * 60_000);
        await this.assertAvailable(userId, start, end);
        const id = uuidv7();
        await client.query(
          `INSERT INTO professional_session
             (id, service_id, trainer_id, venue_id, series_id, starts_at, ends_at, capacity)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            id,
            service.id,
            userId,
            service.venue_id,
            seriesId,
            start.toISOString(),
            end.toISOString(),
            dto.capacity ?? service.capacity,
          ],
        );
        created.push(id);
      }
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'professional.session.create',
          targetType: 'professional_service',
          targetId: service.id,
          after: { sessions: created.length, series_id: seriesId },
        },
        client,
      );
    });
    return this.listSessions({ service_id: dto.service_id });
  }

  async listSessions(query: SessionQueryDto) {
    const limit = clampLimit(query.limit, 50);
    const cursor = decodeCursor(query.cursor, 2);
    const values: unknown[] = [limit + 1];
    const filters: string[] = [];
    if (query.service_id) {
      values.push(query.service_id);
      filters.push(`AND s.service_id = $${String(values.length)}`);
    }
    if (query.trainer_id) {
      values.push(query.trainer_id);
      filters.push(`AND s.trainer_id = $${String(values.length)}`);
    }
    filters.push(`AND s.starts_at > ${query.from ? `$${String(values.push(query.from))}` : 'now()'}`);
    if (cursor) {
      values.push(cursor[0], cursor[1]);
      filters.push(
        `AND (s.starts_at, s.id) > ($${String(values.length - 1)}::timestamptz, $${String(values.length)}::uuid)`,
      );
    }
    const result = await this.database.query<{
      id: string;
      service_id: string;
      trainer_id: string;
      venue_id: string | null;
      starts_at: Date;
      ends_at: Date;
      capacity: number;
      booked: string;
      service_title: string;
      professional_name: string;
      amount_minor: string | null;
      currency_code: string | null;
    }>(
      `SELECT s.id, s.service_id, s.trainer_id, s.venue_id, s.starts_at, s.ends_at,
              s.capacity, sv.title AS service_title, p.professional_name,
              pr.amount_minor::text, pr.currency_code,
              (SELECT count(*)::text FROM booking b
                WHERE b.session_id = s.id AND b.status IN ('pending','confirmed')) AS booked
         FROM professional_session s
         JOIN professional_service sv ON sv.id = s.service_id
         JOIN professional_profile p ON p.user_id = s.trainer_id
         LEFT JOIN product pr ON pr.id = sv.product_id
        WHERE s.status = 'scheduled' ${filters.join(' ')}
        ORDER BY s.starts_at, s.id
        LIMIT $1`,
      values,
    );
    const rows = result.rows.slice(0, limit);
    return {
      data: rows.map((row) => ({
        id: row.id,
        service_id: row.service_id,
        trainer_id: row.trainer_id,
        service_title: row.service_title,
        professional_name: row.professional_name,
        venue_id: row.venue_id,
        starts_at: row.starts_at.toISOString(),
        ends_at: row.ends_at.toISOString(),
        capacity: row.capacity,
        booked: Number(row.booked),
        spaces_remaining: Math.max(0, row.capacity - Number(row.booked)),
        price:
          row.amount_minor !== null && row.currency_code
            ? mapMoney(row.amount_minor, row.currency_code)
            : null,
      })),
      page: {
        next_cursor:
          rows.length > 0
            ? encodeCursor([
                rows[rows.length - 1]!.starts_at.toISOString(),
                rows[rows.length - 1]!.id,
              ])
            : null,
        has_more: result.rows.length > limit,
        limit,
      },
    };
  }

  async cancelSession(userId: string, sessionId: string, reason: string) {
    await this.database.transaction(async (client) => {
      const session = await client.query<{
        id: string;
        starts_at: Date;
        service_id: string;
        trainer_id: string;
        status: string;
      }>(
        `SELECT id, starts_at, service_id, trainer_id, status FROM professional_session
          WHERE id = $1 AND trainer_id = $2 FOR UPDATE`,
        [sessionId, userId],
      );
      const row = session.rows[0];
      if (!row) throw Errors.notFound('Session not found');
      if (row.status !== 'cancelled' && row.starts_at <= new Date()) {
        throw Errors.conflict('session_started', 'This session has already started');
      }
      await client.query(
        `UPDATE professional_session
            SET status = 'cancelled', cancellation_reason = $2, updated_at = now()
          WHERE id = $1`,
        [sessionId, reason],
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'professional.session.cancel',
          targetType: 'professional_session',
          targetId: sessionId,
          after: { reason },
        },
        client,
      );
    });

    // The session is now closed to new bookings. Refund each paid participant
    // and cancel their booking; if a provider refund fails, the endpoint fails
    // and can be retried because the session is already durably cancelled.
    const bookings = await this.database.query<{
      id: string;
      client_id: string;
      order_id: string | null;
      price_amount_minor: string;
      status: string;
    }>(
      `SELECT id, client_id, order_id, price_amount_minor::text, status
         FROM booking
        WHERE session_id = $1
          AND status IN ('pending_payment','pending','confirmed','waitlisted')
        ORDER BY created_at, id`,
      [sessionId],
    );
    for (const booking of bookings.rows) {
      if (booking.order_id) {
        const payment = await this.database.query<{ id: string }>(
          `SELECT id FROM payment
            WHERE order_id = $1 AND state = 'captured'
            ORDER BY created_at DESC LIMIT 1`,
          [booking.order_id],
        );
        if (payment.rows[0]) {
          await this.payments.refund(userId, payment.rows[0].id, {
            amount_minor: Number(booking.price_amount_minor),
            reason: `Class cancelled: ${reason}`,
          });
        } else {
          await this.database.query(
            `UPDATE payment_order SET state = 'cancelled', updated_at = now()
              WHERE id = $1 AND state = 'pending'`,
            [booking.order_id],
          );
        }
      }
      await this.database.query(
        `UPDATE booking
            SET status = 'cancelled', cancelled_by = 'trainer',
                cancellation_reason = $2, updated_at = now()
          WHERE id = $1
            AND status IN ('pending_payment','pending','confirmed','waitlisted')`,
        [booking.id, reason],
      );
      await this.notifications.notify({
        recipientIds: [booking.client_id],
        type: 'booking.cancelled',
        subjectType: 'booking',
        subjectId: booking.id,
        category: 'trainers',
        payload: { session_id: sessionId, reason },
        preview: 'A class was cancelled by the trainer',
      });
    }
  }

  async searchTrainers(
    query: {
      cursor?: string;
      limit?: number;
      q?: string;
      activity_node_id?: string;
      service_kind?: string;
      max_price_minor?: number;
      beginner_friendly?: boolean;
      experience_level?: string;
      city?: string;
      country_code?: string;
      venue_id?: string;
    },
    viewerId: string,
    requestOrigin: string,
    platform?: string,
  ) {
    const limit = clampLimit(query.limit, 20);
    const cursor = decodeCursor(query.cursor, 2);
    const values: unknown[] = [limit + 1];
    const filters = [
      "p.status = 'verified'",
      '(p.verified_until IS NULL OR p.verified_until > now())',
    ];
    if (cursor) {
      values.push(cursor[0], cursor[1]);
      filters.push(
        `(lower(p.professional_name), p.user_id) > ($${String(values.length - 1)}, $${String(values.length)}::uuid)`,
      );
    }
    if (query.q) {
      values.push(`%${query.q}%`);
      filters.push(`(p.professional_name ILIKE $${String(values.length)} OR p.bio ILIKE $${String(values.length)})`);
    }
    if (query.activity_node_id) {
      values.push(query.activity_node_id);
      filters.push(
        `(EXISTS (
            SELECT 1 FROM unnest(p.specialities) speciality
             WHERE speciality = $${String(values.length)}::uuid::text
          ) OR EXISTS (
            SELECT 1 FROM professional_service s2
             WHERE s2.user_id = p.user_id AND s2.is_active
               AND s2.activity_node_id = $${String(values.length)}::uuid
          ))`,
      );
    }
    if (query.service_kind || query.max_price_minor !== undefined || query.beginner_friendly || query.experience_level || query.venue_id) {
      const serviceFilters = ['s.user_id = p.user_id', 's.is_active'];
      if (query.service_kind) {
        values.push(query.service_kind);
        serviceFilters.push(`s.kind = $${String(values.length)}`);
      }
      if (query.max_price_minor !== undefined) {
        values.push(query.max_price_minor);
        serviceFilters.push(`pr.amount_minor <= $${String(values.length)}`);
      }
      if (query.beginner_friendly !== undefined) {
        values.push(query.beginner_friendly);
        serviceFilters.push(`s.beginner_friendly = $${String(values.length)}`);
      }
      if (query.experience_level) {
        values.push(query.experience_level);
        serviceFilters.push(`s.experience_level = $${String(values.length)}`);
      }
      if (query.venue_id) {
        values.push(query.venue_id);
        serviceFilters.push(`s.venue_id = $${String(values.length)}`);
      }
      filters.push(
        `EXISTS (SELECT 1 FROM professional_service s LEFT JOIN product pr ON pr.id = s.product_id WHERE ${serviceFilters.join(' AND ')})`,
      );
    }
    if (query.city) {
      values.push(query.city);
      filters.push(`p.operating_city ILIKE $${String(values.length)}`);
    }
    if (query.country_code) {
      values.push(query.country_code);
      filters.push(`p.operating_country_code = $${String(values.length)}`);
    }
    const result = await this.database.query<ProfessionalRow>(
      `SELECT p.user_id, p.professional_name, p.headline, p.bio, p.specialities,
              p.years_experience, p.operating_city, p.operating_country_code,
              p.business_name, p.business_email, p.business_phone, p.operating_areas,
              p.status, p.status_reason, p.verified_at, p.verified_until,
              p.suspended_at, p.revoked_at, p.insurance_media_id,
              p.insurance_expires_on, p.created_at,
              pr.username, pr.display_name, pr.avatar_media_id
         FROM professional_profile p JOIN profile pr ON pr.user_id = p.user_id
        WHERE ${filters.join(' AND ')}
        ORDER BY lower(p.professional_name), p.user_id
        LIMIT $1`,
      values,
    );
    const rows = result.rows.slice(0, limit);
    const data = await Promise.all(
      rows.map((row) =>
        this.profilePayload(
          row,
          requestOrigin,
          viewerId,
          false,
          platform === 'ios' || platform === 'android' ? platform : undefined,
        ),
      ),
    );
    return {
      data,
      page: {
        next_cursor:
          rows.length > 0
            ? encodeCursor([rows[rows.length - 1]!.professional_name.toLowerCase(), rows[rows.length - 1]!.user_id])
            : null,
        has_more: result.rows.length > limit,
        limit,
      },
    };
  }

  async listBookings(userId: string, query: BookingQueryDto, requestOrigin: string) {
    const limit = clampLimit(query.limit, 50);
    const cursor = decodeCursor(query.cursor, 2);
    const role = query.role ?? 'client';
    const values: unknown[] = [userId, limit + 1];
    const filters: string[] = [];
    if (role === 'client') filters.push('b.client_id = $1');
    else filters.push('b.trainer_id = $1');
    if (query.scope === 'upcoming') filters.push('b.starts_at >= now()');
    if (query.scope === 'past') filters.push('b.starts_at < now()');
    if (cursor) {
      values.push(cursor[0], cursor[1]);
      filters.push(
        `(b.starts_at, b.id) < ($${String(values.length - 1)}::timestamptz, $${String(values.length)}::uuid)`,
      );
    }
    const result = await this.database.query<BookingRow>(
      `SELECT b.id, b.service_id, b.client_id, b.trainer_id, b.order_id, b.session_id,
              b.starts_at, b.ends_at, b.status, b.price_amount_minor::text,
              b.currency_code, b.cancellation_reason, b.client_note,
              b.waitlist_position, b.service_kind, b.created_at
         FROM booking b
        WHERE ${filters.join(' AND ')}
        ORDER BY b.starts_at DESC, b.id DESC
        LIMIT $2`,
      values,
    );
    const rows = result.rows.slice(0, limit);
    return {
      data: await Promise.all(rows.map((row) => this.bookingPayload(row, requestOrigin))),
      page: {
        next_cursor:
          rows.length > 0
            ? encodeCursor([
                rows[rows.length - 1]!.starts_at.toISOString(),
                rows[rows.length - 1]!.id,
              ])
            : null,
        has_more: result.rows.length > limit,
        limit,
      },
    };
  }

  private async bookingPayload(row: BookingRow, requestOrigin: string) {
    const summaries = await this.profiles.summaries(
      [row.trainer_id, row.client_id],
      requestOrigin,
    );
    return {
      id: row.id,
      service_id: row.service_id,
      session_id: row.session_id,
      trainer: summaries.get(row.trainer_id) ?? null,
      client: summaries.get(row.client_id) ?? null,
      starts_at: row.starts_at.toISOString(),
      ends_at: row.ends_at.toISOString(),
      status: row.status,
      price: mapMoney(row.price_amount_minor, row.currency_code),
      order_id: row.order_id,
      service_kind: row.service_kind,
      waitlist_position: row.waitlist_position,
      client_note: row.client_note,
      cancellation_reason: row.cancellation_reason,
      created_at: row.created_at.toISOString(),
    };
  }

  async createBooking(
    userId: string,
    dto: BookingCreateDto,
    requestOrigin: string,
    platform?: string,
  ) {
    const serviceResult = await this.database.query<ServiceRow & { status: string; verified_until: Date | null; product_id: string | null }>(
      `SELECT s.id, s.user_id, s.activity_node_id, s.venue_id, s.product_id, s.title,
              s.description, s.kind, s.duration_minutes, s.capacity, s.cancellation_policy,
              s.beginner_friendly, s.experience_level, s.training_environment,
              s.photo_media_id, s.is_active, p.amount_minor::text, p.currency_code,
              prof.status, prof.verified_until
         FROM professional_service s
         JOIN product p ON p.id = s.product_id
         JOIN professional_profile prof ON prof.user_id = s.user_id
        WHERE s.id = $1 AND s.is_active = true`,
      [dto.service_id],
    );
    const service = serviceResult.rows[0];
    if (!service) throw Errors.notFound('Service not found');
    if (service.user_id === userId) throw Errors.forbidden('You cannot book your own service');
    if (!statusIsPublic(service.status, service.verified_until)) {
      throw Errors.conflict('trainer_unavailable', 'This trainer is not currently accepting bookings');
    }
    const blocked = await this.database.query(
      `SELECT 1 FROM block
        WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1)`,
      [userId, service.user_id],
    );
    if (blocked.rows[0]) throw Errors.forbidden('You cannot book this trainer');
    let startsAt: Date;
    let endsAt: Date;
    const sessionId: string | null = dto.session_id ?? null;
    if (sessionId) {
      const session = await this.database.query<{
        id: string;
        service_id: string;
        starts_at: Date;
        ends_at: Date;
        capacity: number;
        status: string;
      }>(
        `SELECT id, service_id, starts_at, ends_at, capacity, status
           FROM professional_session WHERE id = $1`,
        [sessionId],
      );
      const row = session.rows[0];
      if (!row || row.service_id !== service.id || row.status !== 'scheduled') {
        throw Errors.notFound('Session not found');
      }
      if (row.starts_at <= new Date()) throw Errors.conflict('session_started', 'This session has already started');
      startsAt = row.starts_at;
      endsAt = row.ends_at;
    } else {
      if (service.kind !== 'one_to_one') {
        throw Errors.validation([
          { field: 'session_id', code: 'required', message: 'choose a class session' },
        ]);
      }
      if (!dto.starts_at) {
        throw Errors.validation([
          { field: 'starts_at', code: 'required', message: 'choose a start time' },
        ]);
      }
      startsAt = new Date(dto.starts_at);
      endsAt = new Date(startsAt.getTime() + service.duration_minutes * 60_000);
      await this.assertAvailable(service.user_id, startsAt, endsAt);
    }
    if (!sessionId) {
      const overlap = await this.database.query(
        `SELECT 1 FROM booking
          WHERE trainer_id = $1 AND service_kind = 'one_to_one'
            AND status IN ('pending_payment','pending','confirmed')
            AND tstzrange(starts_at, ends_at, '[)') && tstzrange($2, $3, '[)')`,
        [service.user_id, startsAt.toISOString(), endsAt.toISOString()],
      );
      if (overlap.rows[0]) {
        throw Errors.conflict('trainer_booked', 'The trainer already has a booking at that time');
      }
    }
    const bookingId = uuidv7();
    let waitlisted = false;
    await this.database.transaction(async (client) => {
      if (sessionId) {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [sessionId]);
        const count = await client.query<{ count: string; next_position: string }>(
          `SELECT count(*)::text AS count,
                  COALESCE(max(waitlist_position), 0)::text AS next_position
             FROM booking WHERE session_id = $1 AND status IN ('pending_payment','pending','confirmed','waitlisted')`,
          [sessionId],
        );
        const session = await client.query<{ capacity: number; status: string }>(
          'SELECT capacity, status FROM professional_session WHERE id = $1 FOR UPDATE',
          [sessionId],
        );
        if (session.rows[0]?.status !== 'scheduled') {
          throw Errors.conflict('session_unavailable', 'This class is no longer accepting bookings');
        }
        const confirmed = Number(count.rows[0]?.count ?? 0);
        const capacity = session.rows[0]?.capacity ?? service.capacity;
        if (confirmed >= capacity) {
          waitlisted = true;
          await client.query(
            `INSERT INTO booking
               (id, service_id, client_id, trainer_id, session_id, starts_at, ends_at,
                status, price_amount_minor, currency_code, service_kind, client_note,
                waitlist_position)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 'waitlisted', $8, $9, $10, $11, $12)`,
            [
              bookingId,
              service.id,
              userId,
              service.user_id,
              sessionId,
              startsAt.toISOString(),
              endsAt.toISOString(),
              service.amount_minor ?? '0',
              service.currency_code ?? 'GBP',
              service.kind,
              dto.client_note ?? null,
              Number(count.rows[0]?.next_position ?? 0) + 1,
            ],
          );
        }
      }
      if (!waitlisted) {
        await client.query(
          `INSERT INTO booking
             (id, service_id, client_id, trainer_id, session_id, starts_at, ends_at,
              status, price_amount_minor, currency_code, service_kind, client_note)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [
            bookingId,
            service.id,
            userId,
            service.user_id,
            sessionId,
            startsAt.toISOString(),
            endsAt.toISOString(),
            Number(service.amount_minor ?? 0) > 0 ? 'pending_payment' : 'pending',
            service.amount_minor ?? '0',
            service.currency_code ?? 'GBP',
            service.kind,
            dto.client_note ?? null,
          ],
        );
      }
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: waitlisted ? 'booking.waitlist' : 'booking.create',
          targetType: 'booking',
          targetId: bookingId,
          after: { service_id: service.id, trainer_id: service.user_id, starts_at: startsAt.toISOString() },
        },
        client,
      );
    }).catch((error: unknown) => {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: string }).code === '23P01'
      ) {
        throw Errors.conflict('trainer_booked', 'The trainer is already booked at that time');
      }
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: string }).code === '23505'
      ) {
        throw Errors.conflict('booking_exists', 'You already have a booking for this session');
      }
      throw error;
    });
    if (!waitlisted && Number(service.amount_minor ?? 0) > 0 && service.product_id) {
      await this.payments.createOrder(
        userId,
        { product_id: service.product_id, booking_id: bookingId },
        `booking:${bookingId}`,
        platform,
      );
    }
    await this.notifications.notify({
      recipientIds: [service.user_id],
      type: waitlisted ? 'booking.waitlist' : 'booking.request',
      subjectType: 'booking',
      subjectId: bookingId,
      category: 'trainers',
      payload: { service_id: service.id, booking_id: bookingId, client_id: userId },
      preview: waitlisted ? 'A client joined the class waitlist' : 'A new booking request',
    });
    const row = await this.database.query<BookingRow>(
      `SELECT id, service_id, client_id, trainer_id, order_id, session_id, starts_at,
              ends_at, status, price_amount_minor::text, currency_code,
              cancellation_reason, client_note, waitlist_position, service_kind, created_at
         FROM booking WHERE id = $1`,
      [bookingId],
    );
    return this.bookingPayload(row.rows[0]!, requestOrigin);
  }

  async acceptBooking(userId: string, bookingId: string, requestOrigin: string) {
    const row = await this.bookingRow(bookingId);
    if (row.trainer_id !== userId) throw Errors.forbidden('Only the trainer can accept this booking');
    if (row.status !== 'pending') {
      throw Errors.conflict('invalid_booking_state', 'Only a pending booking can be accepted');
    }
    if (row.order_id) {
      const order = await this.database.query<{ state: string }>(
        'SELECT state FROM payment_order WHERE id = $1',
        [row.order_id],
      );
      if (order.rows[0]?.state !== 'paid') {
        throw Errors.conflict('payment_required', 'The booking payment has not completed');
      }
    }
    await this.database.query(
      `UPDATE booking SET status = 'confirmed', updated_at = now() WHERE id = $1`,
      [bookingId],
    );
    await this.notifications.notify({
      recipientIds: [row.client_id],
      type: 'booking.confirmed',
      subjectType: 'booking',
      subjectId: bookingId,
      category: 'trainers',
      payload: { booking_id: bookingId, starts_at: row.starts_at.toISOString() },
      preview: 'Your booking was confirmed',
    });
    return this.bookingPayload({ ...row, status: 'confirmed' }, requestOrigin);
  }

  async declineBooking(userId: string, bookingId: string, reason: string) {
    const row = await this.bookingRow(bookingId);
    if (row.trainer_id !== userId) throw Errors.forbidden('Only the trainer can decline this booking');
    if (row.status !== 'pending') {
      throw Errors.conflict('invalid_booking_state', 'Only a pending booking can be declined');
    }
    await this.database.query(
      `UPDATE booking SET status = 'declined', cancellation_reason = $2, updated_at = now()
        WHERE id = $1`,
      [bookingId, reason],
    );
    await this.notifications.notify({
      recipientIds: [row.client_id],
      type: 'booking.declined',
      subjectType: 'booking',
      subjectId: bookingId,
      category: 'trainers',
      payload: { booking_id: bookingId, reason },
      preview: 'Your booking request was declined',
    });
  }

  private async bookingRow(bookingId: string): Promise<BookingRow> {
    const result = await this.database.query<BookingRow>(
      `SELECT id, service_id, client_id, trainer_id, order_id, session_id, starts_at,
              ends_at, status, price_amount_minor::text, currency_code,
              cancellation_reason, client_note, waitlist_position, service_kind, created_at
         FROM booking WHERE id = $1`,
      [bookingId],
    );
    const row = result.rows[0];
    if (!row) throw Errors.notFound('Booking not found');
    return row;
  }

  async cancelBooking(
    userId: string,
    bookingId: string,
    reason: string,
    requestOrigin: string,
  ) {
    const row = await this.bookingRow(bookingId);
    const isClient = row.client_id === userId;
    const isTrainer = row.trainer_id === userId;
    if (!isClient && !isTrainer) throw Errors.notFound('Booking not found');
    if (['cancelled', 'declined', 'completed', 'no_show'].includes(row.status)) {
      throw Errors.conflict('invalid_booking_state', 'This booking cannot be cancelled');
    }
    // Refund before marking the booking cancelled. If the provider refuses the
    // refund, the booking must remain active rather than becoming a free
    // cancellation with the buyer's money still captured.
    if (row.order_id) {
      const payment = await this.database.query<{ id: string; state: string }>(
        `SELECT id, state FROM payment WHERE order_id = $1 AND state = 'captured'
          ORDER BY created_at DESC LIMIT 1`,
        [row.order_id],
      );
      if (payment.rows[0]) {
        await this.payments.refund(userId, payment.rows[0].id, {
          amount_minor: Number(row.price_amount_minor),
          reason: `Booking cancelled: ${reason}`,
        });
      } else {
        await this.database.query(
          `UPDATE payment_order SET state = 'cancelled', updated_at = now()
            WHERE id = $1 AND state = 'pending'`,
          [row.order_id],
        );
      }
    }
    await this.database.query(
      `UPDATE booking
          SET status = 'cancelled', cancelled_by = $2, cancellation_reason = $3, updated_at = now()
        WHERE id = $1`,
      [bookingId, isTrainer ? 'trainer' : 'client', reason],
    );
    if (row.session_id) {
      const next = await this.database.query<BookingRow>(
        `SELECT id, service_id, client_id, trainer_id, order_id, session_id, starts_at,
                ends_at, status, price_amount_minor::text, currency_code,
                cancellation_reason, client_note, waitlist_position, service_kind, created_at
           FROM booking
          WHERE session_id = $1 AND status = 'waitlisted'
          ORDER BY waitlist_position NULLS LAST, created_at
          LIMIT 1`,
        [row.session_id],
      );
      const promoted = next.rows[0];
      if (promoted) {
        await this.database.query(
          `UPDATE booking
              SET status = CASE WHEN price_amount_minor > 0 THEN 'pending_payment' ELSE 'pending' END,
                  waitlist_position = NULL, updated_at = now()
            WHERE id = $1`,
          [promoted.id],
        );
        if (Number(promoted.price_amount_minor) > 0) {
          const service = await this.database.query<{ product_id: string | null }>(
            'SELECT product_id FROM professional_service WHERE id = $1',
            [promoted.service_id],
          );
          if (service.rows[0]?.product_id) {
            await this.payments.createOrder(
              promoted.client_id,
              { product_id: service.rows[0].product_id, booking_id: promoted.id },
              `booking:${promoted.id}`,
              undefined,
            );
          }
        }
        await this.notifications.notify({
          recipientIds: [promoted.client_id],
          type: 'booking.waitlist_promoted',
          subjectType: 'booking',
          subjectId: promoted.id,
          category: 'trainers',
          payload: { booking_id: promoted.id },
          preview: 'A space opened in your class',
        });
      }
    }
    await this.notifications.notify({
      recipientIds: [isClient ? row.trainer_id : row.client_id],
      type: 'booking.cancelled',
      subjectType: 'booking',
      subjectId: bookingId,
      category: 'trainers',
      payload: { booking_id: bookingId, reason },
      preview: 'A booking was cancelled',
    });
    return this.bookingPayload({ ...row, status: 'cancelled', cancellation_reason: reason }, requestOrigin);
  }

  async rescheduleBooking(
    userId: string,
    bookingId: string,
    dto: BookingRescheduleDto,
    requestOrigin: string,
  ) {
    const row = await this.bookingRow(bookingId);
    if (row.client_id !== userId && row.trainer_id !== userId) throw Errors.notFound('Booking not found');
    if (row.session_id) throw Errors.conflict('session_booking', 'Class bookings cannot be rescheduled individually');
    if (!['pending', 'confirmed'].includes(row.status)) {
      throw Errors.conflict('invalid_booking_state', 'This booking cannot be rescheduled');
    }
    const startsAt = new Date(dto.starts_at);
    const endsAt = new Date(dto.ends_at);
    if (endsAt <= startsAt) {
      throw Errors.validation([{ field: 'ends_at', code: 'invalid_value', message: 'must be after starts_at' }]);
    }
    await this.assertAvailable(row.trainer_id, startsAt, endsAt);
    await this.database.query(
      `UPDATE booking SET starts_at = $2, ends_at = $3, updated_at = now() WHERE id = $1`,
      [bookingId, startsAt.toISOString(), endsAt.toISOString()],
    );
    await this.notifications.notify({
      recipientIds: [row.client_id === userId ? row.trainer_id : row.client_id],
      type: 'booking.rescheduled',
      subjectType: 'booking',
      subjectId: bookingId,
      category: 'trainers',
      payload: { booking_id: bookingId, starts_at: startsAt.toISOString() },
      preview: 'A booking was rescheduled',
    });
    return this.bookingPayload(
      { ...row, starts_at: startsAt, ends_at: endsAt },
      requestOrigin,
    );
  }

  async markAttendance(userId: string, bookingId: string, status: 'completed' | 'no_show') {
    const row = await this.bookingRow(bookingId);
    if (row.trainer_id !== userId) throw Errors.forbidden('Only the trainer can record attendance');
    if (!['confirmed', 'pending'].includes(row.status)) {
      throw Errors.conflict('invalid_booking_state', 'Attendance can only be recorded for an active booking');
    }
    await this.database.query(
      `UPDATE booking SET status = $2, attended_at = now(), updated_at = now() WHERE id = $1`,
      [bookingId, status],
    );
  }

  async reviewBooking(
    userId: string,
    bookingId: string,
    dto: BookingReviewDto,
    requestOrigin: string,
  ) {
    const row = await this.bookingRow(bookingId);
    if (row.client_id !== userId) throw Errors.forbidden('Only the client can review this booking');
    if (row.status !== 'completed') {
      throw Errors.conflict('booking_not_completed', 'Reviews are only available after a completed booking');
    }
    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO booking_review (id, booking_id, author_id, rating, body)
         VALUES ($1, $2, $3, $4, $5)`,
        [uuidv7(), bookingId, userId, dto.rating, dto.body ?? null],
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'booking.review',
          targetType: 'booking',
          targetId: bookingId,
          after: { rating: dto.rating },
        },
        client,
      );
    }).catch((error: unknown) => {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: string }).code === '23505'
      ) {
        throw Errors.conflict('review_exists', 'This booking already has a review');
      }
      throw error;
    });
    const booking = await this.bookingRow(bookingId);
    return this.bookingPayload(booking, requestOrigin);
  }

  private async reviewList(userId: string, limit: number, cursor?: string) {
    const values: unknown[] = [userId, limit + 1];
    let cursorFilter = '';
    if (cursor) {
      const [createdAt, id] = cursor.split('|');
      if (createdAt && id) {
        values.push(createdAt, id);
        cursorFilter = 'AND (r.created_at, r.id) < ($3::timestamptz, $4::uuid)';
      }
    }
    const result = await this.database.query<{
      id: string;
      booking_id: string;
      author_id: string;
      rating: number;
      body: string | null;
      created_at: Date;
    }>(
      `SELECT r.id, r.booking_id, r.author_id, r.rating, r.body, r.created_at
         FROM booking_review r
         JOIN booking b ON b.id = r.booking_id
        WHERE b.trainer_id = $1 ${cursorFilter}
        ORDER BY r.created_at DESC, r.id DESC
        LIMIT $2`,
      values,
    );
    const rows = result.rows.slice(0, limit);
    return {
      data: rows.map((row) => ({
        id: row.id,
        booking_id: row.booking_id,
        author_id: row.author_id,
        rating: row.rating,
        body: row.body,
        created_at: row.created_at.toISOString(),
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

  async listReviews(handle: string, query: PageQueryDto) {
    const profile = await this.database.query<{ user_id: string }>(
      'SELECT user_id FROM profile WHERE username = $1',
      [handle],
    );
    const userId = profile.rows[0]?.user_id;
    if (!userId) throw Errors.notFound('Trainer not found');
    const [reviews, summary] = await Promise.all([
      this.reviewList(userId, clampLimit(query.limit, 20), query.cursor),
      this.reviewSummary(userId),
    ]);
    return { ...reviews, summary };
  }

  async adminApplications(query: PageQueryDto, requestOrigin: string) {
    const limit = clampLimit(query.limit, 50);
    const result = await this.database.query<ProfessionalRow>(
      `SELECT p.user_id, p.professional_name, p.headline, p.bio, p.specialities,
              p.years_experience, p.operating_city, p.operating_country_code,
              p.business_name, p.business_email, p.business_phone, p.operating_areas,
              p.status, p.status_reason, p.verified_at, p.verified_until,
              p.suspended_at, p.revoked_at, p.insurance_media_id,
              p.insurance_expires_on, p.created_at,
              pr.username, pr.display_name, pr.avatar_media_id
         FROM professional_profile p JOIN profile pr ON pr.user_id = p.user_id
        WHERE p.status IN ('pending', 'verified', 'rejected', 'suspended', 'revoked')
        ORDER BY p.status = 'pending' DESC, p.created_at
        LIMIT $1`,
      [limit],
    );
    return {
      data: await Promise.all(
        result.rows.map((row) => this.profilePayload(row, requestOrigin, row.user_id, true)),
      ),
    };
  }

  async adminDecision(
    staffId: string,
    targetUserId: string,
    dto: ProfessionalDecisionDto,
  ) {
    const profile = await this.requireProfile(targetUserId);
    const before = { status: profile.status, verified_until: profile.verified_until?.toISOString() ?? null };
    const verifiedUntil =
      dto.verified_until ??
      (dto.decision === 'approve'
        ? new Date(Date.now() + 365 * 86_400_000).toISOString()
        : null);
    const nextStatus =
      dto.decision === 'approve'
        ? 'verified'
        : dto.decision === 'reject'
          ? 'rejected'
          : dto.decision === 'suspend'
            ? 'suspended'
            : 'revoked';
    await this.database.transaction(async (client) => {
      await client.query(
        `UPDATE professional_profile
            SET status = $2, status_reason = $3, verified_at = $4, verified_until = $5,
                suspended_at = CASE
                  WHEN $2 = 'suspended' THEN now()
                  WHEN $2 = 'verified' THEN NULL
                  ELSE suspended_at
                END,
                revoked_at = CASE WHEN $2 = 'revoked' THEN now() ELSE revoked_at END,
                updated_at = now()
          WHERE user_id = $1`,
        [
          targetUserId,
          nextStatus,
          dto.reason ?? null,
          nextStatus === 'verified' ? new Date().toISOString() : profile.verified_at?.toISOString() ?? null,
          verifiedUntil,
        ],
      );
      if (nextStatus === 'verified') {
        await client.query(
          `UPDATE professional_qualification
              SET status = 'verified', reviewed_by = $2, reviewed_at = now(), updated_at = now()
            WHERE user_id = $1 AND status = 'pending'`,
          [targetUserId, staffId],
        );
      }
      if (nextStatus === 'rejected' || nextStatus === 'suspended' || nextStatus === 'revoked') {
        await client.query(
          `UPDATE professional_service SET is_active = false, updated_at = now()
            WHERE user_id = $1`,
          [targetUserId],
        );
        await client.query(
          `UPDATE product SET is_active = false, updated_at = now()
            WHERE owner_type = 'service'
              AND owner_id IN (SELECT id FROM professional_service WHERE user_id = $1)`,
          [targetUserId],
        );
      }
      await this.audit.record(
        {
          actorType: 'staff',
          actorId: staffId,
          action: `professional.${dto.decision}`,
          targetType: 'professional_profile',
          targetId: targetUserId,
          before,
          after: { status: nextStatus, verified_until: verifiedUntil },
          ...(dto.reason ? { reason: dto.reason } : {}),
        },
        client,
      );
    });
    await this.notifications.notify({
      recipientIds: [targetUserId],
      type: `professional.${dto.decision}`,
      subjectType: 'professional_profile',
      subjectId: targetUserId,
      category: 'trainers',
      payload: { status: nextStatus, reason: dto.reason ?? null },
      preview:
        dto.decision === 'approve'
          ? 'Your professional application was approved'
          : 'Your professional application status changed',
    });
    return { status: nextStatus, verified_until: verifiedUntil };
  }

  async adminQualificationDecision(
    staffId: string,
    qualificationId: string,
    dto: QualificationDecisionDto,
  ) {
    const result = await this.database.query<{ user_id: string; status: string }>(
      'SELECT user_id, status FROM professional_qualification WHERE id = $1',
      [qualificationId],
    );
    const row = result.rows[0];
    if (!row) throw Errors.notFound('Qualification not found');
    await this.database.transaction(async (client) => {
      await client.query(
        `UPDATE professional_qualification
            SET status = $2, reviewed_by = $3, reviewed_at = now(), updated_at = now()
          WHERE id = $1`,
        [qualificationId, dto.decision === 'verify' ? 'verified' : 'rejected', staffId],
      );
      await this.audit.record(
        {
          actorType: 'staff',
          actorId: staffId,
          action: `professional.qualification.${dto.decision}`,
          targetType: 'professional_qualification',
          targetId: qualificationId,
          after: { status: dto.decision, reason: dto.reason ?? null },
        },
        client,
      );
    });
  }
}
