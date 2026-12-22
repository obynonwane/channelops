import { announcements } from './api';
import type { SendTo } from '../components/SendToPicker';

export type DraftFields = {
  spaceId: string;
  title: string;
  source: string;
  emailSubject: string;
  emailDomainId: string;
  attachmentUrls: string[];
  sendTo: SendTo;
};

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
      attachmentUrls: f.attachmentUrls,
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
    ...(f.attachmentUrls.length > 0 && { attachmentUrls: f.attachmentUrls }),
  });
  if (f.sendTo.mode !== 'all') await announcements.update(announcement.id, recipients);
  return announcement.id;
}
