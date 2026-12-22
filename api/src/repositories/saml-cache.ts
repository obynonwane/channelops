import { and, eq, gt, lt } from 'drizzle-orm';
import { samlCache } from '../db/index.js';
import type { Db } from '../db/index.js';

async function purgeExpired(db: Db, orgId: string) {
  await db.delete(samlCache).where(and(eq(samlCache.orgId, orgId), lt(samlCache.expiresAt, new Date())));
}

export async function putSamlCacheEntry(db: Db, entry: { key: string; orgId: string; value: string; expiresAt: Date }) {
  await purgeExpired(db, entry.orgId);
  await db
    .insert(samlCache)
    .values(entry)
    .onConflictDoUpdate({ target: samlCache.key, set: { value: entry.value, expiresAt: entry.expiresAt } });
}

/** Stores the entry only when no live one has the key. False when one does. */
export async function putSamlCacheEntryIfAbsent(
  db: Db,
  entry: { key: string; orgId: string; value: string; expiresAt: Date },
): Promise<boolean> {
  await purgeExpired(db, entry.orgId);
  const rows = await db.insert(samlCache).values(entry).onConflictDoNothing().returning({ key: samlCache.key });
  return rows.length > 0;
}

export async function getSamlCacheEntry(db: Db, orgId: string, key: string): Promise<string | null> {
  const row = await db.query.samlCache.findFirst({
    where: and(eq(samlCache.orgId, orgId), eq(samlCache.key, key), gt(samlCache.expiresAt, new Date())),
  });
  return row?.value ?? null;
}

/** Deletes the entry and returns its value in one statement, so two callers cannot both get it. */
export async function takeSamlCacheEntry(db: Db, orgId: string, key: string): Promise<string | null> {
  const rows = await db
    .delete(samlCache)
    .where(and(eq(samlCache.orgId, orgId), eq(samlCache.key, key), gt(samlCache.expiresAt, new Date())))
    .returning({ value: samlCache.value });
  return rows[0]?.value ?? null;
}
