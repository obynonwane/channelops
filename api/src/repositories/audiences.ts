import { and, count, eq, inArray, isNull, sql } from 'drizzle-orm';
import { audiences, channelAudiences, channels } from '../db/index.js';
import type { DbOrTx } from '../db/index.js';

export const GENERAL_AUDIENCE = 'General';

export async function listAudiencesWithCounts(db: DbOrTx, orgId: string) {
  return db
    .select({
      id: audiences.id,
      name: audiences.name,
      channelCount: count(channels.id),
    })
    .from(audiences)
    .leftJoin(channelAudiences, eq(channelAudiences.audienceId, audiences.id))
    .leftJoin(channels, and(eq(channels.id, channelAudiences.channelId), isNull(channels.removedAt)))
    .where(eq(audiences.orgId, orgId))
    .groupBy(audiences.id)
    .orderBy(audiences.name);
}

export async function getAudience(db: DbOrTx, orgId: string, id: string) {
  return db.query.audiences.findFirst({ where: and(eq(audiences.id, id), eq(audiences.orgId, orgId)) });
}

export async function findAudiencesByName(db: DbOrTx, orgId: string, names: string[]) {
  if (names.length === 0) return [];
  return db
    .select()
    .from(audiences)
    .where(
      and(
        eq(audiences.orgId, orgId),
        inArray(
          sql`lower(${audiences.name})`,
          names.map((n) => n.toLowerCase()),
        ),
      ),
    );
}

/** Returns the new audience, or undefined when the name is already taken. */
export async function insertAudience(db: DbOrTx, orgId: string, name: string, createdBy: string | null) {
  const [row] = await db.insert(audiences).values({ orgId, name, createdBy }).onConflictDoNothing().returning();
  return row;
}

/** Returns the audience, creating it when no audience has that name yet. */
export async function ensureAudience(db: DbOrTx, orgId: string, name: string, createdBy: string | null) {
  const created = await insertAudience(db, orgId, name, createdBy);
  if (created) return created;
  const [existing] = await findAudiencesByName(db, orgId, [name]);
  if (!existing) throw new Error('audience vanished while being created');
  return existing;
}

/** Returns false when the name belongs to another audience. */
export async function renameAudience(db: DbOrTx, orgId: string, id: string, name: string): Promise<boolean> {
  const taken = (await findAudiencesByName(db, orgId, [name])).some((a) => a.id !== id);
  if (taken) return false;
  await db
    .update(audiences)
    .set({ name })
    .where(and(eq(audiences.id, id), eq(audiences.orgId, orgId)));
  return true;
}

export async function countOwnedAudiences(db: DbOrTx, orgId: string, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const [row] = await db
    .select({ n: count() })
    .from(audiences)
    .where(and(eq(audiences.orgId, orgId), inArray(audiences.id, ids)));
  return row?.n ?? 0;
}

/** Names of the channels in use whose only audience is this one. */
export async function channelsOnlyIn(db: DbOrTx, orgId: string, audienceId: string): Promise<string[]> {
  const rows = await db
    .select({ name: channels.name })
    .from(channelAudiences)
    .innerJoin(channels, eq(channels.id, channelAudiences.channelId))
    .where(
      and(
        eq(channelAudiences.audienceId, audienceId),
        eq(channels.orgId, orgId),
        isNull(channels.removedAt),
        sql`not exists (select 1 from ${channelAudiences} ca2 where ca2.channel_id = ${channels.id} and ca2.audience_id <> ${audienceId})`,
      ),
    )
    .orderBy(channels.name);
  return rows.map((r) => r.name);
}

export async function deleteAudience(db: DbOrTx, orgId: string, id: string) {
  await db.transaction(async (tx) => {
    const own = await getAudience(tx, orgId, id);
    if (!own) return;
    await tx.delete(channelAudiences).where(eq(channelAudiences.audienceId, id));
    await tx.delete(audiences).where(and(eq(audiences.id, id), eq(audiences.orgId, orgId)));
  });
}

export async function addChannelAudiences(db: DbOrTx, channelId: string, audienceIds: string[]) {
  if (audienceIds.length === 0) return;
  await db
    .insert(channelAudiences)
    .values(audienceIds.map((audienceId) => ({ channelId, audienceId })))
    .onConflictDoNothing();
}

export async function setChannelAudiences(db: DbOrTx, channelId: string, audienceIds: string[]) {
  await db.transaction(async (tx) => {
    await tx.delete(channelAudiences).where(eq(channelAudiences.channelId, channelId));
    await addChannelAudiences(tx, channelId, audienceIds);
  });
}

export async function channelHasAudience(db: DbOrTx, channelId: string): Promise<boolean> {
  const row = await db.query.channelAudiences.findFirst({
    where: eq(channelAudiences.channelId, channelId),
    columns: { channelId: true },
  });
  return row !== undefined;
}

export async function audiencesOfChannels(db: DbOrTx, orgId: string, channelIds: string[]) {
  if (channelIds.length === 0) return new Map<string, { id: string; name: string }[]>();
  const rows = await db
    .select({ channelId: channelAudiences.channelId, id: audiences.id, name: audiences.name })
    .from(channelAudiences)
    .innerJoin(audiences, eq(audiences.id, channelAudiences.audienceId))
    .where(and(eq(audiences.orgId, orgId), inArray(channelAudiences.channelId, channelIds)))
    .orderBy(audiences.name);
  const byChannel = new Map<string, { id: string; name: string }[]>();
  for (const r of rows) byChannel.set(r.channelId, [...(byChannel.get(r.channelId) ?? []), { id: r.id, name: r.name }]);
  return byChannel;
}
