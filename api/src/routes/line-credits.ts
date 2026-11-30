import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { eq, desc } from 'drizzle-orm';
import { getDb } from '../database.js';
import { lineCreditAccounts, lineCreditTransactions } from '../db/index.js';
import { orgContext } from '../middleware/org-context.js';
import { getLineMonthlyUsage, LINE_FREE_MONTHLY_QUOTA, LINE_CREDIT_RATE } from '../services/line-credits.js';
import type { HonoEnv } from '../hono-types.js';

export const lineCreditRoute = new Hono<HonoEnv>();

const CREDIT_BLOCKS: Record<string, number> = {
  starter: 500,
  standard: 2000,
  pro: 5000,
  volume: 15000,
};

// ─── GET /api/line-credits ────────────────────────────────────────────────────

lineCreditRoute.get('/', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const [acct] = await db.select().from(lineCreditAccounts).where(eq(lineCreditAccounts.orgId, orgId)).limit(1);

  const transactions = acct
    ? await db
        .select()
        .from(lineCreditTransactions)
        .where(eq(lineCreditTransactions.orgId, orgId))
        .orderBy(desc(lineCreditTransactions.createdAt))
        .limit(20)
    : [];

  const monthlyUsed = await getLineMonthlyUsage(db, orgId);

  return c.json({
    balance: acct?.balance ?? 0,
    transactions,
    monthlyUsed,
    monthlyQuota: LINE_FREE_MONTHLY_QUOTA,
    creditRate: LINE_CREDIT_RATE,
  });
});

// ─── POST /api/line-credits/purchase ─────────────────────────────────────────

const purchaseSchema = z.object({
  block: z.enum(['starter', 'standard', 'pro', 'volume']),
});

lineCreditRoute.post('/purchase', orgContext, zValidator('json', purchaseSchema), async (c) => {
  const orgId = c.get('orgId');
  const { block } = c.req.valid('json');
  const db = getDb();
  const added = CREDIT_BLOCKS[block]!;

  let newBalance = added;

  await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(lineCreditAccounts).where(eq(lineCreditAccounts.orgId, orgId)).limit(1);
    if (existing) {
      newBalance = existing.balance + added;
      await tx
        .update(lineCreditAccounts)
        .set({ balance: newBalance, updatedAt: new Date() })
        .where(eq(lineCreditAccounts.orgId, orgId));
    } else {
      await tx.insert(lineCreditAccounts).values({ orgId, balance: added });
      newBalance = added;
    }

    await tx.insert(lineCreditTransactions).values({
      orgId,
      type: 'purchase',
      amount: added,
      balanceAfter: newBalance,
      description: `Purchased ${added} LINE credits (${block} package)`,
    });
  });

  return c.json({ balance: newBalance, added });
});
