import { announcements, type MergeFieldSources } from './api';
import { KEPT_DESIGN } from './email-designs-api';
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
  /** The design the draft was last saved with: the design is only sent again when the choice changed, so the draft keeps its own copy. */
  emailDesignWas?: string;
  attachmentUrls: string[];
  /** With a voice choice for a file; sent instead of the plain list when given. */
  attachmentChoices?: { url: string; voice?: boolean }[];
  sendTo: SendTo;
  via?: Record<string, string>;
  mergeFields?: MergeFieldSources;
  /** The campaign chosen ('' for none), and the one the draft was last saved with: a draft's campaign is only sent when it changed. */
  campaignId?: string;
  campaignWas?: string;
};

/** An update says nothing about the design when the page holds none, sends the sign-off alone when the choice is unchanged, and the choice when it changed. */
function designFields(f: DraftFields) {
  if (f.emailDesignId === undefined) return {};
  const signature = { emailSignature: f.emailSignature ?? '' };
  if (!f.emailDesignId) return f.emailDesignWas ? { emailDesignId: null } : {};
  if (f.emailDesignId === (f.emailDesignWas ?? '')) return signature;
  return { emailDesignId: f.emailDesignId, ...signature };
}

const filesOf = (f: DraftFields) =>
  f.attachmentChoices ? { attachments: f.attachmentChoices } : { attachmentUrls: f.attachmentUrls };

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
      ...filesOf(f),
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
    ...(f.emailDesignId &&
      f.emailDesignId !== KEPT_DESIGN && { emailDesignId: f.emailDesignId, emailSignature: f.emailSignature ?? '' }),
    ...(f.attachmentUrls.length > 0 && filesOf(f)),
    ...(f.campaignId && { campaignId: f.campaignId }),
    ...(f.via && Object.keys(f.via).length > 0 && { viaConnections: f.via }),
    ...(f.mergeFields && Object.keys(f.mergeFields).length > 0 && { mergeFields: f.mergeFields }),
  });
  if (f.sendTo.mode !== 'all') await announcements.update(announcement.id, recipients);
  return announcement.id;
}
