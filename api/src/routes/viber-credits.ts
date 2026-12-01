import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { getDb } from '../database.js';
import {
  addPurchasedCredits,
  getCreditAccount,
  getCreditBalance,
  listCreditTransactions,
} from '../repositories/credit-accounts.js';
import { getVariantForPlatform } from '../repositories/announcements.js';
import { listLiveChannelExternalIds } from '../repositories/channels.js';
import { getPlanCreditMonthly } from '../repositories/plan-limits.js';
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
  const credits = await getPlanCreditMonthly(db, planName, 'viber');
  return credits ?? CREDIT_BLOCK_DEFAULTS[block] ?? 500;
}

// ─── GET /api/viber-credits ───────────────────────────────────────────────────

viberCreditRoute.get('/', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const acct = await getCreditAccount(db, 'viber', orgId);
  if (!acct) return c.json({ balance: 0, transactions: [] });
  const transactions = await listCreditTransactions(db, 'viber', orgId);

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

  const newBalance = await addPurchasedCredits(
    db,
    'viber',
    orgId,
    added,
    `Purchased ${added} Viber credits (${block} package)`,
  );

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

  const variant = await getVariantForPlatform(db, announcementId, 'viber');
  const category = (variant?.viberCategory ?? 'promotional') as ViberCategory;

  const viberChannels = await listLiveChannelExternalIds(db, orgId, 'viber');

  const totalCredits = await estimateViberCost(db, viberChannels, category);

  const currentBalance = await getCreditBalance(db, 'viber', orgId);

  return c.json({
    category,
    totalCredits,
    channelCount: viberChannels.length,
    currentBalance,
  });
});
