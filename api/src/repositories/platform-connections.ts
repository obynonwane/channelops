import { eq, and, ne, asc, inArray, sql } from 'drizzle-orm';
import { platformConnections, channels, channelHealth } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { Platform } from '../types/index.js';

/** A disconnected connection is kept only as history; lists and lookups for sending leave it out. */
const IN_USE = ne(platformConnections.status, 'disconnected');

/** A linked phone is a WhatsApp connection of its own kind: the official route never lists or looks it up. */
const NOT_LINKED_PHONE = sql`coalesce(${platformConnections.meta}->>'method', '') <> 'linked'`;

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

export async function findSlackConnectionByTeam(db: Db, orgId: string, teamId: string) {
  return db.query.platformConnections.findFirst({
    where: and(
      eq(platformConnections.orgId, orgId),
      eq(platformConnections.platform, 'slack'),
      IN_USE,
      sql`${platformConnections.meta}->>'teamId' = ${teamId}`,
    ),
    orderBy: asc(platformConnections.createdAt),
  });
}

export async function findTelegramBotConnection(db: Db, orgId: string, botUsername: string) {
  return db.query.platformConnections.findFirst({
    where: and(
      eq(platformConnections.orgId, orgId),
      eq(platformConnections.platform, 'telegram'),
      IN_USE,
      sql`lower(${platformConnections.meta}->>'botUsername') = lower(${botUsername})`,
    ),
    orderBy: asc(platformConnections.createdAt),
  });
}

