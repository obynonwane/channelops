const SENDER_ROLES = new Set(['space_admin', 'space_operator']);

const ORG_ADMINS = new Set(['org_owner', 'org_admin']);

/** Who may run a Space day to day: Org Owners and Org Admins, and Space Admins and Operators of that Space. */
export function canRunSpace(orgRole: string | null | undefined, spaceRole: string | null | undefined): boolean {
  return (orgRole != null && ORG_ADMINS.has(orgRole)) || (spaceRole != null && SENDER_ROLES.has(spaceRole));
}

/** Who may change people's roles, remove people and set the approval rules: Space Admins and above. */
export function canManageSpace(orgRole: string | null | undefined, spaceRole: string | null | undefined): boolean {
  return (orgRole != null && ORG_ADMINS.has(orgRole)) || spaceRole === 'space_admin';
}

/** Anyone who can send creates a Space: Org Owners and Org Admins, and operators and Space Admins in any Space. */
export function canCreateSpace(orgRole: string | null | undefined, joined: { myRole?: string | null }[]): boolean {
  if (orgRole === 'org_owner' || orgRole === 'org_admin') return true;
  return joined.some((s) => s.myRole != null && SENDER_ROLES.has(s.myRole));
}
