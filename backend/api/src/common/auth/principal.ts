import type { Request } from 'express';

export type AccountStatus =
  | 'active'
  | 'restricted'
  | 'suspended'
  | 'banned'
  | 'deactivated'
  | 'deleted';

export interface AuthenticatedPrincipal {
  readonly userId: string;
  readonly sessionId: string;
  readonly accountStatus: AccountStatus;
  readonly emailVerified: boolean;
}

export function requirePrincipal(request: Request): AuthenticatedPrincipal {
  if (!request.principal) {
    throw new Error('Principal is missing: the auth guard did not run');
  }
  return request.principal;
}
