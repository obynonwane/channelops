import { and, desc, eq, sql } from 'drizzle-orm';
import { outboundWebhookDeliveries, outboundWebhooks } from '../db/index.js';
import type { Db } from '../db/index.js';
import type { PageCursor } from '../lib/paging.js';

/** One keyset page of a Space's webhooks, oldest first. */
export async function listOutboundWebhooksPage(
  db: Db,
  orgId: string,
  spaceId: string,
  page: { limit: number; after?: PageCursor | undefined },
) {
  const after = page.after
    ? sql`(${outboundWebhooks.createdAt}, ${outboundWebhooks.id}) > (${page.after.v}::timestamptz, ${page.after.id}::uuid)`
    : undefined;
  const rows = await db
    .select({ webhook: outboundWebhooks, sortKey: sql<string>`${outboundWebhooks.createdAt}::text` })
    .from(outboundWebhooks)
    .where(and(eq(outboundWebhooks.orgId, orgId), eq(outboundWebhooks.spaceId, spaceId), after))
    .orderBy(outboundWebhooks.createdAt, outboundWebhooks.id)
    .limit(page.limit + 1);
  return { rows: rows.map((r) => ({ ...r.webhook, sortKey: r.sortKey })) };
}

export async function createOutboundWebhook(
  db: Db,
  data: { orgId: string; spaceId: string; name: string; url: string; events: string[]; secret: string },
) {
  const [created] = await db.insert(outboundWebhooks).values(data).returning();
  return created;
}

export async function deleteOutboundWebhook(db: Db, orgId: string, id: string): Promise<boolean> {
  const deleted = await db
    .delete(outboundWebhooks)
    .where(and(eq(outboundWebhooks.id, id), eq(outboundWebhooks.orgId, orgId)))
    .returning();
  return deleted.length > 0;
}

export async function getOutboundWebhook(db: Db, orgId: string, id: string) {
  const [webhook] = await db
    .select()
    .from(outboundWebhooks)
    .where(and(eq(outboundWebhooks.id, id), eq(outboundWebhooks.orgId, orgId)));
  return webhook;
}

export async function markOutboundWebhookTriggered(db: Db, orgId: string, id: string) {
  await db
    .update(outboundWebhooks)
    .set({ lastTriggeredAt: new Date() })
    .where(and(eq(outboundWebhooks.id, id), eq(outboundWebhooks.orgId, orgId)));
}

export async function listWebhookDeliveries(db: Db, orgId: string, webhookId: string, limit: number, offset: number) {
  return db
    .select()
    .from(outboundWebhookDeliveries)
    .where(and(eq(outboundWebhookDeliveries.webhookId, webhookId), eq(outboundWebhookDeliveries.orgId, orgId)))
    .orderBy(desc(outboundWebhookDeliveries.createdAt))
    .limit(limit)
    .offset(offset);
}

export async function getWebhookDelivery(db: Db, orgId: string, id: string) {
  const [delivery] = await db
    .select()
    .from(outboundWebhookDeliveries)
    .where(and(eq(outboundWebhookDeliveries.id, id), eq(outboundWebhookDeliveries.orgId, orgId)));
  return delivery;
}

/** A new pending delivery that repeats an earlier one. */
export async function createPendingWebhookDelivery(
  db: Db,
  data: { orgId: string; webhookId: string; eventType: string; payload: Record<string, unknown> },
) {
  const [fresh] = await db
    .insert(outboundWebhookDeliveries)
    .values({ ...data, status: 'pending', attemptCount: 0 })
    .returning({ id: outboundWebhookDeliveries.id });
  return fresh;
}
