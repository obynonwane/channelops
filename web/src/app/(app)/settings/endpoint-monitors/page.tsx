'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { PageHeader } from '../../../../components/PageHeader';
import { useSpace } from '../../../../contexts/SpaceContext';
import { auth } from '../../../../lib/api';

const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

async function apiReq<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { credentials: 'include', ...init });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({ error: res.statusText }))) as { error?: string };
    throw new Error(err.error ?? res.statusText);
  }
  return res.json() as Promise<T>;
}

const INTERVAL_LABELS: Record<number, string> = {
  30: '30 seconds',
  60: '1 minute',
  300: '5 minutes',
  900: '15 minutes',
  1800: '30 minutes',
  3600: '1 hour',
};
function intervalLabel(s: number): string {
  return INTERVAL_LABELS[s] ?? `${s}s`;
}

type CheckResult = { label: string; pass: boolean; detail: string };
type TestResult = {
  isUp: boolean;
  statusCode: number | null;
  responseTimeMs: number;
  detectedFormat: string;
  responseBodyPreview: string;
  checkResults: CheckResult[];
  error?: string;
};
type Monitor = {
  id: string;
  name: string;
  attentionNote?: string | null;
  url: string;
  method: string;
  intervalSeconds: number;
  timeoutMs: number;
  expectedStatus: number;
  lastStatus: string | null;
  lastResponseMs: number | null;
  lastCheckedAt: string | null;
  paused: boolean;
  consecutiveFailures: number;
  checkType: string;
  checkBodyContains: string | null;
  checkJsonPath: string | null;
  checkJsonOperator: string | null;
  checkJsonValue: string | null;
  checkResponseTimeMs: number | null;
  authType: string;
  alertContacts: string[] | null;
  failThreshold: number;
  alertOnRecovery: boolean;
};

type CreateForm = {
  name: string;
  url: string;
  method: 'GET' | 'HEAD' | 'POST';
  intervalSeconds: number;
  timeoutMs: number;
  expectedStatus: number;
  checkType: 'status_code' | 'body_contains' | 'json_field' | 'response_time';
  checkBodyContains: string;
  checkJsonPath: string;
  checkJsonOperator: 'eq' | 'ne' | 'gt' | 'lt' | 'gte' | 'lte' | 'contains';
  checkJsonValue: string;
  checkResponseTimeMs: string;
  authType: 'none' | 'bearer' | 'api_key' | 'basic' | 'query';
  authHeaderName: string;
  authHeaderValue: string;
  authUsername: string;
  authPassword: string;
  authQueryParam: string;
  authQueryValue: string;
  alertContacts: string;
  failThreshold: number;
  alertOnRecovery: boolean;
};
const EMPTY_FORM: CreateForm = {
  name: '',
  url: '',
  method: 'GET',
  intervalSeconds: 300,
  timeoutMs: 10000,
  expectedStatus: 200,
  checkType: 'status_code',
  checkBodyContains: '',
  checkJsonPath: '',
  checkJsonOperator: 'eq',
  checkJsonValue: '',
  checkResponseTimeMs: '',
  authType: 'none',
  authHeaderName: '',
  authHeaderValue: '',
  authUsername: '',
  authPassword: '',
  authQueryParam: '',
  authQueryValue: '',
  alertContacts: '',
  failThreshold: 2,
  alertOnRecovery: true,
};

const STATUS_COLORS: Record<string, { dot: string; label: string; bg: string; text: string }> = {
  up: { dot: '#4ADE80', label: 'Up', bg: 'rgba(74,222,128,0.1)', text: '#4ADE80' },
  down: { dot: '#F87171', label: 'Down', bg: 'rgba(248,113,113,0.1)', text: '#F87171' },
  paused: { dot: '#94A3B8', label: 'Paused', bg: 'rgba(148,163,184,0.1)', text: '#94A3B8' },
  unknown: { dot: '#FBBF24', label: 'Pending', bg: 'rgba(251,191,36,0.1)', text: '#FBBF24' },
};

