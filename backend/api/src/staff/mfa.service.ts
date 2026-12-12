import { Inject, Injectable } from '@nestjs/common';
import { Database, type AppConfig } from '@swolo/platform';
import type { Request } from 'express';
import { AppError, Errors } from '../common/app-error.js';
import { AuditService } from '../common/audit/audit.service.js';
import { APP_CONFIG } from '../tokens.js';
import {
  decryptSecret,
  deriveMfaKey,
  encryptSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  otpauthUri,
  recoveryCodeHash,
  verifyTotp,
} from './totp.js';

interface MfaRow {
  id: string;
  email: string;
  mfa_enabled: boolean;
  mfa_secret_encrypted: string | null;
  mfa_pending_secret_encrypted: string | null;
  mfa_last_counter: string | null;
}

export interface EnrolmentChallenge {
  readonly secret: string;
  readonly otpauth_uri: string;
  readonly recovery_codes: string[];
}

/**
 * Staff second factor. Secrets never leave the server after activation and are
 * encrypted at rest; recovery codes are stored as keyed hashes and are single
 * use. A TOTP time step is accepted once and never again.
 */
@Injectable()
export class StaffMfaService {
  private readonly key: Buffer;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(Database) private readonly database: Database,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {
    this.key = deriveMfaKey(config.staffJwtSigningKey);
  }

  private async row(staffId: string): Promise<MfaRow> {
    const result = await this.database.query<MfaRow>(
      `SELECT id, email::text AS email, mfa_enabled, mfa_secret_encrypted,
              mfa_pending_secret_encrypted, mfa_last_counter::text AS mfa_last_counter
         FROM staff_user WHERE id = $1`,
      [staffId],
    );
    const row = result.rows[0];
    if (!row) throw Errors.notFound('Staff account not found');
    return row;
  }

  /**
   * Starts enrolment. The existing factor, if any, keeps working until the new
   * code is proved, so a failed enrolment never locks a moderator out.
   */
  async beginEnrolment(
    staff: { readonly id: string; readonly email: string },
    request: Request,
  ): Promise<EnrolmentChallenge> {
    const current = await this.row(staff.id);
    if (current.mfa_enabled) {
      throw Errors.conflict(
        'mfa_already_enabled',
        'This account already has an authenticator. Ask an administrator to reset it.',
      );
    }
    const generated = generateTotpSecret();
    const recoveryCodes = generateRecoveryCodes();
    const encrypted = encryptSecret(this.key, generated.base32);

    await this.database.transaction(async (client) => {
      await client.query(
        `UPDATE staff_user
            SET mfa_pending_secret_encrypted = $2, updated_at = now()
          WHERE id = $1`,
        [staff.id, encrypted],
      );
      await client.query('DELETE FROM staff_recovery_code WHERE staff_user_id = $1 AND used_at IS NULL', [
        staff.id,
      ]);
      for (const code of recoveryCodes) {
        await client.query(
          `INSERT INTO staff_recovery_code (staff_user_id, code_hash) VALUES ($1, $2)`,
          [staff.id, recoveryCodeHash(this.config.staffJwtSigningKey, staff.id, code)],
        );
      }
      await this.audit.record(
        {
          actorType: 'staff',
          actorId: staff.id,
          action: 'staff.mfa.enrolment_started',
          targetType: 'staff_user',
          targetId: staff.id,
          after: { ip_hash: true },
        },
        client,
      );
    });
    void request;

    return {
      secret: generated.base32,
      otpauth_uri: otpauthUri({
        secret: generated.base32,
        account: staff.email,
        issuer: 'SWOLO Staff',
      }),
      recovery_codes: recoveryCodes,
    };
  }

