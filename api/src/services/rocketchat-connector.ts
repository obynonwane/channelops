import crypto from 'node:crypto';
import { encryptSecret } from '../db/index.js';
import { createPlatformConnection } from '../repositories/platform-connections.js';
import { upsertChannel } from '../repositories/channels.js';
import type { Db } from '../db/index.js';

export async function addRocketchatWebhook(
  db: Db,
  opts: {
    orgId: string;
    webhookUrl: string;
    channelName: string;
  }
): Promise<{ connectionId: string; channelId: string }> {
  if (!opts.webhookUrl.startsWith('http://') && !opts.webhookUrl.startsWith('https://')) {
    throw new Error('Webhook URL must start with http:// or https://');
  }

  const externalId = crypto.createHash('sha256').update(opts.webhookUrl).digest('hex').slice(0, 40);

  const connection = await createPlatformConnection(db, {
    orgId: opts.orgId,
    platform: 'rocketchat',
    name: opts.channelName,
    status: 'active',
    meta: {
      channelName: opts.channelName,
      token: encryptSecret(opts.webhookUrl),
    },
  });

  const channel = await upsertChannel(db, {
    orgId: opts.orgId,
    platformConnectionId: connection.id,
    platform: 'rocketchat',
    externalId,
    name: opts.channelName,
    env: 'live',
  });

  return { connectionId: connection.id, channelId: channel.id };
}
