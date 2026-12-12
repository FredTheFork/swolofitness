import { Inject, Injectable, Logger } from '@nestjs/common';
import { Database, LocalStore, S3Store, type AppConfig } from '@swolo/platform';
import { APP_CONFIG } from '../tokens.js';

/**
 * Machine-readable account export (IDN-12). It contains the subject's own data,
 * never another member's private fields, credentials, token hashes or provider
 * secrets. The archive lives in the storage adapter for a limited time.
 */
@Injectable()
export class ExportService {
  private readonly logger = new Logger(ExportService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(Database) private readonly database: Database,
    @Inject(LocalStore) private readonly store: LocalStore,
  ) {}

  private async collect(userId: string): Promise<Record<string, unknown>> {
    const q = (sql: string, values: readonly unknown[] = [userId]) =>
      this.database.query(sql, values);

    const [
      account,
      profile,
      privacy,
      consents,
      activities,
      preferences,
      availability,
      favouriteVenues,
      devices,
      sessions,
      identities,
      follows,
      connections,
      blocks,
      mutes,
      posts,
      comments,
      reactions,
      checkins,
      messages,
      memberships,
      moments,
      bookings,
      orders,
      reports,
      verification,
      professional,
    ] = await Promise.all([
      q(`SELECT id, email::text AS email, status, email_verified_at, locale, timezone, created_at, updated_at
           FROM app_user WHERE id = $1`),
      q(`SELECT username, display_name, bio, city, region, country_code, timezone, created_at, updated_at
           FROM profile WHERE user_id = $1`),
      q(`SELECT profile_visibility, discoverable, follower_approval_required, messaging_policy,
                availability_visibility, checkin_visibility, presence_visibility,
                matching_opt_out, routine_learning_enabled
           FROM profile_privacy WHERE user_id = $1`),
      q(`SELECT consent_type, version, granted, recorded_at FROM consent_record
          WHERE user_id = $1 ORDER BY recorded_at`),
      q(`SELECT i.activity_node_id, n.slug, n.path, i.experience_level, i.is_favourite
           FROM user_activity_interest i JOIN activity_node n ON n.id = i.activity_node_id
          WHERE i.user_id = $1`),
      q(`SELECT intensity, environment, group_size_preference, social_intent, frequency,
                partner_preference, community_preference
           FROM user_training_preference WHERE user_id = $1`),
      q(`SELECT weekday, start_local_time, end_local_time, timezone, kind, valid_from, valid_to
           FROM availability_window WHERE user_id = $1`),
      q(`SELECT v.name, f.visibility FROM user_favourite_venue f JOIN venue v ON v.id = f.venue_id
          WHERE f.user_id = $1`),
      q(`SELECT platform, app_version, locale, timezone, last_seen_at, created_at
           FROM device WHERE user_id = $1`),
      q(`SELECT s.id, d.platform, s.created_at, s.last_used_at, s.revoked_at
           FROM session s JOIN device d ON d.id = s.device_id WHERE s.user_id = $1`),
      q(`SELECT provider, email_at_provider, linked_at FROM user_identity_provider WHERE user_id = $1`),
      q(`SELECT followee_id, created_at FROM follow WHERE follower_id = $1`),
      q(`SELECT CASE WHEN user_a_id = $1 THEN user_b_id ELSE user_a_id END AS connected_user_id, created_at
           FROM connection WHERE user_a_id = $1 OR user_b_id = $1`),
      q(`SELECT blocked_id, created_at FROM block WHERE blocker_id = $1`),
      q(`SELECT muted_user_id, expires_at, created_at FROM mute WHERE user_id = $1`),
      q(`SELECT id, body, visibility, created_at, edited_at, deleted_at FROM post WHERE author_id = $1 ORDER BY created_at`),
      q(`SELECT id, post_id, body, created_at, deleted_at FROM comment WHERE author_id = $1 ORDER BY created_at`),
      q(`SELECT post_id, reaction_type, created_at FROM reaction WHERE user_id = $1`),
      q(`SELECT c.id, v.name AS venue, c.visibility, c.created_at, c.expires_at FROM checkin c
           JOIN venue v ON v.id = c.venue_id WHERE c.user_id = $1 ORDER BY c.created_at`),
      q(`SELECT conversation_id, body, created_at, edited_at, deleted_at FROM message
          WHERE sender_id = $1 ORDER BY created_at`),
      q(`SELECT conversation_id, joined_at, left_at, last_read_seq FROM conversation_member WHERE user_id = $1`),
      q(`SELECT id, caption, visibility, created_at, deleted_at FROM moment WHERE author_id = $1`),
      q(`SELECT id, service_id, starts_at, ends_at, status, price_amount_minor, currency_code, created_at
           FROM booking WHERE client_id = $1 OR trainer_id = $1 ORDER BY created_at`),
      q(`SELECT o.id, o.amount_minor, o.currency_code, o.state, o.created_at
           FROM payment_order o WHERE o.buyer_id = $1 ORDER BY o.created_at`),
      q(`SELECT id, target_type, reason, status, created_at FROM report WHERE reporter_id = $1`),
      q(`SELECT verification_type, status, reviewed_at, expires_at, created_at FROM user_verification WHERE user_id = $1`),
      q(`SELECT professional_name, bio, specialities, status, created_at FROM professional_profile WHERE user_id = $1`),
    ]);

    return {
      schema_version: 1,
      exported_at: new Date().toISOString(),
      account: account.rows[0] ?? null,
      profile: profile.rows[0] ?? null,
      privacy: privacy.rows[0] ?? null,
      consents: consents.rows,
      activity_interests: activities.rows,
      training_preferences: preferences.rows[0] ?? null,
      availability: availability.rows,
      favourite_venues: favouriteVenues.rows,
      devices: devices.rows,
      sessions: sessions.rows,
      identity_providers: identities.rows,
      following: follows.rows,
      connections: connections.rows,
      blocks: blocks.rows,
      mutes: mutes.rows,
      posts: posts.rows,
      comments: comments.rows,
      reactions: reactions.rows,
      checkins: checkins.rows,
      messages_sent: messages.rows,
      conversation_memberships: memberships.rows,
      moments: moments.rows,
      bookings: bookings.rows,
      orders: orders.rows,
      reports_filed: reports.rows,
      verifications: verification.rows,
      professional_profile: professional.rows[0] ?? null,
    };
  }

