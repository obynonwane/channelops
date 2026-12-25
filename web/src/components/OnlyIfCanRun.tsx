'use client';

import type { ReactNode } from 'react';
import { useCanRunActiveSpace } from '../lib/use-can-run-space';

/** Shows its children only to people who may run the active Space. */
export function OnlyIfCanRun({ children }: { children: ReactNode }) {
  return useCanRunActiveSpace() ? <>{children}</> : null;
}
