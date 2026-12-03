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

/** Cross-organisation: the webhook secret check runs before the organisation is known. Returns only what that check needs. */
export async function getPlatformConnectionMetaAcrossOrgs(db: Db, id: string) {
  const row = await db.query.platformConnections.findFirst({
    where: eq(platformConnections.id, id),
    columns: { meta: true },
  });
  return row?.meta ?? null;
}

/** Cross-organisation: a Telegram bot's webhook names the connection but not the organisation, which is read from it after the secret is checked. */
export async function getTelegramConnectionAcrossOrgs(db: Db, id: string) {
  return db.query.platformConnections.findFirst({
    where: and(eq(platformConnections.id, id), eq(platformConnections.platform, 'telegram')),
    columns: { id: true, orgId: true, meta: true },
  });
}

/** The organisation's first connection on a platform, if it has one. */
export async function findConnectionForPlatform(db: Db, orgId: string, platform: Platform) {
  const rows = await db
    .select()
    .from(platformConnections)
    .where(and(eq(platformConnections.orgId, orgId), eq(platformConnections.platform, platform)))
    .limit(1);
  return rows[0];
}

/** Cross-organisation: every organisation's connections on a platform. Inbound webhooks carry no organisation, so the caller must work out whose the message is. */
export async function listConnectionsForPlatformAcrossOrgs(db: Db, platform: Platform) {
  return db.query.platformConnections.findMany({ where: eq(platformConnections.platform, platform) });
}

export async function listConnectionSummariesByOrg(db: Db, orgId: string, platform: Platform) {
  return db
    .select({ id: platformConnections.id, name: platformConnections.name, meta: platformConnections.meta })
    .from(platformConnections)
    .where(and(eq(platformConnections.orgId, orgId), eq(platformConnections.platform, platform)));
}

export async function renamePlatformConnectionWithMeta(
  db: Db,
  id: string,
  orgId: string,
  name: string,
  meta: Record<string, unknown>,
) {
  await db
    .update(platformConnections)
    .set({ meta, name })
    .where(and(eq(platformConnections.id, id), eq(platformConnections.orgId, orgId)));
}
