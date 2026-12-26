import type { ReactNode } from 'react';

type Props = { title: string; children: ReactNode };

export default function FormSection({ title, children }: Props) {
  return (
    <section
      style={{
        background: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 12,
        padding: 20,
        marginBottom: 20,
      }}
    >
      <h2
        style={{
          margin: '0 0 16px',
          paddingBottom: 12,
          borderBottom: '1px solid var(--color-border)',
          fontSize: 15,
          fontWeight: 700,
          color: 'var(--color-text)',
        }}
      >
        {title}
      </h2>
      {children}
    </section>
  );
}
