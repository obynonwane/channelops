import { eq, and } from 'drizzle-orm';
import { platformConnections } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { Platform } from '../types/index.js';

export type NewPlatformConnection = {
  orgId: string;
  platform: Platform;
  name: string;
  status?: string;
  meta?: Record<string, unknown>;
};

export async function createPlatformConnection(db: Db, data: NewPlatformConnection) {
  const [row] = await db.insert(platformConnections).values(data).returning();
  if (!row) throw new Error('insert returned no rows');
  return row;
}

export async function getPlatformConnection(db: Db, id: string, orgId: string) {
  return db.query.platformConnections.findFirst({
    where: and(eq(platformConnections.id, id), eq(platformConnections.orgId, orgId)),
  });
}

export async function getPlatformConnectionsByOrg(db: Db, orgId: string, platform?: Platform) {
  return db.query.platformConnections.findMany({
    where: platform
      ? and(eq(platformConnections.orgId, orgId), eq(platformConnections.platform, platform))
      : eq(platformConnections.orgId, orgId),
  });
}

export async function updatePlatformConnectionMeta(db: Db, id: string, orgId: string, meta: Record<string, unknown>) {
  const [row] = await db
    .update(platformConnections)
    .set({ meta })
    .where(and(eq(platformConnections.id, id), eq(platformConnections.orgId, orgId)))
    .returning();
  if (!row) throw new Error('connection not found');
  return row;
}

export async function setPlatformConnectionStatus(db: Db, id: string, orgId: string, status: string) {
  await db
    .update(platformConnections)
    .set({ status })
    .where(and(eq(platformConnections.id, id), eq(platformConnections.orgId, orgId)));
}

export async function deletePlatformConnection(db: Db, id: string, orgId: string) {
  const result = await db
    .delete(platformConnections)
    .where(and(eq(platformConnections.id, id), eq(platformConnections.orgId, orgId)))
    .returning({ id: platformConnections.id });
  return result.length > 0;
}

export async function getWhatsAppConnection(db: Db, id: string, orgId: string) {
  return db.query.platformConnections.findFirst({
    where: and(
      eq(platformConnections.id, id),
      eq(platformConnections.orgId, orgId),
      eq(platformConnections.platform, 'whatsapp'),
    ),
  });
}

/**
 * Every organisation's connections for one platform. Inbound webhooks carry no organisation context, so the caller
 * has to look across organisations to find the connection a message belongs to (ADR 0017, cross-organisation queries).
 */
export async function listConnectionsForPlatformAcrossOrgs(db: Db, platform: Platform) {
  return db.query.platformConnections.findMany({ where: eq(platformConnections.platform, platform) });
}
