'use client';

import Link from 'next/link';
import { useSpace } from '../contexts/SpaceContext';
import type { Space } from '../lib/api';
import { EmailSenderPanel } from './EmailSenderPanel';

const card: React.CSSProperties = {
  background: 'var(--surface, #fff)',
  border: '1px solid var(--surface-border, #E0DDD7)',
  borderRadius: 10,
  padding: '18px 20px',
  marginBottom: 16,
};
const linkStyle: React.CSSProperties = {
  fontSize: 13,
  fontWeight: 600,
  color: 'var(--color-accent)',
  textDecoration: 'none',
};

export function SpaceAdminTools({ space, onSaved }: { space: Space; onSaved: (updated: Space) => void }) {
  const { setActiveSpaceId } = useSpace();
  const open = () => setActiveSpaceId(space.id);
  return (
    <>
      <div style={{ ...card, padding: 0 }}>
        <EmailSenderPanel space={space} onSaved={onSaved} plain />
      </div>
      <div style={card}>
        <p style={{ fontSize: 14, fontWeight: 700, margin: '0 0 4px', color: 'var(--color-text)' }}>
          Connect your own systems
        </p>
        <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: '0 0 12px' }}>
          Each Space has its own webhooks and endpoint monitors.
        </p>
        <div style={{ display: 'flex', gap: 20 }}>
          <Link href="/settings/webhooks" onClick={open} style={linkStyle}>
            Webhooks →
          </Link>
          <Link href="/settings/endpoint-monitors" onClick={open} style={linkStyle}>
            Endpoint monitors →
          </Link>
        </div>
      </div>
    </>
  );
}
