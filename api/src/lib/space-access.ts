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

const OPERATOR_ROLES = new Set(['space_admin', 'space_operator']);

/** Who may send in a Space: Org Owners, Org Admins, and Space Admins and Space Operators of this Space (SAAS_PRD.md section 16.3). */
export async function canOperateSpace(
  db: Db,
  userId: string,
  orgRole: string | null | undefined,
  spaceId: string,
): Promise<boolean> {
  if (isOrgAdmin(orgRole)) return true;
  const membership = await getSpaceMember(db, spaceId, userId);
  return membership !== undefined && OPERATOR_ROLES.has(membership.role);
}

const DRAFT_ROLES = new Set([...OPERATOR_ROLES, 'space_drafter']);

/** Who may submit a draft for approval: everyone who may send, plus Space Drafters (SAAS_PRD.md section 16.3). */
export async function canDraftInSpace(
  db: Db,
  userId: string,
  orgRole: string | null | undefined,
  spaceId: string,
): Promise<boolean> {
  if (isOrgAdmin(orgRole)) return true;
  const membership = await getSpaceMember(db, spaceId, userId);
  return membership !== undefined && DRAFT_ROLES.has(membership.role);
}

/**
 * Who may approve or reject a Space's announcements: Space Admins and above, plus anyone the Space names as a
 * designated approver (SAAS_PRD.md section 16.3). `designated` is the Space's JSON list of user ids, or null.
 */
export async function canApproveInSpace(
  db: Db,
  userId: string,
  orgRole: string | null | undefined,
  space: { id: string; approvalDesignated: string | null },
): Promise<boolean> {
  if (space.approvalDesignated) {
    const named = JSON.parse(space.approvalDesignated) as string[];
    if (named.includes(userId)) return true;
  }
  return canManageSpace(db, userId, orgRole, space.id);
}
