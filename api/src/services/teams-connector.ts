/**
 * Teams connector — incoming webhook registration.
 * No OAuth needed: operator pastes the webhook URL from the Teams channel
 * Incoming Webhooks connector setup.
 */

import type { ChannelEnv } from '../types/index.js';
import crypto from 'node:crypto';
import { createPlatformConnection } from '../repositories/platform-connections.js';
import { upsertChannel } from '../repositories/channels.js';
import type { Db } from '../db/index.js';
import { encryptSecret } from '../lib/secrets.js';

export async function addTeamsChannel(
  db: Db,
  opts: {
    audienceIds: string[];
    spaceId: string;
    assignedBy: string;
    env?: ChannelEnv;
    orgId: string;
    webhookUrl: string;
    channelName: string;
  },
): Promise<{ connectionId: string; channelId: string }> {
  // Validate the URL looks like a Teams incoming webhook
  if (!opts.webhookUrl.includes('webhook.office.com') && !opts.webhookUrl.includes('webhook.office365.com')) {
    throw new Error('URL does not look like a Teams incoming webhook. Copy it from the channel connector settings.');
  }

  // Use SHA-256 of the URL as the stable externalId (for the unique constraint)
  const externalId = crypto.createHash('sha256').update(opts.webhookUrl).digest('hex').slice(0, 32);

  const connection = await createPlatformConnection(db, {
    orgId: opts.orgId,
    platform: 'teams',
    name: opts.channelName,
    status: 'active',
    meta: {
      channelName: opts.channelName,
      token: encryptSecret(opts.webhookUrl),
    },
  });

  const channel = await upsertChannel(
    db,
    {
      orgId: opts.orgId,
      platformConnectionId: connection.id,
      platform: 'teams',
      externalId,
      name: opts.channelName,
      env: opts.env ?? 'live',
    },
    { audienceIds: opts.audienceIds, spaceId: opts.spaceId, assignedBy: opts.assignedBy },
  );

  return { connectionId: connection.id, channelId: channel.id };
}
