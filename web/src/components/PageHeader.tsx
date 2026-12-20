import type { ReactNode } from 'react';

export function PageHeader({
  title,
  description,
  action,
  optional,
}: {
  title: string;
  optional?: boolean;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 12,
        marginBottom: 24,
      }}
    >
      <div>
        <h1 style={{ marginBottom: 4 }}>
          {title}
          {optional && (
            <span
              style={{
                marginLeft: 10,
                padding: '2px 8px',
                borderRadius: 999,
                fontSize: 11,
                fontWeight: 600,
                verticalAlign: 'middle',
                background: 'var(--color-surface-subtle)',
                color: 'var(--color-text-secondary)',
              }}
            >
              Optional
            </span>
          )}
        </h1>
        {description && <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: 0 }}>{description}</p>}
      </div>
      {action && <div style={{ flexShrink: 0 }}>{action}</div>}
    </div>
  );
}
