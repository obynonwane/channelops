'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  partners as partnersApi,
  customFields as customFieldsApi,
  fieldDefinitions as fieldDefsApi,
  designatedContacts as contactsApi,
  type PartnerDetail,
  type CustomFieldValue,
  type DesignatedContact,
  type FieldDefinition,
} from '../../../../lib/api';
import { PageContainer } from '../../../../components/PageContainer';
import { PartnerLinks } from '../../../../components/PartnerLinks';
import { useRunRights } from '../../../../lib/use-can-run-space';

type Tab = 'overview' | 'custom-fields' | 'contacts';

const PLATFORM_LABELS: Record<string, string> = {
  slack: 'Slack',
  telegram: 'Telegram',
  whatsapp: 'WhatsApp',
  email: 'Email',
  sms: 'SMS',
  teams: 'Teams',
  discord: 'Discord',
};

// ── Custom Fields Tab ────────────────────────────────────────────────────────

function FieldInput({
  def,
  value,
  canRun,
  inp,
  onChange,
}: {
  def: FieldDefinition;
  value: string;
  canRun: boolean;
  inp: React.CSSProperties;
  onChange: (value: string) => void;
}) {
  if (!canRun) {
    const shown = def.fieldType === 'boolean' && value ? (value === 'true' ? 'Yes' : 'No') : value;
    return <div style={{ ...inp, border: 'none', padding: '7px 0' }}>{shown || 'Not set'}</div>;
  }
  if (def.fieldType === 'boolean') {
    return (
      <select value={value} onChange={(e) => onChange(e.target.value)} style={{ ...inp, maxWidth: 160 }}>
        <option value="">— not set —</option>
        <option value="true">Yes</option>
        <option value="false">No</option>
      </select>
    );
  }
  return (
    <input
      type={def.fieldType === 'number' ? 'number' : def.fieldType === 'date' ? 'date' : 'text'}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={`Enter ${def.label.toLowerCase()}`}
      style={inp}
    />
  );
}

function CustomFieldsTab({ partnerId, spaceId, canRun }: { partnerId: string; spaceId: string; canRun: boolean }) {
  const [defs, setDefs] = useState<FieldDefinition[]>([]);
  const [values, setValues] = useState<Record<string, string | null>>({});
  const [editing, setEditing] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!spaceId) return;
    Promise.all([fieldDefsApi.list(spaceId), customFieldsApi.list(partnerId)])
      .then(([defsRes, valsRes]) => {
        const defList = (defsRes as unknown as { fieldDefinitions: FieldDefinition[] }).fieldDefinitions ?? [];
        setDefs(defList);
        const valMap: Record<string, string | null> = {};
        ((valsRes as unknown as { customFields: CustomFieldValue[] }).customFields ?? []).forEach((cf) => {
          valMap[cf.fieldDefId] = cf.value;
        });
        setValues(valMap);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [partnerId, spaceId]);

  async function saveField(def: FieldDefinition) {
    setSaving((prev) => ({ ...prev, [def.id]: true }));
    try {
      const val = editing[def.id] ?? values[def.id] ?? null;
      await customFieldsApi.upsert(partnerId, def.id, val);
      setValues((prev) => ({ ...prev, [def.id]: val }));
      setEditing((prev) => {
        const n = { ...prev };
        delete n[def.id];
        return n;
      });
    } finally {
      setSaving((prev) => {
        const n = { ...prev };
        delete n[def.id];
        return n;
      });
    }
  }

  if (loading)
    return <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--color-text-secondary)' }}>Loading…</div>;

  if (defs.length === 0) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--color-text-secondary)' }}>
        <div style={{ fontSize: 32, marginBottom: 12 }}>𝄜</div>
        <p style={{ margin: 0, fontWeight: 500 }}>No custom fields defined</p>
        {canRun && (
          <p style={{ margin: '8px 0 0', fontSize: 13 }}>
            Define custom fields in Settings → Custom Fields to track partner-specific data.
          </p>
        )}
      </div>
    );
  }

  const inp: React.CSSProperties = {
    width: '100%',
    padding: '7px 10px',
    border: '1px solid var(--color-border)',
    borderRadius: 6,
    fontSize: 14,
    background: 'var(--color-surface)',
    color: 'var(--color-text)',
    boxSizing: 'border-box',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {defs.map((def) => {
        const current = editing[def.id] !== undefined ? editing[def.id] : (values[def.id] ?? '');
        const isDirty = editing[def.id] !== undefined;
        return (
          <div
            key={def.id}
            style={{
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: 8,
              padding: '14px 16px',
            }}
          >
            <label
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--color-text-secondary)',
                display: 'block',
                marginBottom: 8,
              }}
            >
              {def.label}
              {def.required && <span style={{ color: '#ef4444', marginLeft: 4 }}>*</span>}
              <span style={{ marginLeft: 6, fontWeight: 400, opacity: 0.7 }}>· {def.fieldType}</span>
            </label>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <FieldInput
                def={def}
                value={current ?? ''}
                canRun={canRun}
                inp={inp}
                onChange={(v) => setEditing((prev) => ({ ...prev, [def.id]: v }))}
              />
              {isDirty && (
                <button
                  onClick={() => saveField(def)}
                  disabled={saving[def.id]}
                  style={{
                    padding: '7px 14px',
                    background: 'var(--color-brand-ink)',
                    color: 'white',
                    border: 'none',
                    borderRadius: 6,
                    fontSize: 13,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    opacity: saving[def.id] ? 0.7 : 1,
                  }}
                >
                  {saving[def.id] ? 'Saving…' : 'Save'}
                </button>
              )}
            </div>
            <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 4 }}>
              Use{' '}
              <code
                style={{ background: 'var(--color-bg)', padding: '1px 4px', borderRadius: 3 }}
              >{`{{${def.slug}}}`}</code>{' '}
              in announcement body to insert this value.
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Designated Contacts Tab ───────────────────────────────────────────────────

