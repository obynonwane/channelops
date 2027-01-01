import { and, desc, eq, inArray, like, ne, sql } from 'drizzle-orm';
import type { Db } from '../../db/index.js';
import { orgs, platformConnections, systemSettings, whatsappLinkedSessions } from '../../db/index.js';
import type { PageCursor } from '../../lib/paging.js';
import type { Tx } from '../credit-wallets.js';

export const WAL_PREFIX = 'wal_';
const SETTINGS_LIMIT = 5000;

/** Every staff setting of the linked-phone method: the defaults, the switches and each organisation's own rows. */
export async function readWalSettingRows(db: Db) {
  return db
    .select({ key: systemSettings.key, value: systemSettings.value })
    .from(systemSettings)
    .where(like(systemSettings.key, `${WAL_PREFIX}%`))
    .limit(SETTINGS_LIMIT);
}

export async function orgNames(db: Db, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = await db.select({ id: orgs.id, name: orgs.name }).from(orgs).where(inArray(orgs.id, ids));
  return new Map(rows.map((r) => [r.id, r.name]));
}

const CREATED_KEY = sql<string>`${whatsappLinkedSessions.createdAt}::text`;

/** Linked numbers of every organisation, newest first, one page at a time. A number that was unlinked is left out. */
export async function listLinkedNumbersForStaff(db: Db, page: { limit: number; after: PageCursor | undefined }) {
  return db
    .select({
      id: platformConnections.id,
      orgId: platformConnections.orgId,
      orgName: orgs.name,
      name: platformConnections.name,
      status: whatsappLinkedSessions.status,
      linkedNumber: whatsappLinkedSessions.linkedNumber,
      lastSeenAt: whatsappLinkedSessions.lastSeenAt,
      warmupUntil: whatsappLinkedSessions.warmupUntil,
      hasProxy: sql<boolean>`${whatsappLinkedSessions.proxyEnc} is not null`,
      createdKey: CREATED_KEY,
    })
    .from(whatsappLinkedSessions)
    .innerJoin(platformConnections, eq(platformConnections.id, whatsappLinkedSessions.connectionId))
    .innerJoin(orgs, eq(orgs.id, platformConnections.orgId))
    .where(
      and(
        ne(platformConnections.status, 'disconnected'),
        page.after
          ? sql`(${whatsappLinkedSessions.createdAt}, ${whatsappLinkedSessions.connectionId}) < (${page.after.v}::timestamptz, ${page.after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(whatsappLinkedSessions.createdAt), desc(whatsappLinkedSessions.connectionId))
    .limit(page.limit + 1);
}

/** One linked number with its organisation, for any organisation: the staff routes are not tied to one. */
export async function findLinkedNumber(db: Db, connectionId: string) {
  const [row] = await db
    .select({
      id: platformConnections.id,
      orgId: platformConnections.orgId,
      status: whatsappLinkedSessions.status,
      hasProxy: sql<boolean>`${whatsappLinkedSessions.proxyEnc} is not null`,
    })
    .from(whatsappLinkedSessions)
    .innerJoin(platformConnections, eq(platformConnections.id, whatsappLinkedSessions.connectionId))
    .where(and(eq(whatsappLinkedSessions.connectionId, connectionId), ne(platformConnections.status, 'disconnected')));
  return row ?? null;
}

export async function setSessionStatusTx(tx: Tx, connectionId: string, status: string): Promise<void> {
  await tx
    .update(whatsappLinkedSessions)
    .set({ status, updatedAt: new Date() })
    .where(eq(whatsappLinkedSessions.connectionId, connectionId));
}

export async function setSessionProxyTx(tx: Tx, connectionId: string, proxyEnc: string | null): Promise<void> {
  await tx
    .update(whatsappLinkedSessions)
    .set({ proxyEnc, updatedAt: new Date() })
    .where(eq(whatsappLinkedSessions.connectionId, connectionId));
}
