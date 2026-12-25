import type { Db } from '../db/index.js';
import { countSpaceChannelsAmong } from '../repositories/space-channels.js';
import { getPartner } from '../repositories/partners.js';

export const PARTNER_NOT_IN_SPACE = 'Partner not found';
export const CHANNEL_NOT_IN_SPACE = 'Alert channel not found';

export async function partnerInSpace(db: Db, orgId: string, spaceId: string, partnerId: string): Promise<boolean> {
  const partner = await getPartner(db, orgId, partnerId);
  return partner?.spaceId === spaceId;
}

export async function channelsInSpace(db: Db, orgId: string, spaceId: string, channelIds: string[]): Promise<boolean> {
  const ids = [...new Set(channelIds)];
  return ids.length === 0 || (await countSpaceChannelsAmong(db, orgId, spaceId, ids)) === ids.length;
}

type Destination = { type: string; config: Record<string, unknown> };

/** A rule destination may only name a partner or channel of the monitor's Space. Returns the error, or null when all fit. */
export async function destinationsError(
  db: Db,
  scope: { orgId: string; spaceId: string },
  destinations: Destination[] | undefined,
): Promise<string | null> {
  for (const { type, config } of destinations ?? []) {
    const partnerId = config['partnerId'];
    if (type === 'announce_partner' && typeof partnerId === 'string') {
      if (!(await partnerInSpace(db, scope.orgId, scope.spaceId, partnerId))) return PARTNER_NOT_IN_SPACE;
    }
    const channelId = config['channelId'];
    if (type === 'announce_channel' && typeof channelId === 'string') {
      if (!(await channelsInSpace(db, scope.orgId, scope.spaceId, [channelId]))) return CHANNEL_NOT_IN_SPACE;
    }
  }
  return null;
}
