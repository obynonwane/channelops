import { safeFetch } from '../lib/safe-fetch.js';
import type { ChannelEnv } from '../types/index.js';
import { newWebhookSecret } from './webhook-secret.js';
import { createPlatformConnection } from '../repositories/platform-connections.js';
import { upsertChannel } from '../repositories/channels.js';
import type { Db } from '../db/index.js';
import { encryptSecret } from '../lib/secrets.js';

const MIN_ROCKETCHAT_VERSION = '6.0.0';

function versionAtLeast(actual: string, min: string): boolean {
  const parse = (v: string) => v.split('.').map((n) => parseInt(n, 10));
  const [aMaj, aMin, aPatch] = parse(actual);
  const [mMaj, mMin, mPatch] = parse(min);
  if ((aMaj ?? 0) !== (mMaj ?? 0)) return (aMaj ?? 0) > (mMaj ?? 0);
  if ((aMin ?? 0) !== (mMin ?? 0)) return (aMin ?? 0) > (mMin ?? 0);
  return (aPatch ?? 0) >= (mPatch ?? 0);
}

export async function connectRocketchatServer(
  db: Db,
  opts: {
    audienceIds: string[];
    spaceId: string;
    assignedBy: string;
    env?: ChannelEnv;
    orgId: string;
    serverUrl: string;
    botToken: string;
    userId: string;
    channelId: string;
    channelName: string;
  },
): Promise<{ connectionId: string; channelId: string; serverVersion: string; webhookSecret: string }> {
  const base = opts.serverUrl.replace(/\/$/, '');

  // Verify credentials and get server version
  const infoRes = await safeFetch(`${base}/api/v1/info`, {
    headers: { 'X-Auth-Token': opts.botToken, 'X-User-Id': opts.userId },
  });
  if (!infoRes.ok) {
    throw new Error('Could not connect to Rocket.Chat — check the server URL, bot token, and user ID.');
  }
  const infoData = (await infoRes.json()) as Record<string, unknown>;
  const info = infoData['info'] as Record<string, unknown> | undefined;
  const serverVersion = String(info?.['version'] ?? '0.0.0');

  if (!versionAtLeast(serverVersion, MIN_ROCKETCHAT_VERSION)) {
    throw new Error(
      `Rocket.Chat server version ${serverVersion} is not supported. ChannelOps requires version ${MIN_ROCKETCHAT_VERSION} or higher.`,
    );
  }

  // Resolve channel name
  const channelRes = await safeFetch(`${base}/api/v1/channels.info?roomId=${encodeURIComponent(opts.channelId)}`, {
    headers: { 'X-Auth-Token': opts.botToken, 'X-User-Id': opts.userId },
  });
  const resolvedChannelName = channelRes.ok
    ? String(
        (((await channelRes.json()) as Record<string, unknown>)['channel'] as Record<string, unknown> | undefined)?.[
          'name'
        ] ?? opts.channelName,
      )
    : opts.channelName;

  const webhook = newWebhookSecret();
  const connection = await createPlatformConnection(db, {
    orgId: opts.orgId,
    platform: 'rocketchat',
    name: resolvedChannelName,
    status: 'active',
    meta: {
      serverUrl: base,
      serverVersion,
      userId: opts.userId,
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
      platform: 'rocketchat',
      externalId: opts.channelId,
      name: resolvedChannelName,
      env: opts.env ?? 'live',
    },
    { audienceIds: opts.audienceIds, spaceId: opts.spaceId, assignedBy: opts.assignedBy },
  );

  return { connectionId: connection.id, channelId: channel.id, serverVersion, webhookSecret: webhook.secret };
}
