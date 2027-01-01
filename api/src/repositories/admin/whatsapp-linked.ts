import { and, asc, desc, eq, inArray, like, ne, or, sql } from 'drizzle-orm';
import type { Db } from '../../db/index.js';
import { orgs, platformConnections, systemSettings, whatsappLinkedSessions } from '../../db/index.js';
import { escapeLike, type PageCursor } from '../../lib/paging.js';
import type { Tx } from '../credit-wallets.js';

const SETTINGS_LIMIT = 5000;
const ORG_ROW_PREFIXES = ['wal_org_', 'wal_enabled_org_'];

/** The settings every organisation shares: each default and the global switch, read by exact key so none can be missed. */
export async function readSharedWalSettings(db: Db, keys: string[]) {
  return db
    .select({ key: systemSettings.key, value: systemSettings.value })
    .from(systemSettings)
    .where(inArray(systemSettings.key, keys));
}

/** The switch and the own values of organisations, in a fixed order. */
export async function readOrgWalSettings(db: Db) {
  return db
    .select({ key: systemSettings.key, value: systemSettings.value })
    .from(systemSettings)
    .where(or(...ORG_ROW_PREFIXES.map((prefix) => like(systemSettings.key, `${escapeLike(prefix)}%`))))
    .orderBy(asc(systemSettings.key))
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

/** Moves a session from one state to another only if it is still in the first, and says whether it was. */
export async function moveSessionStatusTx(tx: Tx, connectionId: string, move: { from: string; to: string }) {
  const done = await tx
    .update(whatsappLinkedSessions)
    .set({ status: move.to, updatedAt: new Date() })
    .where(and(eq(whatsappLinkedSessions.connectionId, connectionId), eq(whatsappLinkedSessions.status, move.from)))
    .returning({ id: whatsappLinkedSessions.connectionId });
  return done.length > 0;
}

export async function setSessionProxyTx(tx: Tx, connectionId: string, proxyEnc: string | null): Promise<void> {
  await tx
    .update(whatsappLinkedSessions)
    .set({ proxyEnc, updatedAt: new Date() })
    .where(eq(whatsappLinkedSessions.connectionId, connectionId));
}
