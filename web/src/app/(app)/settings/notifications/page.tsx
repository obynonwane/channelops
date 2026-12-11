'use client';

import { useState, useEffect, useCallback } from 'react';
import { push as pushApi, notificationPreferences } from '@/lib/api';
import { prefsFromEvents, eventsFromPrefs } from '@/lib/notification-events';

type NotifPref = {
  key: string;
  label: string;
  desc: string;
  defaultOn: boolean;
  comingSoon?: boolean;
};

const EMAIL_PREFS: NotifPref[] = [
  { key: 'send_success', label: 'Send success', desc: 'When all channels in a send are delivered', defaultOn: true },
  { key: 'send_failure', label: 'Send failures', desc: 'When one or more channels fail to deliver', defaultOn: true },
  {
    key: 'channel_disconnected',
    label: 'Channel disconnected',
    desc: 'When a Slack, Telegram or other channel can no longer be sent to',
    defaultOn: true,
  },
  {
    key: 'approval_needed',
    label: 'Approval needed',
    desc: 'When an announcement needs your approval',
    defaultOn: true,
  },
  {
    key: 'approval_done',
    label: 'Approval decision',
    desc: 'When your submitted announcement is approved or rejected',
    defaultOn: true,
  },
  {
    key: 'reminder_fires',
    label: 'Reminder fires',
    desc: 'When a reminder runs and some targets have not confirmed',
    defaultOn: false,
  },
  {
    key: 'credit_request',
    label: 'Credit requests',
    desc: 'When someone on your team asks for credits (Org Owners and Org Admins)',
    defaultOn: true,
  },
  {
    key: 'weekly_digest',
    label: 'Weekly digest',
    desc: 'Summary of sends, reminders, and partner activity',
    defaultOn: false,
    comingSoon: true,
  },
];

const card: React.CSSProperties = {
  background: 'var(--surface, #fff)',
  border: '1px solid var(--surface-border, #E0DDD7)',
  borderRadius: 12,
  marginBottom: 20,
  overflow: 'hidden',
};

