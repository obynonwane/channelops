'use client';

import { useEffect, useState } from 'react';

export default function UnsubscribePage({ params }: { params: Promise<{ token: string }> }) {
  const [status, setStatus] = useState<'loading' | 'done' | 'error'>('loading');
  const [message, setMessage] = useState('Processing your request...');

  useEffect(() => {
    params.then(({ token }) => {
      let decoded: string;
      try {
        decoded = atob(token.replace(/-/g, '+').replace(/_/g, '/'));
      } catch {
        setStatus('error');
        setMessage('Invalid unsubscribe link.');
        return;
      }

      const colonIdx = decoded.indexOf(':');
      if (colonIdx === -1) {
        setStatus('error');
        setMessage('Invalid unsubscribe link.');
        return;
      }

      const email = decoded.slice(0, colonIdx);
      const orgId = decoded.slice(colonIdx + 1);

      fetch('/api/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, orgId }),
      })
        .then(res => {
          if (res.ok) {
            setStatus('done');
            setMessage(`${email} has been unsubscribed from email announcements.`);
          } else {
            setStatus('error');
            setMessage('Something went wrong. Please try again or contact support.');
          }
        })
        .catch(() => {
          setStatus('error');
          setMessage('Network error. Please try again.');
        });
    });
  }, [params]);

  const icon = status === 'loading' ? '⏳' : status === 'done' ? '✓' : '✗';
  const accent = status === 'error' ? '#c0392b' : '#2d7a3a';

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: '#F7F6F3',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      padding: '24px',
    }}>
      <div style={{
        background: '#fff',
        borderRadius: 12,
        padding: '48px 40px',
        maxWidth: 480,
        width: '100%',
        textAlign: 'center',
        boxShadow: '0 2px 16px rgba(0,0,0,0.08)',
      }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>{icon}</div>
        <h1 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 12px', color: '#0F0E0C' }}>
          {status === 'loading' ? 'Unsubscribing…' : status === 'done' ? 'Unsubscribed' : 'Error'}
        </h1>
        <p style={{ color: status === 'loading' ? '#666' : accent, fontSize: 15, lineHeight: 1.5, margin: 0 }}>
          {message}
        </p>
        {status === 'done' && (
          <p style={{ color: '#888', fontSize: 13, marginTop: 16 }}>
            You will no longer receive email announcements from this sender.
          </p>
        )}
      </div>
    </div>
  );
}
