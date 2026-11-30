'use client';

import { useEffect, useState, useCallback } from 'react';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface Toast {
  id: number;
  message: string;
  type: ToastType;
}

type Listener = (toasts: Toast[]) => void;

let _id = 0;
let _toasts: Toast[] = [];
const _listeners: Set<Listener> = new Set();

function notify() {
  _listeners.forEach((fn) => fn([..._toasts]));
}

export function toast(message: string, type: ToastType = 'info') {
  const id = ++_id;
  _toasts = [..._toasts, { id, message, type }];
  notify();
  setTimeout(() => {
    _toasts = _toasts.filter((t) => t.id !== id);
    notify();
  }, 4000);
}

toast.success = (msg: string) => toast(msg, 'success');
toast.error = (msg: string) => toast(msg, 'error');
toast.warning = (msg: string) => toast(msg, 'warning');
toast.info = (msg: string) => toast(msg, 'info');

const TYPE_STYLES: Record<ToastType, { bg: string; border: string; icon: string; iconColor: string }> = {
  success: { bg: '#fff', border: '#059669', icon: '✓', iconColor: '#059669' },
  error: { bg: '#fff', border: '#DC2626', icon: '✕', iconColor: '#DC2626' },
  warning: { bg: '#fff', border: '#D97706', icon: '!', iconColor: '#D97706' },
  info: { bg: '#fff', border: '#0284C7', icon: 'i', iconColor: '#0284C7' },
};

export function Toaster() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const onToasts = useCallback((t: Toast[]) => setToasts(t), []);

  useEffect(() => {
    _listeners.add(onToasts);
    return () => {
      _listeners.delete(onToasts);
    };
  }, [onToasts]);

  if (toasts.length === 0) return null;

  return (
    <div
      style={{
        position: 'fixed',
        bottom: 24,
        right: 24,
        zIndex: 9999,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        pointerEvents: 'none',
      }}
    >
      {toasts.map((t) => {
        const s = TYPE_STYLES[t.type];
        return (
          <div
            key={t.id}
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 10,
              padding: '12px 16px',
              borderRadius: 8,
              background: s.bg,
              border: `1px solid ${s.border}`,
              boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
              maxWidth: 360,
              pointerEvents: 'auto',
              animation: 'toast-in 200ms ease',
            }}
          >
            <span
              style={{
                width: 18,
                height: 18,
                borderRadius: '50%',
                background: s.iconColor,
                color: '#fff',
                fontSize: 10,
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                marginTop: 1,
              }}
            >
              {s.icon}
            </span>
            <span style={{ fontSize: 13, color: '#0F172A', lineHeight: 1.5 }}>{t.message}</span>
          </div>
        );
      })}
      <style>{`@keyframes toast-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }`}</style>
    </div>
  );
}
