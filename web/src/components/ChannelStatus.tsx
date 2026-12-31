import Link from 'next/link';
import { timeSince } from '../lib/channel-health';

type Props = {
  healthStatus?: string | undefined;
  disconnectedAt?: string | null | undefined;
  now?: Date | undefined;
  showReconnect?: boolean | undefined;
};

/** One way to show whether a channel can be sent to: used by the channels list, the dashboard and the integration cards. */
export default function ChannelStatus({ healthStatus, disconnectedAt, now, showReconnect = true }: Props) {
  if (healthStatus === 'pending') {
    return <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>Checking</span>;
  }
  if (healthStatus !== 'disconnected') {
    return (
      <span
        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--color-success)' }}
      >
        <span aria-hidden style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--color-success)' }} />
        Connected
      </span>
    );
  }
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--color-error)' }}>
      <span aria-hidden style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--color-error)' }} />
      {disconnectedAt ? `Disconnected ${timeSince(disconnectedAt, now)}` : 'Disconnected'}
      {showReconnect && (
        <Link href="/settings/integrations" className="btn btn-secondary" style={{ fontSize: 12, padding: '2px 10px' }}>
          Reconnect
        </Link>
      )}
    </span>
  );
}
