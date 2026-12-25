import type { Db } from '../db/index.js';
import {
  canDraftInAnySpace,
  canDraftInSpace,
  canSeeSpace,
  isOrgAdmin,
  resolveAddSpace,
  type Caller,
} from '../lib/space-access.js';

type Choice = { shared?: boolean | undefined; spaceId?: string | undefined };
export type TemplateSpace =
  { ok: true; spaceId: string | null } | { ok: false; error: string; status: 400 | 403 | 404 };

export const NO_ACCESS_TO_SAVE = 'You do not have access to save templates in that Space.';
export const NO_ACCESS_TO_CHANGE = 'You do not have access to change templates in that Space.';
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

/**
 * A template of a Space is changed by someone who may draft in it. A shared one is changed by anyone who may draft in some
 * Space, so a Viewer who can read it cannot change it for every Space.
 */
export async function templateEditable(db: Db, caller: Caller, template: { spaceId: string | null }): Promise<boolean> {
  if (template.spaceId === null) return canDraftInAnySpace(db, caller.userId, caller.orgRole);
  return canDraftInSpace(db, caller.userId, caller.orgRole, template.spaceId);
}

type Stored = { spaceId: string | null; visibility: string };
type Edit = Choice & { visibility?: string | undefined };

/**
 * The Space after an edit: undefined when the edit leaves it where it is (a plain text edit sends `shared` as it already
 * is), the new Space or null when it moves or is shared. Making a personal template visible to others never publishes it
 * to every Space unless an Org Owner or Org Admin does it.
 */
export async function spaceAfterEdit(
  db: Db,
  caller: Caller,
  stored: Stored,
  edit: Edit,
): Promise<TemplateSpace | null> {
  const personal = (edit.visibility ?? stored.visibility) === 'personal';
  const moves = edit.spaceId !== undefined || (edit.shared !== undefined && edit.shared !== (stored.spaceId === null));
  if (moves) return resolveTemplateSpace(db, caller, edit, personal);
  const publishes = stored.spaceId === null && stored.visibility === 'personal' && !personal;
  if (publishes && !isOrgAdmin(caller.orgRole)) return { ok: false, error: ONLY_ADMINS_SHARE, status: 403 };
  return null;
}
