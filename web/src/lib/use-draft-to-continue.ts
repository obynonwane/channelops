import { useEffect, useState } from 'react';
import { announcements } from './api';
import type { SendTo } from '../components/SendToPicker';

export type LoadedDraft = {
  id: string;
  spaceId: string;
  title: string;
  source: string;
  emailSubject: string;
  emailDomainId: string;
  attachmentUrls: string[];
  sendTo: SendTo;
  campaignId: string;
  sendAt: string;
  channels: { id: string; name: string; platform: string }[];
};

function futureOrEmpty(sendAt: string | null | undefined): string {
  return sendAt && new Date(sendAt) > new Date() ? sendAt : '';
}

type State = 'none' | 'loading' | 'ready' | 'unavailable' | 'failed';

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
          draft: {
            id: a.id,
            spaceId: a.spaceId,
            title: a.title,
            source: a.source,
            emailSubject: a.emailSubject ?? '',
            emailDomainId: a.emailDomainId ?? '',
            attachmentUrls: a.attachmentUrls ?? [],
            sendTo: { mode: r.mode, audienceIds: r.audienceIds, channelIds: r.channelIds },
            campaignId: a.campaign?.id ?? '',
            sendAt: futureOrEmpty(a.sendAt),
            channels: r.channels.map((c) => ({ id: c.id, name: c.name, platform: c.platform })),
          },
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
