export type StaffRole = 'moderator' | 'admin' | 'support';

export interface StaffPrincipal {
  readonly staffId: string;
  readonly sessionId: string;
  readonly role: StaffRole;
  readonly displayName: string;
}

export function requireStaff(request: {
  staffPrincipal?: StaffPrincipal;
}): StaffPrincipal {
  if (!request.staffPrincipal) {
    throw new Error('Staff principal is missing: the staff auth guard did not run');
  }
  return request.staffPrincipal;
}
