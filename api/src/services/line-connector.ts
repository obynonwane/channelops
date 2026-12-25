import type { ChannelEnv } from '../types/index.js';
import { createPlatformConnection } from '../repositories/platform-connections.js';
import { upsertChannel } from '../repositories/channels.js';
import type { Db } from '../db/index.js';
import { encryptSecret } from '../lib/secrets.js';

export async function connectLineChannel(
  db: Db,
  opts: {
    audienceIds: string[];
    spaceId: string;
    assignedBy: string;
    env?: ChannelEnv;
    orgId: string;
    channelAccessToken: string;
    channelName: string;
    chatId: string;
  },
): Promise<{ connectionId: string; channelId: string; webhookRegistered: boolean }> {
  // Verify the access token
  const res = await fetch('https://api.line.me/v2/bot/info', {
    headers: { Authorization: `Bearer ${opts.channelAccessToken}` },
  });
  if (!res.ok) {
    throw new Error('Invalid LINE channel access token');
  }
  const info = (await res.json()) as Record<string, unknown>;
  const botName = String(info['displayName'] ?? opts.channelName);

  const connection = await createPlatformConnection(db, {
    orgId: opts.orgId,
    platform: 'line',
    name: botName,
    status: 'active',
    meta: {
      botName,
      token: encryptSecret(opts.channelAccessToken),
    },
  });

  const channel = await upsertChannel(
    db,
    {
      orgId: opts.orgId,
      platformConnectionId: connection.id,
      platform: 'line',
      externalId: opts.chatId,
      name: opts.channelName,
      env: opts.env ?? 'live',
    },
    { audienceIds: opts.audienceIds, spaceId: opts.spaceId, assignedBy: opts.assignedBy },
  );

  // Register webhook URL with LINE Messaging API
  const appUrl = process.env['APP_URL'] ?? '';
  let webhookRegistered = false;
  if (appUrl) {
    const webhookUrl = `${appUrl}/api/connectors/line/webhook`;
    const webhookRes = await fetch('https://api.line.me/v2/bot/channel/webhook/endpoint', {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${opts.channelAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ webhookEndpointUrl: webhookUrl }),
    });
    webhookRegistered = webhookRes.ok;
  }

  return { connectionId: connection.id, channelId: channel.id, webhookRegistered };
}
