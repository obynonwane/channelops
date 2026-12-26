import { canSeeSpace } from '../lib/space-access.js';
import type { Caller } from '../lib/space-access.js';
import type { Db } from '../db/index.js';
import { clearCampaignAnnouncement, getCampaign, moveCampaignAnnouncement } from '../repositories/campaigns.js';

export const CAMPAIGN_NOT_FOUND = 'Campaign not found';
export const CAMPAIGN_OTHER_SPACE = 'That campaign belongs to a different Space.';

/** The campaign must be in the same organisation and Space as the announcement, and in a Space the caller can see (otherwise it is not found). */
export async function checkCampaignFor(db: Db, caller: Caller, spaceId: string, campaignId: string) {
  const campaign = await getCampaign(db, caller.orgId, campaignId);
  if (!campaign || !(await canSeeSpace(db, caller, campaign.spaceId)))
    return { error: CAMPAIGN_NOT_FOUND, status: 404 as const };
  if (campaign.spaceId !== spaceId) return { error: CAMPAIGN_OTHER_SPACE, status: 400 as const };
  return null;
}

/** Puts the announcement in the campaign (moving it from another), or takes it out of any campaign when `campaignId` is null. */
export async function setAnnouncementCampaign(
  db: Db,
  orgId: string,
  announcementId: string,
  campaignId: string | null,
) {
  if (campaignId === null) return clearCampaignAnnouncement(db, announcementId);
  await moveCampaignAnnouncement(db, orgId, campaignId, announcementId, undefined);
}
