import { useEffect, useRef } from 'react';

/** Calls `refresh` every `intervalMs` while `active`. A failed refresh is ignored; the next tick tries again. */
export function useRefreshWhile(active: boolean, refresh: () => Promise<void>, intervalMs: number): void {
  const latest = useRef(refresh);
  latest.current = refresh;
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      latest.current().catch(() => undefined);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [active, intervalMs]);
}
