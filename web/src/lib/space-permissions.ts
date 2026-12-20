const SENDER_ROLES = new Set(['space_admin', 'space_operator']);

/** Anyone who can send creates a Space: Org Owners and Org Admins, and operators and Space Admins in any Space. */
export function canCreateSpace(orgRole: string | null | undefined, joined: { myRole?: string | null }[]): boolean {
  if (orgRole === 'org_owner' || orgRole === 'org_admin') return true;
  return joined.some((s) => s.myRole != null && SENDER_ROLES.has(s.myRole));
}
