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

function SlackHelp({ connectionId, onClose }: { connectionId: string | undefined; onClose: () => void }) {
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (!connectionId) return;
    channels
      .slackScopes(connectionId)
      .then((r) => setMissing(!r.hasMonitoring))
      .catch(() => setMissing(false));
  }, [connectionId]);

  async function reauthorise() {
    if (!connectionId) return;
    const r = await channels.slackReauthUrl(connectionId);
    if (r.url) window.location.href = r.url;
  }

  return (
    <Steps title="To see partner replies from Slack" onClose={onClose}>
      {missing && (
        <p style={{ margin: '8px 0', color: '#B45309' }}>
          Slack needs one more permission to read replies.{' '}
          <button
            onClick={() => void reauthorise()}
            style={{
              color: '#C84000',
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
  connectionId,
  onClose,
}: {
  platform: string;
  connectionId?: string | undefined;
  onClose: () => void;
}) {
  if (platform === 'slack') return <SlackHelp connectionId={connectionId} onClose={onClose} />;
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