  async build(userId: string, exportId: string): Promise<void> {
    try {
      const data = await this.collect(userId);
      const key = `${exportId}.json`;
      await this.store.write('exports', key, Buffer.from(JSON.stringify(data, null, 2)));
      await this.database.query(
        `UPDATE account_export_request
            SET state = 'ready',
                storage_key = $2,
                completed_at = now(),
                expires_at = now() + ($3 || ' days')::interval,
                updated_at = now()
          WHERE id = $1 AND user_id = $4`,
        [exportId, key, String(this.config.exportTtlDays), userId],
      );
    } catch (error) {
      this.logger.error(
        { exportId, err: error instanceof Error ? error.message : 'unknown' },
        'account export failed',
      );
      await this.database.query(
        `UPDATE account_export_request
            SET state = 'failed', error_code = 'export_failed', updated_at = now()
          WHERE id = $1`,
        [exportId],
      );
    }
  }

  /**
   * Expiring download URL for a completed export. The local adapter streams
   * through the API; S3 signs a direct GET so an archive never transits the
   * request workers.
   */
  downloadUrl(exportId: string, requestOrigin?: string): string {
    if (!this.store.isLocal) {
      return (this.store as S3Store).presignGet('exports', `${exportId}.json`, 900);
    }
    const token = this.store.sign('exports', exportId, 900);
    return `${requestOrigin ?? this.config.appOrigin}/_local/exports/${encodeURIComponent(token)}`;
  }

  async readForToken(token: string): Promise<{ data: Buffer; filename: string }> {
    const { reference } = this.store.verify('exports', token);
    const result = await this.database.query<{ storage_key: string }>(
      `SELECT storage_key FROM account_export_request
        WHERE id = $1 AND state = 'ready' AND expires_at > now()`,
      [reference],
    );
    const key = result.rows[0]?.storage_key;
    if (!key) throw new Error('Export is not available');
    return { data: await this.store.read('exports', key), filename: reference };
  }
}
