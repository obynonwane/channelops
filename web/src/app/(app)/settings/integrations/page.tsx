'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { connectors } from '../../../../lib/api';

async function connectWhatsApp(accountSid: string, authToken: string): Promise<void> {
  await connectors.whatsapp.connect({ accountSid, authToken });
}

const API_URL = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

type Connection = {
  id: string;
  platform: string;
  name: string;
  displayName: string | null;
  status: string;
  createdAt: string;
};

type ModalStep = 'idle' | 'setup' | 'dns' | 'done';

type DnsRecord = {
  type: string;
  name: string;
  value: string;
  purpose: string;
  verified: boolean;
};

const PLATFORM_ICON: Record<string, string> = {
  slack:       'S',
  discord:     'D',
  telegram:    'T',
  email:       '✉',
  whatsapp:    'W',
  sms:         '#',
  teams:       'M',
  google_chat: 'G',
  line:        'L',
  viber:       'V',
  mattermost:  'MM',
};

const PLATFORM_COLOR: Record<string, string> = {
  slack:       '#E01E5A',
  discord:     '#5865F2',
  telegram:    '#26A5E4',
  email:       '#C84000',
  whatsapp:    '#25D366',
  sms:         '#6B7280',
  teams:       '#6264A7',
  google_chat: '#0078D4',
  line:        '#06C755',
  viber:       '#7360F2',
  mattermost:  '#0058CC',
};

