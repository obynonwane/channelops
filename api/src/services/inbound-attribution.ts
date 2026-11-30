import { findMonitoredChannelsAcrossOrgs } from '../repositories/channels.js';
import type { Db } from '../db/index.js';
import type { Platform } from '../types/index.js';

/**
 * Which organisation an inbound webhook message belongs to. The channel it names is the only thing that says: act only when
 * exactly one organisation monitors it. A channel nobody monitors is ignored (null); a channel two organisations claim cannot
 * be attributed safely, so it is dropped too, with a warning.
 */
export async function resolveMonitoringOrg(db: Db, platform: Platform, channelId: string): Promise<string | null> {
  const owners = await findMonitoredChannelsAcrossOrgs(db, platform, channelId);
  if (owners.length > 1) {
    console.warn(`[webhooks/${platform}] channel monitored by more than one organisation; message dropped`);
  }
  return owners.length === 1 && owners[0] ? owners[0].orgId : null;
}
