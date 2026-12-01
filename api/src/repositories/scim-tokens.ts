import { and, eq } from 'drizzle-orm';
import { scimTokens } from '../db/index.js';
import type { Db } from '../db/index.js';

/** Tokens of the organisation, without the hash. */
export async function listScimTokens(db: Db, orgId: string) {
  return db.query.scimTokens.findMany({ where: eq(scimTokens.orgId, orgId), columns: { tokenHash: false } });
}

export async function createScimToken(db: Db, orgId: string, name: string, tokenHash: string) {
  const [token] = await db
    .insert(scimTokens)
    .values({ orgId, name, tokenHash })
    .returning({ id: scimTokens.id, name: scimTokens.name, createdAt: scimTokens.createdAt });
  return token;
}

export async function deleteScimToken(db: Db, orgId: string, id: string) {
  await db.delete(scimTokens).where(and(eq(scimTokens.id, id), eq(scimTokens.orgId, orgId)));
}

/** Cross-organisation: a SCIM request carries only the bearer token, whose hash identifies the organisation. */
export async function findScimTokenByHashAcrossOrgs(db: Db, tokenHash: string) {
  return db.query.scimTokens.findFirst({ where: eq(scimTokens.tokenHash, tokenHash) });
}

export async function touchScimToken(db: Db, orgId: string, id: string) {
  await db
    .update(scimTokens)
    .set({ lastUsedAt: new Date() })
    .where(and(eq(scimTokens.id, id), eq(scimTokens.orgId, orgId)));
}