function StatusBadge({ status }: { status: string | null }) {
  const key = status ?? 'unknown';
  const meta = STATUS_COLORS[key] ?? STATUS_COLORS['unknown']!;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        fontSize: 11,
        fontWeight: 600,
        padding: '3px 9px',
        borderRadius: 4,
        background: meta.bg,
        color: meta.text,
      }}
    >
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: meta.dot, flexShrink: 0 }} />
      {meta.label}
    </span>
  );
}

const inp: React.CSSProperties = {
  width: '100%',
  padding: '7px 11px',
  border: '1px solid var(--color-border)',
  borderRadius: 6,
  fontSize: 13,
  background: 'var(--color-surface)',
  color: 'var(--color-text)',
  outline: 'none',
  boxSizing: 'border-box',
};
const lbl: React.CSSProperties = {
  display: 'block',
  fontSize: 12,
  fontWeight: 500,
  color: 'var(--color-text-secondary)',
  marginBottom: 5,
};

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label style={lbl}>{label}</label>
      {children}
    </div>
  );
}

function TestResultPanel({ result }: { result: TestResult }) {
  const [showBody, setShowBody] = useState(false);
  return (
    <div
      style={{
        marginTop: 16,
        border: `1px solid ${result.isUp ? 'rgba(74,222,128,0.4)' : 'rgba(248,113,113,0.4)'}`,
        borderRadius: 8,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          padding: '10px 14px',
          background: result.isUp ? 'rgba(74,222,128,0.08)' : 'rgba(248,113,113,0.08)',
          borderBottom: '1px solid var(--color-border)',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <span style={{ fontSize: 16 }}>{result.isUp ? '✅' : '❌'}</span>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>
          {result.isUp ? 'HEALTHY' : 'UNHEALTHY'}
        </span>
        {result.statusCode && (
          <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>HTTP {result.statusCode}</span>
        )}
        <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{result.responseTimeMs}ms</span>
        {result.detectedFormat !== 'unknown' && (
          <span
            style={{
              fontSize: 11,
              padding: '2px 6px',
              borderRadius: 4,
              background: 'var(--color-surface-subtle)',
              color: 'var(--color-text-secondary)',
            }}
          >
            Format: {result.detectedFormat}
          </span>
        )}
      </div>
      <div style={{ padding: '10px 14px' }}>
        {result.checkResults.map((r, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5 }}>
            <span style={{ fontSize: 13 }}>{r.pass ? '✓' : '✗'}</span>
            <span style={{ fontSize: 12, color: r.pass ? '#4ADE80' : '#F87171', fontWeight: 500 }}>{r.label}</span>
            <span style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>{r.detail}</span>
          </div>
        ))}
        {result.responseBodyPreview && (
          <div style={{ marginTop: 10 }}>
            <button
              onClick={() => setShowBody((v) => !v)}
              style={{
                fontSize: 11,
                color: 'var(--color-accent)',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                padding: 0,
              }}
            >
              {showBody ? 'Hide response' : 'Show response body'}
            </button>
            {showBody && (
              <pre
                style={{
                  marginTop: 6,
                  padding: 10,
                  background: 'var(--color-surface-subtle)',
                  borderRadius: 6,
                  fontSize: 11,
                  overflowX: 'auto',
                  maxHeight: 200,
                }}
              >
                {result.responseBodyPreview}
              </pre>
            )}
          </div>
        )}
        {result.error && <p style={{ fontSize: 12, color: '#F87171', marginTop: 6 }}>Error: {result.error}</p>}
      </div>
    </div>
  );
}

