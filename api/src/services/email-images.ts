import { z } from 'zod';
import type { Db } from '../db/index.js';
import { canDraftInSpace, canManageSpace, canSeeSpace, type Caller } from '../lib/space-access.js';
import {
  createEmailImage,
  deleteEmailImage,
  deleteEmailSignature,
  getEmailImage,
  getEmailSignature,
  isImageInUse,
  saveEmailSignature,
} from '../repositories/email-images.js';

export const IMAGE_IN_USE =
  'This picture is used by a saved design or an email that has not gone out yet. Remove it there first.';
export const NO_ACCESS_TO_REMOVE = 'You do not have access to remove this picture.';

type Image = NonNullable<Awaited<ReturnType<typeof getEmailImage>>>;

const cleanName = (name: string) => name.replace(/\s+/g, ' ').trim().slice(0, 120) || 'Picture';

/** Keeps an uploaded picture in the Space's library so it can be used again. */
export const recordImage = (
  db: Db,
  caller: Caller,
  input: { spaceId: string; url: string; name: string; sizeBytes: number },
) => createEmailImage(db, caller.orgId, { ...input, name: cleanName(input.name), createdBy: caller.userId });

export async function visibleImage(db: Db, caller: Caller, id: string): Promise<Image | undefined> {
  if (!z.string().uuid().safeParse(id).success) return undefined;
  const image = await getEmailImage(db, caller.orgId, id);
  return image && (await canSeeSpace(db, caller, image.spaceId)) ? image : undefined;
}

type Ask = (cache: string, spaceId: string, check: () => Promise<boolean>) => Promise<boolean>;

const asAsked: Ask = (_cache, _spaceId, check) => check();

async function mayRemove(db: Db, caller: Caller, image: Image, ask: Ask = asAsked) {
  if (await ask('manage', image.spaceId, () => canManageSpace(db, caller.userId, caller.orgRole, image.spaceId))) {
    return true;
  }
  if (image.createdBy !== caller.userId) return false;
  return ask('draft', image.spaceId, () => canDraftInSpace(db, caller.userId, caller.orgRole, image.spaceId));
}

/** Each picture with whether the caller may remove it, by the same rule as removing it. */
export async function withRemoval<T extends Image>(db: Db, caller: Caller, images: T[]) {
  const memo = new Map<string, Promise<boolean>>();
  const ask: Ask = (cache, spaceId, check) => {
    const key = `${cache}:${spaceId}`;
    if (!memo.has(key)) memo.set(key, check());
    return memo.get(key)!;
  };
  return Promise.all(images.map(async (image) => ({ ...image, canRemove: await mayRemove(db, caller, image, ask) })));
}

/** The file stays in storage: an email already sent may still show it. */
export async function removeImage(
  db: Db,
  caller: Caller,
  image: Image,
): Promise<{ ok: true } | { ok: false; error: string; status: 403 | 409 }> {
  if (!(await mayRemove(db, caller, image))) return { ok: false, error: NO_ACCESS_TO_REMOVE, status: 403 };
  if (await isImageInUse(db, caller.orgId, image.url)) return { ok: false, error: IMAGE_IN_USE, status: 409 };
  await deleteEmailImage(db, caller.orgId, image.id);
  return { ok: true };
}

export const mySignOff = async (db: Db, caller: Caller) =>
  (await getEmailSignature(db, caller.orgId, caller.userId))?.text ?? null;

export const saveSignOff = (db: Db, caller: Caller, text: string) =>
  saveEmailSignature(db, caller.orgId, caller.userId, text);

export const removeSignOff = (db: Db, caller: Caller) => deleteEmailSignature(db, caller.orgId, caller.userId);
