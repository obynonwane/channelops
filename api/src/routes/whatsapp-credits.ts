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
  const credits = await getPlanCreditMonthly(db, planName, 'whatsapp');
  return credits ?? CREDIT_BLOCK_DEFAULTS[block] ?? 500;
}

// ─── GET /api/whatsapp-credits ────────────────────────────────────────────────

waCreditRoute.get('/', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const acct = await getCreditAccount(db, 'whatsapp', orgId);
  if (!acct) return c.json({ balance: 0, transactions: [] });
  const transactions = await listCreditTransactions(db, 'whatsapp', orgId);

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

  const newBalance = await addPurchasedCredits(
    db,
    'whatsapp',
    orgId,
    added,
    `Purchased ${added} WhatsApp credits (${block} package)`,
  );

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

  const variant = await getVariantForPlatform(db, announcementId, 'whatsapp');
  const category = (variant?.waCategory ?? 'marketing') as WaCategory;

  const waChannels = await listLiveChannelExternalIds(db, orgId, 'whatsapp');

  const totalCredits = await estimateWaCost(db, waChannels, category);

  const currentBalance = await getCreditBalance(db, 'whatsapp', orgId);

  return c.json({
    category,
    totalCredits,
    channelCount: waChannels.length,
    currentBalance,
  });
});
