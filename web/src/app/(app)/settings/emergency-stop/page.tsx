'use client';

import { useState, useEffect } from 'react';
import { emergencyStop } from '../../../../lib/api';

export default function EmergencyStopPage() {
  const [active, setActive] = useState(false);
  const [activatedAt, setActivatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  useEffect(() => {
    emergencyStop
      .get()
      .then((d) => {
        setActive(d.active);
        setActivatedAt(d.activatedAt);
      })
      .catch(() => setError('Failed to load emergency stop status'))
      .finally(() => setLoading(false));
  }, []);

  async function handleActivate() {
    if (confirmText !== 'STOP') return;
    setActing(true);
    setError('');
    try {
      await emergencyStop.activate();
      const d = await emergencyStop.get();
      setActive(d.active);
      setActivatedAt(d.activatedAt);
      setShowConfirm(false);
      setConfirmText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to activate emergency stop');
    } finally {
      setActing(false);
    }
  }

  async function handleDeactivate() {
    setActing(true);
    setError('');
    try {
      await emergencyStop.deactivate();
      const d = await emergencyStop.get();
      setActive(d.active);
      setActivatedAt(d.activatedAt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to deactivate emergency stop');
    } finally {
      setActing(false);
    }
  }

  return (
    <div style={{ maxWidth: 600 }}>
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0, color: 'var(--color-text)' }}>Emergency stop</h1>
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '4px 0 0' }}>
          Immediately halt all outbound messages across every channel in your workspace.
        </p>
      </div>

      {loading ? (
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Loading…</p>
      ) : (
        <>
          {active && (
            <div
              style={{
                background: 'var(--color-error-light)',
                border: '1px solid #FECACA',
                borderRadius: 8,
                padding: 20,
                marginBottom: 24,
                display: 'flex',
                alignItems: 'flex-start',
                gap: 14,
              }}
            >
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: '50%',
                  background: '#FEE2E2',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="var(--color-error)"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="8" cy="8" r="7" />
                  <path d="M8 5v3M8 11h.01" />
                </svg>
              </div>
              <div style={{ flex: 1 }}>
                <p style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-error)', margin: '0 0 4px' }}>
                  Emergency stop is active
                </p>
                <p style={{ fontSize: 13, color: 'var(--color-error)', margin: '0 0 12px', opacity: 0.85 }}>
                  No new announcements can be sent. Scheduled sends are paused.
                  {activatedAt && ` Activated ${new Date(activatedAt).toLocaleString()}.`}
                </p>
                <button
                  onClick={handleDeactivate}
                  disabled={acting}
                  className="btn"
                  style={{
                    padding: '8px 16px',
                    background: 'var(--color-error)',
                    color: '#fff',
                    border: 'none',
                    fontSize: 13,
                    cursor: acting ? 'not-allowed' : 'pointer',
                    opacity: acting ? 0.6 : 1,
                  }}
                >
                  {acting ? 'Deactivating…' : 'Deactivate emergency stop'}
                </button>
              </div>
            </div>
          )}

          {!active && (
            <div
              style={{
                border: '1px solid var(--color-border)',
                borderRadius: 8,
                padding: 20,
                marginBottom: 24,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                <div
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    background: '#22C55E',
                    flexShrink: 0,
                  }}
                />
                <p style={{ fontSize: 14, fontWeight: 600, margin: 0 }}>All systems running</p>
              </div>
              <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '0 0 16px' }}>
                Announcements and reminders are sending normally. Use the emergency stop only if you need to immediately
                halt all outbound communication — for example, if incorrect information was sent or a security incident
                has occurred.
              </p>

              {!showConfirm ? (
                <button
                  onClick={() => setShowConfirm(true)}
                  className="btn"
                  style={{
                    padding: '8px 16px',
                    border: '1px solid var(--color-error)',
                    background: 'transparent',
                    color: 'var(--color-error)',
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  Activate emergency stop
                </button>
              ) : (
                <div
                  style={{
                    background: 'var(--color-warning-light)',
                    border: '1px solid #FED7AA',
                    borderRadius: 6,
                    padding: 16,
                  }}
                >
                  <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-warning)', margin: '0 0 8px' }}>
                    This will stop all outbound messages immediately.
                  </p>
                  <p style={{ fontSize: 13, color: 'var(--color-warning)', margin: '0 0 12px', opacity: 0.85 }}>
                    Type <strong>STOP</strong> below to confirm.
                  </p>
                  <input
                    type="text"
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    placeholder="Type STOP to confirm"
                    className="input"
                    style={{ marginBottom: 10 }}
                  />
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      onClick={handleActivate}
                      disabled={acting || confirmText !== 'STOP'}
                      className="btn"
                      style={{
                        padding: '8px 16px',
                        background: confirmText === 'STOP' ? 'var(--color-error)' : 'var(--color-border)',
                        color: confirmText === 'STOP' ? '#fff' : 'var(--color-text-disabled)',
                        border: 'none',
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: confirmText !== 'STOP' || acting ? 'not-allowed' : 'pointer',
                      }}
                    >
                      {acting ? 'Activating…' : 'Confirm — activate emergency stop'}
                    </button>
                    <button
                      onClick={() => {
                        setShowConfirm(false);
                        setConfirmText('');
                      }}
                      className="btn btn-secondary"
                      style={{ padding: '8px 14px', fontSize: 13 }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {error && <p style={{ fontSize: 13, color: 'var(--color-error)', marginTop: 8 }}>{error}</p>}

          <div
            style={{
              padding: 16,
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: 6,
              fontSize: 13,
              color: 'var(--color-text-secondary)',
              lineHeight: 1.6,
            }}
          >
            <p style={{ fontWeight: 600, color: 'var(--color-text)', margin: '0 0 6px' }}>What emergency stop does</p>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              <li>Blocks all new announcement sends (immediate and scheduled)</li>
              <li>Pauses all active reminders</li>
              <li>Does not affect messages already delivered</li>
              <li>Can be deactivated at any time to resume normal operation</li>
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
