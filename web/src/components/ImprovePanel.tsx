'use client';

import { useState } from 'react';
import { announcements, type Variant } from '../lib/api';

type Choice = 'mine' | 'improved';

const card = {
  background: 'var(--color-surface)',
  border: '1.5px solid var(--color-border)',
  borderRadius: 12,
  padding: '16px 20px',
  marginTop: 20,
};
const label = { fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em' } as const;
const text = { whiteSpace: 'pre-wrap', fontSize: 13, lineHeight: 1.7, margin: '6px 0 10px' } as const;

type Props = {
  announcementId: string;
  platform: string;
  platformLabel: string;
  variants: Variant[];
  original: Record<string, string>;
  onUse: (platform: string, text: string) => void;
};

function Compare({
  platformLabel,
  mine,
  improved,
  using,
  busy,
  choose,
}: {
  platformLabel: string;
  mine: string;
  improved: string;
  using: Choice;
  busy: boolean;
  choose: (choice: Choice) => void;
}) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginTop: 14 }}>
      {(['mine', 'improved'] as const).map((which) => (
        <div key={which}>
          <span style={{ ...label, color: 'var(--color-text-secondary)' }}>
            {which === 'mine' ? 'My version' : 'Improved version'} · {platformLabel}
          </span>
          <pre style={{ ...text, fontFamily: 'var(--font-mono, monospace)' }}>{which === 'mine' ? mine : improved}</pre>
          <button
            onClick={() => choose(which)}
            disabled={busy || using === which}
            className={using === which ? 'btn btn-secondary' : 'btn btn-primary'}
            style={{ fontSize: 13 }}
          >
            {using === which ? 'Using this' : which === 'mine' ? 'Use my version' : 'Use the improved version'}
          </button>
        </div>
      ))}
    </div>
  );
}

function Outcome({
  platformLabel,
  mine,
  improved,
  current,
  busy,
  choose,
}: {
  platformLabel: string;
  mine: string;
  improved: string | undefined;
  current: string;
  busy: boolean;
  choose: (choice: Choice) => void;
}) {
  if (improved === undefined) {
    return (
      <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '10px 0 0' }}>
        There is no improved version for {platformLabel}. Your version stays.
      </p>
    );
  }
  return (
    <Compare
      platformLabel={platformLabel}
      mine={mine}
      improved={improved}
      using={current === improved ? 'improved' : 'mine'}
      busy={busy}
      choose={choose}
    />
  );
}

export function ImprovePanel({ announcementId, platform, platformLabel, variants, original, onUse }: Props) {
  const [improved, setImproved] = useState<Record<string, string> | null>(null);
  const [state, setState] = useState({ busy: false, error: '' });

  async function improve() {
    setState({ busy: true, error: '' });
    try {
      const { platforms } = await announcements.improve(announcementId);
      setImproved(Object.fromEntries(platforms.map((p) => [p.platform, p.text])));
      setState({ busy: false, error: '' });
    } catch (err) {
      setState({ busy: false, error: err instanceof Error ? err.message : 'We could not improve the message.' });
    }
  }

  async function choose(choice: Choice) {
    const chosen = choice === 'mine' ? original[platform] : improved?.[platform];
    if (chosen === undefined) return;
    setState({ busy: true, error: '' });
    try {
      await announcements.setPreviewText(announcementId, platform, chosen);
      onUse(platform, chosen);
      setState({ busy: false, error: '' });
    } catch (err) {
      setState({ busy: false, error: err instanceof Error ? err.message : 'We could not save your choice.' });
    }
  }

  return (
    <div style={card}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
          This is your message, formatted for each platform. Want the AI&apos;s version too? Uses AI. You choose whether
          to use the result. If you change the message and come back, Improve again.
        </span>
        <button
          onClick={() => void improve()}
          disabled={state.busy}
          className="btn btn-secondary"
          style={{ fontSize: 13 }}
        >
          {state.busy && !improved ? 'Improving…' : 'Improve ✦'}
        </button>
      </div>
      {state.error && <p style={{ fontSize: 13, color: 'var(--color-error)', margin: '10px 0 0' }}>{state.error}</p>}
      {improved && (
        <Outcome
          platformLabel={platformLabel}
          mine={original[platform] ?? ''}
          improved={improved[platform]}
          current={variants.find((v) => v.platform === platform)?.payload.text ?? ''}
          busy={state.busy}
          choose={(c) => void choose(c)}
        />
      )}
    </div>
  );
}
