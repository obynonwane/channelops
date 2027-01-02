import { useEffect, useState } from 'react';
import { announcements, type Announcement, type MergeFieldSources } from './api';
import { KEPT_DESIGN } from './email-designs-api';
import type { SendTo } from '../components/SendToPicker';

export type LoadedDraft = {
  id: string;
  spaceId: string;
  title: string;
  source: string;
  emailSubject: string;
  emailDomainId: string;
  emailDesignId: string;
  emailSignature: string;
  attachmentUrls: string[];
  attachments: NonNullable<Announcement['attachments']>;
  sendTo: SendTo;
  via: Record<string, string>;
  mergeFields: MergeFieldSources;
  campaignId: string;
  sendAt: string;
  channels: { id: string; name: string; platform: string }[];
};

type State = 'none' | 'loading' | 'ready' | 'unavailable' | 'failed';

type Recipients = Awaited<ReturnType<typeof announcements.recipients>>;

/** The saved design a draft uses ('' for none) and its sign-off. */
const designOf = (a: Announcement) => ({
  emailDesignId: a.emailDesignId ?? (a.emailDesign ? KEPT_DESIGN : ''),
  emailSignature: a.emailDesign?.signature ?? '',
});

function loadedDraft(a: Announcement, r: Recipients): LoadedDraft {
  return {
    id: a.id,
    spaceId: a.spaceId,
    title: a.title,
    source: a.source,
    emailSubject: a.emailSubject ?? '',
    emailDomainId: a.emailDomainId ?? '',
    ...designOf(a),
    attachmentUrls: a.attachmentUrls ?? [],
    attachments: a.attachments ?? [],
    sendTo: { mode: r.mode, audienceIds: r.audienceIds, channelIds: r.channelIds },
    via: a.viaConnections ?? {},
    mergeFields: a.mergeFields ?? {},
    campaignId: a.campaign?.id ?? '',
    sendAt: a.sendAt ?? '',
    channels: r.channels.map((c) => ({ id: c.id, name: c.name, platform: c.platform })),
  };
}

/** Loads the draft named by `draftId` so the compose page can carry on with it. */
export function useDraftToContinue(draftId: string | null): { state: State; draft?: LoadedDraft } {
  const [result, setResult] = useState<{ state: State; draft?: LoadedDraft }>({ state: draftId ? 'loading' : 'none' });

  useEffect(() => {
    if (!draftId) {
      setResult({ state: 'none' });
      return;
    }
    let stale = false;
    setResult({ state: 'loading' });
    Promise.all([announcements.get(draftId), announcements.recipients(draftId)])
      .then(([{ announcement: a }, r]) => {
        if (stale) return;
        if (a.status !== 'draft' || a.canDraft !== true) return setResult({ state: 'unavailable' });
        setResult({
          state: 'ready',
          draft: loadedDraft(a, r),
        });
      })
      .catch((err: unknown) => {
        if (stale) return;
        setResult({ state: err instanceof Error && err.message === 'Not found' ? 'unavailable' : 'failed' });
      });
    return () => {
      stale = true;
    };
  }, [draftId]);

  return result;
}
