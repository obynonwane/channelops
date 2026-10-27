/**
 * SMS connector — Twilio account setup.
 * Actual sending happens in the worker.
 */

import { encryptSecret } from '../db/index.js';
import { createPlatformConnection } from '../repositories/platform-connections.js';
import type { Db } from '../db/index.js';

export async function addSmsNumber(
  db: Db,
  opts: {
    orgId: string;
    accountSid: string;
    authToken: string;
    fromNumber: string; // E.164, e.g. +15005550006
  }
): Promise<{ connectionId: string }> {
  const { orgId, accountSid, authToken, fromNumber } = opts;

  // Verify credentials against Twilio
  const creds = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${accountSid}.json`,
    { headers: { Authorization: `Basic ${creds}` } }
  );
  if (!res.ok) {
    const body = (await res.json().catch(() => ({ message: res.statusText }))) as { message?: string };
    throw new Error(`Twilio credential verification failed: ${body.message ?? res.statusText}`);
  }

  const connection = await createPlatformConnection(db, {
    orgId,
    platform: 'sms',
    name: fromNumber,
    status: 'active',
    meta: {
      accountSid,
      fromNumber,
      token: encryptSecret(authToken),
    },
  });

  return { connectionId: connection.id };
}
