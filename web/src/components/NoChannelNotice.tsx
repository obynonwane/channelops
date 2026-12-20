import Link from 'next/link';

export function NoChannelNotice({
  spaceName,
  channelsElsewhere = false,
  canConnect = true,
}: {
  spaceName?: string;
  channelsElsewhere?: boolean;
  canConnect?: boolean;
}) {
  const link = channelsElsewhere
    ? { href: '/channels', label: 'Add a channel you already have' }
    : { href: '/settings/integrations', label: 'Connect a channel' };
  return (
    <div
      role="status"
      style={{
        marginBottom: 22,
        padding: '12px 14px',
        borderRadius: 8,
        background: 'var(--color-warning-light)',
        border: '1px solid var(--color-border)',
        fontSize: 13,
        color: 'var(--color-text)',
      }}
    >
      <p style={{ margin: 0, fontWeight: 600 }}>Connect a channel first so there is somewhere to send.</p>
      {spaceName && (
        <p style={{ margin: '4px 0 0', color: 'var(--color-text-secondary)' }}>{spaceName} has no channel yet.</p>
      )}
      {channelsElsewhere && (
        <p style={{ margin: '4px 0 0', color: 'var(--color-text-secondary)' }}>
          Your other channels are not added here yet.
        </p>
      )}
      {canConnect ? (
        <Link
          href={link.href}
          style={{ display: 'inline-block', marginTop: 8, fontWeight: 600, color: 'var(--color-brand)' }}
        >
          {link.label}
        </Link>
      ) : (
        <p style={{ margin: '4px 0 0', color: 'var(--color-text-secondary)' }}>Ask an organisation admin to do this.</p>
      )}
    </div>
  );
}
