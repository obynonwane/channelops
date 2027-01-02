'use client';

import Link from 'next/link';
import { useState, useEffect, useRef } from 'react';
import { SUPPORT_EMAIL } from '@/lib/support-email';
import NoticePanel from './notice-panel';

const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';

const VERTICALS = [
  'AUTOMOTIVE',
  'BEAUTY',
  'CLOTHING',
  'EDUCATION',
  'ENTERTAINMENT',
  'FINANCE',
  'FOOD_AND_GROCERY',
  'GOVERNMENT',
  'HEALTH',
  'HOTEL',
  'NONPROFIT',
  'PROFESSIONAL_SERVICES',
  'RETAIL',
  'TRAVEL',
  'OTHER',
];

const LANGUAGES = [
  { code: 'en_US', label: 'English (US)' },
  { code: 'en_GB', label: 'English (UK)' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'pt_BR', label: 'Portuguese (Brazil)' },
  { code: 'ar', label: 'Arabic' },
  { code: 'ja', label: 'Japanese' },
  { code: 'zh_CN', label: 'Chinese (Simplified)' },
];

type Template = {
  id: string;
  templateName: string;
  status: string;
  category: string;
  language: string;
  bodyText: string;
  headerText?: string;
  footerText?: string;
  rejectionReason?: string;
  createdAt: string;
};

type Connection = { id: string; name: string; hasAccountId: boolean };

const STATUS_COLOR: Record<string, string> = {
  APPROVED: '#10b981',
  PENDING: '#f59e0b',
  REJECTED: '#ef4444',
  PAUSED: '#6b7280',
};

