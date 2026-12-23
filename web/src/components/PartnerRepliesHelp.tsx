'use client';

import { useEffect, useState } from 'react';
import { BASE, channels } from '../lib/api';

const box: React.CSSProperties = {
  padding: '14px 18px',
  borderRadius: 10,
  background: 'var(--color-surface)',
  border: '1px solid var(--color-border)',
  marginBottom: 16,
  fontSize: 13,
  color: 'var(--color-text)',
  lineHeight: 1.6,
};

function Steps({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <section style={box} aria-label="Partner replies setup">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
        <strong>{title}</strong>
        <button onClick={onClose} className="btn btn-ghost" style={{ fontSize: 12, padding: '2px 8px' }}>
          Got it
        </button>
      </div>
      {children}
    </section>
  );
}

function SlackHelp({ connectionIds, onClose }: { connectionIds: string[]; onClose: () => void }) {
  const [missingId, setMissingId] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  const key = connectionIds.join(',');
  useEffect(() => {
    setMissingId(null);
    let cancelled = false;
    void Promise.all(
      connectionIds.map((id) =>
        channels
          .slackScopes(id)
          .then((r) => (r.hasMonitoring ? null : id))
          .catch(() => null),
      ),
    ).then((ids) => {
      if (!cancelled) setMissingId(ids.find((id) => id !== null) ?? null);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key stands for connectionIds
  }, [key]);

  async function reauthorise() {
    if (!missingId) return;
    setProblem('');
    try {
      const r = await channels.slackReauthUrl(missingId);
      if (r.url) window.location.href = r.url;
    } catch {
      setProblem('Only an Org Owner or Org Admin can do this. Ask one of them to re-authorize Slack.');
    }
  }

  return (
    <Steps title="To see partner replies from Slack" onClose={onClose}>
      {missingId && (
        <p style={{ margin: '8px 0', color: 'var(--color-warning)' }}>
          Slack needs one more permission to read replies.{' '}
          <button
            onClick={() => void reauthorise()}
            style={{
              color: 'var(--color-brand)',
              fontWeight: 600,
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: 0,
              fontSize: 13,
            }}
          >
            Re-authorize with Slack →
          </button>
        </p>
      )}
      {problem && (
        <p role="alert" style={{ margin: '8px 0', color: 'var(--color-error)' }}>
          {problem}
        </p>
      )}
      <p style={{ margin: '8px 0 4px' }}>One-time step, done once for your Slack app:</p>
      <ol style={{ margin: 0, paddingLeft: 20 }}>
        <li>Open your app at api.slack.com/apps, then Event Subscriptions, and turn it on.</li>
        <li>
          Paste this address as the request address:{' '}
          <code
            style={{ background: 'var(--color-bg)', padding: '1px 6px', borderRadius: 4, overflowWrap: 'anywhere' }}
          >
            {BASE}/api/connectors/slack/events
          </code>
        </li>
        <li>Under bot events add message.channels and message.groups, then save.</li>
      </ol>
    </Steps>
  );
}

/** What a platform needs before partner replies arrive. Shown after turning replies on; nothing for a platform that needs nothing. */
export default function PartnerRepliesHelp({
  platform,
  connectionIds = [],
  onClose,
}: {
  platform: string;
  connectionIds?: string[];
  onClose: () => void;
}) {
  if (platform === 'slack') return <SlackHelp connectionIds={connectionIds} onClose={onClose} />;
  if (platform === 'telegram') {
    return (
      <Steps title="To see partner replies from Telegram" onClose={onClose}>
        <p style={{ margin: '8px 0 4px' }}>One-time step: the bot must be allowed to read group messages.</p>
        <ol style={{ margin: 0, paddingLeft: 20 }}>
          <li>In Telegram open @BotFather and send /mybots, then choose your bot.</li>
          <li>Choose Bot Settings, then Group Privacy, and turn it off.</li>
          <li>Remove the bot from each group and add it again so the change applies.</li>
        </ol>
      </Steps>
    );
  }
  return null;
}
