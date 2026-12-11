import type { CSSProperties } from 'react';

export const CREDIT_TYPE_ORDER = ['email', 'sms', 'whatsapp', 'line', 'viber', 'ai'];

export const card: CSSProperties = {
  background: 'var(--color-surface)',
  border: '1px solid var(--color-border)',
  borderRadius: 12,
  padding: '20px 24px',
  marginBottom: 16,
};

export const button: CSSProperties = {
  background: 'var(--color-accent)',
  color: 'var(--color-surface)',
  border: 'none',
  borderRadius: 8,
  padding: '8px 16px',
  fontSize: 14,
  fontWeight: 600,
  cursor: 'pointer',
};

export const quietButton: CSSProperties = {
  ...button,
  background: 'transparent',
  color: 'var(--color-text)',
  border: '1px solid var(--color-border)',
};

export const fieldStyle: CSSProperties = {
  border: '1px solid var(--color-border)',
  borderRadius: 8,
  padding: '8px 10px',
  fontSize: 14,
  background: 'var(--color-surface)',
  color: 'var(--color-text)',
};

export const message = (err: unknown, fallback: string): string => (err instanceof Error ? err.message : fallback);

export const isWholeNumber = (value: string): boolean => {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 1_000_000;
};
