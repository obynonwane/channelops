import crypto from 'node:crypto';
import type { ChannelEnv } from '../types/index.js';
import { createPlatformConnection } from '../repositories/platform-connections.js';
import { upsertChannel } from '../repositories/channels.js';
import type { Db } from '../db/index.js';
import { encryptSecret } from '../lib/secrets.js';

export async function addGoogleChatWebhook(
  db: Db,
  opts: {
    audienceIds: string[];
    spaceId: string;
    assignedBy: string;
    env?: ChannelEnv;
    orgId: string;
    webhookUrl: string;
    spaceName: string;
  },
): Promise<{ connectionId: string; channelId: string }> {
  if (!opts.webhookUrl.includes('chat.googleapis.com')) {
    throw new Error(
      'URL does not look like a Google Chat space webhook. Copy it from the space settings → Apps & integrations → Webhooks.',
    );
  }

  const externalId = crypto.createHash('sha256').update(opts.webhookUrl).digest('hex').slice(0, 40);

  const connection = await createPlatformConnection(db, {
    orgId: opts.orgId,
    platform: 'google_chat',
    name: opts.spaceName,
    status: 'active',
    meta: {
      spaceName: opts.spaceName,
      token: encryptSecret(opts.webhookUrl),
    },
  });

  const channel = await upsertChannel(
    db,
    {
      orgId: opts.orgId,
      platformConnectionId: connection.id,
      platform: 'google_chat',
      externalId,
      name: opts.spaceName,
      env: opts.env ?? 'live',
    },
    { audienceIds: opts.audienceIds, spaceId: opts.spaceId, assignedBy: opts.assignedBy },
  );

  return { connectionId: connection.id, channelId: channel.id };
}
