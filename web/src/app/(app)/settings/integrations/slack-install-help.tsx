'use client';

import { useCallback, useEffect, useState } from 'react';
import { req } from '../../../../lib/api';

type WaitingLink = { id: string; createdAt: string; expiresAt: string };

const BASE_PATH = '/api/connectors/slack';
const inputStyle = {
  background: 'var(--color-surface-subtle)',
  border: '1px solid var(--color-border)',
  color: 'var(--color-text)',
};

export function shareMessage(url: string): string {
  return [
    'Hi, please install the ChannelOps app in our Slack workspace, [workspace name]. You need to be a Slack workspace admin.',
    '',
    `1. Open this link: ${url}`,
    '2. Approve the app in Slack.',
    '',
    'You do not need a ChannelOps account. The link works once and for 7 days, so please do not forward it.',
  ].join('\n');
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Please try again.');

function EmailForm({ spaceId, onSent }: { spaceId: string | null | undefined; onSent: () => void }) {
  const [adminEmail, setAdminEmail] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [sending, setSending] = useState(false);
  const [state, setState] = useState<{ ok: boolean; text: string } | null>(null);

  const send = async () => {
    if (sending) return;
    setSending(true);
    setState(null);
    try {
      await req(`${BASE_PATH}/install-request`, {
        method: 'POST',
        body: JSON.stringify({
          adminEmail: adminEmail.trim(),
          workspaceName: workspaceName.trim() || undefined,
          spaceId: spaceId ?? undefined,
        }),
      });
      setState({ ok: true, text: 'Email sent.' });
      setAdminEmail('');
      setWorkspaceName('');
      onSent();
    } catch (e) {
      setState({ ok: false, text: messageOf(e) });
    }
    setSending(false);
  };

  return (
    <div className="space-y-2">
      <p className="text-sm text-slate-700">Or have us email the link to them.</p>
      <input
        className="w-full text-sm rounded-lg px-3 py-2"
        style={inputStyle}
        placeholder="Admin's email address"
        type="email"
        value={adminEmail}
        onChange={(e) => setAdminEmail(e.target.value)}
      />
      <input
        className="w-full text-sm rounded-lg px-3 py-2"
        style={inputStyle}
        placeholder="Workspace name (optional)"
        value={workspaceName}
        onChange={(e) => setWorkspaceName(e.target.value)}
      />
      <div className="flex items-center gap-3">
        <button
          className="px-4 py-2 rounded-lg text-sm font-semibold disabled:opacity-40"
          style={{ border: '1px solid var(--color-border)', color: 'var(--color-text)' }}
          disabled={sending || !adminEmail}
          onClick={() => void send()}
        >
          Send email
        </button>
        {state && (
          <span
            className={`text-xs ${state.ok ? 'text-green-700' : 'text-red-600'}`}
            role={state.ok ? 'status' : 'alert'}
          >
            {state.text}
          </span>
        )}
      </div>
    </div>
  );
}

export function SlackInstallHelp({ spaceId }: { spaceId?: string | null }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState('');
  const [waiting, setWaiting] = useState<WaitingLink[]>([]);

  const loadWaiting = useCallback(async () => {
    try {
      const r = await req<{ links: WaitingLink[] }>(`${BASE_PATH}/install-links?limit=20`);
      setWaiting(r.links);
    } catch {
      return;
    }
  }, []);

  useEffect(() => {
    if (open) void loadWaiting();
  }, [open, loadWaiting]);

  const makeLink = async () => {
    setWorking(true);
    setProblem('');
    setCopied(false);
    try {
      const made = await req<{ url: string }>(`${BASE_PATH}/install-links`, {
        method: 'POST',
        body: JSON.stringify({ spaceId: spaceId ?? undefined }),
      });
      setMessage(shareMessage(made.url));
      void loadWaiting();
    } catch (e) {
      setProblem(messageOf(e));
    }
    setWorking(false);
  };

  const copy = async () => {
    setProblem('');
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      setProblem('Your browser would not copy it. Select the message and copy it by hand.');
    }
  };

  const cancel = async (id: string) => {
    setProblem('');
    try {
      await req(`${BASE_PATH}/install-links/${id}`, { method: 'DELETE' });
      setWaiting((w) => w.filter((l) => l.id !== id));
    } catch (e) {
      setProblem(messageOf(e));
    }
  };

  return (
    <div
      className="rounded-xl"
      style={{
        background: 'var(--surface)',
        border: '1px solid var(--surface-border)',
        marginTop: -8,
        borderTop: 'none',
        borderRadius: '0 0 12px 12px',
        padding: '0 20px 4px',
      }}
    >
      <button
        className="text-xs text-slate-500 hover:text-slate-700 transition-colors py-2"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? '▾' : '▸'} Not a Slack admin? Get your admin to connect it
      </button>
      {open && (
        <div className="pb-4 space-y-4">
          <div className="space-y-2">
            <p className="text-sm text-slate-700">
              Make a link and send it to your Slack admin. They approve the app in Slack, with no ChannelOps login.
            </p>
            <button
              className="primary-btn px-4 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-40"
              disabled={working}
              onClick={() => void makeLink()}
            >
              {message ? 'Make another link' : 'Make link and message'}
            </button>
            {message && (
              <div className="space-y-2">
                <textarea
                  readOnly
                  rows={8}
                  aria-label="Message to send to your Slack admin"
                  className="w-full text-sm rounded-lg px-3 py-2"
                  style={inputStyle}
                  value={message}
                />
                <p className="text-xs text-slate-500">
                  Replace [workspace name] before you send. The link works once and for 7 days.
                </p>
                <button
                  className="text-sm font-semibold px-3 py-1.5 rounded-lg"
                  style={{ border: '1px solid var(--color-border)', color: 'var(--color-text)' }}
                  onClick={() => void copy()}
                >
                  {copied ? 'Copied' : 'Copy message'}
                </button>
              </div>
            )}
            {problem && (
              <p className="text-xs text-red-600" role="alert">
                {problem}
              </p>
            )}
          </div>

          {waiting.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-700">Links waiting to be used</p>
              <ul className="space-y-1">
                {waiting.map((l) => (
                  <li key={l.id} className="flex items-center gap-3 text-xs text-slate-600">
                    <span className="flex-1">
                      Made {shortDate(l.createdAt)}, works until {shortDate(l.expiresAt)}
                    </span>
                    <button className="text-red-600 hover:underline" onClick={() => void cancel(l.id)}>
                      Cancel
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <EmailForm spaceId={spaceId} onSent={() => void loadWaiting()} />
        </div>
      )}
    </div>
  );
}