function AddContactModal({
  partnerId,
  onClose,
  onCreated,
}: {
  partnerId: string;
  onClose: () => void;
  onCreated: (c: DesignatedContact) => void;
}) {
  const [form, setForm] = useState({ name: '', email: '', phone: '', platform: '', platformId: '', isPrimary: false });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Name is required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await contactsApi.create(partnerId, {
        name: form.name.trim(),
        ...(form.email.trim() && { email: form.email.trim() }),
        ...(form.phone.trim() && { phone: form.phone.trim() }),
        ...(form.platform && { platform: form.platform }),
        ...(form.platformId.trim() && { platformId: form.platformId.trim() }),
        isPrimary: form.isPrimary,
      });
      onCreated(res.contact as DesignatedContact);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save contact.');
      setSaving(false);
    }
  }

  const inp: React.CSSProperties = {
    width: '100%',
    padding: '8px 12px',
    border: '1px solid var(--color-border)',
    borderRadius: 6,
    fontSize: 14,
    background: 'var(--color-surface)',
    color: 'var(--color-text)',
    boxSizing: 'border-box',
  };
  const lbl: React.CSSProperties = {
    fontSize: 12,
    fontWeight: 500,
    color: 'var(--color-text-secondary)',
    display: 'block',
    marginBottom: 6,
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        background: 'rgba(0,0,0,0.5)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 480,
          borderRadius: 12,
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          padding: '28px 28px 24px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>Add designated contact</h2>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              fontSize: 18,
              color: 'var(--color-text-secondary)',
            }}
          >
            ×
          </button>
        </div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={lbl}>Full name *</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              style={inp}
              placeholder="Jane Smith"
            />
          </div>
          <div>
            <label style={lbl}>Email address</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              style={inp}
              placeholder="jane@partner.com"
            />
          </div>
          <div>
            <label style={lbl}>Phone (with country code)</label>
            <input
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              style={inp}
              placeholder="+1 555 000 0000"
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={lbl}>Platform</label>
              <select
                value={form.platform}
                onChange={(e) => setForm((f) => ({ ...f, platform: e.target.value }))}
                style={inp}
              >
                <option value="">— none —</option>
                {Object.entries(PLATFORM_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label style={lbl}>Platform user ID</label>
              <input
                value={form.platformId}
                onChange={(e) => setForm((f) => ({ ...f, platformId: e.target.value }))}
                style={inp}
                placeholder="user ID or handle"
              />
            </div>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={form.isPrimary}
              onChange={(e) => setForm((f) => ({ ...f, isPrimary: e.target.checked }))}
            />
            Set as primary contact (only this person can confirm acknowledgments)
          </label>
          {error && <p style={{ color: '#ef4444', fontSize: 13, margin: 0 }}>{error}</p>}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '8px 16px',
                border: '1px solid var(--color-border)',
                borderRadius: 6,
                background: 'var(--color-surface)',
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              style={{
                padding: '8px 16px',
                background: 'var(--color-brand-ink)',
                color: 'white',
                border: 'none',
                borderRadius: 6,
                fontSize: 14,
                cursor: 'pointer',
                opacity: saving ? 0.7 : 1,
              }}
            >
              {saving ? 'Adding…' : 'Add contact'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ContactActions({
  contact,
  promoting,
  deleting,
  onPromote,
  onDelete,
}: {
  contact: DesignatedContact;
  promoting: boolean;
  deleting: boolean;
  onPromote: () => void;
  onDelete: () => void;
}) {
  return (
    <div style={{ display: 'flex', gap: 6 }}>
      {!contact.isPrimary && (
        <button
          onClick={onPromote}
          disabled={promoting}
          style={{
            padding: '5px 12px',
            border: '1px solid var(--color-border)',
            borderRadius: 6,
            background: 'var(--color-surface)',
            fontSize: 12,
            cursor: 'pointer',
            opacity: promoting ? 0.7 : 1,
          }}
        >
          {promoting ? '…' : 'Make primary'}
        </button>
      )}
      <button
        onClick={onDelete}
        disabled={deleting}
        style={{
          padding: '5px 12px',
          border: '1px solid var(--color-error)',
          borderRadius: 6,
          background: 'var(--color-error-light)',
          color: 'var(--color-error)',
          fontSize: 12,
          cursor: 'pointer',
          opacity: deleting ? 0.7 : 1,
        }}
      >
        {deleting ? '…' : 'Remove'}
      </button>
    </div>
  );
}

function ContactsTab({ partnerId, canRun }: { partnerId: string; canRun: boolean }) {
  const [contacts, setContacts] = useState<DesignatedContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [promoting, setPromoting] = useState<string | null>(null);

  useEffect(() => {
    contactsApi
      .list(partnerId)
      .then((res) => setContacts((res as unknown as { contacts: DesignatedContact[] }).contacts ?? []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [partnerId]);

  async function handleDelete(id: string) {
    if (!confirm('Remove this contact?')) return;
    setDeleting(id);
    try {
      await contactsApi.delete(partnerId, id);
      setContacts((prev) => prev.filter((c) => c.id !== id));
    } finally {
      setDeleting(null);
    }
  }

  async function handleMakePrimary(contact: DesignatedContact) {
    setPromoting(contact.id);
    try {
      const res = await contactsApi.update(partnerId, contact.id, { name: contact.name, isPrimary: true });
      const updated = res.contact as DesignatedContact;
      setContacts((prev) => prev.map((c) => ({ ...c, isPrimary: c.id === updated.id })));
    } finally {
      setPromoting(null);
    }
  }

  if (loading)
    return <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--color-text-secondary)' }}>Loading…</div>;

  return (
    <div>
      {canRun && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 14 }}>
          <button
            onClick={() => setShowModal(true)}
            style={{
              padding: '7px 16px',
              background: 'var(--color-brand-ink)',
              color: 'white',
              border: 'none',
              borderRadius: 6,
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            Add contact
          </button>
        </div>
      )}
      {contacts.length === 0 ? (
        <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--color-text-secondary)' }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>👤</div>
          <p style={{ margin: 0, fontWeight: 500 }}>No designated contacts</p>
          {canRun && (
            <p style={{ margin: '8px 0 0', fontSize: 13 }}>
              Add contacts to specify who can confirm acknowledgments on behalf of this partner.
            </p>
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {contacts.map((c) => (
            <div
              key={c.id}
              style={{
                background: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                borderRadius: 8,
                padding: '14px 16px',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontWeight: 600 }}>{c.name}</span>
                  {c.isPrimary && (
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        letterSpacing: '0.05em',
                        background: 'var(--color-brand-ink)',
                        color: 'white',
                        padding: '2px 8px',
                        borderRadius: 20,
                      }}
                    >
                      PRIMARY
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 3 }}>
                  {[
                    c.email,
                    c.phone,
                    c.platform ? `${PLATFORM_LABELS[c.platform] ?? c.platform}: ${c.platformId ?? ''}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
              {canRun && (
                <ContactActions
                  contact={c}
                  promoting={promoting === c.id}
                  deleting={deleting === c.id}
                  onPromote={() => handleMakePrimary(c)}
                  onDelete={() => handleDelete(c.id)}
                />
              )}
            </div>
          ))}
        </div>
      )}
      {showModal && (
        <AddContactModal
          partnerId={partnerId}
          onClose={() => setShowModal(false)}
          onCreated={(c) => {
            setContacts((prev) => [...prev, c]);
            setShowModal(false);
          }}
        />
      )}
    </div>
  );
}

// ── Main Page ────────────────────────────────────────────────────────────────

export default function PartnerDetailPage() {
  const params = useParams();
  const router = useRouter();
  const partnerId = params['id'] as string;

  const [partner, setPartner] = useState<PartnerDetail | null>(null);
  const [spaceId, setSpaceId] = useState('');
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('overview');
  const [verifying, setVerifying] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState('');
  const { canRun, ready: roleReady } = useRunRights(spaceId);

  useEffect(() => {
    partnersApi
      .get(partnerId)
      .then((partnerRes) => {
        setPartner(partnerRes.partner);
        setSpaceId(partnerRes.partner.spaceId);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [partnerId]);

  const TABS: { key: Tab; label: string }[] = [
    { key: 'overview', label: 'Overview' },
    { key: 'custom-fields', label: 'Custom fields' },
    { key: 'contacts', label: 'Designated contacts' },
  ];

  const tabBtn = (key: Tab): React.CSSProperties => ({
    padding: '8px 16px',
    border: 'none',
    borderBottom: `2px solid ${tab === key ? 'var(--color-brand)' : 'transparent'}`,
    background: 'none',
    color: tab === key ? 'var(--color-brand)' : 'var(--color-text-secondary)',
    fontWeight: tab === key ? 600 : 400,
    fontSize: 14,
    cursor: 'pointer',
  });

  async function handleVerifyContact() {
    const BASE = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://localhost:3001';
    setVerifying(true);
    setVerifyMsg('');
    try {
      const res = await fetch(`${BASE}/api/partners/${partnerId}/verify-contact`, {
        method: 'POST',
        credentials: 'include',
      });
      const d = (await res.json()) as { ok?: boolean; error?: string };
      setVerifyMsg(d.ok ? 'Verification email sent.' : (d.error ?? 'Failed to send.'));
    } catch {
      setVerifyMsg('Failed to send verification.');
    } finally {
      setVerifying(false);
    }
  }

  if (loading || !roleReady) {
    return (
      <PageContainer>
        <div style={{ display: 'flex', justifyContent: 'center', padding: '4rem' }}>
          <div
            style={{
              width: 28,
              height: 28,
              border: '3px solid var(--color-border)',
              borderTopColor: 'var(--color-brand)',
              borderRadius: '50%',
              animation: 'spin 0.8s linear infinite',
            }}
          />
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      </PageContainer>
    );
  }

  if (!partner) {
    return (
      <PageContainer>
        <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--color-text-secondary)' }}>
          Partner not found.{' '}
          <button
            onClick={() => router.push('/partners')}
            style={{ color: 'var(--color-brand)', background: 'none', border: 'none', cursor: 'pointer', fontSize: 14 }}
          >
            Go back
          </button>
        </div>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      {/* Header */}
      <div style={{ marginBottom: 24 }}>
        <button
          onClick={() => router.push('/partners')}
          style={{
            background: 'none',
            border: 'none',
            color: 'var(--color-text-secondary)',
            cursor: 'pointer',
            fontSize: 13,
            padding: 0,
            marginBottom: 10,
          }}
        >
          ← All partners
        </button>
        <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>{partner.name}</h1>
        {partner.description && (
          <p style={{ margin: '6px 0 0', color: 'var(--color-text-secondary)', fontSize: 14 }}>{partner.description}</p>
        )}
      </div>

      {/* Tabs */}
      <div style={{ borderBottom: '1px solid var(--color-border)', display: 'flex', gap: 0, marginBottom: 24 }}>
        {TABS.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)} style={tabBtn(t.key)}>
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {tab === 'overview' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
          {[
            { label: 'Contact name', value: partner.contactName },
            { label: 'Contact email', value: partner.contactEmail },
            { label: 'Website', value: partner.website },
            { label: 'Channels', value: String(partner.channels.length) },
            { label: 'Tags', value: (partner.tags ?? []).join(', ') || '—' },
          ].map((item) => (
            <div
              key={item.label}
              style={{
                background: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                borderRadius: 8,
                padding: '14px 16px',
              }}
            >
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: '0.05em',
                  textTransform: 'uppercase',
                  color: 'var(--color-text-secondary)',
                  marginBottom: 6,
                }}
              >
                {item.label}
              </div>
              <div style={{ fontSize: 15, fontWeight: 500 }}>{item.value || '—'}</div>
            </div>
          ))}
        </div>
      )}

      {tab === 'overview' && (
        <PartnerLinks canRun={canRun} partner={partner} onPartner={(fn) => setPartner((p) => (p ? fn(p) : p))} />
      )}

      {tab === 'overview' && canRun && partner.contactEmail && (
        <div style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 12 }}>
          <button
            onClick={handleVerifyContact}
            disabled={verifying}
            style={{
              padding: '7px 16px',
              background: 'none',
              border: '1px solid var(--color-brand)',
              color: 'var(--color-brand)',
              borderRadius: 7,
              fontSize: 13,
              fontWeight: 600,
              cursor: verifying ? 'not-allowed' : 'pointer',
              opacity: verifying ? 0.65 : 1,
            }}
          >
            {verifying ? 'Sending…' : 'Verify contact email'}
          </button>
          {verifyMsg && (
            <span style={{ fontSize: 13, color: verifyMsg.includes('sent') ? '#15803D' : '#DC2626' }}>{verifyMsg}</span>
          )}
        </div>
      )}
      {tab === 'custom-fields' && <CustomFieldsTab partnerId={partnerId} spaceId={spaceId} canRun={canRun} />}
      {tab === 'contacts' && <ContactsTab partnerId={partnerId} canRun={canRun} />}
    </PageContainer>
  );
}
