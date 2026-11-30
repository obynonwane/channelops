'use client';

import { useState, useEffect, useCallback } from 'react';
import { adminFetch, isSuperAdmin } from '@/lib/admin-fetch';

type SystemSetting = {
  key: string;
  value: string;
  description: string;
  updatedBy: string | null;
  updatedAt: string;
};

const SETTING_GROUPS: { label: string; keys: string[] }[] = [
  {
    label: 'AI configuration',
    keys: ['ai_format_model', 'ai_format_max_tokens', 'ai_classify_model', 'ai_classify_max_tokens'],
  },
  {
    label: 'Scheduling',
    keys: ['local_time_send_hour'],
  },
  {
    label: 'Frequency capping',
    keys: ['freq_cap_window_days'],
  },
  {
    label: 'Link previews',
    keys: ['link_preview_timeout_ms'],
  },
  {
    label: 'Acknowledgment',
    keys: ['slack_ack_reactions'],
  },
];

const SETTING_LABELS: Record<string, string> = {
  ai_format_model: 'Formatting model',
  ai_format_max_tokens: 'Formatting max tokens',
  ai_classify_model: 'Classification model',
  ai_classify_max_tokens: 'Classification max tokens',
  local_time_send_hour: 'Local-time send hour (0–23)',
  freq_cap_window_days: 'Frequency cap window (days)',
  link_preview_timeout_ms: 'Link preview timeout (ms)',
  slack_ack_reactions: 'Slack ack reactions (comma-separated)',
};

const SETTING_HINTS: Record<string, string> = {
  ai_format_model: 'Claude model ID used to reformat messages for each platform.',
  ai_format_max_tokens: 'Maximum tokens the formatter may output. Increase for very long announcements.',
  ai_classify_model: 'Claude model ID used to classify tone and generate summaries. Haiku is fast and cheap.',
  ai_classify_max_tokens: 'Maximum tokens for classification output. 256 is sufficient for JSON tone + summary.',
  local_time_send_hour:
    "Hour in the recipient's local timezone at which local-time scheduled sends are dispatched. 9 = 9 AM.",
  freq_cap_window_days: 'Rolling window used to count how many messages a partner received for frequency capping.',
  link_preview_timeout_ms: 'How long (in milliseconds) to wait when fetching a link preview before giving up.',
  slack_ack_reactions: 'Slack reaction names that count as an acknowledgment. Comma-separated, no colons.',
};

