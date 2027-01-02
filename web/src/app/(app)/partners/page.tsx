'use client';

import { useState } from 'react';
import Link from 'next/link';
import { partners as api, csvImport, type Partner, type ImportResult } from '../../../lib/api';
import { useSpace } from '../../../contexts/SpaceContext';
import { PageHeader } from '../../../components/PageHeader';
import { EmptyState } from '../../../components/EmptyState';
import { DiscoveryBanner } from '../../../components/DiscoveryBanner';
import { SpaceTagsField } from '../../../components/SpaceTagsField';
import { WhatIsThis } from '../../../components/WhatIsThis';
import { PageContainer } from '../../../components/PageContainer';
import ShowMore from '../../../components/ShowMore';
import { usePagedList } from '../../../lib/use-paged-list';
import { useCanRunActiveSpace } from '../../../lib/use-can-run-space';
import { useDebounced } from '../../../lib/use-debounced';

function ImportCsvModal({
  spaceId,
  onClose,
  onDone,
}: {
  spaceId: string | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState('');

  async function handleImport() {
    if (!file) {
      setError('Choose a CSV file first.');
      return;
    }
    if (!spaceId) {
      setError('No space found. Create a space first.');
      return;
    }
    setUploading(true);
    setError('');
    try {
      const res = await csvImport.partners(spaceId, file);
      setResult(res);
      if (res.imported > 0) onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        background: 'rgba(0,0,0,0.6)',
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
          maxWidth: 460,
          borderRadius: 12,
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          padding: '28px 28px 24px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>Import partners from CSV</h2>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--color-text-secondary)',
              cursor: 'pointer',
              fontSize: 18,
            }}
          >
            ×
          </button>
        </div>

        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '0 0 16px', lineHeight: 1.5 }}>
          Upload a CSV with columns:{' '}
          <code
            style={{ background: 'var(--color-surface-subtle)', padding: '1px 5px', borderRadius: 4, fontSize: 12 }}
          >
            name, email, phone, tags
          </code>
        </p>

        <a
          href={csvImport.templateUrl('partners')}
          download
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 12,
            color: 'var(--color-brand)',
            textDecoration: 'none',
            marginBottom: 16,
          }}
        >
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M8 2v8M5 7l3 3 3-3" />
            <path d="M2 14h12" />
          </svg>
          Download template
        </a>

        {!result ? (
          <>
            <div
              style={{
                border: '2px dashed var(--color-border)',
                borderRadius: 8,
                padding: '28px 16px',
                textAlign: 'center',
                marginBottom: 16,
                cursor: 'pointer',
                transition: 'border-color 150ms',
              }}
              onClick={() => document.getElementById('csv-partner-file')?.click()}
            >
              <input
                id="csv-partner-file"
                type="file"
                accept=".csv,text/csv"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setFile(f);
                }}
              />
              {file ? (
                <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-text)' }}>{file.name}</span>
              ) : (
                <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Click to choose a CSV file</span>
              )}
            </div>

            {error && <p style={{ fontSize: 13, color: '#f87171', margin: '0 0 12px' }}>{error}</p>}

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                onClick={onClose}
                style={{
                  padding: '8px 16px',
                  borderRadius: 7,
                  fontSize: 13,
                  background: 'none',
                  border: '1px solid var(--color-border)',
                  color: 'var(--color-text-secondary)',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleImport}
                disabled={uploading || !file}
                style={{
                  padding: '8px 18px',
                  borderRadius: 7,
                  fontSize: 13,
                  fontWeight: 600,
                  background: 'var(--color-brand-ink)',
                  border: 'none',
                  color: '#fff',
                  cursor: 'pointer',
                  opacity: uploading || !file ? 0.6 : 1,
                }}
              >
                {uploading ? 'Importing…' : 'Import'}
              </button>
            </div>
          </>
        ) : (
          <>
            <div
              style={{
                background: 'var(--color-surface-subtle)',
                border: '1px solid var(--color-border)',
                borderRadius: 8,
                padding: '14px 16px',
                marginBottom: 16,
              }}
            >
              <p style={{ margin: '0 0 4px', fontSize: 14, fontWeight: 600, color: 'var(--color-text)' }}>
                {result.imported} partner{result.imported !== 1 ? 's' : ''} imported
              </p>
              {result.skipped > 0 && (
                <p style={{ margin: '0 0 4px', fontSize: 13, color: 'var(--color-text-secondary)' }}>
                  {result.skipped} row{result.skipped !== 1 ? 's' : ''} skipped
                </p>
              )}
              {result.errors.length > 0 && (
                <ul style={{ margin: '8px 0 0', paddingLeft: 16, fontSize: 12, color: '#f87171' }}>
                  {result.errors.slice(0, 5).map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                  {result.errors.length > 5 && <li>…and {result.errors.length - 5} more</li>}
                </ul>
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                onClick={onClose}
                style={{
                  padding: '8px 18px',
                  borderRadius: 7,
                  fontSize: 13,
                  fontWeight: 600,
                  background: 'var(--color-brand-ink)',
                  border: 'none',
                  color: '#fff',
                  cursor: 'pointer',
                }}
              >
                Done
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function RemovePartnerModal({
  partner,
  onClose,
  onRemoved,
}: {
  partner: Partner;
  onClose: () => void;
  onRemoved: () => void;
}) {
  const [sendFarewell, setSendFarewell] = useState(true);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState('');

  async function handleRemove() {
    setRemoving(true);
    setError('');
    try {
      await api.remove(partner.id, sendFarewell);
      onRemoved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove partner.');
      setRemoving(false);
    }
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        background: 'rgba(0,0,0,0.6)',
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
          maxWidth: 440,
          borderRadius: 12,
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          padding: '28px 28px 24px',
        }}
      >
        <h2 style={{ fontSize: 16, fontWeight: 600, margin: '0 0 8px' }}>Remove {partner.name}?</h2>
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '0 0 20px', lineHeight: 1.5 }}>
          This partner will stop receiving all announcements immediately. Their channels will be deactivated.
        </p>

        <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer', marginBottom: 20 }}>
          <input
            type="checkbox"
            checked={sendFarewell}
            onChange={(e) => setSendFarewell(e.target.checked)}
            style={{ marginTop: 2, width: 14, height: 14, accentColor: 'var(--color-brand)', cursor: 'pointer' }}
          />
          <span style={{ fontSize: 13, lineHeight: 1.5 }}>
            <strong style={{ color: 'var(--color-text)', display: 'block' }}>
              Send a farewell message to their channels
            </strong>
            <span style={{ color: 'var(--color-text-secondary)', fontSize: 12 }}>
              Recommended — lets them know they've been removed
            </span>
          </span>
        </label>

        {error && <p style={{ fontSize: 13, color: '#f87171', margin: '0 0 14px' }}>{error}</p>}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button
            onClick={onClose}
            style={{
              padding: '8px 16px',
              borderRadius: 7,
              fontSize: 13,
              background: 'none',
              border: '1px solid var(--color-border)',
              color: 'var(--color-text-secondary)',
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>
          <button
            onClick={handleRemove}
            disabled={removing}
            style={{
              padding: '8px 18px',
              borderRadius: 7,
              fontSize: 13,
              fontWeight: 600,
              background: '#DC2626',
              border: 'none',
              color: '#fff',
              cursor: 'pointer',
              opacity: removing ? 0.6 : 1,
            }}
          >
            {removing ? 'Removing…' : 'Remove partner'}
          </button>
        </div>
      </div>
    </div>
  );
}

function AddPartnerModal({
  spaceId,
  onClose,
  onCreated,
}: {
  spaceId: string;
  onClose: () => void;
  onCreated: (p: Partner) => void;
}) {
  const [name, setName] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Partner name is required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await api.create({
        spaceId,
        name: name.trim(),
        ...(contactName.trim() && { contactName: contactName.trim() }),
        ...(contactEmail.trim() && { contactEmail: contactEmail.trim() }),
        ...(description.trim() && { description: description.trim() }),
        ...(tags.length > 0 && { tags }),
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
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        background: 'rgba(0,0,0,0.6)',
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
          <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>Add partner</h2>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--color-text-secondary)',
              cursor: 'pointer',
              fontSize: 18,
              lineHeight: 1,
            }}
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label
              style={{
                fontSize: 12,
                fontWeight: 500,
                color: 'var(--color-text-secondary)',
                display: 'block',
                marginBottom: 6,
              }}
            >
              Company or person name *
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Acme Corp"
              autoFocus
              style={{
                width: '100%',
                padding: '9px 12px',
                borderRadius: 7,
                background: 'var(--color-surface-subtle)',
                border: '1px solid var(--color-border)',
                color: 'var(--color-text)',
                fontSize: 14,
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label
                style={{
                  fontSize: 12,
                  fontWeight: 500,
                  color: 'var(--color-text-secondary)',
                  display: 'block',
                  marginBottom: 6,
                }}
              >
                Contact name
              </label>
              <input
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Jane Smith"
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: 7,
                  background: 'var(--color-surface-subtle)',
                  border: '1px solid var(--color-border)',
                  color: 'var(--color-text)',
                  fontSize: 14,
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
            </div>
            <div>
              <label
                style={{
                  fontSize: 12,
                  fontWeight: 500,
                  color: 'var(--color-text-secondary)',
                  display: 'block',
                  marginBottom: 6,
                }}
              >
                Contact email
              </label>
              <input
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="jane@acme.com"
                type="email"
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: 7,
                  background: 'var(--color-surface-subtle)',
                  border: '1px solid var(--color-border)',
                  color: 'var(--color-text)',
                  fontSize: 14,
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
            </div>
          </div>

          <div>
            <label
              style={{
                fontSize: 12,
                fontWeight: 500,
                color: 'var(--color-text-secondary)',
                display: 'block',
                marginBottom: 6,
              }}
            >
              Notes (optional)
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Integration partner, primary contact for Slack…"
              rows={2}
              style={{
                width: '100%',
                padding: '9px 12px',
                borderRadius: 7,
                background: 'var(--color-surface-subtle)',
                border: '1px solid var(--color-border)',
                color: 'var(--color-text)',
                fontSize: 14,
                outline: 'none',
                resize: 'none',
                boxSizing: 'border-box',
                fontFamily: 'inherit',
              }}
            />
          </div>

          <div>
            <span
              style={{
                fontSize: 12,
                fontWeight: 500,
                color: 'var(--color-text-secondary)',
                display: 'block',
                marginBottom: 6,
              }}
            >
              Tags (optional)
            </span>
            <SpaceTagsField spaceId={spaceId} value={tags} onChange={setTags} />
          </div>

          {error && <p style={{ fontSize: 13, color: '#f87171', margin: 0 }}>{error}</p>}

          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 4 }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '8px 16px',
                borderRadius: 7,
                fontSize: 13,
                background: 'none',
                border: '1px solid var(--color-border)',
                color: 'var(--color-text-secondary)',
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              style={{
                padding: '8px 18px',
                borderRadius: 7,
                fontSize: 13,
                fontWeight: 600,
                background: 'var(--color-brand-ink)',
                border: 'none',
                color: '#fff',
                cursor: 'pointer',
                opacity: saving ? 0.6 : 1,
              }}
            >
              {saving ? 'Adding…' : 'Add partner'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PartnerCard({ partner, onRemove }: { partner: Partner; onRemove?: ((p: Partner) => void) | undefined }) {
  const initials = partner.name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div
      style={{
        background: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 10,
        padding: '18px 20px',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        transition: 'border-color 150ms, box-shadow 150ms',
        cursor: 'default',
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLElement).style.borderColor = 'var(--color-brand-border)';
        (e.currentTarget as HTMLElement).style.boxShadow = '0 2px 8px rgba(var(--color-brand-rgb), 0.06)';
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.borderColor = 'var(--color-border)';
        (e.currentTarget as HTMLElement).style.boxShadow = 'none';
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div
          style={{
            width: 38,
            height: 38,
            borderRadius: 9,
            background: 'rgba(var(--color-brand-rgb), 0.15)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 14,
            fontWeight: 700,
            color: 'var(--color-brand)',
            flexShrink: 0,
          }}
        >
          {initials}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontWeight: 600, fontSize: 14, margin: 0 }}>
            <Link href={`/partners/${partner.id}`} style={{ color: 'var(--color-text)', textDecoration: 'none' }}>
              {partner.name}
            </Link>
          </p>
          {partner.contactName && (
            <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: '2px 0 0', lineHeight: 1 }}>
              {partner.contactName}
              {partner.contactEmail && ` · ${partner.contactEmail}`}
            </p>
          )}
        </div>
      </div>

      <div
        style={{ fontSize: 12, color: 'var(--color-text-secondary)', display: 'flex', alignItems: 'center', gap: 8 }}
      >
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            background: 'var(--color-surface-subtle)',
            border: '1px solid var(--color-border)',
            borderRadius: 5,
            padding: '3px 8px',
            fontSize: 12,
          }}
        >
          <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
            <circle cx="3" cy="8" r="1.5" />
            <circle cx="13" cy="4" r="1.5" />
            <circle cx="13" cy="12" r="1.5" />
            <path d="M4.5 8L11.5 4.5M4.5 8L11.5 11.5" strokeLinecap="round" />
          </svg>
          {partner.channelCount} {partner.channelCount === 1 ? 'channel' : 'channels'}
        </span>
        {partner.tags.length > 0 &&
          partner.tags.map((tag) => (
            <span
              key={tag}
              style={{
                background: 'var(--color-surface-subtle)',
                border: '1px solid var(--color-border)',
                borderRadius: 4,
                padding: '2px 7px',
                fontSize: 11,
                color: 'var(--color-text-secondary)',
              }}
            >
              {tag}
            </span>
          ))}
        {partner.engagementStatus === 'at_risk' && (
          <span
            style={{
              background: '#FFFBEB',
              border: '1px solid #FDE68A',
              borderRadius: 20,
              padding: '2px 8px',
              fontSize: 11,
              color: '#D97706',
              fontWeight: 600,
            }}
          >
            At risk
          </span>
        )}
        {partner.engagementStatus === 'inactive' && (
          <span
            style={{
              background: '#FEF2F2',
              border: '1px solid #FECACA',
              borderRadius: 20,
              padding: '2px 8px',
              fontSize: 11,
              color: '#DC2626',
              fontWeight: 600,
            }}
          >
            Inactive
          </span>
        )}
      </div>

      {partner.description && (
        <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: 0, lineHeight: 1.5 }}>
          {partner.description}
        </p>
      )}

      {onRemove && (
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onRemove(partner);
            }}
            style={{
              fontSize: 11,
              color: '#DC2626',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: '2px 4px',
              borderRadius: 4,
            }}
            onMouseEnter={(e) => {
              (e.currentTarget as HTMLElement).style.background = 'rgba(220,38,38,0.08)';
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLElement).style.background = 'none';
            }}
          >
            Remove
          </button>
        </div>
      )}
    </div>
  );
}