  /** Activates the pending secret after the operator proves possession. */
  async activate(staffId: string, code: string): Promise<void> {
    const current = await this.row(staffId);
    if (current.mfa_enabled) {
      throw Errors.conflict('mfa_already_enabled', 'This account already has an authenticator');
    }
    if (!current.mfa_pending_secret_encrypted) {
      throw Errors.conflict('mfa_not_started', 'Start enrolment before activating the authenticator');
    }
    const secret = Buffer.from(
      decryptSecret(this.key, current.mfa_pending_secret_encrypted),
      'utf8',
    );
    const verification = verifyTotp(secret, code, { atMs: Date.now() });
    if (!verification) {
      throw new AppError(401, 'invalid_mfa_code', 'That authenticator code is not valid');
    }
    await this.database.transaction(async (client) => {
      await client.query(
        `UPDATE staff_user
            SET mfa_secret_encrypted = mfa_pending_secret_encrypted,
                mfa_pending_secret_encrypted = NULL,
                mfa_enabled = true,
                mfa_enrolled_at = now(),
                mfa_last_counter = $2,
                updated_at = now()
          WHERE id = $1 AND mfa_pending_secret_encrypted IS NOT NULL`,
        [staffId, verification.counter],
      );
      await this.audit.record(
        {
          actorType: 'staff',
          actorId: staffId,
          action: 'staff.mfa.activated',
          targetType: 'staff_user',
          targetId: staffId,
        },
        client,
      );
    });
  }

  /**
   * Verifies a TOTP code or a recovery code. The counter update is conditional
   * in SQL, so two concurrent requests cannot both accept the same time step.
   */
  async verify(staffId: string, code: string): Promise<'totp' | 'recovery'> {
    const current = await this.row(staffId);
    if (!current.mfa_enabled || !current.mfa_secret_encrypted) {
      throw Errors.conflict('mfa_not_enabled', 'This account has no authenticator');
    }
    const secret = Buffer.from(decryptSecret(this.key, current.mfa_secret_encrypted), 'utf8');
    const lastCounter =
      current.mfa_last_counter === null ? null : Number(current.mfa_last_counter);
    const verification = verifyTotp(secret, code, {
      atMs: Date.now(),
      lastCounter: Number.isSafeInteger(lastCounter) ? lastCounter : null,
    });
    if (verification) {
      const updated = await this.database.query(
        `UPDATE staff_user
            SET mfa_last_counter = $2, updated_at = now()
          WHERE id = $1
            AND (mfa_last_counter IS NULL OR mfa_last_counter < $2)`,
        [staffId, verification.counter],
      );
      if (updated.rowCount === 1) return 'totp';
      // A concurrent request accepted this step first: treat it as a replay.
      throw new AppError(401, 'invalid_mfa_code', 'That authenticator code was already used');
    }

    const hash = recoveryCodeHash(this.config.staffJwtSigningKey, staffId, code);
    const recovery = await this.database.query(
      `UPDATE staff_recovery_code
          SET used_at = now()
        WHERE staff_user_id = $1 AND code_hash = $2 AND used_at IS NULL
        RETURNING id`,
      [staffId, hash],
    );
    if (recovery.rowCount === 1) {
      await this.audit.record({
        actorType: 'staff',
        actorId: staffId,
        action: 'staff.mfa.recovery_code_used',
        targetType: 'staff_user',
        targetId: staffId,
      });
      return 'recovery';
    }
    throw new AppError(401, 'invalid_mfa_code', 'That authenticator code is not valid');
  }

  async status(staffId: string): Promise<{
    enabled: boolean;
    enrolled_at: string | null;
    recovery_codes_remaining: number;
  }> {
    const result = await this.database.query<{
      mfa_enabled: boolean;
      mfa_enrolled_at: Date | null;
      remaining: number;
    }>(
      `SELECT s.mfa_enabled, s.mfa_enrolled_at,
              (SELECT count(*)::int FROM staff_recovery_code c
                WHERE c.staff_user_id = s.id AND c.used_at IS NULL) AS remaining
         FROM staff_user s WHERE s.id = $1`,
      [staffId],
    );
    const row = result.rows[0];
    if (!row) throw Errors.notFound('Staff account not found');
    return {
      enabled: row.mfa_enabled,
      enrolled_at: row.mfa_enrolled_at?.toISOString() ?? null,
      recovery_codes_remaining: row.remaining,
    };
  }
}
