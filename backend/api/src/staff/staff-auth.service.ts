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
  ) {}

  async login(dto: StaffLoginDto, request: Request): Promise<StaffSession> {
    const email = dto.email.trim().toLowerCase();
    const result = await this.database.query<StaffRow>(
      `SELECT id, email::text AS email, display_name, password_hash, role,
              mfa_enabled, is_active
         FROM staff_user WHERE email = $1`,
      [email],
    );
    const staff = result.rows[0];
    if (!staff || !staff.is_active) {
      await verifyPassword(await dummyPasswordHash(), dto.password);
      throw Errors.invalidCredentials();
    }
    if (!(await verifyPassword(staff.password_hash, dto.password))) {
      throw Errors.invalidCredentials();
    }
    if (staff.mfa_enabled) {
      // TOTP verification is deliberately not faked: an enabled second factor
      // must fail closed until the authenticator flow is implemented.
      throw new AppError(
        503,
        'staff_mfa_not_supported',
        'This staff account requires an authenticator app, which is not yet available',
      );
    }
    if (this.config.isProduction) {
      // Production must never accept a password-only staff login.
      throw new AppError(
        503,
        'staff_mfa_required',
        'Staff sign-in requires MFA; production staff MFA is not configured',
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

  static sessionSeconds(): number {
    return STAFF_SESSION_SECONDS;
  }
}