export default function SystemSettingsPage() {
  const [superAdmin, setSuperAdmin] = useState(false);
  const [settings, setSettings] = useState<SystemSetting[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => {
    setSuperAdmin(isSuperAdmin());
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const d = await adminFetch<{ settings: SystemSetting[] }>('/admin/system-settings');
      setSettings(d.settings);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const settingMap = Object.fromEntries(settings.map((s) => [s.key, s]));

  const startEdit = (key: string) => {
    setEditing(key);
    setEditValue(settingMap[key]?.value ?? '');
    setSaveError('');
  };

  const cancelEdit = () => {
    setEditing(null);
    setSaveError('');
  };

  const saveEdit = async (key: string) => {
    if (!editValue.trim()) {
      setSaveError('Value cannot be empty.');
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      await adminFetch<unknown>(`/admin/system-settings/${key}`, {
        method: 'PATCH',
        body: JSON.stringify({ value: editValue.trim() }),
      });
      setEditing(null);
      setSaved(key);
      setTimeout(() => setSaved(null), 2000);
      await load();
    } catch (e) {
      setSaveError(String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <style>{`@keyframes _spin { to { transform: rotate(360deg); } }`}</style>
      <h1 style={{ margin: '0 0 0.25rem', fontSize: 22, fontWeight: 700, color: '#0F0E0C' }}>System settings</h1>
      <p style={{ margin: '0 0 1.5rem', fontSize: 13, color: '#6B7280' }}>
        Platform-wide configuration managed by Super Admin. Changes take effect on the next operation — no restart
        needed.
      </p>

      {/* Developer API — info-only section */}
      <div
        style={{
          background: '#fff',
          border: '1px solid #E5E3DF',
          borderRadius: 8,
          padding: '1.25rem',
          marginBottom: '2rem',
        }}
      >
        <h3
          style={{
            margin: '0 0 0.5rem',
            fontSize: 13,
            fontWeight: 700,
            color: '#555',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
          }}
        >
          Developer API — MCP Server
        </h3>
        <p style={{ margin: '0 0 0.75rem', fontSize: 13, color: '#444' }}>
          AI assistants (Claude, Cursor, etc.) can connect to ChannelOps via the Model Context Protocol endpoint below.
          Authenticate with a per-org API key created in the workspace settings.
        </p>
        <div style={{ display: 'grid', rowGap: 8, fontSize: 12, color: '#333' }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <span style={{ minWidth: 120, fontWeight: 600, color: '#666' }}>Endpoint</span>
            <code
              style={{
                background: '#F3F2F0',
                padding: '2px 8px',
                borderRadius: 4,
                fontFamily: 'monospace',
                wordBreak: 'break-all',
              }}
            >
              {process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001'}/api/mcp
            </code>
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <span style={{ minWidth: 120, fontWeight: 600, color: '#666' }}>Protocol</span>
            <span>MCP 2024-11-05 (Streamable HTTP / JSON-RPC 2.0)</span>
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <span style={{ minWidth: 120, fontWeight: 600, color: '#666' }}>Auth</span>
            <code style={{ background: '#F3F2F0', padding: '2px 8px', borderRadius: 4, fontFamily: 'monospace' }}>
              Authorization: Bearer {'<org-api-key>'}
            </code>
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <span style={{ minWidth: 120, fontWeight: 600, color: '#666' }}>Tools</span>
            <span>
              list_channels · list_partners · list_announcements · get_delivery_stats · create_announcement ·
              get_conversation_summary
            </span>
          </div>
        </div>
        <p style={{ margin: '0.75rem 0 0', fontSize: 12, color: '#888' }}>
          API keys are managed per-org in <strong>Workspace Settings → API Keys</strong>. Keys are never stored in plain
          text.
        </p>
      </div>

      {!superAdmin && (
        <div
          style={{
            background: '#FEF3C7',
            border: '1px solid #FCD34D',
            borderRadius: 8,
            padding: '0.75rem 1rem',
            marginBottom: '1.25rem',
            fontSize: 13,
            color: '#92400E',
          }}
        >
          You have read-only access. Super Admin rights are required to change these settings.
        </div>
      )}

      {error && <p style={{ color: '#C84000', fontSize: 13, marginBottom: '1rem' }}>{error}</p>}
      {loading ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#888', fontSize: 13 }}>
          <div
            style={{
              width: 18,
              height: 18,
              border: '3px solid #E5E3DF',
              borderTopColor: '#C84000',
              borderRadius: '50%',
              animation: '_spin 0.8s linear infinite',
              flexShrink: 0,
            }}
          />
          Loading settings…
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {SETTING_GROUPS.map((group) => (
            <div key={group.label}>
              <h3
                style={{
                  margin: '0 0 0.75rem',
                  fontSize: 13,
                  fontWeight: 700,
                  color: '#555',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                }}
              >
                {group.label}
              </h3>
              <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, overflow: 'hidden' }}>
                {group.keys.map((key, idx) => {
                  const row = settingMap[key];
                  const isEditing = editing === key;
                  const wasSaved = saved === key;
                  const label = SETTING_LABELS[key] ?? key;
                  const hint = SETTING_HINTS[key] ?? '';
                  const isLast = idx === group.keys.length - 1;

                  return (
                    <div
                      key={key}
                      style={{
                        padding: '1rem 1.25rem',
                        borderBottom: isLast ? 'none' : '1px solid #E5E3DF',
                        background: isEditing ? '#FAFAF8' : '#fff',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          gap: '1rem',
                        }}
                      >
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: '#0F0E0C', marginBottom: 2 }}>
                            {label}
                          </div>
                          {hint && <div style={{ fontSize: 12, color: '#888', marginBottom: 6 }}>{hint}</div>}

                          {isEditing ? (
                            <div>
                              <input
                                autoFocus
                                value={editValue}
                                onChange={(e) => setEditValue(e.target.value)}
                                style={{
                                  width: '100%',
                                  maxWidth: 480,
                                  padding: '0.4rem 0.6rem',
                                  border: '1px solid #C84000',
                                  borderRadius: 5,
                                  fontSize: 13,
                                  outline: 'none',
                                  boxSizing: 'border-box',
                                  fontFamily: 'monospace',
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    void saveEdit(key);
                                  }
                                  if (e.key === 'Escape') {
                                    cancelEdit();
                                  }
                                }}
                              />
                              {saveError && (
                                <p style={{ fontSize: 12, color: '#DC2626', margin: '4px 0 0' }}>{saveError}</p>
                              )}
                              <div style={{ display: 'flex', gap: '0.5rem', marginTop: 8 }}>
                                <button
                                  onClick={() => void saveEdit(key)}
                                  disabled={saving}
                                  style={{
                                    padding: '0.35rem 0.9rem',
                                    background: '#C84000',
                                    color: '#fff',
                                    border: 'none',
                                    borderRadius: 5,
                                    fontSize: 12,
                                    fontWeight: 700,
                                    cursor: saving ? 'not-allowed' : 'pointer',
                                    opacity: saving ? 0.7 : 1,
                                  }}
                                >
                                  {saving ? 'Saving…' : 'Save'}
                                </button>
                                <button
                                  onClick={cancelEdit}
                                  disabled={saving}
                                  style={{
                                    padding: '0.35rem 0.9rem',
                                    background: '#fff',
                                    color: '#555',
                                    border: '1px solid #D1CEC9',
                                    borderRadius: 5,
                                    fontSize: 12,
                                    cursor: 'pointer',
                                  }}
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                              <code
                                style={{
                                  background: '#F3F2F0',
                                  padding: '2px 8px',
                                  borderRadius: 4,
                                  fontSize: 12,
                                  color: '#0F0E0C',
                                  fontFamily: 'monospace',
                                }}
                              >
                                {row?.value ?? '—'}
                              </code>
                              {wasSaved && (
                                <span style={{ fontSize: 11, color: '#059669', fontWeight: 600 }}>Saved ✓</span>
                              )}
                            </div>
                          )}

                          {!isEditing && row?.updatedBy && (
                            <div style={{ fontSize: 11, color: '#aaa', marginTop: 4 }}>
                              Last updated by {row.updatedBy} · {new Date(row.updatedAt).toLocaleString()}
                            </div>
                          )}
                        </div>

                        {!isEditing && superAdmin && (
                          <button
                            onClick={() => startEdit(key)}
                            style={{
                              flexShrink: 0,
                              padding: '0.3rem 0.75rem',
                              background: '#fff',
                              border: '1px solid #D1CEC9',
                              borderRadius: 5,
                              fontSize: 12,
                              color: '#555',
                              cursor: 'pointer',
                              fontWeight: 500,
                            }}
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
