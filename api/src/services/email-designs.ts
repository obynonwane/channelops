import { z } from 'zod';
import type { Db } from '../db/index.js';
import {
  canDraftInSpace,
  canManageSpace,
  canSeeSpace,
  NO_ACCESS_TO_ADD,
  resolveAddSpace,
  type Caller,
} from '../lib/space-access.js';
import { isOrgStorageUrl } from '../lib/object-storage.js';
import {
  createEmailDesign,
  deleteEmailDesign,
  findEmailDesignByName,
  getEmailDesign,
  updateEmailDesign,
} from '../repositories/email-designs.js';
import { imageAddressesOf, type DesignContent, designContentSchema } from './email-design/schema.js';

export const NO_ACCESS_TO_SAVE = 'You do not have access to save designs in that Space.';
export const NO_ACCESS_TO_CHANGE = 'You do not have access to change this design.';
export const NAME_TAKEN = 'A design with that name already exists in this Space. Choose another name.';
export const FOREIGN_IMAGE = 'Pictures must be uploaded to ChannelOps first.';

type Design = NonNullable<Awaited<ReturnType<typeof getEmailDesign>>>;
export type Outcome<T> = { ok: true; value: T } | { ok: false; error: string; status: 400 | 403 | 404 | 409 };
const fail = (
  error: string,
  status: 400 | 403 | 404 | 409,
): { ok: false; error: string; status: 400 | 403 | 404 | 409 } => ({
  ok: false,
  error,
  status,
});

export const hasForeignImage = (orgId: string, design: DesignContent) =>
  imageAddressesOf(design).some((url) => !isOrgStorageUrl(url, orgId));

/** A design of a Space the person cannot see is not found, the same as an unknown id. */
export async function visibleDesign(db: Db, caller: Caller, id: string): Promise<Design | undefined> {
  if (!z.string().uuid().safeParse(id).success) return undefined;
  const design = await getEmailDesign(db, caller.orgId, id);
  return design && (await canSeeSpace(db, caller, design.spaceId)) ? design : undefined;
}

/** The maker (while they may still draft in the Space) and Space Admins change a design. */
export async function mayChangeDesign(db: Db, caller: Caller, design: Design): Promise<boolean> {
  if (await canManageSpace(db, caller.userId, caller.orgRole, design.spaceId)) return true;
  return design.createdBy === caller.userId && canDraftInSpace(db, caller.userId, caller.orgRole, design.spaceId);
}

const isUniqueViolation = (e: unknown) =>
  (e as { code?: string })?.code === '23505' || (e as { cause?: { code?: string } })?.cause?.code === '23505';

async function insertDesign(db: Db, caller: Caller, input: { spaceId: string; name: string; content: DesignContent }) {
  if (await findEmailDesignByName(db, caller.orgId, input.spaceId, input.name)) return fail(NAME_TAKEN, 409);
  try {
    const design = await createEmailDesign(db, caller.orgId, caller.userId, input);
    return { ok: true as const, value: design! };
  } catch (e) {
    if (isUniqueViolation(e)) return fail(NAME_TAKEN, 409);
    throw e;
  }
}

export async function createDesign(
  db: Db,
  caller: Caller,
  input: { spaceId?: string | undefined; name: string; content: DesignContent },
): Promise<Outcome<Design>> {
  const space = await resolveAddSpace(db, caller, input.spaceId, canDraftInSpace);
  if ('error' in space) return fail(space.error === NO_ACCESS_TO_ADD ? NO_ACCESS_TO_SAVE : space.error, space.status);
  if (hasForeignImage(caller.orgId, input.content)) return fail(FOREIGN_IMAGE, 400);
  return insertDesign(db, caller, { spaceId: space.spaceId, name: input.name, content: input.content });
}

export async function copyDesign(db: Db, caller: Caller, design: Design): Promise<Outcome<Design>> {
  const content = designContentSchema.parse(design.content);
  for (let n = 1; n <= 20; n += 1) {
    const suffix = n > 1 ? ` (${n})` : '';
    const name = `Copy of ${design.name.slice(0, 80 - 'Copy of '.length - suffix.length)}${suffix}`;
    if (!(await findEmailDesignByName(db, caller.orgId, design.spaceId, name))) {
      return insertDesign(db, caller, { spaceId: design.spaceId, name, content });
    }
  }
  return fail(NAME_TAKEN, 409);
}

const renameClashes = async (db: Db, caller: Caller, design: Design, name: string | undefined) =>
  name !== undefined &&
  name.toLowerCase() !== design.name.toLowerCase() &&
  (await findEmailDesignByName(db, caller.orgId, design.spaceId, name)) !== undefined;

export async function changeDesign(
  db: Db,
  caller: Caller,
  design: Design,
  changes: { name?: string | undefined; content?: DesignContent | undefined },
): Promise<Outcome<Design>> {
  if (changes.content && hasForeignImage(caller.orgId, changes.content)) return fail(FOREIGN_IMAGE, 400);
  if (await renameClashes(db, caller, design, changes.name)) return fail(NAME_TAKEN, 409);
  try {
    const updated = await updateEmailDesign(db, caller.orgId, design.id, {
      ...(changes.name !== undefined && { name: changes.name }),
      ...(changes.content !== undefined && { content: changes.content }),
    });
    return updated ? { ok: true, value: updated } : fail('Not found', 404);
  } catch (e) {
    if (isUniqueViolation(e)) return fail(NAME_TAKEN, 409);
    throw e;
  }
}

export const removeDesign = (db: Db, orgId: string, id: string) => deleteEmailDesign(db, orgId, id);
