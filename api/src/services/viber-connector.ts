import { encryptSecret } from '../db/index.js';
import { createPlatformConnection } from '../repositories/platform-connections.js';
import type { Db } from '../db/index.js';

export async function connectViberBot(
  db: Db,
  opts: {
    orgId: string;
    botToken: string;
    botName: string;
  }
): Promise<{ connectionId: string }> {
  // Verify the bot token
  const res = await fetch('https://chatapi.viber.com/pa/get_account_info', {
    method: 'POST',
    headers: {
      'X-Viber-Auth-Token': opts.botToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  });

  const data = (await res.json()) as Record<string, unknown>;
  if (data['status'] !== 0) {
    throw new Error(`Invalid Viber bot token: ${String(data['status_message'] ?? 'unknown error')}`);
  }

  const name = String(data['name'] ?? opts.botName);

  const connection = await createPlatformConnection(db, {
    orgId: opts.orgId,
    platform: 'viber',
    name,
    status: 'active',
    meta: {
      botName: name,
      token: encryptSecret(opts.botToken),
    },
  });

  return { connectionId: connection.id };
}
