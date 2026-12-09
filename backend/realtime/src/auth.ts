import { jwtVerify, type JWTPayload } from 'jose';
import type { AppConfig } from '@swolo/platform';

export interface RealtimePrincipal {
  readonly userId: string;
  readonly sessionId: string;
  readonly expiresAt: number;
}

export class AuthenticationError extends Error {
  constructor(message = 'Authentication required') {
    super(message);
    this.name = 'AuthenticationError';
  }
}

function bearerToken(header: string | undefined): string {
  if (!header) {
    throw new AuthenticationError();
  }
  const match = /^Bearer ([A-Za-z0-9\-._~+/]+=*)$/.exec(header);
  if (!match?.[1]) {
    throw new AuthenticationError();
  }
  return match[1];
}

/**
 * Verifies the same access token the HTTP API issues. Header authentication is
 * mandatory: query-string tokens are never accepted because proxies log URLs.
 */
export async function verifyUpgrade(
  authorizationHeader: string | undefined,
  config: AppConfig,
): Promise<RealtimePrincipal> {
  const token = bearerToken(authorizationHeader);
  let payload: JWTPayload;
  try {
    ({ payload } = await jwtVerify(
      token,
      new TextEncoder().encode(config.jwtSigningKey),
      {
        algorithms: ['HS256'],
        issuer: config.jwtIssuer,
        audience: config.jwtAudience,
        clockTolerance: 5,
      },
    ));
  } catch {
    throw new AuthenticationError('Invalid or expired access token');
  }

  if (payload.typ !== 'access') {
    throw new AuthenticationError('Access token required');
  }
  if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string') {
    throw new AuthenticationError('Access token is missing required claims');
  }
  if (typeof payload.exp !== 'number') {
    throw new AuthenticationError('Access token has no expiry');
  }

  return {
    userId: payload.sub,
    sessionId: payload.sid,
    expiresAt: payload.exp,
  };
}
