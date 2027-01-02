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

type Team = { id: string; name: string };
type Channel = { id: string; name: string };

export default function TeamsPickPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const session = searchParams.get('session') ?? '';

  const [teams, setTeams] = useState<Team[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [selectedTeam, setSelectedTeam] = useState<Team | null>(null);
  const [selectedChannel, setSelectedChannel] = useState<Channel | null>(null);
  const [loadingTeams, setLoadingTeams] = useState(true);
  const [loadingChannels, setLoadingChannels] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState('');
  const [audienceNames, setAudienceNames] = useState<string[]>([]);
  const [env, setEnv] = useState<ChannelEnv>('live');

  useEffect(() => {
    if (!session) {
      setError('Missing session. Please start the connect flow again.');
      setLoadingTeams(false);
      return;
    }
    fetch(`${API}/api/connectors/teams/teams-list?session=${session}`, { credentials: 'include' })
      .then((r) => r.json())
      .then((data: { teams?: Team[]; error?: string }) => {
        if (data.error) {
          setError(data.error);
          return;
        }
        setTeams(data.teams ?? []);
      })
      .catch(() => setError('Failed to load your Teams. Please try again.'))
      .finally(() => setLoadingTeams(false));
  }, [session]);

  function selectTeam(team: Team) {
    setSelectedTeam(team);
    setSelectedChannel(null);
    setChannels([]);
    setLoadingChannels(true);
    fetch(`${API}/api/connectors/teams/channels-list?session=${session}&teamId=${team.id}`, { credentials: 'include' })
      .then((r) => r.json())
      .then((data: { channels?: Channel[]; error?: string }) => {
        if (data.error) {
          setError(data.error);
          return;
        }
        setChannels(data.channels ?? []);
      })
      .catch(() => setError('Failed to load channels for this team.'))
      .finally(() => setLoadingChannels(false));
  }

  async function connect() {
    if (!selectedTeam || !selectedChannel) return;
    setConnecting(true);
    setError('');
    try {
      const res = await fetch(`${API}/api/connectors/teams/oauth/connect`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          inActiveSpace({
            session,
            teamId: selectedTeam.id,
            teamName: selectedTeam.name,
            channelId: selectedChannel.id,
            channelName: selectedChannel.name,
            ...envAndAudiences(env, audienceNames),
          }),
        ),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || data.error) {
        setError(data.error ?? 'Connection failed. Please try again.');
        return;
      }
      router.push('/settings/integrations?connected=teams');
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
              background: '#6264A7',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              fontWeight: 700,
              fontSize: 18,
            }}
          >
            M
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: 'var(--color-text)' }}>
              Select a Teams channel
            </h1>
            <p style={{ margin: 0, fontSize: 13, color: '#6B7280' }}>Choose which channel to connect</p>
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

        {loadingTeams ? (
          <div style={{ textAlign: 'center', padding: '2rem', color: '#6B7280' }}>Loading your Teams…</div>
        ) : (
          <>
            {/* Team selector */}
            <div style={{ marginBottom: '1rem' }}>
              <label
                style={{
                  display: 'block',
                  fontSize: 13,
                  fontWeight: 500,
                  color: 'var(--color-text-secondary)',
                  marginBottom: 6,
                }}
              >
                Team
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {teams.length === 0 ? (
                  <p style={{ color: '#6B7280', fontSize: 13 }}>
                    No teams found. Make sure you have access to at least one Microsoft Team.
                  </p>
                ) : (
                  teams.map((team) => (
                    <button
                      key={team.id}
                      onClick={() => selectTeam(team)}
                      style={{
                        textAlign: 'left',
                        padding: '0.75rem 1rem',
                        borderRadius: 8,
                        border: `2px solid ${selectedTeam?.id === team.id ? 'var(--color-brand)' : 'var(--color-border)'}`,
                        background:
                          selectedTeam?.id === team.id ? 'rgba(var(--color-brand-rgb), 0.06)' : 'var(--color-surface)',
                        cursor: 'pointer',
                        fontSize: 14,
                        color: 'var(--color-text)',
                        fontWeight: selectedTeam?.id === team.id ? 600 : 400,
                      }}
                    >
                      {team.name}
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* Channel selector */}
            {selectedTeam && (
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
                  Channel
                </label>
                {loadingChannels ? (
                  <p style={{ color: '#6B7280', fontSize: 13 }}>Loading channels…</p>
                ) : channels.length === 0 ? (
                  <p style={{ color: '#6B7280', fontSize: 13 }}>No channels found in this team.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {channels.map((ch) => (
                      <button
                        key={ch.id}
                        onClick={() => setSelectedChannel(ch)}
                        style={{
                          textAlign: 'left',
                          padding: '0.75rem 1rem',
                          borderRadius: 8,
                          border: `2px solid ${selectedChannel?.id === ch.id ? 'var(--color-brand)' : 'var(--color-border)'}`,
                          background:
                            selectedChannel?.id === ch.id
                              ? 'rgba(var(--color-brand-rgb), 0.06)'
                              : 'var(--color-surface)',
                          cursor: 'pointer',
                          fontSize: 14,
                          color: 'var(--color-text)',
                          fontWeight: selectedChannel?.id === ch.id ? 600 : 400,
                        }}
                      >
                        # {ch.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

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
              disabled={!selectedTeam || !selectedChannel || connecting || !audienceReady(env, audienceNames)}
              style={{
                width: '100%',
                padding: '0.75rem',
                borderRadius: 8,
                border: 'none',
                background: !selectedTeam || !selectedChannel ? '#E5E3DF' : 'var(--color-brand)',
                color: !selectedTeam || !selectedChannel ? '#9CA3AF' : '#fff',
                fontWeight: 600,
                fontSize: 15,
                cursor: !selectedTeam || !selectedChannel ? 'not-allowed' : 'pointer',
              }}
            >
              {connecting ? 'Connecting…' : 'Connect channel'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
