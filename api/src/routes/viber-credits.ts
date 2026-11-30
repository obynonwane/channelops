import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { eq, and, desc } from 'drizzle-orm';
import { getDb } from '../database.js';
import { viberCreditAccounts, viberCreditTransactions, variants, channels, planConfigs } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import { classifyViberMessage } from '../services/viber-classifier.js';
import { estimateViberCost } from '../services/viber-credits.js';
import type { HonoEnv } from '../hono-types.js';
import type { ViberCategory } from '../services/viber-classifier.js';

export const viberCreditRoute = new Hono<HonoEnv>();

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

async function getViberBlockSize(db: ReturnType<typeof getDb>, block: string): Promise<number> {
  const planName = BLOCK_TO_PLAN[block] ?? 'starter';
  const [cfg] = await db
    .select({ credits: planConfigs.viberCreditMonthly })
    .from(planConfigs)
    .where(eq(planConfigs.plan, planName))
    .limit(1);
  return cfg?.credits ?? CREDIT_BLOCK_DEFAULTS[block] ?? 500;
}

// ─── GET /api/viber-credits ───────────────────────────────────────────────────

viberCreditRoute.get('/', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const [acct] = await db.select().from(viberCreditAccounts).where(eq(viberCreditAccounts.orgId, orgId)).limit(1);
  if (!acct) return c.json({ balance: 0, transactions: [] });

  const transactions = await db
    .select()
    .from(viberCreditTransactions)
    .where(eq(viberCreditTransactions.orgId, orgId))
    .orderBy(desc(viberCreditTransactions.createdAt))
    .limit(20);

  return c.json({ balance: acct.balance, transactions });
});

// ─── POST /api/viber-credits/purchase ────────────────────────────────────────

const purchaseSchema = z.object({
  block: z.enum(['starter', 'standard', 'pro', 'volume']),
});

viberCreditRoute.post('/purchase', orgContext, zValidator('json', purchaseSchema), async (c) => {
  const orgId = c.get('orgId');
  const { block } = c.req.valid('json');
  const db = getDb();
  const added = await getViberBlockSize(db, block);

  let newBalance = added;

  await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(viberCreditAccounts).where(eq(viberCreditAccounts.orgId, orgId)).limit(1);
    if (existing) {
      newBalance = existing.balance + added;
      await tx
        .update(viberCreditAccounts)
        .set({ balance: newBalance, updatedAt: new Date() })
        .where(eq(viberCreditAccounts.orgId, orgId));
    } else {
      await tx.insert(viberCreditAccounts).values({ orgId, balance: added });
      newBalance = added;
    }

    await tx.insert(viberCreditTransactions).values({
      orgId,
      type: 'purchase',
      amount: added,
      balanceAfter: newBalance,
      description: `Purchased ${added} Viber credits (${block} package)`,
    });
  });

  return c.json({ balance: newBalance, added });
});

// ─── POST /api/viber-credits/classify ────────────────────────────────────────

const classifySchema = z.object({ text: z.string().min(1).max(4000) });

viberCreditRoute.post('/classify', orgContext, zValidator('json', classifySchema), async (c) => {
  const { text } = c.req.valid('json');
  const result = await classifyViberMessage(text);
  return c.json(result);
});

// ─── POST /api/viber-credits/estimate ────────────────────────────────────────

const estimateSchema = z.object({ announcementId: z.string().uuid() });

viberCreditRoute.post('/estimate', orgContext, zValidator('json', estimateSchema), async (c) => {
  const orgId = c.get('orgId');
  const { announcementId } = c.req.valid('json');
  const db = getDb();

  const viberVariant = await db.query.variants.findFirst({
    where: and(eq(variants.announcementId, announcementId), eq(variants.platform, 'viber')),
    columns: { viberCategory: true },
  });

  const category = (viberVariant?.viberCategory ?? 'promotional') as ViberCategory;

  const viberChannels = await db
    .select({ externalId: channels.externalId })
    .from(channels)
    .where(and(eq(channels.orgId, orgId), eq(channels.platform, 'viber'), eq(channels.env, 'live')));

  const totalCredits = await estimateViberCost(db, viberChannels, category);

  const [acct] = await db
    .select({ balance: viberCreditAccounts.balance })
    .from(viberCreditAccounts)
    .where(eq(viberCreditAccounts.orgId, orgId))
    .limit(1);

  return c.json({
    category,
    totalCredits,
    channelCount: viberChannels.length,
    currentBalance: acct?.balance ?? 0,
  });
});
