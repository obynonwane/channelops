'use client';

import { useEffect, useRef, useState } from 'react';

const API_BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

type PresenceUser = { userId: string; name: string; initials: string; color: string };

export function PresenceAvatars({ announcementId, currentUserId }: { announcementId: string; currentUserId: string }) {
  const [others, setOthers] = useState<PresenceUser[]>([]);
  const esRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (!announcementId || !currentUserId) return;

    const post = (path: string) =>
      fetch(`${API_BASE}/api/presence${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ announcementId }),
        credentials: 'include',
      }).catch(() => {
        /* ignore network errors */
      });

    post('/join');

    // withCredentials: true sends cookies cross-origin (needed when API is on a different port/domain)
    const es = new EventSource(`${API_BASE}/api/presence/${encodeURIComponent(announcementId)}/stream`, {
      withCredentials: true,
    });
    esRef.current = es;

    // Fail silently if the API is unreachable — don't loop-reconnect
    es.onerror = () => {
      es.close();
    };

    es.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data as string) as { type: string; users?: PresenceUser[] };
        if (msg.type === 'presence' && msg.users) {
          setOthers(msg.users.filter((u) => u.userId !== currentUserId));
        }
      } catch {
        /* ignore */
      }
    };

    const hb = setInterval(() => {
      post('/heartbeat');
    }, 15_000);

    return () => {
      clearInterval(hb);
      esRef.current?.close();
      esRef.current = null;
      post('/leave');
      setOthers([]);
    };
  }, [announcementId, currentUserId]);

  if (others.length === 0) return null;

  const visible = others.slice(0, 4);
  const overflow = others.length - 4;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      <span style={{ fontSize: 12, color: '#6B7280', marginRight: 2 }}>Also viewing:</span>
      <div style={{ display: 'flex' }}>
        {visible.map((u, i) => (
          <div
            key={u.userId}
            title={u.name}
            style={{
              width: 28,
              height: 28,
              borderRadius: '50%',
              background: u.color,
              color: '#fff',
              fontSize: 10,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '2px solid #F7F6F3',
              marginLeft: i === 0 ? 0 : -6,
              cursor: 'default',
              userSelect: 'none',
            }}
          >
            {u.initials}
          </div>
        ))}
        {overflow > 0 && (
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: '50%',
              background: '#E5E3DF',
              color: '#6B7280',
              fontSize: 10,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '2px solid #F7F6F3',
              marginLeft: -6,
            }}
          >
            +{overflow}
          </div>
        )}
      </div>
    </div>
  );
}
