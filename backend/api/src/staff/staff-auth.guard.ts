import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Database, verifyAccessToken, type AppConfig } from '@swolo/platform';
import type { Request } from 'express';
import { Errors } from '../common/app-error.js';
import { APP_CONFIG } from '../tokens.js';
import type { StaffRole } from './principal.js';

function bearer(header: string | undefined): string | undefined {
  if (!header) return undefined;
  const match = /^Bearer ([A-Za-z0-9\-._~+/]+=*)$/.exec(header);
  return match?.[1];
}

@Injectable()
export class StaffAuthGuard implements CanActivate {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(Database) private readonly database: Database,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const token = bearer(request.header('authorization'));
    if (!token) throw Errors.unauthenticated('Staff credentials are required');

    let claims;
    try {
      claims = verifyAccessToken(token, this.config.staffJwtSigningKey, {
        issuer: this.config.jwtIssuer,
        audience: 'swolo-admin',
      });
    } catch {
      throw Errors.unauthenticated('The staff access token is invalid or expired');
    }

    const result = await this.database.query<{
      id: string;
      display_name: string;
      role: StaffRole;
      is_active: boolean;
      revoked_at: Date | null;
      expires_at: Date;
    }>(
      `SELECT s.id, u.display_name, u.role, u.is_active, s.revoked_at, s.expires_at
         FROM staff_session s
         JOIN staff_user u ON u.id = s.staff_user_id
        WHERE s.id = $1 AND s.staff_user_id = $2`,
      [claims.sid, claims.sub],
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

    request.staffPrincipal = {
      staffId: claims.sub,
      sessionId: session.id,
      role: session.role,
      displayName: session.display_name,
    };
    return true;
  }
}
