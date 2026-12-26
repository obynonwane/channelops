import type { Db } from '../db/index.js';
import { canOperateSpace, canSeeSpace, canSendInAnySpace, isOrgAdmin, type Caller } from '../lib/space-access.js';
import { listChannelSpaceIds } from '../repositories/channels.js';
import { getPartner } from '../repositories/partners.js';

/** Who may change a channel's settings, make it Live or Test, or link it to a partner: anyone who can operate a Space the channel is in, or anyone who can send when it is in none (SAAS_PRD.md section 16.3). */
export async function canChangeChannelSetting(
  db: Db,
  caller: { userId: string; orgRole: string | null | undefined },
  channelId: string,
): Promise<boolean> {
  if (isOrgAdmin(caller.orgRole)) return true;
  const spaceIds = await listChannelSpaceIds(db, channelId);
  if (spaceIds.length === 0) return canSendInAnySpace(db, caller.userId, caller.orgRole);
  for (const spaceId of spaceIds) {
    if (await canOperateSpace(db, caller.userId, caller.orgRole, spaceId)) return true;
  }
  return false;
}

/** Who may delete a channel: it goes from every Space it is in, so the caller must run all of them (or send, when it is in none). */
export async function canRemoveChannel(db: Db, caller: Caller, channelId: string): Promise<boolean> {
  if (isOrgAdmin(caller.orgRole)) return true;
  const spaceIds = await listChannelSpaceIds(db, channelId);
  if (spaceIds.length === 0) return canSendInAnySpace(db, caller.userId, caller.orgRole);
  for (const spaceId of spaceIds) {
    if (!(await canOperateSpace(db, caller.userId, caller.orgRole, spaceId))) return false;
  }
  return true;
}

/** Who may read a channel: anyone who can see a Space it is in, or anyone who can send when it is in none. */
export async function canSeeChannel(db: Db, caller: Caller, channelId: string): Promise<boolean> {
  if (isOrgAdmin(caller.orgRole)) return true;
  const spaceIds = await listChannelSpaceIds(db, channelId);
  if (spaceIds.length === 0) return canSendInAnySpace(db, caller.userId, caller.orgRole);
  for (const spaceId of spaceIds) {
    if (await canSeeSpace(db, caller, spaceId)) return true;
  }
  return false;
}

export async function refusePatchChannel(
  db: Db,
  opts: {
    orgId: string;
    caller: { userId: string; orgRole: string | null | undefined };
    channelId: string;
    body: { partnerId?: string | null | undefined };
  },
): Promise<{ error: string; status: 403 | 404 } | null> {
  const { orgId, caller, channelId, body } = opts;
  if (!(await canChangeChannelSetting(db, caller, channelId))) {
    return { error: 'You do not have access to change this channel.', status: 403 };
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
