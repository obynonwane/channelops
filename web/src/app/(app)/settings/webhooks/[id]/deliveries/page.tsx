'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';

type Delivery = {
  id: string;
  eventType: string;
  status: 'pending' | 'delivered' | 'retrying' | 'failed';
  attemptCount: number;
  responseStatus: number | null;
  responseMs: number | null;
  error: string | null;
  createdAt: string;
  deliveredAt: string | null;
  nextAttemptAt: string | null;
};

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

async function apiReq<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

const STATUS_COLORS: Record<string, string> = {
  delivered: '#15803D',
  pending: '#D97706',
  retrying: '#7C3AED',
  failed: '#DC2626',
};

export default function WebhookDeliveriesPage() {
  const params = useParams<{ id: string }>();
  const webhookId = params.id;

  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [resending, setResending] = useState<string | null>(null);
  const [resendError, setResendError] = useState('');

  async function load() {
    setLoading(true);
    try {
      const data = await apiReq<{ deliveries: Delivery[] }>(`/api/outbound-webhooks/${webhookId}/deliveries?limit=100`);
      setDeliveries(data.deliveries);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [webhookId]);

  async function handleResend(deliveryId: string) {
    setResending(deliveryId);
    setResendError('');
    try {
      await apiReq(`/api/outbound-webhooks/deliveries/${deliveryId}/resend`, { method: 'POST' });
      await load();
    } catch (e) {
      setResendError(e instanceof Error ? e.message : 'Resend failed. Please try again.');
    } finally {
      setResending(null);
    }
  }

  return (
    <div
      style={{
        maxWidth: 900,
        margin: '0 auto',
        padding: '32px 24px',
        fontFamily: '-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif',
        color: '#0F0E0C',
      }}
    >
      <div style={{ marginBottom: 24 }}>
        <Link href="/settings/webhooks" style={{ color: '#C84000', textDecoration: 'none', fontSize: 14 }}>
          ← Back to Webhooks
        </Link>
        <h1 style={{ margin: '8px 0 4px', fontSize: 22, fontWeight: 700 }}>Delivery log</h1>
        <p style={{ margin: 0, color: '#6B6560', fontSize: 14 }}>
          Last 100 webhook delivery attempts for this endpoint.
        </p>
      </div>

      {loading && <p style={{ color: '#6B6560' }}>Loading…</p>}
      {error && <p style={{ color: '#DC2626', fontSize: 14 }}>{error}</p>}
      {resendError && (
        <p
          style={{
            color: '#DC2626',
            fontSize: 13,
            background: 'rgba(220,38,38,0.06)',
            border: '1px solid rgba(220,38,38,0.15)',
            borderRadius: 6,
            padding: '8px 12px',
            marginBottom: 16,
          }}
        >
          {resendError}
        </p>
      )}

      {!loading && deliveries.length === 0 && (
        <div
          style={{
            background: '#F7F6F3',
            borderRadius: 8,
            padding: '40px 24px',
            textAlign: 'center',
            color: '#6B6560',
            fontSize: 14,
          }}
        >
          No deliveries yet. Deliveries appear here when events fire.
        </div>
      )}

      {deliveries.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 600 }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #E0DDD7', textAlign: 'left' }}>
                <th style={{ padding: '8px 12px', fontWeight: 600, color: '#6B6560' }}>Event</th>
                <th style={{ padding: '8px 12px', fontWeight: 600, color: '#6B6560' }}>Status</th>
                <th style={{ padding: '8px 12px', fontWeight: 600, color: '#6B6560' }}>Attempts</th>
                <th style={{ padding: '8px 12px', fontWeight: 600, color: '#6B6560' }}>Response</th>
                <th style={{ padding: '8px 12px', fontWeight: 600, color: '#6B6560' }}>Time</th>
                <th style={{ padding: '8px 12px', fontWeight: 600, color: '#6B6560' }}></th>
              </tr>
            </thead>
            <tbody>
              {deliveries.map((d) => (
                <tr key={d.id} style={{ borderBottom: '1px solid #F0EDE8' }}>
                  <td style={{ padding: '10px 12px', fontWeight: 500 }}>{d.eventType}</td>
                  <td style={{ padding: '10px 12px' }}>
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '2px 8px',
                        borderRadius: 4,
                        fontSize: 11,
                        fontWeight: 700,
                        background: `${STATUS_COLORS[d.status] ?? '#6B6560'}18`,
                        color: STATUS_COLORS[d.status] ?? '#6B6560',
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                      }}
                    >
                      {d.status}
                    </span>
                    {d.error && (
                      <span style={{ display: 'block', fontSize: 11, color: '#DC2626', marginTop: 2 }}>{d.error}</span>
                    )}
                  </td>
                  <td style={{ padding: '10px 12px', color: '#6B6560' }}>{d.attemptCount}</td>
                  <td style={{ padding: '10px 12px', color: '#6B6560' }}>
                    {d.responseStatus != null && <span>{d.responseStatus}</span>}
                    {d.responseMs != null && <span style={{ marginLeft: 6, color: '#A09890' }}>{d.responseMs}ms</span>}
                    {d.responseStatus == null && d.responseMs == null && '—'}
                  </td>
                  <td style={{ padding: '10px 12px', color: '#6B6560', whiteSpace: 'nowrap' }}>
                    {new Date(d.createdAt).toLocaleString()}
                    {d.deliveredAt && (
                      <span style={{ display: 'block', fontSize: 11, color: '#15803D' }}>
                        ✓ {new Date(d.deliveredAt).toLocaleString()}
                      </span>
                    )}
                    {d.nextAttemptAt && d.status === 'retrying' && (
                      <span style={{ display: 'block', fontSize: 11, color: '#7C3AED' }}>
                        Next: {new Date(d.nextAttemptAt).toLocaleString()}
                      </span>
                    )}
                  </td>
                  <td style={{ padding: '10px 12px' }}>
                    {d.status === 'failed' && (
                      <button
                        disabled={resending === d.id}
                        onClick={() => handleResend(d.id)}
                        style={{
                          background: 'none',
                          border: '1px solid #D1CEC9',
                          borderRadius: 4,
                          padding: '4px 10px',
                          fontSize: 12,
                          cursor: resending === d.id ? 'default' : 'pointer',
                          color: resending === d.id ? '#A09890' : '#0F0E0C',
                        }}
                      >
                        {resending === d.id ? 'Resending…' : 'Resend'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
