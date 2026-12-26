'use client';

import { useEffect, useState, type ReactNode } from 'react';
import DisclosureButton from './DisclosureButton';

/** The quiet extras of a card, folded away. The content stays mounted so what someone typed survives closing it. */
export default function MoreWays({
  label,
  children,
  forceOpen = false,
}: {
  label: string;
  children: ReactNode;
  forceOpen?: boolean;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (forceOpen) setOpen(true);
  }, [forceOpen]);
  return (
    <div style={{ marginTop: 16 }}>
      <DisclosureButton open={open} onClick={() => setOpen(!open)}>
        {label}
      </DisclosureButton>
      <div hidden={!open} className="mt-3 space-y-3 pl-4" style={{ borderLeft: '2px solid var(--color-border)' }}>
        {children}
      </div>
    </div>
  );
}
