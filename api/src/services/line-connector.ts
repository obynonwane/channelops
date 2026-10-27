import { encryptSecret } from '../db/index.js';
import { createPlatformConnection } from '../repositories/platform-connections.js';
import { upsertChannel } from '../repositories/channels.js';
import type { Db } from '../db/index.js';

export async function connectLineChannel(
  db: Db,
  opts: {
    orgId: string;
    channelAccessToken: string;
    channelName: string;
    chatId: string;
  }
): Promise<{ connectionId: string; channelId: string }> {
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

  const channel = await upsertChannel(db, {
    orgId: opts.orgId,
    platformConnectionId: connection.id,
    platform: 'line',
    externalId: opts.chatId,
    name: opts.channelName,
    env: 'live',
  });

  return { connectionId: connection.id, channelId: channel.id };
}
