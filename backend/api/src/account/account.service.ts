import { Inject, Injectable } from '@nestjs/common';
import {
  Database,
  ageBand,
  uuidv7,
  type AppConfig,
} from '@swolo/platform';
import { AuditService } from '../common/audit/audit.service.js';
import { AppError, Errors } from '../common/app-error.js';
import { APP_CONFIG } from '../tokens.js';
import { AuthService, type ConsentRow } from '../auth/auth.service.js';
import { MediaService } from '../media/media.service.js';
import { DeletionService } from './deletion.service.js';
import { ExportService } from './export.service.js';
import type { UpdateMeDto } from '../auth/dto.js';
import type { AccountDeletionDto } from './account-deletion.dto.js';
import { chooseDeletionAuthorization } from './deletion-authorization.js';

interface MeRow {
  id: string;
  email: string;
  status: string;
  email_verified_at: Date | null;
  date_of_birth: string | null;
  created_at: Date;
  username: string;
  display_name: string;
  avatar_media_id: string | null;
  onboarding_completed_at: Date | null;
}

interface SessionListRow {
  id: string;
  platform: string;
  app_version: string;
  created_at: Date;
  last_used_at: Date;
}

export interface PrincipalResponse {
  readonly user_id: string;
  readonly account_status: string;
  readonly age_band: string;
  readonly entitlements: string[];
  readonly unread: { notifications: number; messages: number };
  readonly profile: {
    user_id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    verified_professional: boolean;
  };
  readonly email_verified: boolean;
  readonly onboarding_complete: boolean;
  readonly locale: string;
  readonly timezone: string;
}

