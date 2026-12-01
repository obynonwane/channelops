import { getSpaceMember } from '../repositories/spaces.js';
import type { Db } from '../db/index.js';

/** Org Owners and Org Admins act across every Space (SAAS_PRD.md section 16.3). */
export function isOrgAdmin(orgRole: string | null | undefined): boolean {
  return orgRole === 'org_owner' || orgRole === 'org_admin';
}

export function isOrgOwner(orgRole: string | null | undefined): boolean {
  return orgRole === 'org_owner';
}

/**
 * Who may manage a Space: its members and their roles, its approval settings, its details and email sender. That is
 * an Org Owner, an Org Admin, or anyone holding the Space Admin role in this Space (a Space Admin of another Space
 * does not count).
 */
export async function canManageSpace(
  db: Db,
  userId: string,
  orgRole: string | null | undefined,
  spaceId: string,
): Promise<boolean> {
  if (isOrgAdmin(orgRole)) return true;
  const membership = await getSpaceMember(db, spaceId, userId);
  return membership?.role === 'space_admin';
}
