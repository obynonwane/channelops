'use client';

import { useEffect, useState } from 'react';
import { partners as api, type Partner } from '../../../lib/api';
import { PageHeader } from '../../../components/PageHeader';
import { EmptyState } from '../../../components/EmptyState';

const PLATFORM_LABELS: Record<string, string> = {
  slack: 'Slack', telegram: 'Telegram', discord: 'Discord',
  teams: 'Teams', whatsapp: 'WhatsApp', email: 'Email',
  sms: 'SMS', line: 'Line', viber: 'Viber',
  google_chat: 'Google Chat', mattermost: 'Mattermost',
};

function AddPartnerModal({ onClose, onCreated }: { onClose: () => void; onCreated: (p: Partner) => void }) {
  const [name, setName] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) { setError('Partner name is required.'); return; }
    setSaving(true);
    setError('');
    try {
      const res = await api.create({
        name: name.trim(),
        ...(contactName.trim() && { contactName: contactName.trim() }),
        ...(contactEmail.trim() && { contactEmail: contactEmail.trim() }),
        ...(description.trim() && { description: description.trim() }),
      });
      onCreated(res.partner as Partner);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create partner.');
      setSaving(false);
    }
  }

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 50,
        background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        style={{
          width: '100%', maxWidth: 480, borderRadius: 12,
          background: 'var(--color-surface)', border: '1px solid var(--color-border)',
          padding: '28px 28px 24px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>Add partner</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--color-text-secondary)', cursor: 'pointer', fontSize: 18, lineHeight: 1 }}>×</button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--color-text-secondary)', display: 'block', marginBottom: 6 }}>
              Company or person name *
            </label>
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Acme Corp"
              autoFocus
              style={{
                width: '100%', padding: '9px 12px', borderRadius: 7,
                background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)',
                color: 'var(--color-text)', fontSize: 14, outline: 'none',
                boxSizing: 'border-box',
              }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--color-text-secondary)', display: 'block', marginBottom: 6 }}>
                Contact name
              </label>
              <input
                value={contactName}
                onChange={e => setContactName(e.target.value)}
                placeholder="Jane Smith"
                style={{
                  width: '100%', padding: '9px 12px', borderRadius: 7,
                  background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)',
                  color: 'var(--color-text)', fontSize: 14, outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--color-text-secondary)', display: 'block', marginBottom: 6 }}>
                Contact email
              </label>
              <input
                value={contactEmail}
                onChange={e => setContactEmail(e.target.value)}
                placeholder="jane@acme.com"
                type="email"
                style={{
                  width: '100%', padding: '9px 12px', borderRadius: 7,
                  background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)',
                  color: 'var(--color-text)', fontSize: 14, outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
            </div>
          </div>

          <div>
            <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--color-text-secondary)', display: 'block', marginBottom: 6 }}>
              Notes (optional)
            </label>
            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Integration partner, primary contact for Slack…"
              rows={2}
              style={{
                width: '100%', padding: '9px 12px', borderRadius: 7,
                background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)',
                color: 'var(--color-text)', fontSize: 14, outline: 'none', resize: 'none',
                boxSizing: 'border-box', fontFamily: 'inherit',
              }}
            />
          </div>

          {error && (
            <p style={{ fontSize: 13, color: '#f87171', margin: 0 }}>{error}</p>
          )}

          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 4 }}>
            <button type="button" onClick={onClose} style={{
              padding: '8px 16px', borderRadius: 7, fontSize: 13,
              background: 'none', border: '1px solid var(--color-border)',
              color: 'var(--color-text-secondary)', cursor: 'pointer',
            }}>
              Cancel
            </button>
            <button type="submit" disabled={saving} style={{
              padding: '8px 18px', borderRadius: 7, fontSize: 13, fontWeight: 600,
              background: '#C84000', border: 'none', color: '#fff', cursor: 'pointer',
              opacity: saving ? 0.6 : 1,
            }}>
              {saving ? 'Adding…' : 'Add partner'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PartnerCard({ partner }: { partner: Partner }) {
  const initials = partner.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();

  return (
    <div
      style={{
        background: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 10, padding: '18px 20px',
        display: 'flex', flexDirection: 'column', gap: 10,
        transition: 'border-color 150ms, box-shadow 150ms', cursor: 'default',
      }}
      onMouseEnter={e => {
        (e.currentTarget as HTMLElement).style.borderColor = 'var(--color-brand-border)';
        (e.currentTarget as HTMLElement).style.boxShadow = '0 2px 8px rgba(200,64,0,0.06)';
      }}
      onMouseLeave={e => {
        (e.currentTarget as HTMLElement).style.borderColor = 'var(--color-border)';
        (e.currentTarget as HTMLElement).style.boxShadow = 'none';
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{
          width: 38, height: 38, borderRadius: 9,
          background: 'rgba(200,64,0,0.15)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 14, fontWeight: 700, color: '#C84000', flexShrink: 0,
        }}>
          {initials}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontWeight: 600, fontSize: 14, margin: 0, color: 'var(--color-text)' }}>{partner.name}</p>
          {partner.contactName && (
            <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: '2px 0 0', lineHeight: 1 }}>
              {partner.contactName}
              {partner.contactEmail && ` · ${partner.contactEmail}`}
            </p>
          )}
        </div>
      </div>

      <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{
          display: 'inline-flex', alignItems: 'center', gap: 5,
          background: 'var(--color-surface-subtle)',
          border: '1px solid var(--color-border)',
          borderRadius: 5, padding: '3px 8px',
          fontSize: 12,
        }}>
          <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
            <circle cx="3" cy="8" r="1.5" />
            <circle cx="13" cy="4" r="1.5" />
            <circle cx="13" cy="12" r="1.5" />
            <path d="M4.5 8L11.5 4.5M4.5 8L11.5 11.5" strokeLinecap="round" />
          </svg>
          {partner.channelCount} {partner.channelCount === 1 ? 'channel' : 'channels'}
        </span>
        {partner.tags.length > 0 && partner.tags.map(tag => (
          <span key={tag} style={{
            background: 'var(--color-surface-subtle)', border: '1px solid var(--color-border)',
            borderRadius: 4, padding: '2px 7px', fontSize: 11, color: 'var(--color-text-secondary)',
          }}>
            {tag}
          </span>
        ))}
      </div>

      {partner.description && (
        <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: 0, lineHeight: 1.5 }}>
          {partner.description}
        </p>
      )}
    </div>
  );
}

