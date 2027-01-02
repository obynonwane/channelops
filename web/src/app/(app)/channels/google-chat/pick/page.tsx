'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import ChannelEnvAndAudience, {
  audienceReady,
  envAndAudiences,
  type ChannelEnv,
} from '@/components/ChannelEnvAndAudience';
import { inActiveSpace } from '@/lib/recent-spaces';

const API = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

type Space = { name: string; displayName: string };

function connectBody(
  session: string,
  space: { name: string; displayName: string },
  env: ChannelEnv,
  audienceNames: string[],
) {
  return inActiveSpace({
    session,
    spaceName: space.name,
    displayName: space.displayName,
    ...envAndAudiences(env, audienceNames),
  });
}

function canConnect(selected: unknown, connecting: boolean, env: ChannelEnv, audienceNames: string[]): boolean {
  return Boolean(selected) && !connecting && audienceReady(env, audienceNames);
}

export default function GoogleChatPickPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const session = searchParams.get('session') ?? '';

  const [spaces, setSpaces] = useState<Space[]>([]);
  const [selected, setSelected] = useState<Space | null>(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState('');
  const [audienceNames, setAudienceNames] = useState<string[]>([]);
  const [env, setEnv] = useState<ChannelEnv>('live');

  useEffect(() => {
    if (!session) {
      setError('Missing session. Please start the connect flow again.');
      setLoading(false);
      return;
    }
    fetch(`${API}/api/connectors/google-chat/spaces?session=${session}`, { credentials: 'include' })
      .then((r) => r.json())
      .then((data: { spaces?: Space[]; error?: string }) => {
        if (data.error) {
          setError(data.error);
          return;
        }
        setSpaces(data.spaces ?? []);
      })
      .catch(() => setError('Failed to load your Google Chat spaces. Please try again.'))
      .finally(() => setLoading(false));
  }, [session]);

  async function connect() {
    if (!selected) return;
    setConnecting(true);
    setError('');
    try {
      const res = await fetch(`${API}/api/connectors/google-chat/oauth/connect`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(connectBody(session, selected, env, audienceNames)),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || data.error) {
        setError(data.error ?? 'Connection failed. Please try again.');
        return;
      }
      router.push('/settings/integrations?connected=google_chat');
    } catch {
      setError('Connection failed. Please check your connection and try again.');
    } finally {
      setConnecting(false);
    }
  }

  return (
    <div style={{ maxWidth: 520, margin: '60px auto', padding: '0 1rem' }}>
      <div style={{ marginBottom: '1.5rem' }}>
        <Link
          href="/settings/integrations"
          style={{ color: 'var(--color-brand)', fontSize: 13, textDecoration: 'none' }}
        >
          ← Back to integrations
        </Link>
      </div>

      <div
        style={{
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 12,
          padding: '2rem',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: '1.5rem' }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 8,
              background: '#0078D4',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              fontWeight: 700,
              fontSize: 18,
            }}
          >
            G
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: 'var(--color-text)' }}>
              Select a Google Chat space
            </h1>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-secondary)' }}>
              Choose which space to connect
            </p>
          </div>
        </div>

        {error && (
          <div
            style={{
              background: '#FEF2F2',
              border: '1px solid #FECACA',
              borderRadius: 8,
              padding: '0.75rem 1rem',
              marginBottom: '1rem',
              color: '#DC2626',
              fontSize: 14,
            }}
          >
            {error}
          </div>
        )}

        {loading ? (
          <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--color-text-secondary)' }}>
            Loading your Google Chat spaces…
          </div>
        ) : (
          <>
            <div style={{ marginBottom: '1.5rem' }}>
              <label
                style={{
                  display: 'block',
                  fontSize: 13,
                  fontWeight: 500,
                  color: 'var(--color-text-secondary)',
                  marginBottom: 6,
                }}
              >
                Spaces
              </label>
              {spaces.length === 0 ? (
                <div
                  style={{
                    background: 'var(--color-surface-subtle)',
                    borderRadius: 8,
                    padding: '1rem',
                    color: 'var(--color-text-secondary)',
                    fontSize: 14,
                  }}
                >
                  No spaces found. Make sure you're a member of at least one Google Chat space (not a direct message).
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 320, overflowY: 'auto' }}>
                  {spaces.map((space) => (
                    <button
                      key={space.name}
                      onClick={() => setSelected(space)}
                      style={{
                        textAlign: 'left',
                        padding: '0.75rem 1rem',
                        borderRadius: 8,
                        border: `2px solid ${selected?.name === space.name ? 'var(--color-brand)' : 'var(--color-border)'}`,
                        background:
                          selected?.name === space.name ? 'rgba(var(--color-brand-rgb), 0.06)' : 'var(--color-surface)',
                        cursor: 'pointer',
                        fontSize: 14,
                        color: 'var(--color-text)',
                        fontWeight: selected?.name === space.name ? 600 : 400,
                      }}
                    >
                      {space.displayName || space.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div style={{ marginBottom: 16 }}>
              <ChannelEnvAndAudience
                env={env}
                onEnvChange={setEnv}
                audienceNames={audienceNames}
                onAudienceNamesChange={setAudienceNames}
              />
            </div>
            <button
              onClick={connect}
              disabled={!canConnect(selected, connecting, env, audienceNames)}
              style={{
                width: '100%',
                padding: '0.75rem',
                borderRadius: 8,
                border: 'none',
                background: !selected ? '#E5E3DF' : 'var(--color-brand)',
                color: !selected ? '#9CA3AF' : '#fff',
                fontWeight: 600,
                fontSize: 15,
                cursor: !selected ? 'not-allowed' : 'pointer',
              }}
            >
              {connecting ? 'Connecting…' : 'Connect space'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
