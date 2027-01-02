import type { Db } from '../db/index.js';
import { detailsFromAddresses } from './announcement-attachments.js';
import type { announcements } from '../db/index.js';
import { RecipientError } from './can-send.js';
import { targetProblems } from '../lib/attachment-kinds.js';
import { countAudiencesInSpace } from '../repositories/audiences.js';
import { getChannelsBySpace } from '../repositories/channels.js';
import { getSelection, replaceSelection, type RecipientMode } from '../repositories/announcement-recipients.js';

type Announcement = typeof announcements.$inferSelect;

export const CHOOSE_RECIPIENTS = 'Choose who this goes to.';

const PLATFORM_NAMES: Record<string, string> = {
  whatsapp: 'WhatsApp',
  google_chat: 'Google Chat',
  rocketchat: 'Rocket.Chat',
  sms: 'SMS',
  line: 'LINE',
};

export function platformName(platform: string): string {
  return PLATFORM_NAMES[platform] ?? platform.charAt(0).toUpperCase() + platform.slice(1);
}

const modeOf = (announcement: Pick<Announcement, 'audienceMode'>): RecipientMode =>
  (announcement.audienceMode ?? 'all') as RecipientMode;

/** The live channels of the announcement's Space that its chosen recipients resolve to, each once. */
export async function resolveRecipients(db: Db, orgId: string, announcement: Announcement) {
  const live = await getChannelsBySpace(db, announcement.spaceId, orgId, 'live');
  const mode = modeOf(announcement);
  if (mode === 'all') return live;
  const selection = await getSelection(db, orgId, announcement.id);
  if (mode === 'channels') {
    const chosen = new Set(selection.channelIds);
    return live.filter((ch) => chosen.has(ch.id));
  }
  const chosen = new Set(selection.audienceIds);
  return live.filter((ch) => ch.audiences.some((a) => chosen.has(a.id)));
}

export async function setRecipients(
  db: Db,
  orgId: string,
  announcement: Announcement,
  next: { mode: RecipientMode; audienceIds?: string[]; channelIds?: string[] },
) {
  const audienceIds = [...new Set(next.audienceIds ?? [])];
  const channelIds = [...new Set(next.channelIds ?? [])];
  const inSpace = { orgId, spaceId: announcement.spaceId };
  if (next.mode === 'audiences' && (await countAudiencesInSpace(db, inSpace, audienceIds)) !== audienceIds.length) {
    throw new RecipientError('That audience is not in this Space.');
  }
  if (next.mode === 'channels') {
    const live = new Set((await getChannelsBySpace(db, announcement.spaceId, orgId, 'live')).map((ch) => ch.id));
    if (channelIds.some((id) => !live.has(id))) throw new RecipientError('One of those channels is not in this Space.');
  }
  await replaceSelection(db, announcement.id, orgId, { mode: next.mode, audienceIds, channelIds });
}

const LINKED_TARGET = /@(g\.us|newsletter)$/;

/** The first plain reason a chosen linked WhatsApp group or channel cannot take this announcement's files, or null. */
export function attachmentProblem(
  announcement: Pick<Announcement, 'attachments'> & { attachmentUrls?: string[] },
  recipients: { platform: string; externalId: string; name: string }[],
): string | null {
  const saved = announcement.attachments ?? [];
  const files = saved.length > 0 ? saved : detailsFromAddresses(announcement.attachmentUrls ?? []);
  if (files.length === 0) return null;
  for (const ch of recipients) {
    if (ch.platform !== 'whatsapp' || !LINKED_TARGET.test(ch.externalId)) continue;
    const [first] = targetProblems(files, { name: ch.name, isChannel: ch.externalId.endsWith('@newsletter') });
    if (first) return first;
  }
  return null;
}

/** Refuses an empty choice, and a channel whose platform has no preview yet unless the previews are not being checked. */
export async function assertRecipientsReady(
  db: Db,
  orgId: string,
  announcement: Announcement,
  previewPlatforms: string[] | null,
) {
  const recipients = await resolveRecipients(db, orgId, announcement);
  if (recipients.length === 0 && modeOf(announcement) !== 'all') throw new RecipientError(CHOOSE_RECIPIENTS);
  const fileProblem = attachmentProblem(announcement, recipients);
  if (fileProblem) throw new RecipientError(fileProblem);
  if (previewPlatforms === null) return recipients;
  const missing = [...new Set(recipients.map((ch) => ch.platform))].filter((p) => !previewPlatforms.includes(p));
  if (missing.length > 0) {
    throw new RecipientError(`Preview again to include ${missing.map(platformName).join(' and ')}.`);
  }
  return recipients;
}

export type RecipientChoice = {
  audienceMode?: RecipientMode | undefined;
  audienceIds?: string[] | undefined;
  channelIds?: string[] | undefined;
};

/** Applies a draft's "Send to" choice. Returns a plain-language refusal, or null when nothing was wrong. */
export async function applyRecipientChoice(
  db: Db,
  orgId: string,
  announcement: Announcement,
  choice: RecipientChoice,
): Promise<string | null> {
  const mode = choice.audienceMode ?? (choice.audienceIds || choice.channelIds ? modeOf(announcement) : undefined);
  if (mode === undefined) return null;
  try {
    await setRecipients(db, orgId, announcement, {
      mode,
      audienceIds: choice.audienceIds ?? [],
      channelIds: choice.channelIds ?? [],
    });
    return null;
  } catch (err) {
    if (err instanceof RecipientError) return err.message;
    throw err;
  }
}

export async function describeRecipients(db: Db, orgId: string, announcement: Announcement) {
  const [channels, selection] = await Promise.all([
    resolveRecipients(db, orgId, announcement),
    getSelection(db, orgId, announcement.id),
  ]);
  return {
    mode: modeOf(announcement),
    audienceIds: selection.audienceIds,
    channelIds: selection.channelIds,
    count: channels.length,
    fileProblem: attachmentProblem(announcement, channels),
    channels: channels.map((ch) => ({
      id: ch.id,
      name: ch.name,
      platform: ch.platform,
      workspaceName: ch.workspaceName ?? null,
      audiences: ch.audiences,
    })),
  };
}

/** Platforms that need a preview: those of the chosen live channels, plus the Space's test channels. */
export async function platformsToPreview(db: Db, orgId: string, announcement: Announcement): Promise<string[]> {
  if (modeOf(announcement) === 'all') {
    return [...new Set((await getChannelsBySpace(db, announcement.spaceId, orgId)).map((ch) => ch.platform))];
  }
  const [chosen, test] = await Promise.all([
    resolveRecipients(db, orgId, announcement),
    getChannelsBySpace(db, announcement.spaceId, orgId, 'test'),
  ]);
  if (chosen.length === 0) throw new RecipientError(CHOOSE_RECIPIENTS);
  return [...new Set([...chosen, ...test].map((ch) => ch.platform))];
}