export default function PartnersPage() {
  const [rows, setRows] = useState<Partner[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => {
    api.list()
      .then(r => setRows(r.partners))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const filtered = rows.filter(p =>
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    (p.contactName ?? '').toLowerCase().includes(search.toLowerCase()) ||
    (p.contactEmail ?? '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <>
      <div style={{ padding: 32, maxWidth: 1040 }}>
        <PageHeader
          title="Partners"
          description="External stakeholders grouped by company or team."
          action={
            <button
              onClick={() => setShowAdd(true)}
              className="btn btn-primary"
            >
              + Add partner
            </button>
          }
        />

        {!loading && rows.length > 0 && (
          <div style={{ marginBottom: 20 }}>
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search partners…"
              style={{
                width: 260, padding: '8px 12px', borderRadius: 7,
                background: 'var(--color-surface)', border: '1px solid var(--color-border)',
                color: 'var(--color-text)', fontSize: 13, outline: 'none',
              }}
            />
          </div>
        )}

        {loading ? (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
            gap: 14,
          }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} style={{
                height: 110, borderRadius: 10,
                background: 'var(--color-surface)', border: '1px solid var(--color-border)',
              }}>
                <div className="skeleton" style={{ margin: 18, height: 14, width: '50%', borderRadius: 4 }} />
                <div className="skeleton" style={{ margin: '8px 18px', height: 11, width: '35%', borderRadius: 4 }} />
              </div>
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
            }
            message="No partners yet. Add your first partner to group their channels together."
            action={
              <button
                onClick={() => setShowAdd(true)}
                style={{
                  padding: '9px 18px', borderRadius: 8, fontSize: 13, fontWeight: 600,
                  background: '#C84000', border: 'none', color: '#fff', cursor: 'pointer',
                }}
              >
                + Add partner
              </button>
            }
          />
        ) : filtered.length === 0 ? (
          <p style={{ fontSize: 14, color: 'var(--color-text-secondary)', marginTop: 32, textAlign: 'center' }}>
            No partners match "{search}"
          </p>
        ) : (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
            gap: 14,
          }}>
            {filtered.map(p => (
              <PartnerCard key={p.id} partner={p} />
            ))}
          </div>
        )}
      </div>

      {showAdd && (
        <AddPartnerModal
          onClose={() => setShowAdd(false)}
          onCreated={partner => {
            setRows(prev => [partner as Partner, ...prev]);
            setShowAdd(false);
          }}
        />
      )}
    </>
  );
}
