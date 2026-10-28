'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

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

export default function PartnerPortalPage() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<PortalData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [acking, setAcking] = useState<Set<string>>(new Set());
  const [acked, setAcked] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetch(`${BASE}/api/portal/${token}`)
      .then(r => r.ok ? r.json() as Promise<PortalData> : Promise.reject('Not found'))
      .then(setData)
      .catch(() => setError('This portal link is invalid or has expired.'))
      .finally(() => setLoading(false));
  }, [token]);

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
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F7F6F3' }}>
      <p style={{ color: '#666', fontFamily: 'system-ui' }}>Loading…</p>
    </div>
  );

  if (error) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F7F6F3' }}>
      <div style={{ textAlign: 'center', maxWidth: 400, padding: 32 }}>
        <p style={{ fontSize: 18, color: '#333', fontFamily: 'system-ui' }}>{error}</p>
        <p style={{ color: '#888', marginTop: 8, fontFamily: 'system-ui', fontSize: 14 }}>
          Contact your partner manager for a new link.
        </p>
      </div>
    </div>
  );

  if (!data) return null;

  return (
    <div style={{ minHeight: '100vh', background: '#F7F6F3', fontFamily: 'system-ui, -apple-system, sans-serif' }}>
      {/* Header */}
      <div style={{ background: '#fff', borderBottom: '1px solid #E5E3DF', padding: '16px 24px', display: 'flex', alignItems: 'center', gap: 14 }}>
        {data.org.logoUrl && (
          <img src={data.org.logoUrl} alt="" style={{ height: 36, width: 36, objectFit: 'contain', borderRadius: 6 }} />
        )}
        <div>
          <p style={{ fontWeight: 700, fontSize: 16, color: '#0F0E0C', margin: 0 }}>{data.org.name}</p>
          <p style={{ fontSize: 12, color: '#888', margin: 0 }}>Partner portal for {data.partner.name}</p>
        </div>
      </div>

      {/* Content */}
      <div style={{ maxWidth: 680, margin: '0 auto', padding: '32px 24px' }}>
        <h1 style={{ fontSize: 20, fontWeight: 600, color: '#0F0E0C', marginBottom: 6 }}>
          Recent announcements
        </h1>
        <p style={{ color: '#666', fontSize: 14, marginBottom: 24 }}>
          Announcements from {data.org.name} over the past 30 days.
        </p>

        {data.announcements.length === 0 ? (
          <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 10, padding: '32px 24px', textAlign: 'center', color: '#888' }}>
            No recent announcements.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {data.announcements.map(ann => {
              const isAcked = acked.has(ann.id) || ann.status === 'acked';
              return (
                <div
                  key={ann.id}
                  style={{
                    background: '#fff',
                    border: '1px solid #E5E3DF',
                    borderRadius: 10,
                    padding: '16px 20px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 16,
                  }}
                >
                  <div style={{ flex: 1 }}>
                    <p style={{ fontWeight: 500, color: '#0F0E0C', margin: 0, fontSize: 15 }}>{ann.title}</p>
                    {ann.sentAt && (
                      <p style={{ fontSize: 12, color: '#888', margin: '4px 0 0' }}>
                        Sent {new Date(ann.sentAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </p>
                    )}
                  </div>
                  {isAcked ? (
                    <span style={{ fontSize: 13, color: '#16A34A', fontWeight: 500, whiteSpace: 'nowrap' }}>
                      ✓ Confirmed
                    </span>
                  ) : (
                    <button
                      onClick={() => handleAck(ann.id)}
                      disabled={acking.has(ann.id)}
                      style={{
                        padding: '7px 16px',
                        borderRadius: 7,
                        border: '1px solid #C84000',
                        background: '#C84000',
                        color: '#fff',
                        fontWeight: 500,
                        fontSize: 13,
                        cursor: acking.has(ann.id) ? 'not-allowed' : 'pointer',
                        opacity: acking.has(ann.id) ? 0.6 : 1,
                        whiteSpace: 'nowrap',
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

        <p style={{ marginTop: 32, fontSize: 12, color: '#aaa', textAlign: 'center' }}>
          Powered by ChannelOps · This link is unique to {data.partner.name}
        </p>
      </div>
    </div>
  );
}