export default function WhatsAppTemplatesPage() {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [selectedConn, setSelectedConn] = useState('');
  const [templates, setTemplates] = useState<Template[]>([]);
  const [filter, setFilter] = useState<'ALL' | 'APPROVED' | 'PENDING' | 'REJECTED'>('ALL');
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);

  // Profile state
  const [profileTab, setProfileTab] = useState<'templates' | 'profile' | 'migration'>('templates');
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null);
  const [profileForm, setProfileForm] = useState({
    about: '',
    description: '',
    email: '',
    address: '',
    websites: ['', ''],
    vertical: '',
  });
  const [profileSaving, setProfileSaving] = useState(false);

  // New template modal
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({
    name: '',
    category: 'MARKETING',
    language: 'en_US',
    headerText: '',
    bodyText: '',
    footerText: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadConnections = () =>
    fetch(`${BASE}/api/connectors/whatsapp/connections`, { credentials: 'include' })
      .then((r) => r.json())
      .then((d: { connections?: Array<{ id: string; name: string; meta?: { wabaId?: string } }> }) => {
        const conns = (d.connections ?? []).map((c) => ({ id: c.id, name: c.name, hasAccountId: !!c.meta?.wabaId }));
        setConnections(conns);
        setSelectedConn((current) => current || conns[0]?.id || '');
      })
      .catch(() => {});

  const [templatesLoaded, setTemplatesLoaded] = useState(false);
  const loadTemplates = () => {
    const forConn = selectedConn;
    return fetch(`${BASE}/api/whatsapp/${forConn}/templates`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('templates'))))
      .then((d: { templates?: Template[] }) => {
        if (forConn !== selectedConnRef.current) return;
        setTemplates(d.templates ?? []);
        setTemplatesLoaded(true);
      })
      .catch(() => {});
  };
  const selectedConnRef = useRef('');
  selectedConnRef.current = selectedConn;

  useEffect(() => {
    void loadConnections();
  }, []);

  const waitingForApproval = templates.some((t) => t.status === 'PENDING');
  useEffect(() => {
    if (!selectedConn || !waitingForApproval) return;
    const timer = setInterval(() => void loadTemplates(), 15_000);
    return () => clearInterval(timer);
  }, [selectedConn, waitingForApproval]);

  useEffect(() => {
    if (!selectedConn) return;
    setLoading(true);
    setTemplates([]);
    setTemplatesLoaded(false);
    void loadTemplates().finally(() => setLoading(false));
  }, [selectedConn]);

  const loadProfile = () => {
    if (!selectedConn) return;
    fetch(`${BASE}/api/whatsapp/${selectedConn}/profile`)
      .then((r) => r.json())
      .then((d: { profile?: Record<string, unknown> }) => {
        const p = d.profile ?? {};
        setProfile(p);
        setProfileForm({
          about: String(p['about'] ?? ''),
          description: String(p['description'] ?? ''),
          email: String(p['email'] ?? ''),
          address: String(p['address'] ?? ''),
          websites: [(p['websites'] as string[])?.[0] ?? '', (p['websites'] as string[])?.[1] ?? ''],
          vertical: String(p['vertical'] ?? ''),
        });
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (profileTab === 'profile') loadProfile();
  }, [profileTab, selectedConn]);

  const handleSync = async () => {
    setSyncing(true);
    await fetch(`${BASE}/api/whatsapp/${selectedConn}/templates/sync`, { method: 'POST' });
    const d = (await (await fetch(`${BASE}/api/whatsapp/${selectedConn}/templates`)).json()) as {
      templates?: Template[];
    };
    setTemplates(d.templates ?? []);
    setSyncing(false);
  };

  const handleSubmit = async () => {
    setError('');
    if (!form.name || !form.bodyText) {
      setError('Name and message body are required.');
      return;
    }
    if (!/^[a-z0-9_]+$/.test(form.name)) {
      setError('Name must be lowercase letters, numbers, and underscores only.');
      return;
    }
    setSubmitting(true);
    try {
      const r = await fetch(`${BASE}/api/whatsapp/${selectedConn}/templates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name,
          category: form.category,
          language: form.language,
          ...(form.headerText ? { headerText: form.headerText } : {}),
          bodyText: form.bodyText,
          ...(form.footerText ? { footerText: form.footerText } : {}),
        }),
      });
      const data = (await r.json()) as { template?: Template; error?: string };
      if (data.error) {
        setError(data.error);
        return;
      }
      if (data.template) setTemplates((prev) => [data.template!, ...prev]);
      setShowModal(false);
      setForm({ name: '', category: 'MARKETING', language: 'en_US', headerText: '', bodyText: '', footerText: '' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this template? It will also be removed from WhatsApp if it has been submitted.')) return;
    await fetch(`${BASE}/api/whatsapp/${selectedConn}/templates/${id}`, { method: 'DELETE' });
    setTemplates((prev) => prev.filter((t) => t.id !== id));
  };

  const handleProfileSave = async () => {
    setProfileSaving(true);
    const websites = profileForm.websites.filter(Boolean);
    await fetch(`${BASE}/api/whatsapp/${selectedConn}/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...profileForm, websites }),
    });
    setProfileSaving(false);
    loadProfile();
  };

  const rejectedCount = templates.filter((t) => t.status === 'REJECTED').length;
  const filtered = filter === 'ALL' ? templates : templates.filter((t) => t.status === filter);

  const card: React.CSSProperties = {
    background: '#fff',
    border: '1px solid #E5E3DF',
    borderRadius: 8,
    padding: '1.5rem',
    marginBottom: '1rem',
  };
  const badge = (status: string) =>
    ({
      display: 'inline-block',
      padding: '2px 10px',
      borderRadius: 20,
      fontSize: 11,
      fontWeight: 700,
      background: (STATUS_COLOR[status] ?? '#6b7280') + '22',
      color: STATUS_COLOR[status] ?? '#6b7280',
    }) as React.CSSProperties;

  if (connections.length === 0) {
    return (
      <div>
        <h1 style={{ fontSize: 22, fontWeight: 600, color: '#0F0E0C', margin: '0 0 0.5rem' }}>
          WhatsApp Message Templates
        </h1>
        <p style={{ color: '#6B7280' }}>
          No WhatsApp connections found. Connect a WhatsApp number in{' '}
          <Link href="/settings/integrations" style={{ color: 'var(--color-brand)' }}>
            Integrations
          </Link>{' '}
          first.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '1.5rem',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 600, color: '#0F0E0C', margin: 0 }}>
            WhatsApp Templates &amp; Profile
          </h1>
          <p style={{ color: '#6B7280', margin: '4px 0 0', fontSize: 14 }}>
            Manage message templates for when partners haven't messaged you in 24 hours, and update your business
            profile.
          </p>
        </div>
        {connections.length > 1 && (
          <select
            value={selectedConn}
            onChange={(e) => setSelectedConn(e.target.value)}
            style={{ padding: '6px 12px', border: '1px solid #E5E3DF', borderRadius: 6, fontSize: 14 }}
          >
            {connections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Tabs */}
      <div
        style={{
          display: 'flex',
          gap: 0,
          border: '1px solid #E5E3DF',
          borderRadius: 6,
          overflow: 'hidden',
          marginBottom: '1.5rem',
          width: 'fit-content',
        }}
      >
        {(['templates', 'profile', 'migration'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setProfileTab(tab)}
            style={{
              padding: '7px 20px',
              background: profileTab === tab ? '#0F0E0C' : '#fff',
              color: profileTab === tab ? '#fff' : '#374151',
              border: 'none',
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            {tab === 'templates' ? 'Message Templates' : tab === 'profile' ? 'Business Profile' : 'Number Migration'}
          </button>
        ))}
      </div>

      {profileTab === 'templates' && (
        <>
          {selectedConn && templatesLoaded && (
            <NoticePanel
              base={BASE}
              connectionId={selectedConn}
              hasAccountId={connections.find((c) => c.id === selectedConn)?.hasAccountId ?? false}
              hasNotice={templates.some(
                (t) => t.templateName === 'channelops_announcement_notice' && t.status !== 'REJECTED',
              )}
              onChanged={() => {
                void loadConnections();
                void loadTemplates();
              }}
            />
          )}
          {rejectedCount > 0 && (
            <div
              style={{
                background: '#FEF2F2',
                border: '1px solid #FCA5A5',
                borderRadius: 8,
                padding: '12px 16px',
                marginBottom: '1rem',
                color: '#DC2626',
                fontSize: 14,
              }}
            >
              ⚠️ {rejectedCount} template{rejectedCount > 1 ? 's were' : ' was'} rejected by WhatsApp. Review below and
              resubmit with corrections.
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, marginBottom: '1rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 0, border: '1px solid #E5E3DF', borderRadius: 6, overflow: 'hidden' }}>
              {(['ALL', 'APPROVED', 'PENDING', 'REJECTED'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  style={{
                    padding: '6px 14px',
                    background: filter === f ? '#0F0E0C' : '#fff',
                    color: filter === f ? '#fff' : '#374151',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 12,
                  }}
                >
                  {f}
                </button>
              ))}
            </div>
            <button
              onClick={handleSync}
              disabled={syncing}
              style={{
                padding: '6px 14px',
                border: '1px solid #E5E3DF',
                borderRadius: 6,
                background: '#fff',
                fontSize: 13,
                cursor: 'pointer',
                color: '#374151',
              }}
            >
              {syncing ? 'Syncing…' : '↻ Sync from WhatsApp'}
            </button>
            <button
              onClick={() => setShowModal(true)}
              style={{
                padding: '6px 16px',
                background: 'var(--color-brand-ink)',
                color: '#fff',
                border: 'none',
                borderRadius: 6,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                marginLeft: 'auto',
              }}
            >
              + Submit new template
            </button>
          </div>

          {loading ? (
            <div style={{ textAlign: 'center', padding: '3rem', color: '#6B7280' }}>Loading…</div>
          ) : filtered.length === 0 ? (
            <div style={{ ...card, textAlign: 'center', padding: '3rem' }}>
              <div style={{ fontSize: 32, marginBottom: 12 }}>📋</div>
              <div style={{ fontWeight: 600, color: '#0F0E0C', marginBottom: 6 }}>No templates yet</div>
              <div style={{ color: '#6B7280', fontSize: 14, marginBottom: 16 }}>
                WhatsApp requires pre-approved templates to message partners who haven't contacted you in 24 hours.
              </div>
              <button
                onClick={() => setShowModal(true)}
                style={{
                  padding: '8px 20px',
                  background: 'var(--color-brand-ink)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 6,
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Submit your first template
              </button>
            </div>
          ) : (
            filtered.map((t) => (
              <div key={t.id} style={card}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <code style={{ fontSize: 13, fontWeight: 600, color: '#0F0E0C' }}>{t.templateName}</code>
                      <span style={badge(t.status)}>{t.status}</span>
                      <span style={{ ...badge('CATEGORY'), background: '#F3F4F6', color: '#374151' }}>
                        {t.category}
                      </span>
                      <span style={{ fontSize: 11, color: '#9CA3AF' }}>{t.language}</span>
                    </div>
                    {t.headerText && (
                      <div style={{ fontSize: 12, color: '#6B7280', marginBottom: 4 }}>Header: {t.headerText}</div>
                    )}
                    <div style={{ fontSize: 14, color: '#0F0E0C', lineHeight: 1.5, marginBottom: 4 }}>{t.bodyText}</div>
                    {t.footerText && <div style={{ fontSize: 12, color: '#9CA3AF' }}>{t.footerText}</div>}
                    {t.rejectionReason && (
                      <div
                        style={{
                          marginTop: 8,
                          fontSize: 12,
                          color: '#DC2626',
                          background: '#FEF2F2',
                          borderRadius: 4,
                          padding: '4px 8px',
                        }}
                      >
                        Rejected: {t.rejectionReason}
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => handleDelete(t.id)}
                    style={{
                      background: 'none',
                      border: '1px solid #E5E3DF',
                      borderRadius: 4,
                      padding: '4px 12px',
                      fontSize: 12,
                      color: '#6B7280',
                      cursor: 'pointer',
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </>
      )}

      {profileTab === 'profile' && (
        <div style={card}>
          <h2 style={{ fontSize: 16, fontWeight: 600, color: '#0F0E0C', margin: '0 0 1rem' }}>Business Profile</h2>
          <p style={{ fontSize: 13, color: '#6B7280', margin: '0 0 1.5rem' }}>
            This information appears on your WhatsApp Business profile visible to partners.
          </p>
          {[
            { label: 'About', key: 'about', max: 139, hint: 'Short status shown on your profile (max 139 chars)' },
            {
              label: 'Description',
              key: 'description',
              max: 512,
              hint: 'Longer description of your business (max 512 chars)',
            },
            { label: 'Email', key: 'email', max: 254, hint: 'Business contact email' },
            { label: 'Address', key: 'address', max: 256, hint: 'Physical business address' },
          ].map(({ label, key, max, hint }) => (
            <div key={key} style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 4 }}>
                {label}
              </label>
              <p style={{ fontSize: 11, color: '#9CA3AF', margin: '0 0 4px' }}>{hint}</p>
              <input
                value={profileForm[key as keyof typeof profileForm] as string}
                onChange={(e) => setProfileForm((p) => ({ ...p, [key]: e.target.value }))}
                maxLength={max}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  border: '1px solid #E5E3DF',
                  borderRadius: 6,
                  fontSize: 14,
                  boxSizing: 'border-box',
                }}
              />
            </div>
          ))}
          <div style={{ marginBottom: '1rem' }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 4 }}>
              Websites (up to 2)
            </label>
            {[0, 1].map((i) => (
              <input
                key={i}
                value={profileForm.websites[i]}
                onChange={(e) =>
                  setProfileForm((p) => {
                    const w = [...p.websites];
                    w[i] = e.target.value;
                    return { ...p, websites: w };
                  })
                }
                placeholder={`https://example.com${i > 0 ? '/page' : ''}`}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  border: '1px solid #E5E3DF',
                  borderRadius: 6,
                  fontSize: 14,
                  boxSizing: 'border-box',
                  marginBottom: 6,
                }}
              />
            ))}
          </div>
          <div style={{ marginBottom: '1.5rem' }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 4 }}>
              Business Category
            </label>
            <select
              value={profileForm.vertical}
              onChange={(e) => setProfileForm((p) => ({ ...p, vertical: e.target.value }))}
              style={{ width: '100%', padding: '8px 12px', border: '1px solid #E5E3DF', borderRadius: 6, fontSize: 14 }}
            >
              <option value="">Select a category…</option>
              {VERTICALS.map((v) => (
                <option key={v} value={v}>
                  {v.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </div>
          <button
            onClick={handleProfileSave}
            disabled={profileSaving}
            style={{
              padding: '8px 20px',
              background: 'var(--color-brand-ink)',
              color: '#fff',
              border: 'none',
              borderRadius: 6,
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {profileSaving ? 'Saving…' : 'Save profile'}
          </button>
        </div>
      )}

      {profileTab === 'migration' && (
        <div style={card}>
          <h2 style={{ fontSize: 16, fontWeight: 600, color: '#0F0E0C', margin: '0 0 0.5rem' }}>
            Number Migration Guide
          </h2>
          <p style={{ fontSize: 13, color: '#6B7280', margin: '0 0 1.5rem' }}>
            Migrating a WhatsApp Business number to Sako requires coordination with Meta and takes 5–15 days.
          </p>

          {[
            {
              step: '1',
              title: 'Verify you own the number',
              body: 'The phone number must be under your control. Numbers registered with another WhatsApp Business API provider need to be released first.',
            },
            {
              step: '2',
              title: 'Export your message history (optional)',
              body: 'WhatsApp does not transfer message history between providers. Download a backup from your current provider before migrating.',
            },
            {
              step: '3',
              title: 'Delete the number from your current provider',
              body: "Log in to your current BSP's dashboard and remove the WhatsApp number. The number enters a cooldown period of up to 30 days — you cannot reuse it immediately on another provider.",
            },
            {
              step: '4',
              title: 'Register with Meta via Sako',
              body: 'Once the cooldown expires, go to Settings → Integrations and click Connect WhatsApp. Enter your Twilio credentials and your phone number. Meta will verify ownership via OTP.',
            },
            {
              step: '5',
              title: 'Notify your partners',
              body: 'Send an announcement via another channel (email or Telegram) telling partners your WhatsApp number is the same but may need to be saved again as a new contact.',
            },
            {
              step: '6',
              title: 'Resubmit templates',
              body: 'Message templates are not transferred. Recreate and resubmit them on the Message Templates tab. Allow 24–48 hours for Meta approval.',
            },
          ].map(({ step, title, body }) => (
            <div key={step} style={{ display: 'flex', gap: 16, marginBottom: '1.25rem' }}>
              <div
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: '50%',
                  background: '#0F0E0C',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 13,
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                {step}
              </div>
              <div>
                <p style={{ fontSize: 14, fontWeight: 600, color: '#0F0E0C', margin: '2px 0 4px' }}>{title}</p>
                <p style={{ fontSize: 13, color: '#6B7280', margin: 0 }}>{body}</p>
              </div>
            </div>
          ))}

          <div
            style={{
              background: '#FEF3C7',
              border: '1px solid #FCD34D',
              borderRadius: 8,
              padding: '12px 16px',
              marginTop: '0.5rem',
            }}
          >
            <p style={{ fontSize: 13, color: '#92400E', margin: 0 }}>
              <strong>Need help?</strong> Number migration is complex. Contact your account manager or{' '}
              <a href={`mailto:${SUPPORT_EMAIL}`} style={{ color: 'var(--color-brand)' }}>
                {SUPPORT_EMAIL}
              </a>{' '}
              and we'll walk you through it step by step.
            </p>
          </div>
        </div>
      )}

      {/* Submit modal */}
      {showModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.4)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: 12,
              width: '100%',
              maxWidth: 520,
              padding: '1.5rem',
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
          >
            <h2 style={{ margin: '0 0 0.25rem', fontSize: 18, fontWeight: 600 }}>Submit new template</h2>
            <p style={{ color: '#6B7280', fontSize: 13, margin: '0 0 1.25rem' }}>
              WhatsApp reviews templates within 24–48 hours. Use approved templates to reach partners outside the
              24-hour messaging window.
            </p>

            {error && (
              <div
                style={{
                  background: '#FEF2F2',
                  color: '#DC2626',
                  borderRadius: 6,
                  padding: '8px 12px',
                  marginBottom: 12,
                  fontSize: 13,
                }}
              >
                {error}
              </div>
            )}

            {[
              {
                label: 'Template name',
                key: 'name',
                hint: 'Lowercase, underscores only (e.g. weekly_update_reminder)',
                placeholder: 'weekly_update_reminder',
              },
            ].map(({ label, key, hint, placeholder }) => (
              <div key={key} style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 4 }}>
                  {label} *
                </label>
                <p style={{ fontSize: 11, color: '#9CA3AF', margin: '0 0 4px' }}>{hint}</p>
                <input
                  value={form[key as keyof typeof form]}
                  onChange={(e) => setForm((p) => ({ ...p, [key]: e.target.value }))}
                  placeholder={placeholder}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    border: '1px solid #E5E3DF',
                    borderRadius: 6,
                    fontSize: 14,
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            ))}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 4 }}>
                  Category
                </label>
                <select
                  value={form.category}
                  onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    border: '1px solid #E5E3DF',
                    borderRadius: 6,
                    fontSize: 14,
                  }}
                >
                  <option value="MARKETING">Marketing</option>
                  <option value="UTILITY">Utility</option>
                  <option value="AUTHENTICATION">Authentication</option>
                </select>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 4 }}>
                  Language
                </label>
                <select
                  value={form.language}
                  onChange={(e) => setForm((p) => ({ ...p, language: e.target.value }))}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    border: '1px solid #E5E3DF',
                    borderRadius: 6,
                    fontSize: 14,
                  }}
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 4 }}>
                Header text <span style={{ fontWeight: 400, color: '#9CA3AF' }}>(optional, max 60 chars)</span>
              </label>
              <input
                value={form.headerText}
                onChange={(e) => setForm((p) => ({ ...p, headerText: e.target.value }))}
                maxLength={60}
                placeholder="IMPORTANT NOTICE"
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  border: '1px solid #E5E3DF',
                  borderRadius: 6,
                  fontSize: 14,
                  boxSizing: 'border-box',
                }}
              />
            </div>

            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 4 }}>
                Message body *
              </label>
              <p style={{ fontSize: 11, color: '#9CA3AF', margin: '0 0 4px' }}>
                Use {'{{1}}'} for the first variable, {'{{2}}'} for the second, etc.
              </p>
              <textarea
                value={form.bodyText}
                onChange={(e) => setForm((p) => ({ ...p, bodyText: e.target.value }))}
                rows={4}
                placeholder="Hello {{1}}, this is a reminder about your upcoming deadline on {{2}}."
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  border: '1px solid #E5E3DF',
                  borderRadius: 6,
                  fontSize: 14,
                  boxSizing: 'border-box',
                  resize: 'vertical',
                }}
              />
            </div>

            <div style={{ marginBottom: '1.5rem' }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 4 }}>
                Footer text <span style={{ fontWeight: 400, color: '#9CA3AF' }}>(optional, max 60 chars)</span>
              </label>
              <input
                value={form.footerText}
                onChange={(e) => setForm((p) => ({ ...p, footerText: e.target.value }))}
                maxLength={60}
                placeholder="Reply STOP to unsubscribe"
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  border: '1px solid #E5E3DF',
                  borderRadius: 6,
                  fontSize: 14,
                  boxSizing: 'border-box',
                }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                onClick={() => {
                  setShowModal(false);
                  setError('');
                }}
                style={{
                  padding: '8px 16px',
                  border: '1px solid #E5E3DF',
                  borderRadius: 6,
                  background: '#fff',
                  fontSize: 14,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleSubmit}
                disabled={submitting}
                style={{
                  padding: '8px 20px',
                  background: 'var(--color-brand-ink)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 6,
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {submitting ? 'Submitting…' : 'Submit to WhatsApp'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
