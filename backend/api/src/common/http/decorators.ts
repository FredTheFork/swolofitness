import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedPrincipal } from '../auth/principal.js';

export const IS_PUBLIC_KEY = 'swolo:public';
export const OPTIONAL_AUTH_KEY = 'swolo:optional-auth';
export const ALLOW_UNVERIFIED_KEY = 'swolo:allow-unverified';
export const ALLOW_RESTRICTED_KEY = 'swolo:allow-restricted';
export const RATE_LIMIT_KEY = 'swolo:rate-limit';
export const IDEMPOTENT_KEY = 'swolo:idempotent';

/** No credentials may be presented; the route is fully anonymous. */
export const Public = (): MethodDecorator & ClassDecorator =>
  SetMetadata(IS_PUBLIC_KEY, true);

/** Credentials are honoured when present but are not required. */
export const OptionalAuth = (): MethodDecorator & ClassDecorator =>
  SetMetadata(OPTIONAL_AUTH_KEY, true);

/** An unverified account may call this route (verification, logout, /me). */
export const AllowUnverified = (): MethodDecorator & ClassDecorator =>
  SetMetadata(ALLOW_UNVERIFIED_KEY, true);

/** A restricted, suspended or banned member may use this route to appeal. */
export const AllowRestricted = (): MethodDecorator & ClassDecorator =>
  SetMetadata(ALLOW_RESTRICTED_KEY, true);

export interface RateLimitOptions {
  readonly limit: number;
  readonly windowSeconds: number;
}

export const RateLimit = (options: RateLimitOptions): MethodDecorator =>
  SetMetadata(RATE_LIMIT_KEY, options);

/** Requires an `Idempotency-Key`; retries return the first response. */
export const Idempotent = (): MethodDecorator => SetMetadata(IDEMPOTENT_KEY, true);

export const CurrentPrincipal = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedPrincipal => {
    const request = context.switchToHttp().getRequest<Request>();
    if (!request.principal) {
      throw new Error('CurrentPrincipal used on a public route');
    }
    return request.principal;
  },
);
