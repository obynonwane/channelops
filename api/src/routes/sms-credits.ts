import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { eq, and, desc } from 'drizzle-orm';
import { getDb } from '../database.js';
import { smsCreditAccounts, smsCreditTransactions, smsNumbers, planConfigs, orgs } from '../db/index.js';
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
  const [cfg] = await db
    .select({ smsCredits: planConfigs.smsCreditMonthly })
    .from(planConfigs)
    .where(eq(planConfigs.plan, planName))
    .limit(1);
  return cfg?.smsCredits ?? CREDIT_BLOCK_DEFAULTS[block] ?? 500;
}

async function getSmsReservationCost(db: ReturnType<typeof getDb>, orgId: string, months: number): Promise<number> {
  const [org] = await db.select({ plan: orgs.plan }).from(orgs).where(eq(orgs.id, orgId)).limit(1);
  const plan = org?.plan ?? 'starter';
  const [cfg] = await db
    .select({
      cost3mo: planConfigs.smsReservationCost3mo,
      cost6mo: planConfigs.smsReservationCost6mo,
      cost12mo: planConfigs.smsReservationCost12mo,
    })
    .from(planConfigs)
    .where(eq(planConfigs.plan, plan))
    .limit(1);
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

  const [acct] = await db.select().from(smsCreditAccounts).where(eq(smsCreditAccounts.orgId, orgId)).limit(1);
  if (!acct) return c.json({ balance: 0, transactions: [] });

  const transactions = await db
    .select()
    .from(smsCreditTransactions)
    .where(eq(smsCreditTransactions.orgId, orgId))
    .orderBy(desc(smsCreditTransactions.createdAt))
    .limit(20);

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

  let newBalance = added;

  await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(smsCreditAccounts).where(eq(smsCreditAccounts.orgId, orgId)).limit(1);
    if (existing) {
      newBalance = existing.balance + added;
      await tx
        .update(smsCreditAccounts)
        .set({ balance: newBalance, updatedAt: new Date() })
        .where(eq(smsCreditAccounts.orgId, orgId));
    } else {
      newBalance = added;
      await tx.insert(smsCreditAccounts).values({ orgId, balance: added });
    }
    await tx.insert(smsCreditTransactions).values({
      orgId,
      type: 'purchase',
      amount: added,
      balanceAfter: newBalance,
      description: `Purchased ${added} SMS credits`,
    });
  });

  return c.json({ balance: newBalance, added });
});

// ─── GET /api/sms/number ──────────────────────────────────────────────────────

smsNumberRoute.get('/', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const [num] = await db
    .select()
    .from(smsNumbers)
    .where(and(eq(smsNumbers.orgId, orgId), eq(smsNumbers.status, 'active')))
    .limit(1);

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
  const [existing] = await db
    .select()
    .from(smsNumbers)
    .where(and(eq(smsNumbers.orgId, orgId), eq(smsNumbers.status, 'active')))
    .limit(1);
  if (existing) return c.json({ error: 'Already have an active SMS number' }, 409);

  const cost = await getSmsReservationCost(db, orgId, months);

  // Check credits
  const [acct] = await db.select().from(smsCreditAccounts).where(eq(smsCreditAccounts.orgId, orgId)).limit(1);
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

  await db.transaction(async (tx) => {
    await tx
      .update(smsCreditAccounts)
      .set({ balance: newBalance, updatedAt: now })
      .where(eq(smsCreditAccounts.orgId, orgId));
    await tx.insert(smsCreditTransactions).values({
      orgId,
      type: 'number_reservation',
      amount: -cost,
      balanceAfter: newBalance,
      description: `Reserved SMS number for ${months} months`,
    });
    await tx.insert(smsNumbers).values({
      orgId,
      twilioNumberSid,
      phoneNumber,
      status: 'active',
      expiresAt,
    });
  });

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

  const [num] = await db
    .select()
    .from(smsNumbers)
    .where(and(eq(smsNumbers.orgId, orgId), eq(smsNumbers.status, 'active')))
    .limit(1);
  if (!num) return c.json({ error: 'No active SMS number' }, 404);

  const cost = await getSmsReservationCost(db, orgId, months);

  const [acct] = await db.select().from(smsCreditAccounts).where(eq(smsCreditAccounts.orgId, orgId)).limit(1);
  if (!acct || acct.balance < cost) {
    return c.json({ error: 'Insufficient SMS credits' }, 402);
  }

  const newExpiresAt = addMonths(num.expiresAt, months);
  const newBalance = acct.balance - cost;
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx
      .update(smsCreditAccounts)
      .set({ balance: newBalance, updatedAt: now })
      .where(eq(smsCreditAccounts.orgId, orgId));
    await tx.insert(smsCreditTransactions).values({
      orgId,
      type: 'number_renewal',
      amount: -cost,
      balanceAfter: newBalance,
      description: `Renewed SMS number for ${months} months`,
    });
    await tx.update(smsNumbers).set({ expiresAt: newExpiresAt, updatedAt: now }).where(eq(smsNumbers.id, num.id));
  });

  return c.json({ phoneNumber: num.phoneNumber, expiresAt: newExpiresAt, balance: newBalance });
});

// ─── DELETE /api/sms/number ───────────────────────────────────────────────────

smsNumberRoute.delete('/', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();

  const [num] = await db
    .select()
    .from(smsNumbers)
    .where(and(eq(smsNumbers.orgId, orgId), eq(smsNumbers.status, 'active')))
    .limit(1);
  if (!num) return c.json({ error: 'No active SMS number' }, 404);

  const twilioSid = process.env['TWILIO_ACCOUNT_SID'] ?? '';
  if (twilioSid) {
    await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/IncomingPhoneNumbers/${num.twilioNumberSid}.json`,
      { method: 'DELETE', headers: { Authorization: twilioAuth() } },
    ).catch((err) => console.error('[sms-number] Twilio release error:', err));
  }

  const now = new Date();
  await db
    .update(smsNumbers)
    .set({ status: 'released', releasedAt: now, updatedAt: now })
    .where(eq(smsNumbers.id, num.id));

  return c.json({ ok: true });
});
