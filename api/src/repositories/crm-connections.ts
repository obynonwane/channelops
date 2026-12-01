import { and, eq } from 'drizzle-orm';
import { crmConnections } from '../db/index.js';
import type { Db } from '../db/index.js';

/** The connections of an organisation, without their stored tokens. */
export async function listCrmConnections(db: Db, orgId: string) {
  return db.query.crmConnections.findMany({
    where: eq(crmConnections.orgId, orgId),
    columns: { id: true, provider: true, status: true, lastSyncedAt: true, createdAt: true },
  });
}

export async function listConnectedCrmConnections(db: Db, orgId: string) {
  return db.query.crmConnections.findMany({
    where: and(eq(crmConnections.orgId, orgId), eq(crmConnections.status, 'connected')),
  });
}

export async function getCrmConnection(db: Db, orgId: string, provider: string) {
  return db.query.crmConnections.findFirst({
    where: and(eq(crmConnections.orgId, orgId), eq(crmConnections.provider, provider)),
  });
}

/** Creates the organisation's connection to a CRM, or updates its status (and settings, when given). */
export async function upsertCrmConnection(
  db: Db,
  orgId: string,
  provider: string,
  status: string,
  meta?: Record<string, unknown>,
) {
  await db
    .insert(crmConnections)
    .values({ orgId, provider, status, ...(meta && { meta }) })
    .onConflictDoUpdate({
      target: [crmConnections.orgId, crmConnections.provider],
      set: { status, ...(meta && { meta }) },
    });
}

export async function markCrmConnectionError(db: Db, orgId: string, provider: string) {
  await db
    .update(crmConnections)
    .set({ status: 'error' })
    .where(and(eq(crmConnections.orgId, orgId), eq(crmConnections.provider, provider)));
}

export async function setCrmConnectionSettings(
  db: Db,
  orgId: string,
  provider: string,
  status: string,
  meta: Record<string, unknown>,
) {
  await db
    .update(crmConnections)
    .set({ status, meta })
    .where(and(eq(crmConnections.orgId, orgId), eq(crmConnections.provider, provider)));
}

export async function deleteCrmConnection(db: Db, orgId: string, provider: string) {
  await db.delete(crmConnections).where(and(eq(crmConnections.orgId, orgId), eq(crmConnections.provider, provider)));
}
