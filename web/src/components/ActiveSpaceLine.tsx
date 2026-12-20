'use client';

import { useSpace } from '../contexts/SpaceContext';

export function ActiveSpaceLine({ label }: { label: string }) {
  const { activeSpace } = useSpace();
  if (!activeSpace) return null;
  return (
    <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '0 0 12px' }}>
      {label}: {activeSpace.name}
    </p>
  );
}
