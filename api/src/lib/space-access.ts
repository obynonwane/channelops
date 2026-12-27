import { z } from 'zod';
import type { Context } from 'hono';
import type { HonoEnv } from '../hono-types.js';
import { getSpace, getSpaceMember, listUserSpaceIds, oldestActiveSpaceId } from '../repositories/spaces.js';
import type { Db } from '../db/index.js';

/** Org Owners and Org Admins act across every Space (SAAS_PRD.md section 16.3). */
export function isOrgAdmin(orgRole: string | null | undefined): boolean {
  return orgRole === 'org_owner' || orgRole === 'org_admin';
}

export function isOrgOwner(orgRole: string | null | undefined): boolean {
  return orgRole === 'org_owner';
}

/**
 * Who may manage a Space's people and approvals: change or remove members, grant the Space Admin role, and set the
 * approval rules. That is an Org Owner, an Org Admin, or anyone holding the Space Admin role in this Space (a Space
 * Admin of another Space does not count). Its details, email sender and adding people are for `canOperateSpace`.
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

const designatedList = z.array(z.string());

export function parseDesignated(raw: string | null): string[] | null {
  if (!raw) return null;
  try {
    const parsed = designatedList.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Who may approve or reject a Space's announcements (SAAS_PRD.md section 16.3). With no designated list: Space
 * Operators, Space Admins and above. With a list: only the people named, and only while they still belong to the Space (an Org Owner
 * or Org Admin named in it always counts).
 */
export async function canApproveInSpace(
  db: Db,
  userId: string,
  orgRole: string | null | undefined,
  space: { id: string; approvalDesignated: string | null },
): Promise<boolean> {
  const named = parseDesignated(space.approvalDesignated);
  if (!named) return canOperateSpace(db, userId, orgRole, space.id);
  if (!named.includes(userId)) return false;
  if (isOrgAdmin(orgRole)) return true;
  return (await getSpaceMember(db, space.id, userId)) !== undefined;
}

/** Who may draft in at least one Space: anyone holding a drafting role in some Space, and Org Owners and Org Admins. */
export async function canDraftInAnySpace(db: Db, userId: string, orgRole: string | null | undefined): Promise<boolean> {
  if (isOrgAdmin(orgRole)) return true;
  const memberships = await listUserSpaceIds(db, userId);
  return memberships.some((m) => DRAFT_ROLES.has(m.role));
}

/** Who may manage at least one Space: Org Owners, Org Admins and anyone holding the Space Admin role somewhere. */
export async function canManageAnySpace(db: Db, userId: string, orgRole: string | null | undefined): Promise<boolean> {
  if (isOrgAdmin(orgRole)) return true;
  const memberships = await listUserSpaceIds(db, userId);
  return memberships.some((m) => m.role === 'space_admin');
}

/** Who may change audiences: anyone who may send in at least one Space, and Org Owners and Org Admins. */
export async function canSendInAnySpace(db: Db, userId: string, orgRole: string | null | undefined): Promise<boolean> {
  if (isOrgAdmin(orgRole)) return true;
  const memberships = await listUserSpaceIds(db, userId);
  return memberships.some((m) => OPERATOR_ROLES.has(m.role));
}

export type Caller = { orgId: string; userId: string; orgRole: string | null | undefined };

export const callerOf = (c: Context<HonoEnv>): Caller => ({
  orgId: c.get('orgId'),
  userId: c.get('userId'),
  orgRole: c.get('orgRole'),
});

/** The Spaces a person may see. `null` means all of them, and also things that sit in no Space (Org Owners and Org Admins). */
export type SpaceScope = { spaceIds: string[] } | null;

/** Whether the Space is in the caller's organisation and they may see it: a member of any role, an Org Owner or an Org Admin. */
export async function canSeeSpace(db: Db, caller: Caller, spaceId: string): Promise<boolean> {
  if (!(await getSpace(db, spaceId, caller.orgId))) return false;
  if (isOrgAdmin(caller.orgRole)) return true;
  return (await getSpaceMember(db, spaceId, caller.userId)) !== undefined;
}

/**
 * The Spaces a request covers. With a `spaceId`: that Space, or `undefined` when the caller may not see it (answer "not
 * found", never "forbidden"). Without one: every Space the caller belongs to, or everything for an Org Owner or Admin.
 */
export async function resolveSpaceScope(db: Db, caller: Caller, spaceId?: string): Promise<SpaceScope | undefined> {
  if (spaceId) {
    const known = z.string().uuid().safeParse(spaceId).success && (await canSeeSpace(db, caller, spaceId));
    return known ? { spaceIds: [spaceId] } : undefined;
  }
  if (isOrgAdmin(caller.orgRole)) return null;
  return { spaceIds: (await listUserSpaceIds(db, caller.userId)).map((m) => m.spaceId) };
}

export type AddSpace = { spaceId: string } | { error: string; status: 400 | 403 | 404 };

export const CHOOSE_A_SPACE = 'Choose a Space first.';
export const NO_ACCESS_TO_ADD = 'You do not have access to add channels to that Space.';

/**
 * The Space a new channel or audience goes into. An explicit `spaceId` wins; without one, the person's only Space; for an
 * Org Owner or Admin in several, the oldest Space; a member of several must choose. The person must be able to send in it.
 */
export async function resolveAddSpace(
  db: Db,
  caller: Caller,
  spaceId?: string,
  mayAct: typeof canOperateSpace = canOperateSpace,
): Promise<AddSpace> {
  const picked = spaceId ?? (await defaultSpaceOf(db, caller));
  if (picked === 'choose') return { error: CHOOSE_A_SPACE, status: 400 };
  if (picked === undefined) return { error: NO_ACCESS_TO_ADD, status: 403 };
  if (!z.string().uuid().safeParse(picked).success || !(await canSeeSpace(db, caller, picked))) {
    return { error: 'Space not found', status: 404 };
  }
  if (!(await mayAct(db, caller.userId, caller.orgRole, picked))) {
    return { error: NO_ACCESS_TO_ADD, status: 403 };
  }
  return { spaceId: picked };
}

async function defaultSpaceOf(db: Db, caller: Caller): Promise<string | undefined> {
  const mine = await listUserSpaceIds(db, caller.userId);
  const [only] = mine;
  if (mine.length === 1 && only) return only.spaceId;
  if (isOrgAdmin(caller.orgRole)) return oldestActiveSpaceId(db, caller.orgId);
  return mine.length > 1 ? 'choose' : undefined;
}
