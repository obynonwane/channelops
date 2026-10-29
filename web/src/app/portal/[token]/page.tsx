'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

const INTER = "'Inter', system-ui, -apple-system, sans-serif";
const INK   = '#0F0E0C';
const SUB   = '#6B6560';
const DIS   = '#A09A93';
const BORDER = '#E0DDD7';
const SURF  = '#FFFFFF';
const BG    = '#F7F6F3';
const ACCENT = '#C84000';
const SUCCESS = '#15803D';
const SUCCESS_BG = '#F0FDF4';
const SUCCESS_BORDER = '#BBF7D0';

type PortalAnnouncement = {
  id: string;
  title: string;
  sentAt: string | null;
  status: string;
};

type PortalData = {
  org: { name: string; logoUrl: string | null };
  partner: { name: string };
  announcements: PortalAnnouncement[];
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function PartnerPortalPage() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<PortalData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [acking, setAcking] = useState<Set<string>>(new Set());
  const [acked, setAcked] = useState<Set<string>>(new Set());
  const [prefLang, setPrefLang] = useState('');
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefSaved, setPrefSaved] = useState(false);

  useEffect(() => {
    fetch(`${BASE}/api/portal/${token}`)
      .then(r => r.ok ? r.json() as Promise<PortalData> : Promise.reject('Not found'))
      .then(setData)
      .catch(() => setError('This portal link is invalid or has expired.'))
      .finally(() => setLoading(false));
  }, [token]);

  async function handleSavePrefs() {
    if (!prefLang) return;
    setSavingPrefs(true);
    try {
      await fetch(`${BASE}/api/portal/${token}/preferences`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ preferredLanguage: prefLang }),
      });
      setPrefSaved(true);
      setTimeout(() => setPrefSaved(false), 3000);
    } finally {
      setSavingPrefs(false);
    }
  }

  async function handleAck(announcementId: string) {
    setAcking(prev => new Set(prev).add(announcementId));
    try {
      const res = await fetch(`${BASE}/api/portal/${token}/ack/${announcementId}`, { method: 'POST' });
      if (res.ok) setAcked(prev => new Set(prev).add(announcementId));
    } finally {
      setAcking(prev => { const s = new Set(prev); s.delete(announcementId); return s; });
    }
  }

  if (loading) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: BG, fontFamily: INTER }}>
      <p style={{ color: DIS, fontSize: 14 }}>Loading your announcements…</p>
    </div>
  );

  if (error) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: BG, fontFamily: INTER }}>
      <div style={{ textAlign: 'center', maxWidth: 420, padding: '40px 24px' }}>
        <div style={{
          width: 52, height: 52, borderRadius: '50%', background: '#FEF2F2', border: '1px solid #FECACA',
          display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px',
        }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#DC2626" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
        </div>
        <h1 style={{ fontSize: 19, fontWeight: 700, color: INK, margin: '0 0 10px' }}>Link not found</h1>
        <p style={{ fontSize: 15, color: SUB, margin: '0 0 8px', lineHeight: 1.6 }}>{error}</p>
        <p style={{ fontSize: 13, color: DIS, margin: 0 }}>
          Contact your account manager to request a new link.
        </p>
      </div>
    </div>
  );

  if (!data) return null;

  const totalPending = data.announcements.filter(a => !acked.has(a.id) && a.status !== 'acked').length;
  const allDone = data.announcements.length > 0 && totalPending === 0;

  return (
    <div style={{ minHeight: '100vh', background: BG, fontFamily: INTER }}>
      {/* Header */}
      <div style={{ background: SURF, borderBottom: `1px solid ${BORDER}`, padding: '14px 24px', display: 'flex', alignItems: 'center', gap: 14 }}>
        {data.org.logoUrl ? (
          <img
            src={data.org.logoUrl}
            alt={`${data.org.name} logo`}
            style={{ height: 36, width: 36, objectFit: 'contain', borderRadius: 6 }}
          />
        ) : (
          <div style={{
            height: 36, width: 36, borderRadius: 6, background: ACCENT,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 16, fontWeight: 700, color: '#fff', flexShrink: 0,
          }}>
            {data.org.name.charAt(0).toUpperCase()}
          </div>
        )}
        <div>
          <p style={{ fontWeight: 700, fontSize: 15, color: INK, margin: 0 }}>{data.org.name}</p>
          <p style={{ fontSize: 12, color: DIS, margin: 0 }}>Announcements for {data.partner.name}</p>
        </div>
      </div>

      {/* Content */}
      <div style={{ maxWidth: 680, margin: '0 auto', padding: '36px 20px 80px' }}>

        {/* What is this? — intro for first-time visitors */}
        <div style={{
          background: SURF, border: `1px solid ${BORDER}`, borderRadius: 10,
          padding: '18px 22px', marginBottom: 24,
          display: 'flex', alignItems: 'flex-start', gap: 14,
        }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={ACCENT} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 1 }} aria-hidden>
            <circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>
          </svg>
          <p style={{ fontSize: 13, color: SUB, margin: 0, lineHeight: 1.65 }}>
            This is your private announcement page from <strong style={{ color: INK }}>{data.org.name}</strong>.
            When you see a <strong style={{ color: INK }}>Confirm receipt</strong> button, click it to let them know you've received that message.
            This link is unique to {data.partner.name} — please don't share it.
          </p>
        </div>

        {/* All-done success banner */}
        {allDone && (
          <div style={{
            background: SUCCESS_BG, border: `1px solid ${SUCCESS_BORDER}`, borderRadius: 10,
            padding: '18px 22px', marginBottom: 24,
            display: 'flex', alignItems: 'center', gap: 14,
          }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={SUCCESS} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }} aria-hidden>
              <circle cx="12" cy="12" r="10"/><polyline points="9 12 11 14 15 10"/>
            </svg>
            <p style={{ fontSize: 14, fontWeight: 600, color: SUCCESS, margin: 0 }}>
              All caught up — you've confirmed everything.
            </p>
          </div>
        )}

        <h1 style={{ fontSize: 18, fontWeight: 700, color: INK, margin: '0 0 4px' }}>
          Recent announcements
        </h1>
        <p style={{ color: DIS, fontSize: 13, margin: '0 0 20px' }}>
          From {data.org.name} · past 30 days
        </p>

        {data.announcements.length === 0 ? (
          <div style={{ background: SURF, border: `1px solid ${BORDER}`, borderRadius: 10, padding: '40px 24px', textAlign: 'center' }}>
            <p style={{ fontSize: 15, color: SUB, margin: '0 0 6px' }}>No recent announcements</p>
            <p style={{ fontSize: 13, color: DIS, margin: 0 }}>Check back later — new announcements from {data.org.name} will appear here.</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {data.announcements.map(ann => {
              const isAcked = acked.has(ann.id) || ann.status === 'acked';
              return (
                <div
                  key={ann.id}
                  style={{
                    background: SURF,
                    border: `1px solid ${isAcked ? SUCCESS_BORDER : BORDER}`,
                    borderRadius: 10,
                    padding: '16px 20px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 16,
                  }}
                >
                  <div style={{ flex: 1 }}>
                    <p style={{ fontWeight: 600, color: INK, margin: 0, fontSize: 14 }}>{ann.title}</p>
                    {ann.sentAt && (
                      <p style={{ fontSize: 12, color: DIS, margin: '4px 0 0' }}>
                        Sent {formatDate(ann.sentAt)}
                      </p>
                    )}
                  </div>
                  {isAcked ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={SUCCESS} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <polyline points="20 6 9 17 4 12"/>
                      </svg>
                      <span style={{ fontSize: 13, color: SUCCESS, fontWeight: 600 }}>Confirmed</span>
                    </div>
                  ) : (
                    <button
                      onClick={() => handleAck(ann.id)}
                      disabled={acking.has(ann.id)}
                      style={{
                        padding: '8px 18px',
                        borderRadius: 7,
                        border: `1px solid ${ACCENT}`,
                        background: ACCENT,
                        color: '#fff',
                        fontWeight: 600,
                        fontSize: 13,
                        fontFamily: INTER,
                        cursor: acking.has(ann.id) ? 'not-allowed' : 'pointer',
                        opacity: acking.has(ann.id) ? 0.65 : 1,
                        whiteSpace: 'nowrap',
                        transition: 'opacity 150ms',
                      }}
                    >
                      {acking.has(ann.id) ? 'Confirming…' : 'Confirm receipt'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* My preferences */}
        <div style={{ marginTop: 36, background: SURF, border: `1px solid ${BORDER}`, borderRadius: 10, padding: '20px 22px' }}>
          <h2 style={{ fontSize: 15, fontWeight: 700, color: INK, margin: '0 0 4px' }}>My preferences</h2>
          <p style={{ fontSize: 13, color: SUB, margin: '0 0 16px', lineHeight: 1.5 }}>
            Choose your preferred language for announcements. We'll translate messages for you when possible.
          </p>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              value={prefLang}
              onChange={e => setPrefLang(e.target.value)}
              style={{
                flex: '1 1 180px', padding: '8px 12px', borderRadius: 7,
                border: `1px solid ${BORDER}`, background: BG, color: INK,
                fontSize: 13, fontFamily: INTER,
              }}
            >
              <option value="">English (default)</option>
              <option value="es">Spanish</option>
              <option value="fr">French</option>
              <option value="de">German</option>
              <option value="pt">Portuguese</option>
              <option value="ar">Arabic</option>
              <option value="zh">Chinese (Simplified)</option>
              <option value="ja">Japanese</option>
              <option value="ko">Korean</option>
              <option value="hi">Hindi</option>
            </select>
            <button
              onClick={handleSavePrefs}
              disabled={savingPrefs || !prefLang}
              style={{
                padding: '8px 18px', borderRadius: 7,
                border: `1px solid ${ACCENT}`, background: ACCENT, color: '#fff',
                fontWeight: 600, fontSize: 13, fontFamily: INTER,
                cursor: (savingPrefs || !prefLang) ? 'not-allowed' : 'pointer',
                opacity: (savingPrefs || !prefLang) ? 0.65 : 1,
                whiteSpace: 'nowrap',
              }}
            >
              {savingPrefs ? 'Saving…' : prefSaved ? '✓ Saved' : 'Save preference'}
            </button>
          </div>
        </div>

        <p style={{ marginTop: 40, fontSize: 11.5, color: DIS, textAlign: 'center', lineHeight: 1.6 }}>
          Delivered by ChannelOps · This link is private to {data.partner.name}
        </p>
      </div>
    </div>
  );
}
