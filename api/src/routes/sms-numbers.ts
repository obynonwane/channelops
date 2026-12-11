import { Hono } from 'hono';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { getDb } from '../database.js';
import {
  activateSmsNumber,
  getActiveSmsNumber,
  releaseSmsNumber,
  renewSmsNumber,
} from '../repositories/sms-numbers.js';
import { getWallet } from '../services/credits.js';
import {
  payForRental,
  RENTAL_MONTHS,
  rentalPrice,
  RentalError,
  type RentalMonths,
} from '../services/sms-number-rental.js';
import { orgContext } from '../middleware/org-context.js';
import type { HonoEnv } from '../hono-types.js';

export const smsNumberRoute = new Hono<HonoEnv>();

const ADMIN_ROLES = ['org_owner', 'org_admin'];
const adminOnly = { error: 'Only an Org Owner or Org Admin can rent or release an SMS number' } as const;
const monthsSchema = z.object({ months: z.union([z.literal(3), z.literal(6), z.literal(12)]) });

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

/** Drizzle wraps the database error, so the code is on the cause. */
const isUniqueViolation = (err: unknown): boolean =>
  [err, (err as { cause?: unknown } | null)?.cause].some((e) => (e as { code?: string } | null)?.code === '23505');

const isAdmin = (role: string | null | undefined) => Boolean(role && ADMIN_ROLES.includes(role));

/** The number the team rents (if any), what each length costs in credits and the shared SMS credits left. */
smsNumberRoute.get('/', orgContext, async (c) => {
  const orgId = c.get('orgId');
  const db = getDb();
  const wallet = await getWallet(db, orgId, null, 'sms');
  const prices: Record<string, number | null> = {};
  for (const months of RENTAL_MONTHS) prices[String(months)] = await rentalPrice(db, months);
  const credits = wallet.allowance + wallet.topup;
  const canManage = isAdmin(c.get('orgRole'));
  const num = await getActiveSmsNumber(db, orgId);
  if (!num) return c.json({ status: 'none', prices, credits, canManage });
  const daysRemaining = Math.ceil((num.expiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  return c.json({ ...num, daysRemaining, prices, credits, canManage });
});

async function provisionNumber(): Promise<{ sid: string; phoneNumber: string }> {
  const twilioSid = process.env['TWILIO_ACCOUNT_SID'] ?? '';
  const appUrl = process.env['APP_URL'] ?? 'https://app.channelops.io';
  const params = new URLSearchParams({ AreaCode: '415', SmsUrl: `${appUrl}/webhooks/sms/inbound` });
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/IncomingPhoneNumbers.json`, {
    method: 'POST',
    headers: { Authorization: twilioAuth(), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });
  if (!res.ok) {
    const errData = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    console.error('[sms-number] Twilio could not provide a number:', errData['message']);
    throw new ProvisionError('We could not get a phone number right now. Your credits were not used.');
  }
  const data = (await res.json()) as Record<string, unknown>;
  return { sid: String(data['sid'] ?? ''), phoneNumber: String(data['phone_number'] ?? '') };
}

class ProvisionError extends Error {}

async function releaseAtTwilio(sid: string): Promise<void> {
  const accountSid = process.env['TWILIO_ACCOUNT_SID'] ?? '';
  await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/IncomingPhoneNumbers/${sid}.json`, {
    method: 'DELETE',
    headers: { Authorization: twilioAuth() },
  }).catch((err) => console.error('[sms-number] Twilio release error:', err));
}

smsNumberRoute.post('/activate', orgContext, zValidator('json', monthsSchema), async (c) => {
  if (!isAdmin(c.get('orgRole'))) return c.json(adminOnly, 403);
  const orgId = c.get('orgId');
  const months: RentalMonths = c.req.valid('json').months;
  const db = getDb();

  if (await getActiveSmsNumber(db, orgId)) return c.json({ error: 'Already have an active SMS number' }, 409);
  if (!process.env['TWILIO_ACCOUNT_SID'] || !process.env['TWILIO_AUTH_TOKEN']) {
    return c.json({ error: 'SMS provisioning is not configured' }, 503);
  }

  try {
    const expiresAt = addMonths(new Date(), months);
    const phoneNumber = await payForRental(db, orgId, months, async () => {
      const number = await provisionNumber();
      try {
        await activateSmsNumber(db, orgId, { twilioNumberSid: number.sid, phoneNumber: number.phoneNumber, expiresAt });
      } catch (err) {
        await releaseAtTwilio(number.sid);
        throw err;
      }
      return number.phoneNumber;
    });
    return c.json({ phoneNumber, expiresAt });
  } catch (err) {
    if (err instanceof RentalError) return c.json({ error: err.message }, err.status);
    if (err instanceof ProvisionError) return c.json({ error: err.message }, 502);
    if (isUniqueViolation(err)) return c.json({ error: 'Already have an active SMS number' }, 409);
    throw err;
  }
});

smsNumberRoute.post('/renew', orgContext, zValidator('json', monthsSchema), async (c) => {
  if (!isAdmin(c.get('orgRole'))) return c.json(adminOnly, 403);
  const orgId = c.get('orgId');
  const months: RentalMonths = c.req.valid('json').months;
  const db = getDb();

  const num = await getActiveSmsNumber(db, orgId);
  if (!num) return c.json({ error: 'No active SMS number' }, 404);

  try {
    const expiresAt = await payForRental(db, orgId, months, () =>
      renewSmsNumber(db, orgId, { numberId: num.id, months, now: new Date() }),
    );
    return c.json({ phoneNumber: num.phoneNumber, expiresAt });
  } catch (err) {
    if (err instanceof RentalError) return c.json({ error: err.message }, err.status);
    throw err;
  }
});

smsNumberRoute.delete('/', orgContext, async (c) => {
  if (!isAdmin(c.get('orgRole'))) return c.json(adminOnly, 403);
  const orgId = c.get('orgId');
  const db = getDb();

  const num = await getActiveSmsNumber(db, orgId);
  if (!num) return c.json({ error: 'No active SMS number' }, 404);

  if (process.env['TWILIO_ACCOUNT_SID']) await releaseAtTwilio(num.twilioNumberSid);

  await releaseSmsNumber(db, orgId, num.id, new Date());
  return c.json({ ok: true });
});
