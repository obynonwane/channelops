'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

const INTER = "'Inter', system-ui, -apple-system, sans-serif";

type Status = 'loading' | 'done' | 'error';

function StatusIcon({ status }: { status: Status }) {
  if (status === 'loading') {
    return (
      <svg
        width="32"
        height="32"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#A09A93"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden
      >
        <circle
          cx="12"
          cy="12"
          r="10"
          strokeDasharray="32"
          strokeDashoffset="8"
          style={{ animation: 'spin 1s linear infinite', transformOrigin: 'center' }}
        />
        <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
      </svg>
    );
  }
  if (status === 'done') {
    return (
      <svg
        width="32"
        height="32"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#15803D"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <circle cx="12" cy="12" r="10" />
        <polyline points="9 12 11 14 15 10" />
      </svg>
    );
  }
  return (
    <svg
      width="32"
      height="32"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#DC2626"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden
    >
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </svg>
  );
}

const BG_COLOR: Record<Status, string> = {
  loading: '#F7F6F3',
  done: '#F0FDF4',
  error: '#FEF2F2',
};
const BORDER_COLOR: Record<Status, string> = {
  loading: '#E0DDD7',
  done: '#BBF7D0',
  error: '#FECACA',
};

export default function UnsubscribePage({ params }: { params: Promise<{ token: string }> }) {
  const [status, setStatus] = useState<Status>('loading');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    params.then(({ token }) => {
      let decoded: string;
      try {
        decoded = atob(token.replace(/-/g, '+').replace(/_/g, '/'));
      } catch {
        setStatus('error');
        setMessage('This unsubscribe link is invalid. It may have expired or been copied incorrectly.');
        return;
      }

      const colonIdx = decoded.indexOf(':');
      if (colonIdx === -1) {
        setStatus('error');
        setMessage('This unsubscribe link is invalid. It may have expired or been copied incorrectly.');
        return;
      }

      const parsedEmail = decoded.slice(0, colonIdx);
      const orgId = decoded.slice(colonIdx + 1);
      setEmail(parsedEmail);

      fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/unsubscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: parsedEmail, orgId }),
      })
        .then((res) => {
          if (res.ok) {
            setStatus('done');
          } else {
            setStatus('error');
            setMessage('Something went wrong. Please try the link again or contact support.');
          }
        })
        .catch(() => {
          setStatus('error');
          setMessage('Network error — check your connection and try again.');
        });
    });
  }, [params]);

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#F7F6F3',
        fontFamily: INTER,
        padding: '24px 16px',
      }}
    >
      <div
        style={{
          background: SURF_COLOR[status],
          border: `1px solid ${BORDER_COLOR[status]}`,
          borderRadius: 14,
          padding: '44px 36px',
          maxWidth: 440,
          width: '100%',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: '50%',
            background: status === 'loading' ? '#F0EEE9' : status === 'done' ? '#DCFCE7' : '#FEE2E2',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 20px',
          }}
        >
          <StatusIcon status={status} />
        </div>

        <h1 style={{ fontSize: 20, fontWeight: 700, color: '#0F0E0C', margin: '0 0 10px', letterSpacing: '-0.015em' }}>
          {status === 'loading' ? 'Unsubscribing…' : status === 'done' ? 'You’re unsubscribed' : 'Something went wrong'}
        </h1>

        {status === 'loading' && (
          <p style={{ fontSize: 15, color: '#6B6560', margin: 0, lineHeight: 1.6 }}>
            Processing your request — this takes just a moment.
          </p>
        )}

        {status === 'done' && (
          <>
            <p style={{ fontSize: 15, color: '#15803D', margin: '0 0 8px', lineHeight: 1.6, fontWeight: 500 }}>
              {email} has been removed from this sender's email list.
            </p>
            <p style={{ fontSize: 14, color: '#6B6560', margin: '0 0 24px', lineHeight: 1.6 }}>
              You won't receive any more email announcements from them. Messages on other platforms (Slack, Telegram,
              etc.) are not affected.
            </p>
            <p style={{ fontSize: 12.5, color: '#A09A93', margin: 0, lineHeight: 1.6 }}>
              Did this happen by mistake?{' '}
              <a href="mailto:hello@channelops.io" style={{ color: '#C84000', textDecoration: 'none' }}>
                Contact us
              </a>{' '}
              and we'll help you re-subscribe.
            </p>
          </>
        )}

        {status === 'error' && (
          <>
            <p style={{ fontSize: 15, color: '#DC2626', margin: '0 0 20px', lineHeight: 1.6 }}>{message}</p>
            <a
              href="mailto:hello@channelops.io"
              style={{
                display: 'inline-block',
                padding: '10px 22px',
                borderRadius: 7,
                background: '#0F0E0C',
                color: '#fff',
                fontSize: 13,
                fontWeight: 600,
                textDecoration: 'none',
              }}
            >
              Contact support
            </a>
          </>
        )}
      </div>
    </div>
  );
}

const SURF_COLOR: Record<Status, string> = {
  loading: '#FFFFFF',
  done: '#FFFFFF',
  error: '#FFFFFF',
};
