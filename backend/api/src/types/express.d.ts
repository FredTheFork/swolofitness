import type { AuthenticatedPrincipal } from '../common/auth/principal.js';
import type { StaffPrincipal } from '../staff/principal.js';

declare global {
  namespace Express {
    interface Request {
      principal?: AuthenticatedPrincipal;
      staffPrincipal?: StaffPrincipal;
    }
  }
}

export {};
