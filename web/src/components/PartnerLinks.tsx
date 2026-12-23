'use client';

import { useState } from 'react';
import { channels as channelsApi, partners as partnersApi, type PartnerDetail } from '../lib/api';
import { useSpace } from '../contexts/SpaceContext';
import PartnerChannels from './PartnerChannels';
import { LinkChannel } from './LinkChannel';
import { PartnerTags } from './PartnerTags';

/** The partner page's channels (link and unlink) and tags. */
export function PartnerLinks({
  partner,
  onPartner,
}: {
  partner: PartnerDetail;
  onPartner: (update: (p: PartnerDetail) => PartnerDetail) => void;
}) {
  const { activeSpaceId } = useSpace();
  const [error, setError] = useState('');

  async function reload() {
    try {
      const r = await partnersApi.get(partner.id);
      onPartner(() => r.partner);
    } catch {
      setError('We could not refresh this partner. Reload the page.');
    }
  }

  async function unlink(channelId: string) {
    setError('');
    try {
      await channelsApi.update(channelId, { partnerId: null });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We could not unlink this channel. Try again.');
    }
  }

  return (
    <>
      {error && <p style={{ margin: '12px 0 0', fontSize: 13, color: 'var(--color-error)' }}>{error}</p>}
      <PartnerChannels channels={partner.channels} onUnlink={(id) => void unlink(id)} />
      <LinkChannel partnerId={partner.id} onChanged={() => void reload()} />
      <PartnerTags
        key={(partner.tags ?? []).join('|')}
        partnerId={partner.id}
        spaceId={activeSpaceId}
        tags={partner.tags ?? []}
        onSaved={(tags) => onPartner((p) => ({ ...p, tags }))}
      />
    </>
  );
}
