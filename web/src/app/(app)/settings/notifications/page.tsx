'use client';

import { useState, useEffect } from 'react';

type NotifPref = {
  key: string;
  label: string;
  desc: string;
  defaultOn: boolean;
};

const EMAIL_PREFS: NotifPref[] = [
  { key: 'send_success',    label: 'Send success',      desc: 'When all channels in a send are delivered',              defaultOn: true  },
  { key: 'send_failure',    label: 'Send failures',     desc: 'When one or more channels fail to deliver',              defaultOn: true  },
  { key: 'approval_needed', label: 'Approval needed',   desc: 'When an announcement needs your approval',              defaultOn: true  },
  { key: 'approval_done',   label: 'Approval decision', desc: 'When your submitted announcement is approved or rejected', defaultOn: true },
  { key: 'reminder_fires',  label: 'Reminder fires',    desc: 'When a reminder runs and some targets have not confirmed', defaultOn: false },
  { key: 'weekly_digest',   label: 'Weekly digest',     desc: 'Summary of sends, reminders, and partner activity',     defaultOn: false },
];

const card: React.CSSProperties = {
  background: 'var(--surface, #fff)',
  border: '1px solid var(--surface-border, #E0DDD7)',
  borderRadius: 12,
  marginBottom: 20,
  overflow: 'hidden',
};

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      style={{
        width: 40,
        height: 22,
        borderRadius: 11,
        border: 'none',
        cursor: 'pointer',
        background: on ? '#22c55e' : 'var(--surface-border, #D1D5DB)',
        position: 'relative',
        flexShrink: 0,
        transition: 'background 0.15s',
      }}
    >
      <span style={{
        position: 'absolute',
        top: 3,
        left: on ? 21 : 3,
        width: 16,
        height: 16,
        borderRadius: '50%',
        background: '#fff',
        boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
        transition: 'left 0.15s',
      }} />
    </button>
  );
}

export default function NotificationsPage() {
  const initPrefs = () => {
    const result: Record<string, boolean> = {};
    for (const p of EMAIL_PREFS) result[p.key] = p.defaultOn;
    return result;
  };

  const [prefs, setPrefs] = useState<Record<string, boolean>>(initPrefs);
  const [slackEnabled, setSlackEnabled] = useState(false);
  const [slackChannel, setSlackChannel] = useState('#channelops-alerts');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  function toggle(key: string, val: boolean) {
    setPrefs(prev => ({ ...prev, [key]: val }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    await new Promise(r => setTimeout(r, 400));
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div style={{ padding: '32px', maxWidth: 560 }}>
      {/* Toast */}
      {saved && (
        <div style={{
          position: 'fixed', top: 20, right: 20, zIndex: 9999,
          padding: '10px 18px',
          background: '#15803D',
          color: '#fff',
          borderRadius: 8,
          fontSize: 13,
          fontWeight: 500,
          boxShadow: '0 4px 16px rgba(0,0,0,0.15)',
          animation: 'fadeIn 0.15s ease',
        }}>
          Preferences saved
        </div>
      )}

      <div style={{ marginBottom: 28 }}>
        <h1 style={{ margin: 0, marginBottom: 4 }}>Notifications</h1>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-secondary)' }}>
          Choose how you are notified about sends, failures, and reminders.
        </p>
      </div>

      <form onSubmit={handleSave}>
        {/* Email notifications */}
        <div style={card}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--surface-border, #E0DDD7)' }}>
            <p style={{ margin: 0, fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-text-secondary)' }}>
              Email notifications
            </p>
          </div>
          {EMAIL_PREFS.map((p, i) => (
            <div
              key={p.key}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '14px 18px',
                gap: 16,
                borderTop: i > 0 ? '1px solid var(--surface-border, #E0DDD7)' : undefined,
              }}
            >
              <div>
                <p style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>{p.label}</p>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--color-text-secondary)' }}>{p.desc}</p>
              </div>
              <Toggle on={prefs[p.key] ?? p.defaultOn} onChange={v => toggle(p.key, v)} />
            </div>
          ))}
        </div>

        {/* Slack ops channel */}
        <div style={card}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--surface-border, #E0DDD7)' }}>
            <p style={{ margin: 0, fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-text-secondary)' }}>
              Slack notifications
            </p>
          </div>
          <div style={{ padding: '14px 18px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: slackEnabled ? 14 : 0 }}>
              <div>
                <p style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>Also notify via Slack</p>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--color-text-secondary)' }}>
                  Send notifications to a Slack channel in your connected workspace.
                </p>
              </div>
              <Toggle on={slackEnabled} onChange={setSlackEnabled} />
            </div>
            {slackEnabled && (
              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5 }}>
                  Slack channel
                </label>
                <input
                  className="input"
                  placeholder="#channelops-alerts"
                  value={slackChannel}
                  onChange={e => setSlackChannel(e.target.value)}
                />
                <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--color-text-secondary)' }}>
                  Must be a channel in one of your connected Slack workspaces.
                </p>
              </div>
            )}
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="btn btn-primary"
          style={{ padding: '10px 24px', fontSize: 13 }}
        >
          {saving ? 'Saving…' : 'Save preferences'}
        </button>
      </form>
    </div>
  );
}
