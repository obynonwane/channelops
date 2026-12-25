import ChannelStatus from './ChannelStatus';
import { PLATFORM_LABELS } from '../lib/platform';
import type { PartnerChannel } from '../lib/api';

/** The channels a partner is reached on, and whether each can be sent to. */
export default function PartnerChannels({
  channels,
  onUnlink,
  readOnly = false,
}: {
  channels: PartnerChannel[];
  onUnlink?: ((channelId: string) => void) | undefined;
  readOnly?: boolean;
}) {
  return (
    <section style={{ marginTop: 24 }}>
      <h2
        style={{
          fontSize: 13,
          fontWeight: 600,
          textTransform: 'uppercase',
          letterSpacing: '0.04em',
          color: 'var(--color-text-secondary)',
          marginBottom: 12,
        }}
      >
        Channels
      </h2>
      {channels.length === 0 ? (
        <p style={{ fontSize: 14, color: 'var(--color-text-secondary)', margin: 0 }}>
          {readOnly
            ? 'No channels linked yet.'
            : 'No channels linked yet. Link a channel to see who you have messaged and how often.'}
        </p>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
          {channels.map((c) => (
            <li
              key={c.id}
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 12,
                padding: '10px 16px',
                borderRadius: 10,
                background: 'var(--surface)',
                border: '1px solid var(--surface-border)',
                fontSize: 13,
              }}
            >
              <span style={{ fontWeight: 500, color: 'var(--color-text)', flex: 1, minWidth: 140 }}>{c.name}</span>
              <span style={{ color: 'var(--color-text-secondary)' }}>{PLATFORM_LABELS[c.platform] ?? c.platform}</span>
              {c.env === 'test' && <span style={{ color: 'var(--color-warning)' }}>Test</span>}
              <ChannelStatus healthStatus={c.healthStatus} disconnectedAt={c.disconnectedAt} />
              {onUnlink && (
                <button type="button" className="btn btn-secondary" onClick={() => onUnlink(c.id)}>
                  Unlink
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
