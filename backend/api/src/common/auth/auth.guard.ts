import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Database, verifyAccessToken, type AppConfig } from '@swolo/platform';
import type { Request } from 'express';
import { Errors } from '../app-error.js';
import {
  ALLOW_RESTRICTED_KEY,
  ALLOW_UNVERIFIED_KEY,
  IS_PUBLIC_KEY,
  OPTIONAL_AUTH_KEY,
} from '../http/decorators.js';
import { APP_CONFIG } from '../../tokens.js';
import type { AccountStatus, AuthenticatedPrincipal } from './principal.js';

interface SessionRow {
  id: string;
  user_id: string;
  revoked_at: Date | null;
  refresh_token_expires_at: Date;
  status: AccountStatus;
  email_verified_at: Date | null;
}

function bearer(header: string | undefined): string | undefined {
  if (!header) return undefined;
  const match = /^Bearer ([A-Za-z0-9\-._~+/]+=*)$/.exec(header);
  return match?.[1];
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(Database) private readonly database: Database,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const publicRoute = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (publicRoute) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const token = bearer(request.header('authorization'));
    const optional = this.reflector.getAllAndOverride<boolean>(OPTIONAL_AUTH_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!token) {
      if (optional) return true;
      throw Errors.unauthenticated();
    }

    let claims;
    try {
      claims = verifyAccessToken(token, this.config.jwtSigningKey, {
        issuer: this.config.jwtIssuer,
        audience: this.config.jwtAudience,
      });
    } catch {
      throw Errors.unauthenticated('The access token is invalid or expired');
    }

    const result = await this.database.query<SessionRow>(
      `SELECT s.id, s.user_id, s.revoked_at, s.refresh_token_expires_at,
              u.status, u.email_verified_at
         FROM session s
         JOIN app_user u ON u.id = s.user_id
        WHERE s.id = $1 AND s.user_id = $2`,
      [claims.sid, claims.sub],
    );
    const session = result.rows[0];
    if (!session || session.revoked_at || session.refresh_token_expires_at <= new Date()) {
      throw Errors.unauthenticated('The session has ended; sign in again');
    }
    const allowRestricted = this.reflector.getAllAndOverride<boolean>(ALLOW_RESTRICTED_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (
      !allowRestricted &&
      (session.status === 'deleted' || session.status === 'banned' || session.status === 'suspended')
    ) {
      throw Errors.accountRestricted();
    }
    if (session.status === 'deactivated') {
      throw Errors.accountDeactivated();
    }
    if (session.status === 'restricted' && !allowRestricted) {
      // A temporary restriction blocks mutations but not reading, safety,
      // privacy and account controls. Appeal routes opt in explicitly.
      const method = request.method.toUpperCase();
      const readOnly = method === 'GET' || method === 'HEAD' || method === 'OPTIONS';
      const path = request.path;
      const safePath =
        path.startsWith('/v1/appeals') ||
        path.startsWith('/v1/privacy') ||
        path.startsWith('/v1/safety') ||
        path.startsWith('/v1/notifications') ||
        path.startsWith('/v1/account') ||
        path.startsWith('/v1/auth');
      if (!readOnly && !safePath) throw Errors.accountRestricted();
    }

    const principal: AuthenticatedPrincipal = {
      userId: session.user_id,
      sessionId: session.id,
      accountStatus: session.status,
      emailVerified: session.email_verified_at !== null,
    };
    const allowUnverified = this.reflector.getAllAndOverride<boolean>(ALLOW_UNVERIFIED_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!principal.emailVerified && !allowUnverified) {
      throw Errors.emailNotVerified();
    }

    request.principal = principal;
    return true;
  }
}
