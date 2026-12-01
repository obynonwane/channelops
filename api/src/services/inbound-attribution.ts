import { findMonitoredChannelsAcrossOrgs } from '../repositories/channels.js';
import { getPlatformConnectionMetaAcrossOrgs } from '../repositories/platform-connections.js';
import { webhookSecretMatches } from './webhook-secret.js';
import type { Db } from '../db/index.js';
import type { Platform } from '../types/index.js';

/**
 * Which organisation an inbound webhook message belongs to. Only a monitoring connection whose webhook secret the request
 * carries counts. Act only when exactly one organisation matches: nothing matching (unknown channel, missing or wrong
 * secret) is null, and a channel two organisations both authenticate for cannot be attributed safely, so it is dropped too,
 * with a warning.
 */
export async function resolveMonitoringOrg(
  db: Db,
  platform: Platform,
  channelId: string,
  secret: string,
): Promise<string | null> {
  const candidates = await findMonitoredChannelsAcrossOrgs(db, platform, channelId);
  const owners: string[] = [];
  for (const channel of candidates) {
    const meta = await getPlatformConnectionMetaAcrossOrgs(db, channel.platformConnectionId);
    if (webhookSecretMatches(meta, secret)) owners.push(channel.orgId);
  }
  if (owners.length > 1) {
    console.warn(`[webhooks/${platform}] channel monitored by more than one organisation; message dropped`);
  }
  return owners.length === 1 && owners[0] ? owners[0] : null;
}
