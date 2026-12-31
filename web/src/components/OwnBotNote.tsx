type Props = {
  meta: { own?: boolean; botName?: string } | undefined;
  onReconnect: (() => void) | undefined;
};

/** Under a Discord server connected with the customer's own bot: whose bot it is, and a way to paste a new token. */
export default function OwnBotNote({ meta, onReconnect }: Props) {
  if (!meta?.own) return null;
  return (
    <span className="flex items-center gap-2" style={{ marginTop: 4 }}>
      <span
        style={{
          fontSize: 12,
          padding: '1px 8px',
          borderRadius: 999,
          background: 'var(--color-surface-subtle)',
          border: '1px solid var(--color-border)',
          color: 'var(--color-text-secondary)',
        }}
      >
        Your bot: {meta.botName ?? 'unnamed'}
      </span>
      {onReconnect && (
        <button
          type="button"
          onClick={onReconnect}
          style={{
            fontSize: 12,
            fontWeight: 500,
            color: 'var(--color-accent)',
            background: 'none',
            border: 0,
            cursor: 'pointer',
          }}
        >
          Reconnect
        </button>
      )}
    </span>
  );
}
