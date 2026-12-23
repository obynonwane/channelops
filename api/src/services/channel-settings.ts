import type { Db } from '../db/index.js';
import { canOperateSpace, isOrgAdmin } from '../lib/space-access.js';
import { listChannelSpaceIds } from '../repositories/channels.js';
import { getPartner } from '../repositories/partners.js';

/** Who may make a channel Live or Test, or link it to a partner: anyone who can operate a Space the channel is in (ADR 0028). */
export async function canChangeChannelSetting(
  db: Db,
  caller: { userId: string; orgRole: string | null | undefined },
  channelId: string,
): Promise<boolean> {
  if (isOrgAdmin(caller.orgRole)) return true;
  for (const spaceId of await listChannelSpaceIds(db, channelId)) {
    if (await canOperateSpace(db, caller.userId, caller.orgRole, spaceId)) return true;
  }
  return false;
}

export async function refusePatchChannel(
  db: Db,
  opts: {
    orgId: string;
    caller: { userId: string; orgRole: string | null | undefined };
    channelId: string;
    body: { env?: unknown; partnerId?: string | null | undefined };
  },
): Promise<{ error: string; status: 403 | 404 } | null> {
  const { orgId, caller, channelId, body } = opts;
  if (body.env !== undefined || body.partnerId !== undefined) {
    if (!(await canChangeChannelSetting(db, caller, channelId))) {
      return { error: 'You do not have access to change this channel.', status: 403 };
    }
  }
  if (body.partnerId && !(await partnerFitsChannel(db, orgId, channelId, body.partnerId))) {
    return { error: 'Partner not found', status: 404 };
  }
  return null;
}

async function partnerFitsChannel(db: Db, orgId: string, channelId: string, partnerId: string): Promise<boolean> {
  const partner = await getPartner(db, orgId, partnerId);
  if (!partner || (partner.meta as { suppressed?: unknown } | null)?.suppressed === true) return false;
  return (await listChannelSpaceIds(db, channelId)).includes(partner.spaceId);
}
