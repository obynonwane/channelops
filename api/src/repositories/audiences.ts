import { and, asc, count, eq, inArray, isNull, sql } from 'drizzle-orm';
import { audiences, channelAudiences, channels } from '../db/index.js';
import type { DbOrTx } from '../db/index.js';
import { firstPageTotal, type PageCursor } from '../lib/paging.js';

export const PICK_AUDIENCE = 'Pick an audience for this channel.';

/** One keyset page of audiences by name with their live channel counts; the total is counted on the first page only. */
export async function listAudiencesPage(
  db: DbOrTx,
  orgId: string,
  page: { limit: number; after?: PageCursor | undefined },
) {
  const sortName = sql<string>`lower(${audiences.name})`;
  const after = page.after
    ? sql`(${sortName}, ${audiences.id}) > (${page.after.v}, ${page.after.id}::uuid)`
    : undefined;
  const [rows, total] = await Promise.all([
    db
      .select({ id: audiences.id, name: audiences.name, channelCount: count(channels.id), sortKey: sortName })
      .from(audiences)
      .leftJoin(channelAudiences, eq(channelAudiences.audienceId, audiences.id))
      .leftJoin(
        channels,
        and(eq(channels.id, channelAudiences.channelId), isNull(channels.removedAt), eq(channels.env, 'live')),
      )
      .where(and(eq(audiences.orgId, orgId), after))
      .groupBy(audiences.id)
      .orderBy(asc(sortName), asc(audiences.id))
      .limit(page.limit + 1),
    firstPageTotal(page, () =>
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(audiences)
        .where(eq(audiences.orgId, orgId)),
    ),
  ]);
  return { rows, total };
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

function isUniqueViolation(err: unknown): boolean {
  const code = (e: unknown) => (typeof e === 'object' && e !== null ? (e as { code?: unknown }).code : undefined);
  return code(err) === '23505' || code((err as { cause?: unknown } | null)?.cause) === '23505';
}

/** Returns false when the name belongs to another audience. */
export async function renameAudience(db: DbOrTx, orgId: string, id: string, name: string): Promise<boolean> {
  const taken = (await findAudiencesByName(db, orgId, [name])).some((a) => a.id !== id);
  if (taken) return false;
  try {
    await db
      .update(audiences)
      .set({ name })
      .where(and(eq(audiences.id, id), eq(audiences.orgId, orgId)));
  } catch (err) {
    if (isUniqueViolation(err)) return false;
    throw err;
  }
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
        eq(channels.env, 'live'),
        sql`not exists (select 1 from ${channelAudiences} ca2 where ca2.channel_id = ${channels.id} and ca2.audience_id <> ${audienceId})`,
      ),
    )
    .orderBy(channels.name);
  return rows.map((r) => r.name);
}

export type DeleteAudienceResult = { result: 'ok' | 'not_found' } | { result: 'in_use'; channels: string[] };

/** Locks the audience's channels, then the audience, so a concurrent change to a channel's audiences cannot leave it with none. */
export async function deleteAudience(db: DbOrTx, orgId: string, id: string): Promise<DeleteAudienceResult> {
  return db.transaction(async (tx) => {
    if (!(await getAudience(tx, orgId, id))) return { result: 'not_found' };
    await tx
      .select({ id: channels.id })
      .from(channelAudiences)
      .innerJoin(channels, eq(channels.id, channelAudiences.channelId))
      .where(eq(channelAudiences.audienceId, id))
      .orderBy(channels.id)
      .for('update', { of: channels });
    const [own] = await tx
      .select({ id: audiences.id })
      .from(audiences)
      .where(and(eq(audiences.id, id), eq(audiences.orgId, orgId)))
      .for('update');
    if (!own) return { result: 'not_found' };
    const stranded = await channelsOnlyIn(tx, orgId, id);
    if (stranded.length > 0) return { result: 'in_use', channels: stranded };
    await tx.delete(channelAudiences).where(eq(channelAudiences.audienceId, id));
    await tx.delete(audiences).where(and(eq(audiences.id, id), eq(audiences.orgId, orgId)));
    return { result: 'ok' };
  });
}

export async function addChannelAudiences(db: DbOrTx, channelId: string, audienceIds: string[]) {
  if (audienceIds.length === 0) return;
  await db
    .insert(channelAudiences)
    .values(audienceIds.map((audienceId) => ({ channelId, audienceId })))
    .onConflictDoNothing();
}

/** Returns false when the channel or one of the audiences is gone or belongs to another organisation. */
export async function setChannelAudiences(
  db: DbOrTx,
  orgId: string,
  channelId: string,
  audienceIds: string[],
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const locked = await tx
      .select({ id: channels.id })
      .from(channels)
      .where(and(eq(channels.id, channelId), eq(channels.orgId, orgId)))
      .for('update');
    if (locked.length === 0) return false;
    if (audienceIds.length > 0) {
      const owned = await tx
        .select({ id: audiences.id })
        .from(audiences)
        .where(and(eq(audiences.orgId, orgId), inArray(audiences.id, audienceIds)))
        .for('share');
      if (owned.length !== audienceIds.length) return false;
    }
    await tx.delete(channelAudiences).where(eq(channelAudiences.channelId, channelId));
    await addChannelAudiences(tx, channelId, audienceIds);
    return true;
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
