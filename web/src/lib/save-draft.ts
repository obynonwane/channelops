import { announcements, type MergeFieldSources } from './api';
import type { SendTo } from '../components/SendToPicker';

export type DraftFields = {
  spaceId: string;
  title: string;
  source: string;
  emailSubject: string;
  emailDomainId: string;
  /** The saved design chosen ('' for the standard look) and the sign-off typed for this email. */
  emailDesignId?: string;
  emailSignature?: string;
  attachmentUrls: string[];
  sendTo: SendTo;
  via?: Record<string, string>;
  mergeFields?: MergeFieldSources;
  /** The campaign chosen ('' for none), and the one the draft was last saved with: a draft's campaign is only sent when it changed. */
  campaignId?: string;
  campaignWas?: string;
};

/** An update names the design chosen (or none) and its sign-off, and says nothing when the page does not hold them. */
function designFields(f: DraftFields) {
  if (f.emailDesignId === undefined) return {};
  return f.emailDesignId
    ? { emailDesignId: f.emailDesignId, emailSignature: f.emailSignature ?? '' }
    : { emailDesignId: null };
}

/** Saves what compose holds as a draft: creates it the first time, and updates the same draft after that. */
export async function saveDraft(existingId: string | null, f: DraftFields): Promise<string> {
  const recipients = {
    audienceMode: f.sendTo.mode,
    audienceIds: f.sendTo.audienceIds,
    channelIds: f.sendTo.channelIds,
  };
  if (existingId) {
    await announcements.update(existingId, {
      title: f.title,
      source: f.source,
      emailSubject: f.emailSubject.trim() || null,
      emailDomainId: f.emailDomainId || null,
      ...designFields(f),
      attachmentUrls: f.attachmentUrls,
      ...(f.campaignId !== undefined && f.campaignId !== (f.campaignWas ?? '') && { campaignId: f.campaignId || null }),
      ...(f.via !== undefined && { viaConnections: f.via }),
      ...(f.mergeFields !== undefined && { mergeFields: f.mergeFields }),
      ...recipients,
    });
    return existingId;
  }
  const { announcement } = await announcements.create({
    spaceId: f.spaceId,
    title: f.title,
    source: f.source,
    ...(f.emailSubject.trim() && { emailSubject: f.emailSubject.trim() }),
    ...(f.emailDomainId && { emailDomainId: f.emailDomainId }),
    ...(f.emailDesignId && { emailDesignId: f.emailDesignId, emailSignature: f.emailSignature ?? '' }),
    ...(f.attachmentUrls.length > 0 && { attachmentUrls: f.attachmentUrls }),
    ...(f.campaignId && { campaignId: f.campaignId }),
    ...(f.via && Object.keys(f.via).length > 0 && { viaConnections: f.via }),
    ...(f.mergeFields && Object.keys(f.mergeFields).length > 0 && { mergeFields: f.mergeFields }),
  });
  if (f.sendTo.mode !== 'all') await announcements.update(announcement.id, recipients);
  return announcement.id;
}
