import { and, eq } from 'drizzle-orm';
import { orgByokCredentials } from '../db/index.js';
import type { Db } from '../db/index.js';

/** The organisation's credentials without the encrypted key. */
export async function listByokCredentials(db: Db, orgId: string) {
  return db.query.orgByokCredentials.findMany({
    where: eq(orgByokCredentials.orgId, orgId),
    columns: { encryptedKey: false },
  });
}

export async function upsertByokCredential(
  db: Db,
  data: { orgId: string; provider: string; encryptedKey: string; keyHint: string; verified: boolean },
) {
  const { encryptedKey, keyHint, verified } = data;
  const [row] = await db
    .insert(orgByokCredentials)
    .values(data)
    .onConflictDoUpdate({
      target: [orgByokCredentials.orgId, orgByokCredentials.provider],
      set: { encryptedKey, keyHint, verified, updatedAt: new Date() },
    })
    .returning({
      id: orgByokCredentials.id,
      provider: orgByokCredentials.provider,
      keyHint: orgByokCredentials.keyHint,
      verified: orgByokCredentials.verified,
    });
  return row;
}

export async function deleteByokCredential(db: Db, orgId: string, provider: string) {
  await db
    .delete(orgByokCredentials)
    .where(and(eq(orgByokCredentials.orgId, orgId), eq(orgByokCredentials.provider, provider)));
}
