'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

type Toast = { ok: boolean; text: string };
type Show = (toast: Toast) => void;

const ToastContext = createContext<Show>(() => undefined);

const VISIBLE_MS = 5000;

export function useToast(): Show {
  return useContext(ToastContext);
}

/** Shows a short message in the corner. It lives above the page, so a page that redraws after a save cannot wipe it. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const show = useCallback<Show>((next) => {
    clearTimeout(timer.current);
    setToast(next);
    timer.current = setTimeout(() => setToast(null), VISIBLE_MS);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div aria-live="polite" role="status" style={{ position: 'fixed', right: 24, bottom: 24, zIndex: 50 }}>
        {toast && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: '10px 14px',
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 600,
              color: '#fff',
              background: toast.ok ? '#15803D' : '#B91C1C',
              boxShadow: '0 4px 14px rgba(0,0,0,0.18)',
            }}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              aria-label="Close message"
              onClick={() => setToast(null)}
              style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer', fontSize: 16 }}
            >
              ×
            </button>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
