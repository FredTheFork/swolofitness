import { Inject, Injectable } from '@nestjs/common';
import {
  Database,
  hmacHex,
  randomToken,
  signAccessToken,
  sha256Hex,
  uuidv7,
  type AppConfig,
} from '@swolo/platform';
import type { Request } from 'express';
import { AppError, Errors } from '../common/app-error.js';
import { AuditService } from '../common/audit/audit.service.js';
import { APP_CONFIG } from '../tokens.js';
import { dummyPasswordHash, verifyPassword } from '../auth/password.js';
import type { StaffLoginDto } from './dto.js';
import { StaffMfaService } from './mfa.service.js';
import type { StaffPrincipal, StaffRole } from './principal.js';

const STAFF_SESSION_SECONDS = 30 * 60;

interface StaffRow {
  id: string;
  email: string;
  display_name: string;
  password_hash: string;
  role: StaffRole;
  mfa_enabled: boolean;
  is_active: boolean;
}

export interface StaffSession {
  readonly access_token: string;
  readonly token_type: 'Bearer';
  readonly expires_in: number;
  readonly session_id: string;
  readonly staff: {
    readonly id: string;
    readonly display_name: string;
    readonly role: StaffRole;
    readonly email: string;
  };
}

@Injectable()
export class StaffAuthService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(Database) private readonly database: Database,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(StaffMfaService) private readonly mfa: StaffMfaService,
  ) {}

  /** Verifies a staff email and password without creating a session. */
  private async authenticate(email: string, password: string): Promise<StaffRow> {
    const result = await this.database.query<StaffRow>(
      `SELECT id, email::text AS email, display_name, password_hash, role,
              mfa_enabled, is_active
         FROM staff_user WHERE email = $1`,
      [email.trim().toLowerCase()],
    );
    const staff = result.rows[0];
    if (!staff || !staff.is_active) {
      await verifyPassword(await dummyPasswordHash(), password);
      throw Errors.invalidCredentials();
    }
    if (!(await verifyPassword(staff.password_hash, password))) {
      throw Errors.invalidCredentials();
    }
    return staff;
  }

  async enrolMfa(
    dto: { readonly email: string; readonly password: string },
    request: Request,
  ): Promise<{ secret: string; otpauth_uri: string; recovery_codes: string[] }> {
    const staff = await this.authenticate(dto.email, dto.password);
    return this.mfa.beginEnrolment({ id: staff.id, email: staff.email }, request);
  }

  async activateMfa(dto: {
    readonly email: string;
    readonly password: string;
    readonly mfa_code: string;
  }): Promise<{ enabled: boolean; enrolled_at: string | null; recovery_codes_remaining: number }> {
    const staff = await this.authenticate(dto.email, dto.password);
    await this.mfa.activate(staff.id, dto.mfa_code);
    return this.mfa.status(staff.id);
  }

  async mfaStatus(principal: StaffPrincipal) {
    return this.mfa.status(principal.staffId);
  }

  async login(dto: StaffLoginDto, request: Request): Promise<StaffSession> {
    const staff = await this.authenticate(dto.email, dto.password);
    if (staff.mfa_enabled) {
      if (!dto.mfa_code) {
        throw new AppError(
          401,
          'mfa_required',
          'Enter the 6-digit code from your authenticator app, or a recovery code',
        );
      }
      await this.mfa.verify(staff.id, dto.mfa_code);
    } else if (this.config.isProduction) {
      // Production must never accept a password-only staff login. The account
      // must enrol an authenticator first; this is not a configuration switch.
      throw new AppError(
        403,
        'staff_mfa_enrolment_required',
        'This staff account must enrol an authenticator before it can sign in',
      );
    }

    const sessionId = uuidv7();
    const expiresAt = new Date(Date.now() + STAFF_SESSION_SECONDS * 1000);
    const accessToken = signAccessToken(staff.id, sessionId, this.config.staffJwtSigningKey, {
      issuer: this.config.jwtIssuer,
      audience: 'swolo-admin',
      ttlSeconds: STAFF_SESSION_SECONDS,
    });
    await this.database.transaction(async (client) => {
      await client.query(
        `INSERT INTO staff_session
           (id, staff_user_id, refresh_token_hash, ip_hash, expires_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          sessionId,
          staff.id,
          hmacHex(this.config.staffJwtSigningKey, randomToken(32)),
          sha256Hex(request.ip ?? 'unknown'),
          expiresAt,
        ],
      );
      await this.audit.record(
        {
          actorType: 'staff',
          actorId: staff.id,
          action: 'staff.login',
          targetType: 'staff_user',
          targetId: staff.id,
        },
        client,
      );
    });

    return {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: STAFF_SESSION_SECONDS,
      session_id: sessionId,
      staff: {
        id: staff.id,
        email: staff.email,
        display_name: staff.display_name,
        role: staff.role,
      },
    };
  }

  async logout(principal: StaffPrincipal): Promise<void> {
    await this.database.query(
      'UPDATE staff_session SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL',
      [principal.sessionId],
    );
    await this.audit.record({
      actorType: 'staff',
      actorId: principal.staffId,
      action: 'staff.logout',
      targetType: 'staff_user',
      targetId: principal.staffId,
    });
  }

  me(principal: StaffPrincipal): StaffPrincipal {
    return principal;
  }

  /**
   * Validates a staff session for the server-rendered console, which cannot
   * carry a bearer header on a browser navigation. The session row is the same
   * one the API guard checks, so revoking it ends both channels.
   */
  async validateSession(sessionId: string): Promise<StaffPrincipal> {
    const result = await this.database.query<{
      staff_user_id: string;
      display_name: string;
      role: StaffRole;
      is_active: boolean;
      revoked_at: Date | null;
      expires_at: Date;
    }>(
      `SELECT s.staff_user_id, u.display_name, u.role, u.is_active, s.revoked_at, s.expires_at
         FROM staff_session s
         JOIN staff_user u ON u.id = s.staff_user_id
        WHERE s.id = $1`,
      [sessionId],
    );
    const session = result.rows[0];
    if (
      !session ||
      !session.is_active ||
      session.revoked_at ||
      session.expires_at.getTime() <= Date.now()
    ) {
      throw Errors.unauthenticated('The staff session has ended; sign in again');
    }
    return {
      staffId: session.staff_user_id,
      sessionId,
      role: session.role,
      displayName: session.display_name,
    };
  }


  static sessionSeconds(): number {
    return STAFF_SESSION_SECONDS;
  }
}