function Toggle({ on, onChange, disabled }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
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
      <span
        style={{
          position: 'absolute',
          top: 3,
          left: on ? 21 : 3,
          width: 16,
          height: 16,
          borderRadius: '50%',
          background: '#fff',
          boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
          transition: 'left 0.15s',
        }}
      />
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
  const [saveError, setSaveError] = useState('');
  const [savedEvents, setSavedEvents] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);

  // Push notifications
  const [pushSupported, setPushSupported] = useState(false);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushLoading, setPushLoading] = useState(false);
  const [pushError, setPushError] = useState('');

  useEffect(() => {
    notificationPreferences
      .get()
      .then(({ preferences }) => {
        setSavedEvents(preferences.emailOn);
        setPrefs((prev) => ({ ...prev, ...prefsFromEvents(preferences.emailOn) }));
        setLoaded(true);
      })
      .catch(() => setLoadError(true));
  }, []);

  useEffect(() => {
    setPushSupported('serviceWorker' in navigator && 'PushManager' in window);
    // Check if already subscribed
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((reg) => reg.pushManager.getSubscription())
        .then((sub) => {
          setPushEnabled(!!sub);
        })
        .catch(() => {});
    }
  }, []);

  const handlePushToggle = useCallback(async () => {
    setPushLoading(true);
    setPushError('');
    try {
      const reg = await navigator.serviceWorker.register('/sw.js');
      if (pushEnabled) {
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          await sub.unsubscribe();
          await pushApi.unsubscribe(sub.endpoint);
        }
        setPushEnabled(false);
      } else {
        const keyRes = await pushApi.getVapidKey();
        const vapidKey = keyRes.publicKey;
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: vapidKey,
        });
        const json = sub.toJSON();
        await pushApi.subscribe({
          endpoint: sub.endpoint,
          keys: { p256dh: json.keys?.['p256dh'] ?? '', auth: json.keys?.['auth'] ?? '' },
        });
        setPushEnabled(true);
      }
    } catch (e) {
      setPushError(e instanceof Error ? e.message : 'Failed to update push notification settings');
    } finally {
      setPushLoading(false);
    }
  }, [pushEnabled]);

  function toggle(key: string, val: boolean) {
    setPrefs((prev) => ({ ...prev, [key]: val }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaveError('');
    try {
      const { preferences } = await notificationPreferences.update({ emailOn: eventsFromPrefs(prefs, savedEvents) });
      setSavedEvents(preferences.emailOn);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {
      setSaveError('Your changes were not saved. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ maxWidth: 560 }}>
      {/* Toast */}
      {saved && (
        <div
          style={{
            position: 'fixed',
            top: 20,
            right: 20,
            zIndex: 9999,
            padding: '10px 18px',
            background: '#15803D',
            color: '#fff',
            borderRadius: 8,
            fontSize: 13,
            fontWeight: 500,
            boxShadow: '0 4px 16px rgba(0,0,0,0.15)',
            animation: 'fadeIn 0.15s ease',
          }}
        >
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
            <p
              style={{
                margin: 0,
                fontSize: 12,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.07em',
                color: 'var(--color-text-secondary)',
              }}
            >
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
                <p style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>
                  {p.label}
                  {p.comingSoon && (
                    <span style={{ marginLeft: 8, fontSize: 11, color: 'var(--color-text-secondary)' }}>
                      Coming soon
                    </span>
                  )}
                </p>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--color-text-secondary)' }}>{p.desc}</p>
              </div>
              <Toggle
                on={p.comingSoon ? false : (prefs[p.key] ?? p.defaultOn)}
                onChange={(v) => toggle(p.key, v)}
                disabled={p.comingSoon === true || !loaded}
              />
            </div>
          ))}
        </div>

        {/* Slack ops channel */}
        <div style={card}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--surface-border, #E0DDD7)' }}>
            <p
              style={{
                margin: 0,
                fontSize: 12,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.07em',
                color: 'var(--color-text-secondary)',
              }}
            >
              Slack notifications
            </p>
          </div>
          <div style={{ padding: '14px 18px' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: slackEnabled ? 14 : 0,
              }}
            >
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
                  onChange={(e) => setSlackChannel(e.target.value)}
                />
                <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--color-text-secondary)' }}>
                  Must be a channel in one of your connected Slack workspaces.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Browser push notifications */}
        {pushSupported && (
          <div style={card}>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--surface-border, #E0DDD7)' }}>
              <p
                style={{
                  margin: 0,
                  fontSize: 12,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.07em',
                  color: 'var(--color-text-secondary)',
                }}
              >
                Browser notifications
              </p>
            </div>
            <div style={{ padding: '14px 18px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <p style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>Push notifications</p>
                  <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--color-text-secondary)' }}>
                    Get notified in this browser even when the app is closed.
                  </p>
                  {pushError && <p style={{ margin: '4px 0 0', fontSize: 12, color: '#DC2626' }}>{pushError}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => void handlePushToggle()}
                  disabled={pushLoading}
                  className={`btn ${pushEnabled ? 'btn-secondary' : 'btn-primary'}`}
                  style={{ fontSize: 12, padding: '6px 16px', opacity: pushLoading ? 0.7 : 1 }}
                >
                  {pushLoading ? '…' : pushEnabled ? 'Disable' : 'Enable'}
                </button>
              </div>
            </div>
          </div>
        )}

        {loadError && (
          <p role="alert" style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--color-error)' }}>
            Your saved choices could not be loaded, so they cannot be changed right now. Please reload the page.
          </p>
        )}
        {saveError && (
          <p role="alert" style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--color-error)' }}>
            {saveError}
          </p>
        )}
        <button
          type="submit"
          disabled={saving || !loaded}
          className="btn btn-primary"
          style={{ padding: '10px 24px', fontSize: 13 }}
        >
          {saving ? 'Saving…' : 'Save preferences'}
        </button>
      </form>
    </div>
  );
}
