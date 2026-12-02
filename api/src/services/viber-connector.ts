import { createPlatformConnection } from '../repositories/platform-connections.js';
import type { Db } from '../db/index.js';
import { encryptSecret } from '../lib/secrets.js';

export async function connectViberBot(
  db: Db,
  opts: {
    orgId: string;
    botToken: string;
    botName: string;
  },
): Promise<{ connectionId: string; webhookRegistered: boolean }> {
  // Verify the bot token
  const accountRes = await fetch('https://chatapi.viber.com/pa/get_account_info', {
    method: 'POST',
    headers: {
      'X-Viber-Auth-Token': opts.botToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  });

  const data = (await accountRes.json()) as Record<string, unknown>;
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

  // Register our webhook URL with Viber so inbound messages are routed to us
  const appUrl = process.env['APP_URL'] ?? '';
  let webhookRegistered = false;
  if (appUrl) {
    const webhookUrl = `${appUrl}/api/connectors/viber/webhook`;
    const webhookRes = await fetch('https://chatapi.viber.com/pa/set_webhook', {
      method: 'POST',
      headers: {
        'X-Viber-Auth-Token': opts.botToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        url: webhookUrl,
        event_types: ['message', 'delivered', 'seen'],
        send_name: true,
        send_photo: false,
      }),
    });
    const webhookData = (await webhookRes.json()) as Record<string, unknown>;
    webhookRegistered = webhookData['status'] === 0;
  }

  return { connectionId: connection.id, webhookRegistered };
}
