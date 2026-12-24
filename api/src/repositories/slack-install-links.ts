import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { slackInstallLinks } from '../db/index.js';
import type { Db } from '../db/index.js';
import { firstPageTotal, type PageCursor } from '../lib/paging.js';

const waiting = (orgId: string) =>
  and(
    eq(slackInstallLinks.orgId, orgId),
    isNull(slackInstallLinks.usedAt),
    isNull(slackInstallLinks.cancelledAt),
    gt(slackInstallLinks.expiresAt, sql`now()`),
  );

const live = (tokenHash: string) =>
  and(
    eq(slackInstallLinks.tokenHash, tokenHash),
    isNull(slackInstallLinks.usedAt),
    isNull(slackInstallLinks.cancelledAt),
    gt(slackInstallLinks.expiresAt, sql`now()`),
  );

export async function createSlackInstallLink(
  db: Db,
  data: { orgId: string; spaceId: string | null; createdBy: string; tokenHash: string; expiresAt: Date },
) {
  const [row] = await db.insert(slackInstallLinks).values(data).returning();
  if (!row) throw new Error('insert returned no rows');
  return row;
}

export async function countWaitingSlackInstallLinks(db: Db, orgId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(slackInstallLinks)
    .where(waiting(orgId));
  return row?.n ?? 0;
}

/** One keyset page of the links still waiting, newest first. */
export async function listSlackInstallLinksPage(
  db: Db,
  orgId: string,
  page: { limit: number; after?: PageCursor | undefined },
) {
  const after = page.after
    ? sql`(${slackInstallLinks.createdAt}, ${slackInstallLinks.id}) < (${page.after.v}::timestamptz, ${page.after.id}::uuid)`
    : undefined;
  const [rows, total] = await Promise.all([
    db
      .select({
        id: slackInstallLinks.id,
        spaceId: slackInstallLinks.spaceId,
        expiresAt: slackInstallLinks.expiresAt,
        createdAt: slackInstallLinks.createdAt,
        sortKey: sql<string>`${slackInstallLinks.createdAt}::text`,
      })
      .from(slackInstallLinks)
      .where(and(waiting(orgId), after))
      .orderBy(desc(slackInstallLinks.createdAt), desc(slackInstallLinks.id))
      .limit(page.limit + 1),
    firstPageTotal(page, () =>
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(slackInstallLinks)
        .where(waiting(orgId)),
    ),
  ]);
  return { rows, total };
}

/** Cancels a link of this organisation that has not made a connection, also one an admin is using this moment. */
export async function cancelSlackInstallLink(db: Db, orgId: string, id: string): Promise<boolean> {
  const rows = await db
    .update(slackInstallLinks)
    .set({ cancelledAt: new Date() })
    .where(
      and(
        eq(slackInstallLinks.id, id),
        eq(slackInstallLinks.orgId, orgId),
        isNull(slackInstallLinks.cancelledAt),
        isNull(slackInstallLinks.connectionId),
      ),
    )
    .returning({ id: slackInstallLinks.id });
  return rows.length > 0;
}

/** Whether a link can still be used. Read by the link itself: the secret names the organisation. */
export async function findLiveSlackInstallLink(db: Db, tokenHash: string) {
  const [row] = await db.select().from(slackInstallLinks).where(live(tokenHash)).limit(1);
  return row;
}

/** Spends a live link in one step, so two admins cannot both use it. Read by the link itself. */
export async function claimSlackInstallLink(db: Db, tokenHash: string) {
  const [row] = await db.update(slackInstallLinks).set({ usedAt: new Date() }).where(live(tokenHash)).returning();
  return row;
}

/** Gives a claimed link back when Slack refused the code. Only a link that never connected anything. */
export async function releaseSlackInstallLink(db: Db, id: string): Promise<void> {
  await db
    .update(slackInstallLinks)
    .set({ usedAt: null })
    .where(and(eq(slackInstallLinks.id, id), isNull(slackInstallLinks.connectionId)));
}

/** Records which connection a claimed link made. Called with the id the claim returned. */
export async function attachConnectionToLink(db: Db, id: string, connectionId: string): Promise<void> {
  await db.update(slackInstallLinks).set({ connectionId }).where(eq(slackInstallLinks.id, id));
}
