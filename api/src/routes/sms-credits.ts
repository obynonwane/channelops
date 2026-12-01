import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { getDb } from '../database.js';
import { addPurchasedCredits, getCreditAccount, listCreditTransactions } from '../repositories/credit-accounts.js';
import { getPlanCreditMonthly } from '../repositories/plan-limits.js';
import {
  activateSmsNumber,
  getActiveSmsNumber,
  getSmsReservationCosts,
  releaseSmsNumber,
  renewSmsNumber,
} from '../repositories/sms-numbers.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const smsCreditRoute = new Hono<HonoEnv>();
export const smsNumberRoute = new Hono<HonoEnv>();

// Maps purchase block names to plan_configs plan names
const BLOCK_TO_PLAN: Record<string, string> = {
  starter: 'starter',
  standard: 'pro',
  pro: 'growth',
  volume: 'scale',
};

// Fallback credit amounts per block
const CREDIT_BLOCK_DEFAULTS: Record<string, number> = {
  starter: 500,
  standard: 2000,
  pro: 5000,
  volume: 15000,
};

async function getSmsBlockSize(db: ReturnType<typeof getDb>, block: string): Promise<number> {
  const planName = BLOCK_TO_PLAN[block] ?? 'starter';
  const credits = await getPlanCreditMonthly(db, planName, 'sms');
  return credits ?? CREDIT_BLOCK_DEFAULTS[block] ?? 500;
}

async function getSmsReservationCost(db: ReturnType<typeof getDb>, orgId: string, months: number): Promise<number> {
  const cfg = await getSmsReservationCosts(db, orgId);
  if (months === 3) return cfg?.cost3mo ?? 45;
  if (months === 6) return cfg?.cost6mo ?? 80;
  return cfg?.cost12mo ?? 150;
}

function twilioAuth(): string {
  const sid = process.env['TWILIO_ACCOUNT_SID'] ?? '';
  const tok = process.env['TWILIO_AUTH_TOKEN'] ?? '';
  return 'Basic ' + Buffer.from(`${sid}:${tok}`).toString('base64');
}

function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d;
}

// ─── GET /api/sms/credits ─────────────────────────────────────────────────────

smsCreditRoute.get('/', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const acct = await getCreditAccount(db, 'sms', orgId);
  if (!acct) return c.json({ balance: 0, transactions: [] });

  const transactions = await listCreditTransactions(db, 'sms', orgId);

  return c.json({ balance: acct.balance, transactions });
});

// ─── POST /api/sms/credits/purchase ──────────────────────────────────────────

const purchaseSchema = z.object({
  block: z.enum(['starter', 'standard', 'pro', 'volume']),
});

smsCreditRoute.post('/purchase', orgContext, zValidator('json', purchaseSchema), async (c) => {
  const orgId = c.get('orgId');
  const { block } = c.req.valid('json');
  const db = getDb();
  const added = await getSmsBlockSize(db, block);

  const newBalance = await addPurchasedCredits(db, 'sms', orgId, added, `Purchased ${added} SMS credits`);

  return c.json({ balance: newBalance, added });
});

// ─── GET /api/sms/number ──────────────────────────────────────────────────────

smsNumberRoute.get('/', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const num = await getActiveSmsNumber(db, orgId);

  if (!num) return c.json({ status: 'none' });

  const now = Date.now();
  const daysRemaining = Math.ceil((num.expiresAt.getTime() - now) / (1000 * 60 * 60 * 24));

  return c.json({ ...num, daysRemaining });
});

// ─── POST /api/sms/number/activate ───────────────────────────────────────────

const activateSchema = z.object({
  months: z.union([z.literal(3), z.literal(6), z.literal(12)]),
});

smsNumberRoute.post('/activate', orgContext, zValidator('json', activateSchema), async (c) => {
  const orgId = c.get('orgId');
  const { months } = c.req.valid('json');
  const db = getDb();

  // Check for existing active number
  const existing = await getActiveSmsNumber(db, orgId);
  if (existing) return c.json({ error: 'Already have an active SMS number' }, 409);

  const cost = await getSmsReservationCost(db, orgId, months);

  // Check credits
  const acct = await getCreditAccount(db, 'sms', orgId);
  if (!acct || acct.balance < cost) {
    return c.json({ error: 'Insufficient SMS credits' }, 402);
  }

  // Check Twilio env
  const twilioSid = process.env['TWILIO_ACCOUNT_SID'] ?? '';
  const twilioToken = process.env['TWILIO_AUTH_TOKEN'] ?? '';
  if (!twilioSid || !twilioToken) {
    return c.json({ error: 'SMS provisioning is not configured' }, 503);
  }

  // Provision number via Twilio
  const appUrl = process.env['APP_URL'] ?? 'https://app.channelops.io';
  const params = new URLSearchParams({
    AreaCode: '415',
    SmsUrl: `${appUrl}/webhooks/sms/inbound`,
  });

  const twilioRes = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/IncomingPhoneNumbers.json`, {
    method: 'POST',
    headers: { Authorization: twilioAuth(), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });

  if (!twilioRes.ok) {
    const errData = (await twilioRes.json().catch(() => ({}))) as Record<string, unknown>;
    return c.json({ error: String(errData['message'] ?? 'Failed to provision phone number') }, 502);
  }

  const twilioData = (await twilioRes.json()) as Record<string, unknown>;
  const twilioNumberSid = String(twilioData['sid'] ?? '');
  const phoneNumber = String(twilioData['phone_number'] ?? '');
  const now = new Date();
  const expiresAt = addMonths(now, months);
  const newBalance = acct.balance - cost;

  await activateSmsNumber(db, orgId, { cost, newBalance, months, twilioNumberSid, phoneNumber, expiresAt, now });

  return c.json({ phoneNumber, expiresAt, balance: newBalance });
});

// ─── POST /api/sms/number/renew ───────────────────────────────────────────────

const renewSchema = z.object({
  months: z.union([z.literal(3), z.literal(6), z.literal(12)]),
});

smsNumberRoute.post('/renew', orgContext, zValidator('json', renewSchema), async (c) => {
  const orgId = c.get('orgId');
  const { months } = c.req.valid('json');
  const db = getDb();

  const num = await getActiveSmsNumber(db, orgId);
  if (!num) return c.json({ error: 'No active SMS number' }, 404);

  const cost = await getSmsReservationCost(db, orgId, months);

  const acct = await getCreditAccount(db, 'sms', orgId);
  if (!acct || acct.balance < cost) {
    return c.json({ error: 'Insufficient SMS credits' }, 402);
  }

  const newExpiresAt = addMonths(num.expiresAt, months);
  const newBalance = acct.balance - cost;
  const now = new Date();

  await renewSmsNumber(db, orgId, { numberId: num.id, cost, newBalance, months, newExpiresAt, now });

  return c.json({ phoneNumber: num.phoneNumber, expiresAt: newExpiresAt, balance: newBalance });
});

// ─── DELETE /api/sms/number ───────────────────────────────────────────────────

smsNumberRoute.delete('/', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const num = await getActiveSmsNumber(db, orgId);
  if (!num) return c.json({ error: 'No active SMS number' }, 404);

  const twilioSid = process.env['TWILIO_ACCOUNT_SID'] ?? '';
  if (twilioSid) {
    await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/IncomingPhoneNumbers/${num.twilioNumberSid}.json`,
      { method: 'DELETE', headers: { Authorization: twilioAuth() } },
    ).catch((err) => console.error('[sms-number] Twilio release error:', err));
  }

  const now = new Date();
  await releaseSmsNumber(db, orgId, num.id, now);

  return c.json({ ok: true });
});
