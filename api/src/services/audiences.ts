import { z } from 'zod';
import {
  deleteAudience as deleteAudienceRow,
  ensureAudience,
  getAudience,
  insertAudience,
  renameAudience as renameAudienceRow,
  setChannelAudiences,
} from '../repositories/audiences.js';
import type { Db, DbOrTx } from '../db/index.js';

export const audienceNameSchema = z
  .string()
  .transform((s) => s.trim())
  .pipe(z.string().min(1, 'Give the audience a name.').max(60, 'Keep the name to 60 characters or fewer.'));

export const NAME_TAKEN = 'You already have an audience with that name.';

export async function createAudience(db: DbOrTx, orgId: string, userId: string, name: string) {
  return (await insertAudience(db, orgId, name, userId)) ?? 'exists';
}

export async function renameAudience(db: DbOrTx, orgId: string, id: string, name: string) {
  if (!(await getAudience(db, orgId, id))) return 'not_found';
  return (await renameAudienceRow(db, orgId, id, name)) ? 'ok' : 'exists';
}

export async function removeAudience(db: DbOrTx, orgId: string, id: string) {
  return deleteAudienceRow(db, orgId, id);
}

/** Audiences by name for an add-channel request: names that do not exist yet are created. */
export async function resolveAudiences(db: DbOrTx, orgId: string, userId: string | null, names: string[]) {
  const unique = [...new Map(names.map((n) => [n.trim().toLowerCase(), n.trim()])).values()];
  const found = [];
  for (const name of unique) found.push(await ensureAudience(db, orgId, name, userId));
  return found;
}

export async function changeChannelAudiences(db: Db, orgId: string, channelId: string, audienceIds: string[]) {
  const ids = [...new Set(audienceIds)];
  return (await setChannelAudiences(db, orgId, channelId, ids)) ? ('ok' as const) : ('not_found' as const);
}