export default function IntegrationsPage() {
  const params = useSearchParams();
  const justConnected   = params.get('connected');
  const justConnectedId = params.get('id');

  const [slackConns,   setSlackConns]   = useState<Connection[]>([]);
  const [discordConns, setDiscordConns] = useState<Connection[]>([]);
  const [emailConns,   setEmailConns]   = useState<Connection[]>([]);
  const [syncing,  setSyncing]  = useState<string | null>(null);
  const [syncMsg,  setSyncMsg]  = useState<Record<string, string>>({});

  // Telegram
  const [telegramToken,   setTelegramToken]   = useState('');
  const [telegramLoading, setTelegramLoading] = useState(false);
  const [telegramError,   setTelegramError]   = useState('');
  const [telegramSuccess, setTelegramSuccess] = useState(false);

  // Email setup modal
  const [emailModal,       setEmailModal]       = useState<ModalStep>('idle');
  const [emailDomain,      setEmailDomain]      = useState('');
  const [emailFromName,    setEmailFromName]    = useState('');
  const [emailFromEmail,   setEmailFromEmail]   = useState('');
  const [emailConnId,      setEmailConnId]      = useState('');
  const [emailDnsRecords,  setEmailDnsRecords]  = useState<DnsRecord[]>([]);
  const [emailConnecting,  setEmailConnecting]  = useState(false);
  const [emailError,       setEmailError]       = useState('');

  // WhatsApp setup modal
  const [waModal,    setWaModal]    = useState(false);
  const [waSid,      setWaSid]      = useState('');
  const [waToken,    setWaToken]    = useState('');
  const [waStep,     setWaStep]     = useState(1);
  const [waConnecting, setWaConnecting] = useState(false);
  const [waError,    setWaError]    = useState('');

  useEffect(() => {
    connectors.slack.connections().then(r => setSlackConns(r.connections as Connection[])).catch(() => {});
    connectors.discord.connections().then(r => setDiscordConns(r.connections as Connection[])).catch(() => {});
    connectors.email.connections().then(r => setEmailConns(r.connections as Connection[])).catch(() => {});
  }, []);

  useEffect(() => {
    if (!justConnectedId) return;
    if (justConnected !== 'slack' && justConnected !== 'discord') return;
    setSyncing(justConnectedId);
    const syncFn = justConnected === 'slack' ? connectors.slack.sync : connectors.discord.sync;
    syncFn(justConnectedId)
      .then(() => {
        setSyncMsg(prev => ({ ...prev, [justConnectedId]: 'Channels synced' }));
        if (justConnected === 'slack') {
          connectors.slack.connections().then(r => setSlackConns(r.connections as Connection[])).catch(() => {});
        } else {
          connectors.discord.connections().then(r => setDiscordConns(r.connections as Connection[])).catch(() => {});
        }
      })
      .catch(err => setSyncMsg(prev => ({ ...prev, [justConnectedId]: String(err) })))
      .finally(() => setSyncing(null));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [justConnectedId]);

  async function handleSync(platform: 'slack' | 'discord', id: string) {
    setSyncing(id);
    const fn = platform === 'slack' ? connectors.slack.sync : connectors.discord.sync;
    try {
      await fn(id);
      setSyncMsg(prev => ({ ...prev, [id]: 'Synced' }));
    } catch (err) {
      setSyncMsg(prev => ({ ...prev, [id]: String(err) }));
    } finally {
      setSyncing(null);
    }
  }

  async function connectTelegram() {
    if (!telegramToken.trim()) return;
    setTelegramLoading(true);
    setTelegramError('');
    try {
      await connectors.telegram.connect(telegramToken.trim());
      setTelegramSuccess(true);
      setTelegramToken('');
    } catch (err) {
      setTelegramError(err instanceof Error ? err.message : 'Connection failed');
    } finally {
      setTelegramLoading(false);
    }
  }

  async function connectEmail() {
    if (!emailDomain.trim() || !emailFromName.trim() || !emailFromEmail.trim()) return;
    setEmailConnecting(true);
    setEmailError('');
    try {
      const { connectionId } = await connectors.email.connect({
        domain: emailDomain.trim(),
        fromName: emailFromName.trim(),
        fromEmail: emailFromEmail.trim(),
      });
      setEmailConnId(connectionId);
      const { records } = await connectors.email.dns(connectionId);
      setEmailDnsRecords(records);
      setEmailModal('dns');
    } catch (err) {
      setEmailError(err instanceof Error ? err.message : 'Connection failed');
    } finally {
      setEmailConnecting(false);
    }
  }

  function resetEmailModal() {
    setEmailModal('idle');
    setEmailDomain('');
    setEmailFromName('');
    setEmailFromEmail('');
    setEmailConnId('');
    setEmailDnsRecords([]);
    setEmailError('');
  }

  const inputCls = 'w-full px-3 py-2 rounded-lg text-sm bg-black/30 border border-white/10 text-white focus:outline-none focus:border-blue-500 transition-colors';

  return (
    <div className="p-8 max-w-3xl">
      <h1 className="text-2xl font-bold mb-2">Integrations</h1>
      <p className="text-slate-400 mb-8 text-sm">
        Connect messaging platforms and services to your workspace.
      </p>

      {justConnected && (
        <div
          className="rounded-xl px-4 py-3 mb-6 text-sm text-green-300"
          style={{ background: 'rgba(74,222,128,0.08)', border: '1px solid rgba(74,222,128,0.2)' }}
        >
          {justConnected.charAt(0).toUpperCase() + justConnected.slice(1)} connected. Syncing channels…
        </div>
      )}

      <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Connected platforms</h2>

      <div className="space-y-3 mb-8">
        {/* Slack */}
        <PlatformCard
          id="slack"
          name="Slack"
          desc="Connect a workspace. One OAuth install, every channel."
          connections={slackConns}
          connectHref={`${API_URL}/api/connectors/slack/install`}
          onSync={(id) => handleSync('slack', id)}
          syncing={syncing}
          syncMsg={syncMsg}
        />

        {/* Discord */}
        <PlatformCard
          id="discord"
          name="Discord"
          desc="Add the bot to a server to post in text channels."
          connections={discordConns}
          connectHref={`${API_URL}/api/connectors/discord/install`}
          onSync={(id) => handleSync('discord', id)}
          syncing={syncing}
          syncMsg={syncMsg}
        />

        {/* Telegram */}
        <div
          className="rounded-xl p-5"
          style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}
        >
          <div className="flex items-start gap-4">
            <PlatformDot id="telegram" />
            <div className="flex-1">
              <p className="font-semibold mb-0.5">Telegram</p>
              <p className="text-slate-400 text-sm">Paste your bot token from BotFather.</p>
              {telegramSuccess ? (
                <p className="text-green-400 text-sm mt-3">Bot connected successfully.</p>
              ) : (
                <div className="flex gap-2 mt-3">
                  <input
                    type="text"
                    value={telegramToken}
                    onChange={e => setTelegramToken(e.target.value)}
                    placeholder="123456:ABC-DEF..."
                    className={inputCls}
                    style={{ maxWidth: 320 }}
                  />
                  <button
                    onClick={connectTelegram}
                    disabled={telegramLoading || !telegramToken.trim()}
                    className="gradient-btn px-4 py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {telegramLoading ? '…' : 'Connect'}
                  </button>
                </div>
              )}
              {telegramError && <p className="text-red-400 text-sm mt-2">{telegramError}</p>}
            </div>
          </div>
        </div>

        {/* Email */}
        <div
          className="rounded-xl p-5"
          style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-4 flex-1">
              <PlatformDot id="email" />
              <div className="flex-1">
                <p className="font-semibold mb-0.5">Email</p>
                <p className="text-slate-400 text-sm">Send announcements to partner email addresses via your domain.</p>
                {emailConns.length > 0 && (
                  <div className="mt-3 space-y-1">
                    {emailConns.map(c => (
                      <div key={c.id} className="flex items-center gap-2 text-sm">
                        <span className="w-1.5 h-1.5 rounded-full bg-yellow-400 shrink-0" />
                        <span className="text-slate-300">{c.name}</span>
                        <span className="text-xs text-slate-500">DNS pending verification</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <button
              onClick={() => setEmailModal('setup')}
              className="shrink-0 gradient-btn px-4 py-2 rounded-lg text-sm font-semibold text-white"
            >
              {emailConns.length > 0 ? 'Add domain' : 'Connect'}
            </button>
          </div>
        </div>

        {/* WhatsApp */}
        <div
          className="rounded-xl p-5"
          style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              <PlatformDot id="whatsapp" />
              <div>
                <p className="font-semibold mb-0.5">WhatsApp</p>
                <p className="text-slate-400 text-sm">Send via WhatsApp Business API. Meta verification required.</p>
              </div>
            </div>
            <button
              onClick={() => { setWaModal(true); setWaStep(1); }}
              className="shrink-0 gradient-btn px-4 py-2 rounded-lg text-sm font-semibold text-white"
            >
              Connect
            </button>
          </div>
        </div>
      </div>

      <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">More platforms</h2>
      <div className="grid grid-cols-2 gap-3">
        {[
          { id: 'sms',         name: 'SMS',             desc: 'Text message delivery via Twilio. US 10DLC registration included.' },
          { id: 'teams',       name: 'Microsoft Teams', desc: 'Post to Teams channels via the Bot Framework.' },
          { id: 'google_chat', name: 'Google Chat',     desc: 'Send cards to Google Chat spaces.' },
          { id: 'line',        name: 'Line',            desc: 'Reach partners on Line via the Messaging API.' },
          { id: 'viber',       name: 'Viber',           desc: 'Send via Viber Business Messages.' },
          { id: 'mattermost',  name: 'Mattermost',      desc: 'Self-hosted Mattermost via REST API + webhook.' },
        ].map(p => (
          <div
            key={p.id}
            className="rounded-xl p-4 flex items-start gap-3"
            style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)', opacity: 0.7 }}
          >
            <PlatformDot id={p.id} size={28} />
            <div className="flex-1 min-w-0">
              <p className="font-medium text-sm mb-0.5">{p.name}</p>
              <p className="text-slate-500 text-xs leading-relaxed">{p.desc}</p>
              <span
                className="inline-block mt-2 text-xs px-2 py-0.5 rounded-full font-medium"
                style={{ background: 'rgba(100,116,139,0.15)', color: '#64748B' }}
              >
                Coming soon
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Email setup modal */}
      {emailModal !== 'idle' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center"
          style={{ background: 'rgba(0,0,0,0.7)' }}
          onClick={e => { if (e.target === e.currentTarget) resetEmailModal(); }}
        >
          <div
            className="rounded-2xl p-6 w-full max-w-lg"
            style={{ background: '#1A1D24', border: '1px solid rgba(255,255,255,0.1)' }}
          >
            <h2 className="text-lg font-bold mb-1">Connect Email</h2>

            {emailModal === 'setup' && (
              <>
                <p className="text-slate-400 text-sm mb-5">
                  Enter your sending domain. We'll generate DNS records to add deliverability.
                </p>
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1.5">Sending domain</label>
                    <input
                      type="text"
                      value={emailDomain}
                      onChange={e => setEmailDomain(e.target.value)}
                      placeholder="updates.acmecorp.com"
                      className={inputCls}
                    />
                    <p className="text-xs text-slate-500 mt-1">Partners will see email from @{emailDomain || 'yourdomain.com'}</p>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1.5">Sender name</label>
                    <input
                      type="text"
                      value={emailFromName}
                      onChange={e => setEmailFromName(e.target.value)}
                      placeholder="Acme Corp Operations"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1.5">From email address</label>
                    <input
                      type="email"
                      value={emailFromEmail}
                      onChange={e => setEmailFromEmail(e.target.value)}
                      placeholder={`ops@${emailDomain || 'yourdomain.com'}`}
                      className={inputCls}
                    />
                  </div>
                  {emailError && <p className="text-red-400 text-sm">{emailError}</p>}
                  <div className="flex gap-3 pt-2">
                    <button onClick={resetEmailModal} className="flex-1 py-2 rounded-lg text-sm text-slate-400 border border-white/10 hover:text-white transition-colors">
                      Cancel
                    </button>
                    <button
                      onClick={connectEmail}
                      disabled={emailConnecting || !emailDomain || !emailFromName || !emailFromEmail}
                      className="flex-1 gradient-btn py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {emailConnecting ? 'Connecting…' : 'Next — get DNS records →'}
                    </button>
                  </div>
                </div>
              </>
            )}

            {emailModal === 'dns' && (
              <>
                <p className="text-slate-400 text-sm mb-5">
                  Add these DNS records to <strong className="text-white">{emailDomain}</strong>. Changes can take up to 48 hours.
                </p>
                <div className="space-y-3 mb-5">
                  {emailDnsRecords.map((r, i) => (
                    <div
                      key={i}
                      className="rounded-lg p-3 text-xs"
                      style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span
                          className="px-1.5 py-0.5 rounded font-mono font-bold"
                          style={{ background: 'rgba(200,64,0,0.15)', color: '#C84000' }}
                        >
                          {r.type}
                        </span>
                        <span className="font-mono text-slate-300">{r.name}</span>
                        <span className="ml-auto text-slate-500">{r.purpose}</span>
                      </div>
                      <p className="font-mono text-slate-400 break-all">{r.value}</p>
                    </div>
                  ))}
                </div>
                <div
                  className="rounded-lg px-3 py-2.5 text-xs text-yellow-300 mb-5"
                  style={{ background: 'rgba(250,204,21,0.08)', border: '1px solid rgba(250,204,21,0.2)' }}
                >
                  We'll check verification automatically. You can start using the domain once all records are detected.
                </div>
                <div className="flex gap-3">
                  <button onClick={resetEmailModal} className="flex-1 py-2 rounded-lg text-sm text-slate-400 border border-white/10 hover:text-white transition-colors">
                    Done for now
                  </button>
                  <button
                    onClick={async () => {
                      if (!emailConnId) return;
                      await connectors.email.verify(emailConnId).catch(() => {});
                      setEmailConns(prev => [...prev, { id: emailConnId, platform: 'email', name: emailDomain, displayName: emailDomain, status: 'pending', createdAt: new Date().toISOString() }]);
                      resetEmailModal();
                    }}
                    className="flex-1 gradient-btn py-2 rounded-lg text-sm font-semibold text-white"
                  >
                    Check DNS records
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* WhatsApp setup modal */}
      {waModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center"
          style={{ background: 'rgba(0,0,0,0.7)' }}
          onClick={e => { if (e.target === e.currentTarget) setWaModal(false); }}
        >
          <div
            className="rounded-2xl p-6 w-full max-w-lg"
            style={{ background: '#1A1D24', border: '1px solid rgba(255,255,255,0.1)' }}
          >
            <h2 className="text-lg font-bold mb-1">Connect WhatsApp</h2>

            {waStep === 1 && (
              <>
                <p className="text-slate-400 text-sm mb-5">
                  WhatsApp Business API via Twilio. You'll need a Twilio account with WhatsApp enabled.
                </p>
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1.5">Twilio Account SID</label>
                    <input
                      type="text"
                      value={waSid}
                      onChange={e => setWaSid(e.target.value)}
                      placeholder="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1.5">Twilio Auth Token</label>
                    <input
                      type="password"
                      value={waToken}
                      onChange={e => setWaToken(e.target.value)}
                      placeholder="••••••••••••••••••••"
                      className={inputCls}
                    />
                  </div>
                  <div
                    className="rounded-lg px-3 py-2.5 text-xs text-slate-400"
                    style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}
                  >
                    <p className="font-medium text-slate-300 mb-1">Virtual WhatsApp number included</p>
                    <p>We'll provision a dedicated WhatsApp number via Twilio for $2/mo. Your partners will see your organisation name, not "ChannelOps".</p>
                  </div>
                  {waError && <p className="text-red-400 text-sm">{waError}</p>}
                  <div className="flex gap-3 pt-2">
                    <button onClick={() => setWaModal(false)} className="flex-1 py-2 rounded-lg text-sm text-slate-400 border border-white/10 hover:text-white transition-colors">
                      Cancel
                    </button>
                    <button
                      onClick={async () => {
                        setWaConnecting(true);
                        setWaError('');
                        try {
                          await connectWhatsApp(waSid, waToken);
                          setWaStep(2);
                        } catch (err) {
                          setWaError(err instanceof Error ? err.message : 'Connection failed');
                        } finally {
                          setWaConnecting(false);
                        }
                      }}
                      disabled={waConnecting || !waSid || !waToken}
                      className="flex-1 gradient-btn py-2 rounded-lg text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {waConnecting ? 'Connecting…' : 'Next →'}
                    </button>
                  </div>
                </div>
              </>
            )}

            {waStep === 2 && (
              <>
                <p className="text-slate-400 text-sm mb-5">
                  Meta Business verification is required before sending. This typically takes 1–3 days.
                </p>
                <div
                  className="rounded-lg p-4 mb-5"
                  style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}
                >
                  <div className="flex items-center gap-3 mb-3">
                    <span className="w-2 h-2 rounded-full bg-yellow-400 shrink-0" />
                    <span className="text-sm text-slate-300">Meta Business verification — Pending</span>
                  </div>
                  <div className="flex items-center gap-3 mb-3">
                    <span className="w-2 h-2 rounded-full bg-slate-600 shrink-0" />
                    <span className="text-sm text-slate-500">WhatsApp number provisioning — Waiting</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-2 h-2 rounded-full bg-slate-600 shrink-0" />
                    <span className="text-sm text-slate-500">First message template approved — Waiting</span>
                  </div>
                </div>
                <p className="text-xs text-slate-500 mb-5">
                  While you wait, connect Telegram or Discord to start sending immediately.
                </p>
                <div className="flex gap-3">
                  <button onClick={() => setWaStep(1)} className="flex-1 py-2 rounded-lg text-sm text-slate-400 border border-white/10 hover:text-white transition-colors">
                    ← Back
                  </button>
                  <button
                    onClick={() => setWaModal(false)}
                    className="flex-1 gradient-btn py-2 rounded-lg text-sm font-semibold text-white"
                  >
                    Save & check status later
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function PlatformDot({ id, size = 32 }: { id: string; size?: number }) {
  return (
    <div
      className="shrink-0 flex items-center justify-center rounded-lg text-white font-bold"
      style={{
        width: size,
        height: size,
        background: PLATFORM_COLOR[id] ?? '#6B7280',
        fontSize: size * 0.38,
      }}
    >
      {PLATFORM_ICON[id] ?? id[0]?.toUpperCase()}
    </div>
  );
}

type PlatformCardProps = {
  id: string;
  name: string;
  desc: string;
  connections: Connection[];
  connectHref: string;
  onSync: (id: string) => void;
  syncing: string | null;
  syncMsg: Record<string, string>;
};

function PlatformCard({ id, name, desc, connections, connectHref, onSync, syncing, syncMsg }: PlatformCardProps) {
  return (
    <div
      className="rounded-xl p-5"
      style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <PlatformDot id={id} />
          <div>
            <p className="font-semibold mb-0.5">{name}</p>
            <p className="text-slate-400 text-sm">{desc}</p>
          </div>
        </div>
        <a
          href={connectHref}
          className="shrink-0 gradient-btn px-4 py-2 rounded-lg text-sm font-semibold text-white"
        >
          {connections.length > 0 ? 'Add another' : 'Connect'}
        </a>
      </div>
      {connections.length > 0 && (
        <div className="mt-4 space-y-2">
          {connections.map(conn => (
            <div
              key={conn.id}
              className="flex items-center gap-3 text-sm"
              style={{ borderTop: '1px solid var(--surface-border)', paddingTop: '0.75rem' }}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-green-400 shrink-0" />
              <span className="text-slate-300 flex-1">{conn.displayName ?? conn.name}</span>
              {syncMsg[conn.id] && <span className="text-xs text-slate-500">{syncMsg[conn.id]}</span>}
              <button
                onClick={() => onSync(conn.id)}
                disabled={syncing === conn.id}
                className="text-xs text-slate-500 hover:text-white transition-colors disabled:opacity-40"
              >
                {syncing === conn.id ? 'Syncing…' : 'Sync channels'}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
