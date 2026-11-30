import { eq, and, lte } from 'drizzle-orm';
import { createDb, smsNumbers } from '../db/index.js';

export async function processSmsNumberExpiry(): Promise<void> {
  const db = createDb(process.env['DATABASE_URL']!);
  const now = new Date();

  const expired = await db
    .select()
    .from(smsNumbers)
    .where(and(eq(smsNumbers.status, 'active'), lte(smsNumbers.expiresAt, now)));

  if (expired.length === 0) return;

  const twilioSid = process.env['TWILIO_ACCOUNT_SID'] ?? '';
  const twilioToken = process.env['TWILIO_AUTH_TOKEN'] ?? '';
  const auth = 'Basic ' + Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');

  for (const num of expired) {
    try {
      if (twilioSid) {
        const res = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/IncomingPhoneNumbers/${num.twilioNumberSid}.json`,
          { method: 'DELETE', headers: { Authorization: auth } },
        );
        if (!res.ok && res.status !== 404) {
          console.error(`[sms-expiry] Twilio release failed ${num.twilioNumberSid}: HTTP ${res.status}`);
          continue;
        }
      }
    } catch (err) {
      console.error(`[sms-expiry] Failed to release Twilio number ${num.twilioNumberSid}:`, err);
      continue;
    }

    await db
      .update(smsNumbers)
      .set({ status: 'released', releasedAt: now, updatedAt: now })
      .where(eq(smsNumbers.id, num.id));

    console.log(`[sms-expiry] Released expired number ${num.phoneNumber} for org ${num.orgId}`);
  }
}
