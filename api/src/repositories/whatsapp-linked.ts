import { and, desc, eq, gt, inArray, ne, or } from 'drizzle-orm';
import type { Db } from '../db/index.js';
import {
  platformConnections,
  whatsappLinkedKeys,
  whatsappLinkedRiskAcceptances,
  whatsappLinkedSessions,
  whatsappLinkedTargets,
} from '../db/index.js';
import { systemSettings } from '../db/system-settings-table.js';

export async function settingValues(db: Db, keys: string[]): Promise<Map<string, string>> {
  const rows = await db
    .select({ key: systemSettings.key, value: systemSettings.value })
    .from(systemSettings)
    .where(inArray(systemSettings.key, keys));
  return new Map(rows.map((r) => [r.key, r.value]));
}

export async function insertAcceptance(
  db: Db,
  row: { orgId: string; userId: string; noticeVersion: string },
): Promise<string> {
  const [made] = await db
    .insert(whatsappLinkedRiskAcceptances)
    .values(row)
    .returning({ id: whatsappLinkedRiskAcceptances.id });
  return made!.id;
}

export async function findAcceptance(db: Db, where: { orgId: string; userId: string; id: string }) {
  const [row] = await db
    .select()
    .from(whatsappLinkedRiskAcceptances)
    .where(
      and(
        eq(whatsappLinkedRiskAcceptances.id, where.id),
        eq(whatsappLinkedRiskAcceptances.orgId, where.orgId),
        eq(whatsappLinkedRiskAcceptances.userId, where.userId),
      ),
    );
  return row ?? null;
}

export async function attachAcceptance(
  db: Db,
  where: { orgId: string; id: string; connectionId: string },
): Promise<void> {
  await db
    .update(whatsappLinkedRiskAcceptances)
    .set({ connectionId: where.connectionId })
    .where(and(eq(whatsappLinkedRiskAcceptances.id, where.id), eq(whatsappLinkedRiskAcceptances.orgId, where.orgId)));
}

/** A new linked number: a connection that is not yet usable, and its session row waiting for a scan or a code. */
export async function createLinkedConnection(db: Db, where: { orgId: string; name: string }): Promise<string> {
  return db.transaction(async (tx) => {
    const [conn] = await tx
      .insert(platformConnections)
      .values({
        orgId: where.orgId,
        platform: 'whatsapp',
        name: where.name,
        status: 'pending',
        meta: { method: 'linked' },
      })
      .returning({ id: platformConnections.id });
    await tx.insert(whatsappLinkedSessions).values({ connectionId: conn!.id, orgId: where.orgId, status: 'linking' });
    return conn!.id;
  });
}

/** The organisation's linked connection, or null for an unknown id, another organisation's, or an official-route connection. */
export async function getLinkedConnection(db: Db, orgId: string, connectionId: string) {
  const [row] = await db
    .select({
      id: platformConnections.id,
      name: platformConnections.name,
      status: platformConnections.status,
      session: whatsappLinkedSessions.status,
      linkedNumber: whatsappLinkedSessions.linkedNumber,
      lastSeenAt: whatsappLinkedSessions.lastSeenAt,
      warmupUntil: whatsappLinkedSessions.warmupUntil,
    })
    .from(platformConnections)
    .innerJoin(whatsappLinkedSessions, eq(whatsappLinkedSessions.connectionId, platformConnections.id))
    .where(and(eq(platformConnections.id, connectionId), eq(platformConnections.orgId, orgId)));
  return row ?? null;
}

/** A link that was started and never finished is left out of the list after an hour. */
export async function listLinkedConnections(db: Db, orgId: string, abandonedBefore = new Date(Date.now() - 3_600_000)) {
  return db
    .select({
      id: platformConnections.id,
      name: platformConnections.name,
      status: platformConnections.status,
      session: whatsappLinkedSessions.status,
      linkedNumber: whatsappLinkedSessions.linkedNumber,
      lastSeenAt: whatsappLinkedSessions.lastSeenAt,
    })
    .from(platformConnections)
    .innerJoin(whatsappLinkedSessions, eq(whatsappLinkedSessions.connectionId, platformConnections.id))
    .where(
      and(
        eq(platformConnections.orgId, orgId),
        ne(platformConnections.status, 'disconnected'),
        or(ne(whatsappLinkedSessions.status, 'linking'), gt(whatsappLinkedSessions.updatedAt, abandonedBefore)),
      ),
    )
    .orderBy(desc(whatsappLinkedSessions.createdAt))
    .limit(50);
}

export async function setSessionStatus(
  db: Db,
  where: { orgId: string; connectionId: string },
  status: string,
): Promise<void> {
  await db
    .update(whatsappLinkedSessions)
    .set({ status, updatedAt: new Date() })
    .where(
      and(eq(whatsappLinkedSessions.connectionId, where.connectionId), eq(whatsappLinkedSessions.orgId, where.orgId)),
    );
}

export async function setConnectionActive(db: Db, where: { orgId: string; connectionId: string }): Promise<void> {
  await db
    .update(platformConnections)
    .set({ status: 'active' })
    .where(and(eq(platformConnections.id, where.connectionId), eq(platformConnections.orgId, where.orgId)));
}

/** Deletes the stored session and its keys and marks the session logged out; the row goes with its connection if that is deleted. */
export async function wipeSession(db: Db, where: { orgId: string; connectionId: string }): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .delete(whatsappLinkedKeys)
      .where(and(eq(whatsappLinkedKeys.connectionId, where.connectionId), eq(whatsappLinkedKeys.orgId, where.orgId)));
    await tx
      .update(whatsappLinkedSessions)
      .set({ credsEnc: null, proxyEnc: null, status: 'logged_out', updatedAt: new Date() })
      .where(
        and(eq(whatsappLinkedSessions.connectionId, where.connectionId), eq(whatsappLinkedSessions.orgId, where.orgId)),
      );
  });
}

export async function insertTargets(
  db: Db,
  rows: Array<{ channelId: string; connectionId: string; orgId: string; jid: string; kind: string }>,
): Promise<void> {
  if (rows.length === 0) return;
  await db
    .insert(whatsappLinkedTargets)
    .values(rows.map((r) => ({ ...r, canPost: true, checkedAt: new Date() })))
    .onConflictDoUpdate({
      target: whatsappLinkedTargets.channelId,
      set: { canPost: true, checkedAt: new Date() },
    });
}
