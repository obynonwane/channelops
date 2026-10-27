import type { ReactNode } from 'react';

export function EmptyState({
  icon,
  message,
  action,
}: {
  icon: ReactNode;
  message: string;
  action?: ReactNode;
}) {
  return (
    <div style={{ padding: 48, textAlign: 'center' }}>
      <div style={{ display: 'flex', justifyContent: 'center', margin: '0 auto 12px' }}>
        {icon}
      </div>
      <p style={{ fontSize: 14, color: 'var(--color-text-secondary)', margin: 0, marginBottom: action ? 12 : 0 }}>
        {message}
      </p>
      {action}
    </div>
  );
}
