import ChannelStatus from './ChannelStatus';
import { PLATFORM_LABELS } from '../lib/platform';

export type PartnerChannel = {
  id: string;
  name: string;
  platform: string;
  env: string;
  healthStatus?: string | undefined;
  disconnectedAt?: string | null | undefined;
};

/** The channels a partner is reached on, and whether each can be sent to. */
export default function PartnerChannels({ channels }: { channels: PartnerChannel[] }) {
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
          No channels yet. Add this partner to a channel from the Channels page.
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
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
