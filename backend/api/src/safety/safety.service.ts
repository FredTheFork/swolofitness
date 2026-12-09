import { Inject, Injectable } from '@nestjs/common';
import { Database, uuidv7 } from '@swolo/platform';
import { Errors } from '../common/app-error.js';
import { AuditService } from '../common/audit/audit.service.js';

const TARGET_TABLES: Readonly<Record<string, { table: string; key: string }>> = {
  user: { table: 'app_user', key: 'id' },
  profile: { table: 'profile', key: 'user_id' },
  post: { table: 'post', key: 'id' },
  comment: { table: 'comment', key: 'id' },
  message: { table: 'message', key: 'id' },
  moment: { table: 'moment', key: 'id' },
  club: { table: 'club', key: 'id' },
  crew: { table: 'crew', key: 'id' },
  event: { table: 'event', key: 'id' },
  venue: { table: 'venue', key: 'id' },
  professional: { table: 'professional_profile', key: 'user_id' },
  booking_review: { table: 'booking_review', key: 'id' },
};

@Injectable()
export class SafetyService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async report(
    reporterId: string,
    targetType: string,
    targetId: string,
    reason: string,
    detail?: string,
  ) {
    const target = TARGET_TABLES[targetType];
    if (!target) {
      throw Errors.validation([{ field: 'target_type', code: 'invalid_value', message: 'unsupported report target' }]);
    }
    const exists = await this.database.query(
      `SELECT 1 FROM ${target.table} WHERE ${target.key} = $1`,
      [targetId],
    );
    if (exists.rows.length === 0) throw Errors.notFound('Report target not found');
    if ((targetType === 'user' || targetType === 'profile' || targetType === 'professional') && targetId === reporterId) {
      throw Errors.validation([{ field: 'target_id', code: 'invalid_value', message: 'you cannot report yourself' }]);
    }
    const duplicate = await this.database.query(
      `SELECT 1 FROM report WHERE reporter_id = $1 AND target_type = $2
        AND target_id = $3 AND status IN ('open', 'triaged')`,
      [reporterId, targetType, targetId],
    );
    if (duplicate.rows.length > 0) {
      throw Errors.conflict('report_exists', 'You already have an open report for this item');
    }
    const id = uuidv7();
    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO report (id, reporter_id, target_type, target_id, reason, detail)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, reporterId, targetType, targetId, reason.slice(0, 60), detail?.slice(0, 2000) ?? null],
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId: reporterId,
          action: 'report.create',
          targetType,
          targetId,
          after: { reason },
        },
        client,
      );
    });
    return this.get(reporterId, id);
  }

  async get(reporterId: string, reportId: string) {
    const result = await this.database.query<{
      id: string;
      target_type: string;
      target_id: string;
      reason: string;
      detail: string | null;
      status: string;
      created_at: Date;
      updated_at: Date;
    }>(
      `SELECT id, target_type, target_id, reason, detail, status, created_at, updated_at
         FROM report WHERE id = $1 AND reporter_id = $2`,
      [reportId, reporterId],
    );
    const row = result.rows[0];
    if (!row) throw Errors.notFound('Report not found');
    return {
      id: row.id,
      target_type: row.target_type,
      target_id: row.target_id,
      reason: row.reason,
      detail: row.detail,
      status: row.status,
      created_at: row.created_at.toISOString(),
      updated_at: row.updated_at.toISOString(),
    };
  }

  async trustedContacts(userId: string) {
    const result = await this.database.query<{
      id: string;
      name: string;
      relationship: string | null;
      email: string | null;
      phone: string | null;
      consent_confirmed_at: Date | null;
      created_at: Date;
    }>(
      `SELECT id, name, relationship, email, phone, consent_confirmed_at, created_at
         FROM trusted_contact WHERE user_id = $1 ORDER BY created_at`,
      [userId],
    );
    return {
      data: result.rows.map((row) => ({
        id: row.id,
        name: row.name,
        relationship: row.relationship,
        email: row.email,
        phone: row.phone,
        consent_confirmed: row.consent_confirmed_at !== null,
        created_at: row.created_at.toISOString(),
      })),
    };
  }

  async createTrustedContact(
    userId: string,
    input: {
      name: string;
      relationship?: string;
      email?: string;
      phone?: string;
    },
  ) {
    if (!input.email && !input.phone) {
      throw Errors.validation([
        {
          field: 'email',
          code: 'required',
          message: 'an email address or phone number is required',
        },
      ]);
    }
    const id = uuidv7();
    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO trusted_contact
           (id, user_id, name, relationship, email, phone, consent_confirmed_at)
         VALUES ($1, $2, $3, $4, $5, $6, now())`,
        [
          id,
          userId,
          input.name.trim(),
          input.relationship?.trim() || null,
          input.email?.trim().toLowerCase() || null,
          input.phone?.trim() || null,
        ],
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'safety.trusted_contact_created',
          targetType: 'trusted_contact',
          targetId: id,
          after: { name: input.name, has_email: Boolean(input.email), has_phone: Boolean(input.phone) },
        },
        client,
      );
    });
    const contacts = await this.trustedContacts(userId);
    return contacts.data.find((contact) => contact.id === id);
  }

  async deleteTrustedContact(userId: string, contactId: string): Promise<void> {
    const result = await this.database.query(
      'DELETE FROM trusted_contact WHERE id = $1 AND user_id = $2 RETURNING id',
      [contactId, userId],
    );
    if (result.rows.length === 0) throw Errors.notFound('Trusted contact not found');
    await this.audit.record({
      actorType: 'member',
      actorId: userId,
      action: 'safety.trusted_contact_deleted',
      targetType: 'trusted_contact',
      targetId: contactId,
    });
  }

  async shareEventSafety(userId: string, eventId: string, trustedContactId: string) {
    const event = await this.database.query<{
      id: string;
      title: string;
      starts_at: Date;
      ends_at: Date;
      timezone: string;
      organiser_id: string;
      organiser_name: string;
      venue_name: string | null;
      venue_city: string | null;
      venue_country: string | null;
    }>(
      `SELECT e.id, e.title, e.starts_at, e.ends_at, e.timezone, e.organiser_id,
              organiser.display_name AS organiser_name,
              v.name AS venue_name, v.city AS venue_city, v.country_code AS venue_country
         FROM event e
         JOIN profile organiser ON organiser.user_id = e.organiser_id
         LEFT JOIN venue v ON v.id = e.venue_id
        WHERE e.id = $1 AND e.status = 'published'`,
      [eventId],
    );
    const row = event.rows[0];
    if (!row) throw Errors.notFound('Event not found');
    const participant = await this.database.query(
      `SELECT 1 FROM event_rsvp
        WHERE event_id = $1 AND user_id = $2 AND state = 'going'
       UNION ALL SELECT 1 WHERE $3::uuid = $4::uuid`,
      [eventId, userId, userId, row.organiser_id],
    );
    if (participant.rows.length === 0) {
      throw Errors.forbidden('Only confirmed participants can share this event');
    }
    const contact = await this.database.query<{
      id: string;
      name: string;
      relationship: string | null;
      email: string | null;
      phone: string | null;
    }>(
      `SELECT id, name, relationship, email, phone FROM trusted_contact
        WHERE id = $1 AND user_id = $2`,
      [trustedContactId, userId],
    );
    const trusted = contact.rows[0];
    if (!trusted) throw Errors.notFound('Trusted contact not found');
    const shareId = uuidv7();
    let effectiveShareId = shareId;
    await this.database.transaction(async (client) => {
      const share = await client.query<{ id: string }>(
        `INSERT INTO event_safety_share (id, event_id, user_id, trusted_contact_id)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (event_id, user_id) DO UPDATE
           SET trusted_contact_id = EXCLUDED.trusted_contact_id,
               shared_at = now(), revoked_at = NULL
         RETURNING id`,
        [shareId, eventId, userId, trustedContactId],
      );
      effectiveShareId = share.rows[0]?.id ?? shareId;
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'safety.event_shared',
          targetType: 'event',
          targetId: eventId,
          after: { trusted_contact_id: trustedContactId },
        },
        client,
      );
    });
    const when = new Intl.DateTimeFormat('en-GB', {
      dateStyle: 'full',
      timeStyle: 'short',
      timeZone: row.timezone,
    }).format(row.starts_at);
    const place = [row.venue_name, row.venue_city, row.venue_country]
      .filter((value): value is string => Boolean(value))
      .join(', ');
    return {
      id: effectiveShareId,
      event_id: eventId,
      trusted_contact: trusted,
      share_text: [
        `${row.organiser_name} is organising "${row.title}" on SWOLO.`,
        when,
        place ? `Venue: ${place}` : null,
        'This is a static event safety share, not live location tracking.',
      ]
        .filter((line): line is string => line !== null)
        .join('\n'),
      shared_at: new Date().toISOString(),
    };
  }

  async eventSafetyShare(userId: string, eventId: string) {
    const result = await this.database.query<{
      id: string;
      trusted_contact_id: string;
      shared_at: Date;
      revoked_at: Date | null;
      name: string;
    }>(
      `SELECT s.id, s.trusted_contact_id, s.shared_at, s.revoked_at, c.name
         FROM event_safety_share s
         JOIN trusted_contact c ON c.id = s.trusted_contact_id
        WHERE s.event_id = $1 AND s.user_id = $2 AND s.revoked_at IS NULL`,
      [eventId, userId],
    );
    const row = result.rows[0];
    if (!row) return { shared: false };
    return {
      shared: true,
      id: row.id,
      trusted_contact_id: row.trusted_contact_id,
      trusted_contact_name: row.name,
      shared_at: row.shared_at.toISOString(),
    };
  }

  async revokeEventSafety(userId: string, eventId: string): Promise<void> {
    const result = await this.database.query(
      `UPDATE event_safety_share SET revoked_at = now()
        WHERE event_id = $1 AND user_id = $2 AND revoked_at IS NULL RETURNING id`,
      [eventId, userId],
    );
    if (result.rows.length === 0) throw Errors.notFound('Safety share not found');
  }

  async createAppeal(userId: string, decisionId: string, body: string) {
    const eligible = await this.database.query(
      `SELECT 1 FROM enforcement
        WHERE decision_id = $1 AND target_user_id = $2`,
      [decisionId, userId],
    );
    if (eligible.rows.length === 0) throw Errors.notFound('Decision not found');
    const id = uuidv7();
    try {
      await this.database.transaction(async (client) => {
        await client.query(
          `INSERT INTO appeal (id, decision_id, appellant_id, body)
           VALUES ($1, $2, $3, $4)`,
          [id, decisionId, userId, body],
        );
        await this.audit.record(
          {
            actorType: 'member',
            actorId: userId,
            action: 'moderation.appeal_created',
            targetType: 'appeal',
            targetId: id,
            after: { decision_id: decisionId },
          },
          client,
        );
      });
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        (error as { code?: string }).code === '23505'
      ) {
        throw Errors.conflict('appeal_exists', 'You have already appealed this decision');
      }
      throw error;
    }
    return this.appeals(userId).then((result) =>
      result.data.find((appeal) => appeal.id === id),
    );
  }

  async appeals(userId: string) {
    const result = await this.database.query<{
      id: string;
      decision_id: string;
      body: string;
      state: string;
      created_at: Date;
      resolved_at: Date | null;
    }>(
      `SELECT id, decision_id, body, state, created_at, resolved_at
         FROM appeal WHERE appellant_id = $1 ORDER BY created_at DESC`,
      [userId],
    );
    return {
      data: result.rows.map((row) => ({
        id: row.id,
        decision_id: row.decision_id,
        body: row.body,
        state: row.state,
        created_at: row.created_at.toISOString(),
        resolved_at: row.resolved_at?.toISOString() ?? null,
      })),
    };
  }

  async createPrivacyRequest(
    userId: string | null,
    input: { kind: string; body: string; contactEmail?: string },
  ) {
    const id = uuidv7();
    await this.database.query(
      `INSERT INTO privacy_request (id, requester_id, contact_email, kind, body)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        id,
        userId,
        input.contactEmail?.trim().toLowerCase() ?? null,
        input.kind,
        input.body,
      ],
    );
    if (userId) {
      await this.audit.record({
        actorType: 'member',
        actorId: userId,
        action: 'privacy.request_created',
        targetType: 'privacy_request',
        targetId: id,
        after: { kind: input.kind },
      });
    }
    const now = new Date();
    return {
      id,
      kind: input.kind,
      body: input.body,
      status: 'open',
      state: 'open',
      resolution: null,
      due_at: new Date(now.getTime() + 30 * 86_400_000).toISOString(),
      resolved_at: null,
      created_at: now.toISOString(),
    };
  }

  async privacyRequests(userId: string) {
    const result = await this.database.query<{
      id: string;
      kind: string;
      body: string;
      status: string;
      resolution: string | null;
      due_at: Date;
      resolved_at: Date | null;
      created_at: Date;
    }>(
      `SELECT id, kind, body, status, resolution, due_at, resolved_at, created_at
         FROM privacy_request WHERE requester_id = $1 ORDER BY created_at DESC`,
      [userId],
    );
    return {
      data: result.rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        body: row.body,
        status: row.status,
        state: row.status,
        resolution: row.resolution,
        due_at: row.due_at.toISOString(),
        resolved_at: row.resolved_at?.toISOString() ?? null,
        created_at: row.created_at.toISOString(),
      })),
    };
  }
}
