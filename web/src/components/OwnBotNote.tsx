type Props = {
  meta: { own?: boolean; botName?: string } | undefined;
  onReconnect: (() => void) | undefined;
};

/** Under a Discord server connected with the customer's own bot: whose bot it is, and a way to paste a new token. */
export default function OwnBotNote({ meta, onReconnect }: Props) {
  if (!meta?.own) return null;
  return (
    <span className="block text-xs text-slate-500">
      Your bot: {meta.botName ?? 'unnamed'}
      {onReconnect && (
        <>
          {' · '}
          <button type="button" className="underline" onClick={onReconnect}>
            Reconnect
          </button>
        </>
      )}
    </span>
  );
}
