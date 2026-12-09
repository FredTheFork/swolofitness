import { Inject, Injectable, Logger } from '@nestjs/common';
import { Database, LocalStore } from '@swolo/platform';
import type { PoolClient } from 'pg';
import { AuditService } from '../common/audit/audit.service.js';
import { OutboxService } from '../common/outbox/outbox.service.js';
import { EmailService } from '../auth/email.service.js';

interface MediaKeyRow {
  storage_key: string;
}

interface ExportKeyRow {
  storage_key: string;
}

/**
 * Permanent account deletion. The user row survives as a tombstone because
 * payment, tax and moderation records reference it; every field that can
 * identify the person is erased, and every dependent product row is removed.
 */
@Injectable()
export class DeletionService {
  private readonly logger = new Logger(DeletionService.name);

  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(LocalStore) private readonly store: LocalStore,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(EmailService) private readonly email: EmailService,
  ) {}

  private async erase(client: PoolClient, userId: string): Promise<string | null> {
    const emailResult = await client.query<{ email: string }>(
      'SELECT email::text AS email FROM app_user WHERE id = $1 FOR UPDATE',
      [userId],
    );
    const originalEmail = emailResult.rows[0]?.email ?? null;
    const statements = [
      'DELETE FROM profile_privacy WHERE user_id = $1',
      'DELETE FROM notification_preference WHERE user_id = $1',
      'DELETE FROM recommendation_feedback WHERE viewer_id = $1',
      'DELETE FROM entitlement WHERE user_id = $1',
      'UPDATE subscription SET state = \'cancelled\', cancel_at_period_end = true, updated_at = now() WHERE user_id = $1',
      'UPDATE booking SET cancellation_reason = NULL, updated_at = now() WHERE client_id = $1 OR trainer_id = $1',
      'DELETE FROM user_activity_interest WHERE user_id = $1',
      'DELETE FROM user_training_preference WHERE user_id = $1',
      'DELETE FROM availability_window WHERE user_id = $1',
      'DELETE FROM user_favourite_venue WHERE user_id = $1',
      'DELETE FROM username_history WHERE user_id = $1',
      'DELETE FROM profile WHERE user_id = $1',
      'DELETE FROM session WHERE user_id = $1',
      'DELETE FROM push_token WHERE user_id = $1',
      'DELETE FROM device WHERE user_id = $1',
      'DELETE FROM user_identity_provider WHERE user_id = $1',
      'DELETE FROM email_verification WHERE user_id = $1',
      'DELETE FROM email_change_request WHERE user_id = $1',
      'DELETE FROM password_reset WHERE user_id = $1',
      // Consent evidence is retained against the pseudonymous tombstone for the
      // legal retention period; the row contains no contact details.
      'DELETE FROM user_verification WHERE user_id = $1',
      "UPDATE event SET status = 'cancelled', cancelled_at = COALESCE(cancelled_at, now()), updated_at = now()\n        WHERE organiser_id = $1 AND starts_at > now() AND status = 'published'",
      'DELETE FROM club_invitation WHERE inviter_id = $1 OR invitee_id = $1',
      'DELETE FROM club_member WHERE user_id = $1',
      'DELETE FROM crew_member WHERE user_id = $1',
      'DELETE FROM event_attendance WHERE user_id = $1',
      'DELETE FROM event_rsvp WHERE user_id = $1',
      'DELETE FROM event_waitlist_entry WHERE user_id = $1',
      'DELETE FROM event_participant_visibility WHERE user_id = $1',
      'DELETE FROM venue_claim WHERE user_id = $1',
      'DELETE FROM follow WHERE follower_id = $1 OR followee_id = $1',
      'DELETE FROM connection WHERE user_a_id = $1 OR user_b_id = $1',
      'DELETE FROM connection_request WHERE requester_id = $1 OR recipient_id = $1',
      // Block rows are retained against the pseudonymous tombstone so the other
      // party's safety boundary survives without exposing the deleted person.
      'DELETE FROM mute WHERE user_id = $1 OR muted_user_id = $1',
      'DELETE FROM notification WHERE recipient_id = $1',
      'DELETE FROM recommendation WHERE viewer_id = $1 OR candidate_id = $1',
      'DELETE FROM post_revision WHERE edited_by = $1',
      'DELETE FROM mention WHERE source_type = \'post\' AND source_id IN (SELECT id FROM post WHERE author_id = $1)',
      'DELETE FROM post_hashtag WHERE post_id IN (SELECT id FROM post WHERE author_id = $1)',
      'DELETE FROM announcement_read WHERE user_id = $1',
      'DELETE FROM save WHERE user_id = $1',
      'DELETE FROM reaction WHERE user_id = $1',
      'DELETE FROM comment_reaction WHERE user_id = $1',
      'DELETE FROM comment WHERE author_id = $1',
      'DELETE FROM mention WHERE target_user_id = $1',
      'DELETE FROM post WHERE author_id = $1',
      'DELETE FROM moment_comment WHERE author_id = $1',
      'DELETE FROM moment_reaction WHERE user_id = $1',
      'DELETE FROM moment WHERE author_id = $1',
      'DELETE FROM message_reaction WHERE user_id = $1',
      'DELETE FROM message_request WHERE requester_id = $1 OR recipient_id = $1',
      'DELETE FROM message WHERE sender_id = $1',
      'DELETE FROM conversation_member WHERE user_id = $1',
      'DELETE FROM checkin WHERE user_id = $1',
      'DELETE FROM active_status WHERE user_id = $1',
      'DELETE FROM routine_signal WHERE user_id = $1',
      'DELETE FROM booking_review WHERE author_id = $1',
      'DELETE FROM professional_qualification WHERE user_id = $1',
      'DELETE FROM professional_photo WHERE user_id = $1',
      'UPDATE professional_service SET is_active = false, updated_at = now() WHERE user_id = $1',
      'DELETE FROM professional_availability WHERE user_id = $1',
      'DELETE FROM professional_availability_exception WHERE user_id = $1',
      'DELETE FROM professional_profile WHERE user_id = $1',
      'DELETE FROM search_document WHERE entity_type = \'person\' AND entity_id = $1',
      'DELETE FROM media_usage WHERE media_id IN (SELECT id FROM media_asset WHERE owner_id = $1)',
      'DELETE FROM account_export_request WHERE user_id = $1',
      'DELETE FROM media_asset WHERE owner_id = $1',
    ];
    for (const statement of statements) {
      await client.query(statement, [userId]);
    }

    // Payouts require their connected account for tax reconciliation. When no
    // payout exists, the provider references are deleted with the account.
    const payouts = await client.query(
      'SELECT 1 FROM payout WHERE professional_user_id = $1 LIMIT 1',
      [userId],
    );
    if (payouts.rows.length === 0) {
      await client.query('DELETE FROM connected_account WHERE user_id = $1', [userId]);
    }

    await client.query(
      `UPDATE account_deletion_request
          SET completed_at = now(),
              requester_email = 'deleted+' || $1::text || '@deleted.invalid',
              confirmation_token_hash = NULL,
              updated_at = now()
        WHERE user_id = $1 AND completed_at IS NULL`,
      [userId],
    );

    await client.query(
      `UPDATE app_user
          SET status = 'deleted',
              deleted_at = now(),
              email = 'deleted+' || id::text || '@deleted.invalid',
              password_hash = NULL,
              date_of_birth = NULL,
              email_verified_at = NULL,
              last_active_at = NULL,
              updated_at = now()
        WHERE id = $1`,
      [userId],
    );

    await this.audit.record(
      {
        actorType: 'member',
        actorId: userId,
        action: 'account.deleted',
        targetType: 'user',
        targetId: userId,
        after: { status: 'deleted' },
        reason: 'Subject deletion request',
      },
      client,
    );
    await this.outbox.publish(
      {
        aggregateType: 'user',
        aggregateId: userId,
        eventType: 'user.deleted',
        payload: { user_id: userId },
      },
      client,
    );

    return originalEmail;
  }

  async execute(userId: string): Promise<void> {
    const [media, exports] = await Promise.all([
      this.database.query<MediaKeyRow>('SELECT storage_key FROM media_asset WHERE owner_id = $1', [userId]),
      this.database.query<ExportKeyRow>(
        'SELECT storage_key FROM account_export_request WHERE user_id = $1 AND storage_key IS NOT NULL',
        [userId],
      ),
    ]);
    const email = await this.database.transaction((client) => this.erase(client, userId));

    for (const row of media.rows) {
      await this.store.delete('media', row.storage_key).catch(() => undefined);
    }
    for (const row of exports.rows) {
      await this.store.delete('exports', row.storage_key).catch(() => undefined);
    }
    if (email) {
      await this.email.sendDeletionCompleted(email);
    }
    this.logger.log({ userId }, 'account permanently deleted');
  }

  async sweepDue(): Promise<number> {
    const due = await this.database.query<{ user_id: string }>(
      `SELECT user_id FROM account_deletion_request
        WHERE completed_at IS NULL
          AND cancelled_at IS NULL
          AND confirmed_at IS NOT NULL
          AND scheduled_for <= now()
        ORDER BY scheduled_for
        LIMIT 100`,
    );
    for (const row of due.rows) {
      await this.execute(row.user_id);
    }
    return due.rows.length;
  }

  /**
   * A public deletion request is confirmed by a one-time token. Without a
   * matching token nothing is deleted, so knowing an email is not authorisation.
   */
  async requestExternalDeletion(email: string, tokenHash: string): Promise<boolean> {
    const user = await this.database.query<{ id: string }>(
      'SELECT id FROM app_user WHERE email = $1 AND status <> $2',
      [email, 'deleted'],
    );
    const userId = user.rows[0]?.id;
    if (!userId) return false;
    await this.database.query(
      `INSERT INTO account_deletion_request
         (user_id, requester_email, source, confirmation_token_hash, scheduled_for)
       VALUES ($1, $2, 'web', $3, now())`,
      [userId, email, tokenHash],
    );
    return true;
  }

  async confirmExternalDeletion(tokenHash: string, ttlHours: number): Promise<boolean> {
    const row = await this.database.transaction(async (client) => {
      const request = await client.query<{ id: string; user_id: string }>(
        `SELECT id, user_id FROM account_deletion_request
          WHERE confirmation_token_hash = $1 AND confirmed_at IS NULL
            AND completed_at IS NULL AND cancelled_at IS NULL
            AND created_at > now() - ($2 || ' hours')::interval
          FOR UPDATE`,
        [tokenHash, String(ttlHours)],
      );
      const found = request.rows[0];
      if (!found) return null;
      await client.query(
        `UPDATE account_deletion_request
            SET confirmed_at = now(), scheduled_for = now(), updated_at = now()
          WHERE id = $1`,
        [found.id],
      );
      return found;
    });
    if (!row) return false;
    await this.audit.record({
      actorType: 'system',
      action: 'account.deletion_confirmed_external',
      targetType: 'user',
      targetId: row.user_id,
    });
    await this.execute(row.user_id);
    return true;
  }
}
