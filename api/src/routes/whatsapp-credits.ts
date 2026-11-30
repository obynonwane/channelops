import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { eq, and, desc } from 'drizzle-orm';
import { getDb } from '../database.js';
import { waCreditAccounts, waCreditTransactions, variants, channels, planConfigs } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import { classifyWaMessage } from '../services/wa-classifier.js';
import { estimateWaCost } from '../services/wa-credits.js';
import type { HonoEnv } from '../hono-types.js';
import type { WaCategory } from '../services/wa-classifier.js';

export const waCreditRoute = new Hono<HonoEnv>();

const BLOCK_TO_PLAN: Record<string, string> = {
  starter: 'starter',
  standard: 'pro',
  pro: 'growth',
  volume: 'scale',
};
const CREDIT_BLOCK_DEFAULTS: Record<string, number> = {
  starter: 500,
  standard: 2000,
  pro: 5000,
  volume: 15000,
};

async function getWaBlockSize(db: ReturnType<typeof getDb>, block: string): Promise<number> {
  const planName = BLOCK_TO_PLAN[block] ?? 'starter';
  const [cfg] = await db
    .select({ credits: planConfigs.whatsappCreditMonthly })
    .from(planConfigs)
    .where(eq(planConfigs.plan, planName))
    .limit(1);
  return cfg?.credits ?? CREDIT_BLOCK_DEFAULTS[block] ?? 500;
}

// ─── GET /api/whatsapp-credits ────────────────────────────────────────────────

waCreditRoute.get('/', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const [acct] = await db.select().from(waCreditAccounts).where(eq(waCreditAccounts.orgId, orgId)).limit(1);
  if (!acct) return c.json({ balance: 0, transactions: [] });

  const transactions = await db
    .select()
    .from(waCreditTransactions)
    .where(eq(waCreditTransactions.orgId, orgId))
    .orderBy(desc(waCreditTransactions.createdAt))
    .limit(20);

  return c.json({ balance: acct.balance, transactions });
});

// ─── POST /api/whatsapp-credits/purchase ─────────────────────────────────────

const purchaseSchema = z.object({
  block: z.enum(['starter', 'standard', 'pro', 'volume']),
});

waCreditRoute.post('/purchase', orgContext, zValidator('json', purchaseSchema), async (c) => {
  const orgId = c.get('orgId');
  const { block } = c.req.valid('json');
  const db = getDb();
  const added = await getWaBlockSize(db, block);

  let newBalance = added;

  await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(waCreditAccounts).where(eq(waCreditAccounts.orgId, orgId)).limit(1);
    if (existing) {
      newBalance = existing.balance + added;
      await tx
        .update(waCreditAccounts)
        .set({ balance: newBalance, updatedAt: new Date() })
        .where(eq(waCreditAccounts.orgId, orgId));
    } else {
      await tx.insert(waCreditAccounts).values({ orgId, balance: added });
      newBalance = added;
    }

    await tx.insert(waCreditTransactions).values({
      orgId,
      type: 'purchase',
      amount: added,
      balanceAfter: newBalance,
      description: `Purchased ${added} WhatsApp credits (${block} package)`,
    });
  });

  return c.json({ balance: newBalance, added });
});

// ─── POST /api/whatsapp-credits/classify ─────────────────────────────────────

const classifySchema = z.object({
  text: z.string().min(1).max(4000),
});

waCreditRoute.post('/classify', orgContext, zValidator('json', classifySchema), async (c) => {
  const { text } = c.req.valid('json');
  const result = await classifyWaMessage(text);
  return c.json(result);
});

// ─── POST /api/whatsapp-credits/estimate ─────────────────────────────────────

const estimateSchema = z.object({
  announcementId: z.string().uuid(),
});

waCreditRoute.post('/estimate', orgContext, zValidator('json', estimateSchema), async (c) => {
  const orgId = c.get('orgId');
  const { announcementId } = c.req.valid('json');
  const db = getDb();

  const waVariant = await db.query.variants.findFirst({
    where: and(eq(variants.announcementId, announcementId), eq(variants.platform, 'whatsapp')),
    columns: { waCategory: true },
  });

  const category = (waVariant?.waCategory ?? 'marketing') as WaCategory;

  const waChannels = await db
    .select({ externalId: channels.externalId })
    .from(channels)
    .where(and(eq(channels.orgId, orgId), eq(channels.platform, 'whatsapp'), eq(channels.env, 'live')));

  const totalCredits = await estimateWaCost(db, waChannels, category);

  const [acct] = await db
    .select({ balance: waCreditAccounts.balance })
    .from(waCreditAccounts)
    .where(eq(waCreditAccounts.orgId, orgId))
    .limit(1);

  return c.json({
    category,
    totalCredits,
    channelCount: waChannels.length,
    currentBalance: acct?.balance ?? 0,
  });
});
