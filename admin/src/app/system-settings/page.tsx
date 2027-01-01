'use client';

import { useState, useEffect, useCallback } from 'react';
import { adminFetch, isSuperAdmin } from '@/lib/admin-fetch';
import { Btn, Card, EmptyState, Group, Note, PageHead, TextArea, TextBox } from '@/components/ui';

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

const LIST_KEYS = ['slack_ack_reactions'];

type Editor = {
  editing: string | null;
  value: string;
  setValue: (v: string) => void;
  saving: boolean;
  error: string;
  saved: string | null;
  start: (key: string, current: string) => void;
  cancel: () => void;
  save: (key: string) => Promise<void>;
};

function useEditor(reload: () => Promise<void>): Editor {
  const [editing, setEditing] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<string | null>(null);

  const save = async (key: string) => {
    const clean = LIST_KEYS.includes(key)
      ? value
          .split(/[,\n]/)
          .map((v) => v.trim())
          .filter(Boolean)
          .join(',')
      : value.trim();
    if (!clean) {
      setError('Value cannot be empty.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await adminFetch<unknown>(`/admin/system-settings/${key}`, {
        method: 'PATCH',
        body: JSON.stringify({ value: clean }),
      });
      setEditing(null);
      setSaved(key);
      setTimeout(() => setSaved(null), 2000);
      await reload();
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  };

  return {
    editing,
    value,
    setValue,
    saving,
    error,
    saved,
    start: (key, current) => {
      setEditing(key);
      setValue(current);
      setError('');
    },
    cancel: () => {
      setEditing(null);
      setError('');
    },
    save,
  };
}

function ValueEditor({ settingKey, ed }: { settingKey: string; ed: Editor }) {
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !LIST_KEYS.includes(settingKey)) void ed.save(settingKey);
    if (e.key === 'Escape') ed.cancel();
  };
  return (
    <div style={{ marginTop: 8, maxWidth: 520 }}>
      {LIST_KEYS.includes(settingKey) ? (
        <TextArea autoFocus rows={2} value={ed.value} onChange={(e) => ed.setValue(e.target.value)} onKeyDown={keys} />
      ) : (
        <TextBox autoFocus value={ed.value} onChange={(e) => ed.setValue(e.target.value)} onKeyDown={keys} />
      )}
      {ed.error && <Note message={{ ok: false, text: ed.error }} />}
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <Btn small disabled={ed.saving} onClick={() => void ed.save(settingKey)}>
          {ed.saving ? 'Saving…' : 'Save'}
        </Btn>
        <Btn small variant="secondary" disabled={ed.saving} onClick={ed.cancel}>
          Cancel
        </Btn>
      </div>
    </div>
  );
}

function ValueLine(p: { settingKey: string; row: SystemSetting | undefined; ed: Editor; superAdmin: boolean }) {
  return (
    <div className="ui-inline" style={{ justifyContent: 'flex-end', alignItems: 'center' }}>
      <code className="ui-mono">{p.row?.value ?? '—'}</code>
      {p.ed.saved === p.settingKey && <span className="ui-ok">Saved ✓</span>}
      {p.superAdmin && (
        <Btn small variant="secondary" onClick={() => p.ed.start(p.settingKey, p.row?.value ?? '')}>
          Edit
        </Btn>
      )}
    </div>
  );
}

function UpdatedBy({ row }: { row: SystemSetting | undefined }) {
  if (!row?.updatedBy) return null;
  return (
    <div className="ui-row-hint">
      Last updated by {row.updatedBy} · {new Date(row.updatedAt).toLocaleString()}
    </div>
  );
}

function SettingLine(p: { settingKey: string; row: SystemSetting | undefined; ed: Editor; superAdmin: boolean }) {
  const { settingKey: key, ed } = p;
  const hint = SETTING_HINTS[key];
  const isEditing = ed.editing === key;
  return (
    <div className="ui-row ui-row-wide" style={{ alignItems: 'start' }}>
      <div>
        <div className="ui-row-label">{SETTING_LABELS[key] ?? key}</div>
        {hint && <div className="ui-row-hint">{hint}</div>}
        {isEditing ? <ValueEditor settingKey={key} ed={ed} /> : <UpdatedBy row={p.row} />}
      </div>
      {!isEditing && <ValueLine {...p} />}
    </div>
  );
}

function DeveloperApi() {
  const rows: [string, React.ReactNode][] = [
    [
      'Endpoint',
      <code key="e" className="ui-mono">
        {process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001'}/api/mcp
      </code>,
    ],
    ['Protocol', 'MCP 2024-11-05 (Streamable HTTP / JSON-RPC 2.0)'],
    [
      'Auth',
      <code key="a" className="ui-mono">
        Authorization: Bearer {'<org-api-key>'}
      </code>,
    ],
    [
      'Tools',
      'list_channels · list_partners · list_announcements · get_delivery_stats · create_announcement · get_conversation_summary',
    ],
  ];
  return (
    <Card
      title="Developer API — MCP server"
      hint="AI assistants (Claude, Cursor, etc.) can connect to ChannelOps through the Model Context Protocol endpoint below. Authenticate with a per-org API key created in the workspace settings."
      footer={
        <span className="ui-sub">
          API keys are managed per-org in Workspace Settings → API Keys. Keys are never stored in plain text.
        </span>
      }
    >
      <div className="ui-card-body">
        {rows.map(([k, v]) => (
          <div key={k} className="ui-row" style={{ gridTemplateColumns: '140px minmax(0,1fr)' }}>
            <div className="ui-row-label">{k}</div>
            <div style={{ fontSize: 13.5, wordBreak: 'break-all' }}>{v}</div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function SettingGroups(p: { byKey: Record<string, SystemSetting | undefined>; ed: Editor; superAdmin: boolean }) {
  return (
    <>
      {SETTING_GROUPS.map((group) => (
        <Card key={group.label}>
          <div className="ui-card-body">
            <Group title={group.label} />
            {group.keys.map((key) => (
              <SettingLine key={key} settingKey={key} row={p.byKey[key]} ed={p.ed} superAdmin={p.superAdmin} />
            ))}
          </div>
        </Card>
      ))}
    </>
  );
}

export default function SystemSettingsPage() {
  const [superAdmin, setSuperAdmin] = useState(false);
  const [settings, setSettings] = useState<SystemSetting[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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

  const ed = useEditor(load);
  const byKey: Record<string, SystemSetting | undefined> = Object.fromEntries(settings.map((s) => [s.key, s]));

  return (
    <div className="ui-page">
      <PageHead title="System settings">
        Platform-wide configuration managed by Super Admin. Changes take effect on the next operation — no restart
        needed.
      </PageHead>
      <DeveloperApi />
      {!superAdmin && (
        <Card>
          <div className="ui-card-pad">
            You have read-only access. Super Admin rights are required to change these settings.
          </div>
        </Card>
      )}
      {error && <Note message={{ ok: false, text: error }} />}
      {loading ? (
        <Card>
          <EmptyState title="Loading settings…" />
        </Card>
      ) : (
        <SettingGroups byKey={byKey} ed={ed} superAdmin={superAdmin} />
      )}
    </div>
  );
}