function CreateForm({
  spaceId,
  onCreated,
  onCancel,
}: {
  spaceId: string | null;
  onCreated: (m: Monitor) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<CreateForm>(EMPTY_FORM);
  const [creating, setCreating] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState('');
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);

  function set<K extends keyof CreateForm>(k: K, v: CreateForm[K]) {
    setForm((p) => ({ ...p, [k]: v }));
    setTestResult(null);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError('');
    try {
      const contacts = form.alertContacts
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        url: form.url.trim(),
        method: form.method,
        intervalSeconds: form.intervalSeconds,
        timeoutMs: form.timeoutMs,
        expectedStatus: form.expectedStatus,
        alertOnRecovery: form.alertOnRecovery,
        failThreshold: form.failThreshold,
        checkType: form.checkType,
        authType: form.authType,
        ...(contacts.length > 0 && { alertContacts: contacts }),
      };
      if (form.checkType === 'body_contains' && form.checkBodyContains)
        payload.checkBodyContains = form.checkBodyContains;
      if (form.checkType === 'json_field') {
        payload.checkJsonPath = form.checkJsonPath;
        payload.checkJsonOperator = form.checkJsonOperator;
        payload.checkJsonValue = form.checkJsonValue;
      }
      if (form.checkType === 'response_time' && form.checkResponseTimeMs)
        payload.checkResponseTimeMs = parseInt(form.checkResponseTimeMs);
      if (form.authType === 'bearer') payload.authHeaderValue = form.authHeaderValue;
      if (form.authType === 'api_key') {
        payload.authHeaderName = form.authHeaderName;
        payload.authHeaderValue = form.authHeaderValue;
      }
      if (form.authType === 'basic') {
        payload.authUsername = form.authUsername;
        payload.authPassword = form.authPassword;
      }
      if (form.authType === 'query') {
        payload.authQueryParam = form.authQueryParam;
        payload.authQueryValue = form.authQueryValue;
      }

      const { monitor } = await apiReq<{ monitor: Monitor }>('/api/endpoint-monitors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(spaceId ? { ...payload, spaceId } : payload),
      });
      setCreatedId(monitor.id);
      onCreated(monitor);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create monitor');
    } finally {
      setCreating(false);
    }
  }

  async function handleTest() {
    if (!form.url.trim()) {
      setError('Enter a URL first');
      return;
    }
    if (!createdId) {
      setError('Save the monitor first, then test');
      return;
    }
    setTesting(true);
    setTestResult(null);
    setError('');
    try {
      const result = await apiReq<TestResult>(`/api/endpoint-monitors/${createdId}/test`, { method: 'POST' });
      setTestResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Test failed');
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="card" style={{ padding: 24, marginBottom: 24 }}>
      <p
        style={{
          fontSize: 11,
          fontWeight: 600,
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
          color: 'var(--color-text-secondary)',
          marginBottom: 18,
        }}
      >
        New monitor
      </p>
      <form onSubmit={handleCreate}>
        {/* Basic */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
          <Field label="Name">
            <input
              value={form.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder="Payment Gateway Status"
              style={inp}
              autoFocus
            />
          </Field>
          <Field label="URL">
            <input
              value={form.url}
              onChange={(e) => set('url', e.target.value)}
              placeholder="https://api.example.com/health"
              type="url"
              style={inp}
            />
          </Field>
          <Field label="Method">
            <select
              value={form.method}
              onChange={(e) => set('method', e.target.value as CreateForm['method'])}
              style={inp}
            >
              <option value="GET">GET</option>
              <option value="HEAD">HEAD</option>
              <option value="POST">POST</option>
            </select>
          </Field>
          <Field label="Check every">
            <select
              value={form.intervalSeconds}
              onChange={(e) => set('intervalSeconds', Number(e.target.value))}
              style={inp}
            >
              <option value={30}>30 seconds</option>
              <option value={60}>1 minute</option>
              <option value={300}>5 minutes</option>
              <option value={900}>15 minutes</option>
              <option value={1800}>30 minutes</option>
              <option value={3600}>1 hour</option>
            </select>
          </Field>
        </div>

        {/* Check condition */}
        <p
          style={{
            fontSize: 11,
            fontWeight: 600,
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            color: 'var(--color-text-secondary)',
            margin: '16px 0 10px',
          }}
        >
          What counts as healthy?
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
          <Field label="Check type">
            <select
              value={form.checkType}
              onChange={(e) => set('checkType', e.target.value as CreateForm['checkType'])}
              style={inp}
            >
              <option value="status_code">Status code match</option>
              <option value="body_contains">Response body contains text</option>
              <option value="json_field">JSON field value</option>
              <option value="response_time">Response time under limit</option>
            </select>
          </Field>
          {form.checkType === 'status_code' && (
            <Field label="Expected status code">
              <input
                type="number"
                min={100}
                max={599}
                value={form.expectedStatus}
                onChange={(e) => set('expectedStatus', Number(e.target.value))}
                style={inp}
              />
            </Field>
          )}
          {form.checkType === 'body_contains' && (
            <Field label="Response must contain">
              <input
                value={form.checkBodyContains}
                onChange={(e) => set('checkBodyContains', e.target.value)}
                placeholder='"status":"ok"'
                style={inp}
              />
            </Field>
          )}
          {form.checkType === 'json_field' && (
            <>
              <Field label="JSON field path (dot-notation)">
                <input
                  value={form.checkJsonPath}
                  onChange={(e) => set('checkJsonPath', e.target.value)}
                  placeholder="data.status"
                  style={inp}
                />
              </Field>
              <Field label="Operator">
                <select
                  value={form.checkJsonOperator}
                  onChange={(e) => set('checkJsonOperator', e.target.value as CreateForm['checkJsonOperator'])}
                  style={inp}
                >
                  <option value="eq">equals</option>
                  <option value="ne">not equals</option>
                  <option value="gt">greater than</option>
                  <option value="lt">less than</option>
                  <option value="gte">≥</option>
                  <option value="lte">≤</option>
                  <option value="contains">contains</option>
                </select>
              </Field>
              <Field label="Expected value">
                <input
                  value={form.checkJsonValue}
                  onChange={(e) => set('checkJsonValue', e.target.value)}
                  placeholder="ok"
                  style={inp}
                />
              </Field>
            </>
          )}
          {form.checkType === 'response_time' && (
            <Field label="Max response time (ms)">
              <input
                type="number"
                min={100}
                max={60000}
                value={form.checkResponseTimeMs}
                onChange={(e) => set('checkResponseTimeMs', e.target.value)}
                placeholder="3000"
                style={inp}
              />
            </Field>
          )}
        </div>

        {/* Auth */}
        <p
          style={{
            fontSize: 11,
            fontWeight: 600,
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            color: 'var(--color-text-secondary)',
            margin: '16px 0 10px',
          }}
        >
          Authentication
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
          <Field label="Auth type">
            <select
              value={form.authType}
              onChange={(e) => set('authType', e.target.value as CreateForm['authType'])}
              style={inp}
            >
              <option value="none">None</option>
              <option value="bearer">Bearer token</option>
              <option value="api_key">API key header</option>
              <option value="basic">Basic auth</option>
              <option value="query">Query parameter</option>
            </select>
          </Field>
          {form.authType === 'bearer' && (
            <Field label="Bearer token">
              <input
                type="password"
                value={form.authHeaderValue}
                onChange={(e) => set('authHeaderValue', e.target.value)}
                placeholder="••••••••"
                style={inp}
              />
            </Field>
          )}
          {form.authType === 'api_key' && (
            <>
              <Field label="Header name">
                <input
                  value={form.authHeaderName}
                  onChange={(e) => set('authHeaderName', e.target.value)}
                  placeholder="X-API-Key"
                  style={inp}
                />
              </Field>
              <Field label="Header value">
                <input
                  type="password"
                  value={form.authHeaderValue}
                  onChange={(e) => set('authHeaderValue', e.target.value)}
                  placeholder="••••••••"
                  style={inp}
                />
              </Field>
            </>
          )}
          {form.authType === 'basic' && (
            <>
              <Field label="Username">
                <input value={form.authUsername} onChange={(e) => set('authUsername', e.target.value)} style={inp} />
              </Field>
              <Field label="Password">
                <input
                  type="password"
                  value={form.authPassword}
                  onChange={(e) => set('authPassword', e.target.value)}
                  style={inp}
                />
              </Field>
            </>
          )}
          {form.authType === 'query' && (
            <>
              <Field label="Param name">
                <input
                  value={form.authQueryParam}
                  onChange={(e) => set('authQueryParam', e.target.value)}
                  placeholder="api_key"
                  style={inp}
                />
              </Field>
              <Field label="Param value">
                <input
                  type="password"
                  value={form.authQueryValue}
                  onChange={(e) => set('authQueryValue', e.target.value)}
                  style={inp}
                />
              </Field>
            </>
          )}
        </div>

        {/* Alerts */}
        <p
          style={{
            fontSize: 11,
            fontWeight: 600,
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            color: 'var(--color-text-secondary)',
            margin: '16px 0 10px',
          }}
        >
          Alerts
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
          <Field label="Alert emails (comma-separated)">
            <input
              value={form.alertContacts}
              onChange={(e) => set('alertContacts', e.target.value)}
              placeholder="ops@example.com"
              style={inp}
            />
          </Field>
          <Field label="Alert after N consecutive failures">
            <input
              type="number"
              min={1}
              max={10}
              value={form.failThreshold}
              onChange={(e) => set('failThreshold', Number(e.target.value))}
              style={inp}
            />
          </Field>
        </div>
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 13,
            color: 'var(--color-text)',
            marginBottom: 16,
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={form.alertOnRecovery}
            onChange={(e) => set('alertOnRecovery', e.target.checked)}
          />
          Send recovery notification when the endpoint comes back up
        </label>

        {error && <p style={{ fontSize: 12, color: 'var(--color-error)', marginBottom: 10 }}>{error}</p>}

        {testResult && <TestResultPanel result={testResult} />}

        <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
          <button
            type="submit"
            disabled={creating || !form.name.trim() || !form.url.trim()}
            className="btn btn-primary"
          >
            {creating ? 'Creating…' : 'Save monitor'}
          </button>
          {createdId && (
            <button type="button" onClick={handleTest} disabled={testing} className="btn btn-secondary">
              {testing ? 'Testing…' : 'Test now →'}
            </button>
          )}
          <button type="button" onClick={onCancel} className="btn btn-secondary">
            Cancel
          </button>
        </div>
        {!createdId && (
          <p style={{ fontSize: 11, color: 'var(--color-text-disabled)', marginTop: 8 }}>
            Save the monitor first, then use "Test now" to run a live check.
          </p>
        )}
      </form>
    </div>
  );
}

function MonitorRow({
  monitor,
  onToggle,
  onDelete,
  onCheckNow,
}: {
  monitor: Monitor;
  onToggle: () => void;
  onDelete: () => void;
  onCheckNow: () => void;
}) {
  const [checkingNow, setCheckingNow] = useState(false);

  async function handleCheckNow() {
    setCheckingNow(true);
    try {
      await onCheckNow();
    } finally {
      setCheckingNow(false);
    }
  }

  const status = monitor.paused ? 'paused' : (monitor.lastStatus ?? 'unknown');

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '14px 20px',
        borderBottom: '1px solid var(--color-border)',
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLElement).style.background = 'var(--color-surface-subtle)';
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.background = 'transparent';
      }}
    >
      <StatusBadge status={status} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <p
          style={{
            fontSize: 13,
            fontWeight: 600,
            color: 'var(--color-text)',
            margin: '0 0 2px',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {monitor.name}
        </p>
        <p
          style={{
            fontSize: 11,
            color: 'var(--color-text-secondary)',
            margin: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {monitor.url}
        </p>
        {monitor.attentionNote && (
          <p style={{ fontSize: 11, color: 'var(--color-warning)', margin: '3px 0 0' }}>
            Needs attention: {monitor.attentionNote}
          </p>
        )}
      </div>
      <div style={{ flexShrink: 0, textAlign: 'right' }}>
        <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: '0 0 1px' }}>
          {monitor.lastResponseMs != null ? `${monitor.lastResponseMs}ms` : '—'}
        </p>
        <p style={{ fontSize: 11, color: 'var(--color-text-disabled)', margin: 0 }}>
          Every {intervalLabel(monitor.intervalSeconds)}
        </p>
      </div>
      <div style={{ display: 'flex', gap: 6, flexShrink: 0, alignItems: 'center' }}>
        <Link
          href={`/settings/endpoint-monitors/${monitor.id}/rules`}
          style={{
            fontSize: 12,
            padding: '4px 10px',
            borderRadius: 5,
            textDecoration: 'none',
            background: 'transparent',
            border: '1px solid var(--color-border)',
            color: 'var(--color-text-secondary)',
            display: 'inline-block',
          }}
        >
          Rules
        </Link>
        <button
          onClick={handleCheckNow}
          disabled={checkingNow}
          style={{
            fontSize: 12,
            padding: '4px 10px',
            borderRadius: 5,
            cursor: 'pointer',
            background: 'transparent',
            border: '1px solid var(--color-border)',
            color: 'var(--color-text-secondary)',
          }}
        >
          {checkingNow ? '…' : 'Check now'}
        </button>
        <button
          onClick={onToggle}
          style={{
            fontSize: 12,
            padding: '4px 10px',
            borderRadius: 5,
            cursor: 'pointer',
            background: 'transparent',
            border: '1px solid var(--color-border)',
            color: 'var(--color-text-secondary)',
          }}
        >
          {monitor.paused ? 'Resume' : 'Pause'}
        </button>
        <button
          onClick={onDelete}
          style={{
            fontSize: 12,
            padding: '4px 8px',
            borderRadius: 5,
            cursor: 'pointer',
            background: 'transparent',
            border: '1px solid rgba(239,68,68,0.3)',
            color: '#F87171',
          }}
        >
          Delete
        </button>
      </div>
    </div>
  );
}

