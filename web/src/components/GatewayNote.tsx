export type GatewayShown = 'live' | 'down' | 'needs-intent';

const TEXT: Record<'down' | 'needs-intent', string> = {
  down: 'Replies may take a few minutes to show. We are reconnecting.',
  'needs-intent': 'Turn on Message Content Intent in the Discord developer portal so replies can be read.',
};

/** Under a Discord server whose live replies are down or cannot read messages; nothing while all is well or the feed is off. */
export default function GatewayNote({ gateway }: { gateway: GatewayShown | undefined }) {
  if (gateway !== 'down' && gateway !== 'needs-intent') return null;
  return (
    <span role="status" className="block text-xs" style={{ color: 'var(--color-warning)', marginTop: 4 }}>
      {TEXT[gateway]}
    </span>
  );
}
