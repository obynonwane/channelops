'use client';

import { useState } from 'react';
import { announcements, type Variant } from '../lib/api';

type Choice = 'mine' | 'improved';
type Versions = { mine: Record<string, string>; improved: Record<string, string>; using: Record<string, Choice> };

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
  onUse: (platform: string, text: string) => void;
};

function Compare({
  platformLabel,
  mine,
  improved,
  using,
  choose,
}: {
  platformLabel: string;
  mine: string;
  improved: string;
  using: Choice;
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
            disabled={using === which}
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
  platform,
  platformLabel,
  versions,
  choose,
}: {
  platform: string;
  platformLabel: string;
  versions: Versions;
  choose: (choice: Choice) => void;
}) {
  const improved = versions.improved[platform];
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
      mine={versions.mine[platform] ?? ''}
      improved={improved}
      using={versions.using[platform] ?? 'mine'}
      choose={choose}
    />
  );
}

export function ImprovePanel({ announcementId, platform, platformLabel, variants, onUse }: Props) {
  const [versions, setVersions] = useState<Versions | null>(null);
  const [state, setState] = useState({ busy: false, error: '' });

  async function improve() {
    setState({ busy: true, error: '' });
    try {
      const { platforms } = await announcements.improve(announcementId);
      const improved = Object.fromEntries(platforms.map((p) => [p.platform, p.text]));
      const mine = Object.fromEntries(variants.map((v) => [v.platform, v.payload.text]));
      setVersions({ mine, improved, using: {} });
      setState({ busy: false, error: '' });
    } catch (err) {
      setState({ busy: false, error: err instanceof Error ? err.message : 'We could not improve the message.' });
    }
  }

  async function choose(choice: Choice) {
    if (!versions) return;
    const chosen = versions[choice][platform];
    if (chosen === undefined) return;
    setState({ busy: true, error: '' });
    try {
      await announcements.setPreviewText(announcementId, platform, chosen);
      onUse(platform, chosen);
      setVersions({ ...versions, using: { ...versions.using, [platform]: choice } });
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
          {state.busy && !versions ? 'Improving…' : 'Improve ✦'}
        </button>
      </div>
      {state.error && <p style={{ fontSize: 13, color: 'var(--color-error)', margin: '10px 0 0' }}>{state.error}</p>}
      {versions && (
        <Outcome platform={platform} platformLabel={platformLabel} versions={versions} choose={(c) => void choose(c)} />
      )}
    </div>
  );
}
