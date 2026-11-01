import type { ReactNode } from 'react';
import { SettingsNav } from '../../../components/SettingsNav';

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div style={{ display: 'flex', height: '100%', background: 'var(--color-bg)' }}>
      <SettingsNav />
      <div style={{ flex: 1, overflowY: 'auto', padding: '32px 40px' }}>
        {children}
      </div>
    </div>
  );
}
