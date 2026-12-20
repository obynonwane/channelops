import Link from 'next/link';

export function NoChannelNotice({ spaceName }: { spaceName?: string }) {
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
      <Link
        href="/settings/integrations"
        style={{ display: 'inline-block', marginTop: 8, fontWeight: 600, color: 'var(--color-brand)' }}
      >
        Connect a channel
      </Link>
    </div>
  );
}
