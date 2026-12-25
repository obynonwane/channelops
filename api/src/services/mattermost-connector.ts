import type { ChannelEnv } from '../types/index.js';
import { safeFetch } from '../lib/safe-fetch.js';
import { newWebhookSecret } from './webhook-secret.js';
import { createPlatformConnection } from '../repositories/platform-connections.js';
import { upsertChannel } from '../repositories/channels.js';
import type { Db } from '../db/index.js';
import { encryptSecret } from '../lib/secrets.js';

const MIN_MATTERMOST_VERSION = '7.0.0';

function versionAtLeast(actual: string, min: string): boolean {
  const parse = (v: string) => v.split('.').map((n) => parseInt(n, 10));
  const [aMaj, aMin, aPatch] = parse(actual);
  const [mMaj, mMin, mPatch] = parse(min);
  if ((aMaj ?? 0) !== (mMaj ?? 0)) return (aMaj ?? 0) > (mMaj ?? 0);
  if ((aMin ?? 0) !== (mMin ?? 0)) return (aMin ?? 0) > (mMin ?? 0);
  return (aPatch ?? 0) >= (mPatch ?? 0);
}

export async function connectMattermostServer(
  db: Db,
  opts: {
    audienceIds: string[];
    spaceId: string;
    assignedBy: string;
    env?: ChannelEnv;
    orgId: string;
    serverUrl: string;
    botToken: string;
    channelId: string;
    channelName: string;
  },
): Promise<{ connectionId: string; channelId: string; serverVersion: string; webhookSecret: string }> {
  const base = opts.serverUrl.replace(/\/$/, '');

  // Verify bot token and retrieve server version
  const configRes = await safeFetch(`${base}/api/v4/config/client?format=old`, {
    headers: { Authorization: `Bearer ${opts.botToken}` },
  });
  if (!configRes.ok) {
    throw new Error('Could not connect to Mattermost — check the server URL and bot token.');
  }
  const configData = (await configRes.json()) as Record<string, unknown>;
  const serverVersion = String(configData['Version'] ?? '0.0.0');

  if (!versionAtLeast(serverVersion, MIN_MATTERMOST_VERSION)) {
    throw new Error(
      `Mattermost server version ${serverVersion} is not supported. ChannelOps requires version ${MIN_MATTERMOST_VERSION} or higher. Please ask your IT team to upgrade.`,
    );
  }

  // Verify the bot can access the channel
  const channelRes = await safeFetch(`${base}/api/v4/channels/${opts.channelId}`, {
    headers: { Authorization: `Bearer ${opts.botToken}` },
  });
  const resolvedChannelName = channelRes.ok
    ? String(((await channelRes.json()) as Record<string, unknown>)['display_name'] ?? opts.channelName)
    : opts.channelName;

  const webhook = newWebhookSecret();
  const connection = await createPlatformConnection(db, {
    orgId: opts.orgId,
    platform: 'mattermost',
    name: resolvedChannelName,
    status: 'active',
    meta: {
      serverUrl: base,
      serverVersion,
      channelName: resolvedChannelName,
      token: encryptSecret(opts.botToken),
      webhookSecret: webhook.stored,
    },
  });

  const channel = await upsertChannel(
    db,
    {
      orgId: opts.orgId,
      platformConnectionId: connection.id,
      platform: 'mattermost',
      externalId: opts.channelId,
      name: resolvedChannelName,
      env: opts.env ?? 'live',
    },
    { audienceIds: opts.audienceIds, spaceId: opts.spaceId, assignedBy: opts.assignedBy },
  );

  return { connectionId: connection.id, channelId: channel.id, serverVersion, webhookSecret: webhook.secret };
}