export default function PartnersPage() {
  const [showAdd, setShowAdd] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const canRun = useCanRunActiveSpace();
  const [search, setSearch] = useState('');
  const [engagementFilter, setEngagementFilter] = useState<'all' | 'active' | 'at_risk' | 'inactive'>('all');
  const [removeTarget, setRemoveTarget] = useState<Partner | null>(null);
  const { joinedSpaces, activeSpaceId, setActiveSpaceId } = useSpace();
  const spaceList = joinedSpaces;
  const selectedSpaceId = activeSpaceId;
  const setSelectedSpaceId = setActiveSpaceId;
  const q = useDebounced(search.trim(), 250);
  const engagement = engagementFilter === 'all' ? undefined : engagementFilter;

  const list = usePagedList<Partner>(
    async (cursor) => {
      const r = await api.list({ spaceId: selectedSpaceId ?? '', q, engagement, cursor });
      return { items: r.partners, nextCursor: r.nextCursor, total: r.total };
    },
    `${selectedSpaceId}|${q}|${engagementFilter}`,
    Boolean(selectedSpaceId),
  );
  const { rows, loading } = list;
  const loadError =
    list.failed && rows.length === 0 ? 'Could not load partners. Check your connection and refresh.' : '';
  const filtering = q !== '' || engagementFilter !== 'all';

  return (
    <>
      <PageContainer>
        {rows.length > 0 && (
          <DiscoveryBanner
            id="discovery-segments-v2"
            icon="🎯"
            title="Group your partners"
            description="A segment is a saved filter over your partners, for example everyone tagged 'validators'. Edit one and choose Preview match count to see how many match right now."
            ctaLabel="Open segments"
            ctaHref="/segments"
          />
        )}
        <PageHeader
          title="Partners"
          optional
          action={
            canRun && (
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={() => setShowImport(true)}
                  style={{
                    padding: '8px 14px',
                    borderRadius: 7,
                    fontSize: 13,
                    fontWeight: 500,
                    background: 'none',
                    border: '1px solid var(--color-border)',
                    color: 'var(--color-text-secondary)',
                    cursor: 'pointer',
                  }}
                >
                  Import CSV
                </button>
                <button onClick={() => setShowAdd(true)} className="btn btn-primary">
                  + Add partner
                </button>
              </div>
            )
          }
        />
        <WhatIsThis line="A partner is a company or person you work with. Link their channels to them to see who you have messaged and how often.">
          <p style={{ margin: '0 0 8px' }}>
            A partner holds a name, a contact, tags, custom fields and designated contacts. Linking channels to a
            partner shows how many channels you reach them on, who confirmed, and when you last contacted them.
          </p>
          <p style={{ margin: '0 0 8px' }}>Segments group partners, for example by tag.</p>
          <p style={{ margin: 0 }}>
            You send announcements to channels, not to partners, so you can send without adding any.
          </p>
        </WhatIsThis>

        {loadError && (
          <div
            style={{
              marginBottom: 16,
              padding: '12px 16px',
              borderRadius: 8,
              background: 'rgba(248,113,113,0.08)',
              border: '1px solid rgba(248,113,113,0.2)',
              fontSize: 13,
              color: '#f87171',
            }}
          >
            {loadError}
          </div>
        )}

        {spaceList.length > 1 && (
          <div style={{ marginBottom: 16, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {spaceList.map((s) => (
              <button
                key={s.id}
                onClick={() => setSelectedSpaceId(s.id)}
                style={{
                  padding: '5px 14px',
                  borderRadius: 20,
                  fontSize: 12,
                  fontWeight: 600,
                  border: '1px solid',
                  borderColor: selectedSpaceId === s.id ? 'var(--color-brand)' : 'var(--color-border)',
                  background: selectedSpaceId === s.id ? 'rgba(var(--color-brand-rgb), 0.08)' : 'var(--color-surface)',
                  color: selectedSpaceId === s.id ? 'var(--color-brand)' : 'var(--color-text-secondary)',
                  cursor: 'pointer',
                }}
              >
                {s.name}
              </button>
            ))}
          </div>
        )}

        {(!loading || filtering) && (rows.length > 0 || filtering) && (
          <div style={{ marginBottom: 20, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search partners…"
              maxLength={100}
              style={{
                width: 260,
                padding: '8px 12px',
                borderRadius: 7,
                background: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                color: 'var(--color-text)',
                fontSize: 13,
                outline: 'none',
              }}
            />
            <div style={{ display: 'flex', gap: 6 }}>
              {(['all', 'active', 'at_risk', 'inactive'] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setEngagementFilter(tab)}
                  style={{
                    padding: '5px 12px',
                    borderRadius: 20,
                    fontSize: 12,
                    fontWeight: 600,
                    border: '1px solid',
                    borderColor: engagementFilter === tab ? 'var(--color-accent)' : 'var(--color-border)',
                    background: engagementFilter === tab ? 'var(--color-accent)' : 'var(--color-surface)',
                    color: engagementFilter === tab ? '#fff' : 'var(--color-text-secondary)',
                    cursor: 'pointer',
                  }}
                >
                  {tab === 'all' ? 'All' : tab === 'at_risk' ? 'At risk' : tab.charAt(0).toUpperCase() + tab.slice(1)}
                </button>
              ))}
            </div>
          </div>
        )}

        {loading ? (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
              gap: 14,
            }}
          >
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                style={{
                  height: 110,
                  borderRadius: 10,
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                }}
              >
                <div className="skeleton" style={{ margin: 18, height: 14, width: '50%', borderRadius: 4 }} />
                <div className="skeleton" style={{ margin: '8px 18px', height: 11, width: '35%', borderRadius: 4 }} />
              </div>
            ))}
          </div>
        ) : rows.length === 0 && !filtering ? (
          <EmptyState
            icon={
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
            }
            message={
              canRun
                ? 'No partners yet. Add your first partner to group their channels together.'
                : 'No partners yet. An operator of this Space can add them.'
            }
            action={
              canRun && (
                <button
                  onClick={() => setShowAdd(true)}
                  style={{
                    padding: '9px 18px',
                    borderRadius: 8,
                    fontSize: 13,
                    fontWeight: 600,
                    background: 'var(--color-brand-ink)',
                    border: 'none',
                    color: '#fff',
                    cursor: 'pointer',
                  }}
                >
                  + Add partner
                </button>
              )
            }
          />
        ) : rows.length === 0 ? (
          <p style={{ fontSize: 14, color: 'var(--color-text-secondary)', marginTop: 32, textAlign: 'center' }}>
            No partners match. Clear the search or the filter.
          </p>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
              gap: 14,
            }}
          >
            {rows.map((p) => (
              <PartnerCard key={p.id} partner={p} onRemove={canRun ? setRemoveTarget : undefined} />
            ))}
          </div>
        )}
        <ShowMore
          shown={rows.length}
          total={list.total}
          hasMore={list.hasMore}
          loading={list.loadingMore}
          failed={list.failed && rows.length > 0}
          noun="partners"
          onMore={() => void list.loadMore()}
          onRetry={() => void list.retry()}
        />
      </PageContainer>

      {showImport && (
        <ImportCsvModal
          spaceId={selectedSpaceId}
          onClose={() => setShowImport(false)}
          onDone={() => {
            void list.refresh();
            setShowImport(false);
          }}
        />
      )}

      {showAdd && selectedSpaceId && (
        <AddPartnerModal
          spaceId={selectedSpaceId}
          onClose={() => setShowAdd(false)}
          onCreated={() => {
            void list.refresh();
            setShowAdd(false);
          }}
        />
      )}

      {removeTarget && (
        <RemovePartnerModal
          partner={removeTarget}
          onClose={() => setRemoveTarget(null)}
          onRemoved={() => {
            void list.refresh();
            setRemoveTarget(null);
          }}
        />
      )}
    </>
  );
}
