import type { Db } from '../db/index.js';
import { canDraftInSpace, canSeeSpace, isOrgAdmin, resolveAddSpace, type Caller } from '../lib/space-access.js';

type Choice = { shared?: boolean | undefined; spaceId?: string | undefined };
export type TemplateSpace =
  { ok: true; spaceId: string | null } | { ok: false; error: string; status: 400 | 403 | 404 };

export const ONLY_ADMINS_SHARE = 'Only an Org Owner or Org Admin can share a template with every Space.';

/**
 * The Space a template is saved in, or null when it is shared with every Space. Anyone who may draft in a Space may save
 * there; sharing with every Space is for Org Owners and Org Admins, and for a personal template only its author sees.
 */
export async function resolveTemplateSpace(
  db: Db,
  caller: Caller,
  choice: Choice,
  personal: boolean,
): Promise<TemplateSpace> {
  if (choice.shared) {
    if (!isOrgAdmin(caller.orgRole) && !personal) return { ok: false, error: ONLY_ADMINS_SHARE, status: 403 };
    return { ok: true, spaceId: null };
  }
  const space = await resolveAddSpace(db, caller, choice.spaceId, canDraftInSpace);
  return 'error' in space
    ? { ok: false, error: space.error, status: space.status }
    : { ok: true, spaceId: space.spaceId };
}

/** A template of a Space the person cannot see is not found; a shared one is always visible. */
export async function templateSeen(db: Db, caller: Caller, template: { spaceId: string | null }): Promise<boolean> {
  return template.spaceId === null || (await canSeeSpace(db, caller, template.spaceId));
}
