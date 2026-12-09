import { HttpException } from '@nestjs/common';

export interface FieldIssue {
  readonly field: string;
  readonly code: string;
  readonly message: string;
}

/**
 * A contract-level error. `code` is the stable machine-readable value clients
 * localise against; `detail` is human-facing and never contains internals.
 */
export class AppError extends HttpException {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    readonly clientDetail: string,
    readonly issues?: readonly FieldIssue[],
  ) {
    super(clientDetail, statusCode);
  }
}

const TITLES: Readonly<Record<string, string>> = {
  validation_failed: 'Request validation failed',
  unsupported_media_type: 'Unsupported media type',
  unauthenticated: 'Authentication required',
  invalid_credentials: 'Invalid email or password',
  token_reused: 'Session revoked',
  forbidden: 'Forbidden',
  account_restricted: 'Account restricted',
  account_deactivated: 'Account deactivated',
  email_not_verified: 'Email verification required',
  consent_required: 'Consent required',
  not_found: 'Not found',
  conflict: 'Conflict',
  rate_limited: 'Too many requests',
  payload_too_large: 'Payload too large',
  provider_not_configured: 'Provider not configured',
  internal_error: 'Internal server error',
};

export function problemTitle(code: string, fallback: string): string {
  return TITLES[code] ?? fallback;
}

export const Errors = {
  validation: (issues: readonly FieldIssue[], detail = 'The request contains invalid fields') =>
    new AppError(400, 'validation_failed', detail, issues),
  malformed: () => new AppError(400, 'bad_request', 'Malformed request body'),
  unauthenticated: (detail = 'A valid access token is required') =>
    new AppError(401, 'unauthenticated', detail),
  invalidCredentials: () =>
    new AppError(401, 'invalid_credentials', 'Email or password is incorrect'),
  tokenReused: () =>
    new AppError(401, 'token_reused', 'This session was revoked because its token was reused'),
  forbidden: (detail = 'You are not permitted to perform this action') =>
    new AppError(403, 'forbidden', detail),
  accountRestricted: () =>
    new AppError(403, 'account_restricted', 'This account cannot perform that action'),
  accountDeactivated: () =>
    new AppError(403, 'account_deactivated', 'This account is deactivated; sign in to recover it'),
  emailNotVerified: () =>
    new AppError(403, 'email_not_verified', 'Verify your email address to continue'),
  consentRequired: (detail: string) => new AppError(403, 'consent_required', detail),
  notFound: (detail = 'The requested resource was not found') =>
    new AppError(404, 'not_found', detail),
  conflict: (code: string, detail: string) => new AppError(409, code, detail),
  idempotencyConflict: () =>
    new AppError(409, 'idempotency_conflict', 'This idempotency key was used with a different request'),
  rateLimited: (retryAfterSeconds: number) =>
    new AppError(429, 'rate_limited', `Retry after ${String(retryAfterSeconds)} seconds`),
  providerNotConfigured: (provider: string) =>
    new AppError(
      503,
      'provider_not_configured',
      `${provider} sign-in is not configured in this environment`,
    ),
  dependency: (detail = 'A required dependency is unavailable') =>
    new AppError(503, 'dependency_unavailable', detail),
} as const;