@Injectable()
export class AccountService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(Database) private readonly database: Database,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(DeletionService) private readonly deletion: DeletionService,
    @Inject(ExportService) private readonly exports: ExportService,
    @Inject(MediaService) private readonly media: MediaService,
  ) {}

  async me(userId: string, requestOrigin?: string): Promise<PrincipalResponse> {
    const result = await this.database.query<MeRow>(
      `SELECT u.id, u.email::text AS email, u.status, u.email_verified_at,
              to_char(u.date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
              u.created_at,
              p.username, p.display_name, p.avatar_media_id, p.onboarding_completed_at
         FROM app_user u
         JOIN profile p ON p.user_id = u.id
        WHERE u.id = $1`,
      [userId],
    );
    const user = result.rows[0];
    if (!user) throw Errors.unauthenticated();

    const [entitlements, notifications, messages, professional, avatar] = await Promise.all([
      this.database.query<{ key: string }>(
        `SELECT DISTINCT key FROM entitlement
          WHERE user_id = $1 AND revoked_at IS NULL
            AND starts_at <= now() AND (ends_at IS NULL OR ends_at > now())`,
        [userId],
      ),
      this.database.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM notification WHERE recipient_id = $1 AND read_at IS NULL',
        [userId],
      ),
      this.database.query<{ count: number }>(
        `SELECT count(*)::int AS count
           FROM conversation_member cm
           JOIN conversation c ON c.id = cm.conversation_id
          WHERE cm.user_id = $1 AND cm.left_at IS NULL AND c.last_message_seq > cm.last_read_seq`,
        [userId],
      ),
      this.database.query(
        "SELECT 1 FROM professional_profile WHERE user_id = $1 AND status = 'verified'",
        [userId],
      ),
      this.media.urlIfReady(user.avatar_media_id, requestOrigin),
    ]);

    const localeResult = await this.database.query<{ locale: string; timezone: string }>(
      'SELECT locale, timezone FROM app_user WHERE id = $1',
      [userId],
    );
    const locale = localeResult.rows[0]?.locale ?? 'en';
    const timezone = localeResult.rows[0]?.timezone ?? 'UTC';

    return {
      user_id: user.id,
      account_status: user.status,
      age_band: user.date_of_birth ? ageBand(user.date_of_birth) : '55+',
      entitlements: entitlements.rows.map((row) => row.key),
      unread: {
        notifications: notifications.rows[0]?.count ?? 0,
        messages: messages.rows[0]?.count ?? 0,
      },
      profile: {
        user_id: user.id,
        username: user.username,
        display_name: user.display_name,
        avatar_url: avatar,
        verified_professional: professional.rows.length > 0,
      },
      email_verified: user.email_verified_at !== null,
      onboarding_complete: user.onboarding_completed_at !== null,
      locale,
      timezone,
    };
  }

  async sessions(userId: string, currentSessionId: string) {
    const result = await this.database.query<SessionListRow>(
      `SELECT s.id, d.platform, d.app_version, s.created_at, s.last_used_at
         FROM session s JOIN device d ON d.id = s.device_id
        WHERE s.user_id = $1 AND s.revoked_at IS NULL
        ORDER BY s.last_used_at DESC`,
      [userId],
    );
    return {
      data: result.rows.map((row) => ({
        id: row.id,
        platform: row.platform,
        app_version: row.app_version,
        approximate_location: null,
        created_at: row.created_at.toISOString(),
        last_used_at: row.last_used_at.toISOString(),
        current: row.id === currentSessionId,
      })),
    };
  }

  async revokeSession(userId: string, sessionId: string): Promise<void> {
    const result = await this.database.query(
      `UPDATE session
          SET revoked_at = now(), revoked_reason = 'user_revoked', updated_at = now()
        WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
        RETURNING id`,
      [sessionId, userId],
    );
    if (result.rows.length === 0) {
      throw Errors.notFound('Session not found');
    }
    await this.audit.record({
      actorType: 'member',
      actorId: userId,
      action: 'session.revoked',
      targetType: 'session',
      targetId: sessionId,
    });
  }

  async removeDevice(userId: string, deviceId: string): Promise<void> {
    const result = await this.database.query(
      `DELETE FROM device WHERE id = $1 AND user_id = $2 RETURNING id`,
      [deviceId, userId],
    );
    if (result.rows.length === 0) {
      throw Errors.notFound('Device not found');
    }
    await this.audit.record({
      actorType: 'member',
      actorId: userId,
      action: 'device.removed',
      targetType: 'device',
      targetId: deviceId,
    });
  }

  async deactivate(userId: string): Promise<void> {
    await this.database.transaction(async (client) => {
      await client.query(
        `UPDATE app_user SET status = 'deactivated', updated_at = now() WHERE id = $1`,
        [userId],
      );
      await client.query(
        `UPDATE session SET revoked_at = now(), revoked_reason = 'deactivated', updated_at = now()
          WHERE user_id = $1 AND revoked_at IS NULL`,
        [userId],
      );
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: 'account.deactivated',
          targetType: 'user',
          targetId: userId,
        },
        client,
      );
    });
  }

  async deleteAccount(userId: string, dto: AccountDeletionDto): Promise<{ scheduled_for: string }> {
    const identity = await this.database.query<{
      email: string;
      username: string;
      password_hash: string | null;
    }>(
      `SELECT u.email::text AS email, p.username, u.password_hash
         FROM app_user u JOIN profile p ON p.user_id = u.id
        WHERE u.id = $1`,
      [userId],
    );
    const account = identity.rows[0];
    if (!account) throw Errors.unauthenticated();
    const method = chooseDeletionAuthorization({
      hasPassword: account.password_hash !== null,
      username: account.username,
      ...(dto.password_or_provider_token
        ? { providedToken: dto.password_or_provider_token }
        : {}),
      ...(dto.confirm_username ? { confirmUsername: dto.confirm_username } : {}),
    });
    if (method === 'provider_token' && dto.password_or_provider_token) {
      await this.auth.reauthenticate(userId, dto.password_or_provider_token);
    } else if (method === 'required') {
      throw new AppError(
        401,
        'reauthentication_required',
        'Confirm your username or provide a fresh sign-in token to delete the account',
      );
    }
    const requestId = uuidv7();
    const scheduledFor = dto.immediate
      ? new Date()
      : new Date(Date.now() + this.config.deletionGraceDays * 86_400_000);
    const requesterEmail = account.email;
    if (!requesterEmail) throw Errors.unauthenticated();

    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO account_deletion_request
           (id, user_id, requester_email, source, reason_code, confirmed_at, scheduled_for)
         VALUES ($1, $2, $3, 'app', $4, now(), $5)`,
        [requestId, userId, requesterEmail, dto.reason_code ?? null, scheduledFor],
      );
      if (!dto.immediate) {
        await client.query(
          `UPDATE app_user SET status = 'deactivated', updated_at = now() WHERE id = $1`,
          [userId],
        );
        await client.query(
          `UPDATE session SET revoked_at = now(), revoked_reason = 'deletion_requested',
                  updated_at = now()
            WHERE user_id = $1 AND revoked_at IS NULL`,
          [userId],
        );
      }
      await this.audit.record(
        {
          actorType: 'member',
          actorId: userId,
          action: dto.immediate ? 'account.deletion_requested_immediate' : 'account.deletion_requested',
          targetType: 'user',
          targetId: userId,
          after: { request_id: requestId, scheduled_for: scheduledFor.toISOString() },
        },
        client,
      );
    });

    if (dto.immediate) {
      await this.deletion.execute(userId);
    }
    return { scheduled_for: scheduledFor.toISOString() };
  }

  async requestExport(userId: string): Promise<{ export_id: string }> {
    const exportId = uuidv7();
    await this.database.query(
      `INSERT INTO account_export_request (id, user_id, state)
       VALUES ($1, $2, 'pending')`,
      [exportId, userId],
    );
    await this.exports.build(userId, exportId);
    await this.audit.record({
      actorType: 'member',
      actorId: userId,
      action: 'account.export_requested',
      targetType: 'export',
      targetId: exportId,
    });
    return { export_id: exportId };
  }

  async getExport(
    userId: string,
    exportId: string,
  ): Promise<{ state: string; download_url: string | null; expires_at: string | null }> {
    const result = await this.database.query<{
      state: string;
      expires_at: Date | null;
    }>(
      `SELECT state, expires_at FROM account_export_request WHERE id = $1 AND user_id = $2`,
      [exportId, userId],
    );
    const row = result.rows[0];
    if (!row) throw Errors.notFound('Export not found');
    let state = row.state;
    if (state === 'ready' && row.expires_at && row.expires_at <= new Date()) {
      state = 'expired';
      await this.database.query(
        `UPDATE account_export_request SET state = 'expired', updated_at = now() WHERE id = $1`,
        [exportId],
      );
    }
    const downloadUrl =
      state === 'ready'
        ? this.exports.downloadUrl(exportId, this.config.appOrigin)
        : null;
    return {
      state,
      download_url: downloadUrl,
      expires_at: row.expires_at ? row.expires_at.toISOString() : null,
    };
  }

  consents(userId: string): Promise<ConsentRow[]> {
    return this.auth.consents(userId);
  }

  updateMe(userId: string, dto: UpdateMeDto): Promise<void> {
    return this.auth.updateMe(userId, dto);
  }
}