export async function refreshPlatformConnection(
  db: Db,
  id: string,
  orgId: string,
  patch: { meta: Record<string, unknown>; name: string; status: string },
) {
  const [row] = await db
    .update(platformConnections)
    .set(patch)
    .where(and(eq(platformConnections.id, id), eq(platformConnections.orgId, orgId)))
    .returning();
  if (!row) throw new Error('connection not found');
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
      ? and(eq(platformConnections.orgId, orgId), eq(platformConnections.platform, platform), IN_USE, NOT_LINKED_PHONE)
      : and(eq(platformConnections.orgId, orgId), IN_USE),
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

export async function mergePlatformConnectionMeta(db: Db, id: string, orgId: string, patch: Record<string, unknown>) {
  const [row] = await db
    .update(platformConnections)
    .set({ meta: sql`coalesce(${platformConnections.meta}, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb` })
    .where(and(eq(platformConnections.id, id), eq(platformConnections.orgId, orgId)))
    .returning({ id: platformConnections.id });
  if (!row) throw new Error('connection not found');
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

/**
 * Delete a connection that has no channels; otherwise keep its row, remove its credentials and mark it and its
 * channels disconnected. All in one transaction. The connection row is locked first: adding a channel takes a share
 * lock on it through the foreign key, so none can appear between the count and the delete.
 */
export async function disconnectConnectionAtomically(
  db: Db,
  orgId: string,
  platform: Platform,
  connectionId: string,
): Promise<'not_found' | 'deleted' | 'disconnected'> {
  return db.transaction(async (tx) => {
    const [conn] = await tx
      .select({ id: platformConnections.id, platform: platformConnections.platform })
      .from(platformConnections)
      .where(and(eq(platformConnections.id, connectionId), eq(platformConnections.orgId, orgId)))
      .for('update');
    if (!conn || conn.platform !== platform) return 'not_found';

    const owned = await tx.select({ id: channels.id }).from(channels).where(eq(channels.platformConnectionId, conn.id));
    if (owned.length === 0) {
      await tx.delete(platformConnections).where(eq(platformConnections.id, conn.id));
      return 'deleted';
    }

    await tx
      .update(platformConnections)
      .set({ status: 'disconnected', meta: {} })
      .where(eq(platformConnections.id, conn.id));
    const now = new Date();
    for (const channel of owned) {
      await tx
        .insert(channelHealth)
        .values({ channelId: channel.id, status: 'disconnected', lastCheckedAt: now, disconnectedAt: now })
        .onConflictDoUpdate({
          target: channelHealth.channelId,
          set: { status: 'disconnected', lastCheckedAt: now, disconnectedAt: now },
        });
    }
    return 'disconnected';
  });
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

/** Cross-organisation: a Slack app's events name the connection but not the organisation; its signing secret is checked before anything else is read. */
export async function getSlackConnectionAcrossOrgs(db: Db, id: string) {
  return db.query.platformConnections.findFirst({
    where: and(eq(platformConnections.id, id), eq(platformConnections.platform, 'slack'), IN_USE),
  });
}

/** Cross-organisation: a Telegram bot's webhook names the connection but not the organisation, which is read from it after the secret is checked. */
export async function getTelegramConnectionAcrossOrgs(db: Db, id: string) {
  return db.query.platformConnections.findFirst({
    where: and(eq(platformConnections.id, id), eq(platformConnections.platform, 'telegram')),
    columns: { id: true, orgId: true, meta: true },
  });
}

/** The organisation's first connection on a platform, if it has one. */
async function preferOwnTelegramBot(db: Db, orgId: string) {
  const rows = await db
    .select()
    .from(platformConnections)
    .where(and(eq(platformConnections.orgId, orgId), eq(platformConnections.platform, 'telegram'), IN_USE))
    .orderBy(asc(platformConnections.createdAt), asc(platformConnections.id))
    .limit(50);
  return rows.find((r) => ((r.meta ?? {}) as Record<string, unknown>)['sharedBot'] === false) ?? rows[0];
}

/**
 * The organisation's connection on a platform. An organisation can have several Telegram bots (ADR 0033); the routes
 * that still work on "the" bot get its own bot, oldest first, before the shared one.
 */
export async function findConnectionForPlatform(db: Db, orgId: string, platform: Platform) {
  if (platform === 'telegram') return preferOwnTelegramBot(db, orgId);
  const rows = await db
    .select()
    .from(platformConnections)
    .where(and(eq(platformConnections.orgId, orgId), eq(platformConnections.platform, platform), IN_USE))
    .limit(1);
  return rows[0];
}

/** Cross-organisation: every organisation's connections on a platform. Inbound webhooks carry no organisation, so the caller must work out whose the message is. */
export async function listConnectionsForPlatformAcrossOrgs(db: Db, platform: Platform) {
  return db.query.platformConnections.findMany({
    where: and(eq(platformConnections.platform, platform), IN_USE, NOT_LINKED_PHONE),
  });
}

/** Cross-organisation: only the WhatsApp connections a webhook body names, by number id or Business Account ID. */
export async function listWhatsAppConnectionsNamedAcrossOrgs(
  db: Db,
  names: { phoneNumberIds: string[]; wabaIds: string[] },
) {
  const numbers = names.phoneNumberIds.length
    ? sql`${platformConnections.meta}->>'phoneNumberId' in (${sql.join(
        names.phoneNumberIds.map((n) => sql`${n}`),
        sql`, `,
      )})`
    : undefined;
  const accounts = names.wabaIds.length
    ? sql`${platformConnections.meta}->>'wabaId' in (${sql.join(
        names.wabaIds.map((n) => sql`${n}`),
        sql`, `,
      )})`
    : undefined;
  const named = numbers && accounts ? sql`(${numbers} or ${accounts})` : (numbers ?? accounts);
  if (!named) return [];
  return db.query.platformConnections.findMany({
    where: and(eq(platformConnections.platform, 'whatsapp'), IN_USE, NOT_LINKED_PHONE, named),
  });
}

export async function listConnectionSummariesByOrg(db: Db, orgId: string, platform: Platform) {
  return db
    .select({ id: platformConnections.id, name: platformConnections.name, meta: platformConnections.meta })
    .from(platformConnections)
    .where(
      and(eq(platformConnections.orgId, orgId), eq(platformConnections.platform, platform), IN_USE, NOT_LINKED_PHONE),
    );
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

/** The organisation's own Slack app that is saved with this client id and not installed yet. */
export async function findPendingOwnSlackApp(db: Db, orgId: string, clientId: string) {
  const [row] = await db
    .select({ id: platformConnections.id })
    .from(platformConnections)
    .where(
      and(
        eq(platformConnections.orgId, orgId),
        eq(platformConnections.platform, 'slack'),
        eq(platformConnections.status, 'pending'),
        sql`${platformConnections.meta}->>'ownApp' = 'true'`,
        sql`${platformConnections.meta}->>'clientId' = ${clientId}`,
      ),
    )
    .limit(1);
  return row;
}

/** Cross-organisation: a Slack event names the workspace (team), not the organisation. Used only to set state and queue checks. */
export async function listSlackConnectionsForTeamAcrossOrgs(db: Db, teamId: string) {
  return db
    .select({ id: platformConnections.id, meta: platformConnections.meta, status: platformConnections.status })
    .from(platformConnections)
    .where(
      and(
        eq(platformConnections.platform, 'slack'),
        sql`${platformConnections.meta}->>'teamId' = ${teamId}`,
        sql`coalesce(${platformConnections.meta}->>'ownApp', 'false') <> 'true'`,
      ),
    );
}

/** Cross-organisation, for the same reason: marks these connections revoked so the reconnect banner shows. */
export async function setConnectionsRevokedAcrossOrgs(db: Db, ids: string[]) {
  if (ids.length === 0) return;
  await db.update(platformConnections).set({ status: 'revoked' }).where(inArray(platformConnections.id, ids));
}