export default function EndpointMonitorsPage() {
  const { activeSpaceId, activeSpace } = useSpace();
  const [monitors, setMonitors] = useState<Monitor[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [actionError, setActionError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [reloads, setReloads] = useState(0);
  const [orgAdmin, setOrgAdmin] = useState(false);
  useEffect(() => {
    auth
      .me()
      .then((r) => setOrgAdmin(r.orgRole === 'org_admin' || r.orgRole === 'org_owner'))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!activeSpaceId) {
      setMonitors([]);
      setFetchError('');
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setShowForm(false);
    setFetchError('');
    apiReq<{ monitors: Monitor[] }>(`/api/endpoint-monitors?spaceId=${activeSpaceId}`)
      .then((r) => !cancelled && setMonitors(r.monitors))
      .catch((e) => {
        if (cancelled) return;
        setMonitors([]);
        setFetchError(e instanceof Error ? e.message : 'Failed to load');
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [activeSpaceId, reloads]);

  function onCreated(m: Monitor) {
    setMonitors((p) => [m, ...p]);
    setShowForm(false);
  }

  async function handleToggle(monitor: Monitor) {
    setActionError('');
    try {
      const path = monitor.paused
        ? `/api/endpoint-monitors/${monitor.id}/resume`
        : `/api/endpoint-monitors/${monitor.id}/pause`;
      const { monitor: updated } = await apiReq<{ monitor: Monitor }>(path, { method: 'POST' });
      setMonitors((p) => p.map((m) => (m.id === monitor.id ? updated : m)));
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Action failed');
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Delete this monitor?')) return;
    setActionError('');
    try {
      await apiReq(`/api/endpoint-monitors/${id}`, { method: 'DELETE' });
      setMonitors((p) => p.filter((m) => m.id !== id));
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Delete failed');
    }
  }

  async function handleCheckNow(id: string) {
    setActionError('');
    try {
      const result = await apiReq<TestResult>(`/api/endpoint-monitors/${id}/test`, { method: 'POST' });
      setMonitors((p) =>
        p.map((m) =>
          m.id === id
            ? {
                ...m,
                lastStatus: result.isUp ? 'up' : 'down',
                lastResponseMs: result.responseTimeMs,
                lastCheckedAt: new Date().toISOString(),
              }
            : m,
        ),
      );
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Check failed');
    }
  }

  return (
    <div style={{ maxWidth: 880 }}>
      <PageHeader
        title={activeSpace ? `Endpoint monitors in ${activeSpace.name}` : 'Endpoint Monitors'}
        description="Watch any HTTP endpoint. Get alerted when it goes down — before your partners notice. Each Space has its own monitors."
        action={
          <button onClick={() => setShowForm((v) => !v)} className="btn btn-primary">
            {showForm ? 'Cancel' : '+ Add monitor'}
          </button>
        }
      />

      {showForm && <CreateForm spaceId={activeSpaceId} onCreated={onCreated} onCancel={() => setShowForm(false)} />}

      {actionError && (
        <div
          style={{
            marginBottom: 12,
            padding: '10px 14px',
            borderRadius: 6,
            background: 'rgba(248,113,113,0.08)',
            border: '1px solid rgba(248,113,113,0.3)',
            fontSize: 13,
            color: '#F87171',
          }}
        >
          {actionError}
        </div>
      )}

      <div
        style={{
          marginBottom: 16,
          padding: '10px 14px',
          borderRadius: 6,
          background: 'var(--color-surface-subtle)',
          border: '1px solid var(--color-border)',
          fontSize: 12,
          color: 'var(--color-text-secondary)',
        }}
      >
        Checks run every 30 seconds to 1 hour from the worker service. Alerts fire after the configured number of
        consecutive failures (default: 2) and again on recovery. Configure alert emails above
        {orgAdmin ? (
          <>
            , or set up{' '}
            <Link href="/settings/notifications" style={{ color: 'var(--color-accent)', textDecoration: 'none' }}>
              Notifications
            </Link>{' '}
            for team alerts.
          </>
        ) : (
          '.'
        )}
      </div>

      <div className="card" style={{ overflow: 'hidden', padding: 0 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            padding: '10px 20px',
            borderBottom: '1px solid var(--color-border)',
            background: 'var(--color-surface-subtle)',
          }}
        >
          {['Status', 'Monitor', 'Response', 'Actions'].map((h, i) => (
            <span
              key={h}
              style={{
                fontSize: 11,
                fontWeight: 500,
                color: 'var(--color-text-secondary)',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                flex: i === 1 ? 1 : undefined,
                flexShrink: i !== 1 ? 0 : undefined,
              }}
            >
              {h}
            </span>
          ))}
        </div>
        {loading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                padding: '14px 20px',
                borderBottom: '1px solid var(--color-border)',
              }}
            >
              <div className="skeleton" style={{ width: 55, height: 22, borderRadius: 4 }} />
              <div style={{ flex: 1 }}>
                <div className="skeleton" style={{ width: '40%', height: 13, marginBottom: 5 }} />
                <div className="skeleton" style={{ width: '25%', height: 11 }} />
              </div>
              <div className="skeleton" style={{ width: 70, height: 13 }} />
              <div className="skeleton" style={{ width: 120, height: 28 }} />
            </div>
          ))
        ) : fetchError ? (
          <div style={{ padding: '40px 32px', textAlign: 'center' }}>
            <p style={{ fontSize: 13, color: '#F87171', marginBottom: 12 }}>{fetchError}</p>
            <button onClick={() => setReloads((n) => n + 1)} className="btn btn-secondary">
              Retry
            </button>
          </div>
        ) : monitors.length === 0 ? (
          <div style={{ padding: '52px 32px', textAlign: 'center' }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: '50%',
                background: 'var(--color-surface-subtle)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 16px',
              }}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="var(--color-text-disabled)"
                strokeWidth="1.5"
              >
                <path d="M22 12h-4l-3 9L9 3l-3 9H2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <p style={{ fontSize: 14, fontWeight: 500, color: 'var(--color-text)', marginBottom: 6 }}>
              No monitors yet
            </p>
            <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', maxWidth: 320, margin: '0 auto 20px' }}>
              Add your first endpoint to get alerted before your partners notice it's down.
            </p>
            <button onClick={() => setShowForm(true)} className="btn btn-primary">
              Add your first monitor
            </button>
          </div>
        ) : (
          monitors.map((monitor) => (
            <MonitorRow
              key={monitor.id}
              monitor={monitor}
              onToggle={() => handleToggle(monitor)}
              onDelete={() => handleDelete(monitor.id)}
              onCheckNow={() => handleCheckNow(monitor.id)}
            />
          ))
        )}
      </div>
    </div>
  );
}
