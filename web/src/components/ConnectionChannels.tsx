import ChannelStatus from './ChannelStatus';

export type ConnectionChannel = {
  id: string;
  name: string;
  env: string;
  healthStatus?: string | undefined;
  disconnectedAt?: string | null | undefined;
};

/** The channels under one connection, each with whether it can be sent to. */
export default function ConnectionChannels({
  channels,
  emptyHint,
}: {
  channels: ConnectionChannel[];
  emptyHint: string;
}) {
  if (channels.length === 0) {
    return <p style={{ margin: '4px 0 0 18px', fontSize: 12, color: 'var(--color-text-secondary)' }}>{emptyHint}</p>;
  }
  return (
    <ul style={{ listStyle: 'none', margin: '6px 0 0 18px', padding: 0, display: 'grid', gap: 4 }}>
      {channels.map((c) => (
        <li key={c.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, fontSize: 13 }}>
          <span style={{ fontWeight: 500, color: 'var(--color-text)' }}>{c.name}</span>
          {c.env === 'test' && <span style={{ fontSize: 12, color: 'var(--color-warning)' }}>Test</span>}
          <ChannelStatus healthStatus={c.healthStatus} disconnectedAt={c.disconnectedAt} showReconnect={false} />
        </li>
      ))}
    </ul>
  );
}
