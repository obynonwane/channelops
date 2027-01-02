'use client';

import { useEffect, useState } from 'react';
import { fieldDefinitions as api, spaces as spacesApi, type FieldDefinition, type Space } from '../../../../lib/api';
import { useSpace } from '../../../../contexts/SpaceContext';

const FIELD_TYPES = [
  { value: 'text', label: 'Text' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'boolean', label: 'Yes / No' },
] as const;

function slugify(label: string) {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

function AddFieldModal({
  spaceId,
  onClose,
  onCreated,
}: {
  spaceId: string;
  onClose: () => void;
  onCreated: (f: FieldDefinition) => void;
}) {
  const [label, setLabel] = useState('');
  const [slug, setSlug] = useState('');
  const [fieldType, setFieldType] = useState<'text' | 'number' | 'date' | 'boolean'>('text');
  const [required, setRequired] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  function handleLabelChange(v: string) {
    setLabel(v);
    if (!slugTouched) setSlug(slugify(v));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!label.trim()) {
      setError('Label is required.');
      return;
    }
    if (!slug.trim()) {
      setError('Slug is required.');
      return;
    }
    if (!/^[a-z0-9_]+$/.test(slug)) {
      setError('Slug must contain only lowercase letters, numbers, and underscores.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await api.create(spaceId, { slug: slug.trim(), label: label.trim(), fieldType, required });
      onCreated(res.fieldDefinition as FieldDefinition);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create field.');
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
          maxWidth: 460,
          borderRadius: 12,
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          padding: '28px 28px 24px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>Add custom field</h2>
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
            <label style={lbl}>Label (shown in UI) *</label>
            <input
              required
              value={label}
              onChange={(e) => handleLabelChange(e.target.value)}
              style={inp}
              placeholder="e.g. Contract value"
            />
          </div>
          <div>
            <label style={lbl}>Slug (used in {'{{variable}}'}) *</label>
            <input
              required
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value);
              }}
              style={inp}
              placeholder="e.g. contract_value"
            />
            <div style={{ fontSize: 11, color: 'var(--color-text-secondary)', marginTop: 4 }}>
              Use{' '}
              <code
                style={{ background: 'var(--color-bg)', padding: '1px 4px', borderRadius: 3 }}
              >{`{{${slug || 'slug'}}}`}</code>{' '}
              in announcement body.
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={lbl}>Field type</label>
              <select value={fieldType} onChange={(e) => setFieldType(e.target.value as typeof fieldType)} style={inp}>
                {FIELD_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 2 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, cursor: 'pointer' }}>
                <input type="checkbox" checked={required} onChange={(e) => setRequired(e.target.checked)} />
                Required
              </label>
            </div>
          </div>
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
              {saving ? 'Adding…' : 'Add field'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function CustomFieldsPage() {
  const { activeSpaceId } = useSpace();
  const [defs, setDefs] = useState<FieldDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  useEffect(() => {
    if (!activeSpaceId) return;
    setLoading(true);
    api
      .list(activeSpaceId)
      .then((res) => {
        setDefs((res as unknown as { fieldDefinitions: FieldDefinition[] }).fieldDefinitions ?? []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [activeSpaceId]);

  async function handleDelete(id: string, label: string) {
    if (!activeSpaceId) return;
    if (!confirm(`Delete the "${label}" field? This will remove all partner values for this field.`)) return;
    setDeleting(id);
    try {
      await api.delete(activeSpaceId, id);
      setDefs((prev) => prev.filter((d) => d.id !== id));
    } finally {
      setDeleting(null);
    }
  }

  const TYPE_LABELS: Record<string, string> = { text: 'Text', number: 'Number', date: 'Date', boolean: 'Yes / No' };

  return (
    <div style={{ maxWidth: 700 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Custom fields</h1>
          <p style={{ margin: '6px 0 0', color: 'var(--color-text-secondary)', fontSize: 14 }}>
            Define partner-specific data fields. Use{' '}
            <code style={{ background: 'var(--color-bg)', padding: '1px 5px', borderRadius: 3, fontSize: 12 }}>
              {'{{field_slug}}'}
            </code>{' '}
            in announcements to personalise each message.
          </p>
        </div>
        {activeSpaceId && (
          <button
            onClick={() => setShowModal(true)}
            style={{
              padding: '8px 16px',
              background: 'var(--color-brand-ink)',
              color: 'white',
              border: 'none',
              borderRadius: 6,
              fontSize: 14,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            Add field
          </button>
        )}
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '3rem' }}>
          <div
            style={{
              width: 24,
              height: 24,
              border: '3px solid var(--color-border)',
              borderTopColor: 'var(--color-brand)',
              borderRadius: '50%',
              animation: 'spin 0.8s linear infinite',
            }}
          />
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      ) : defs.length === 0 ? (
        <div
          style={{
            background: 'white',
            border: '1px solid var(--color-border)',
            borderRadius: 8,
            padding: '3rem',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: 36, marginBottom: 12 }}>𝄜</div>
          <p style={{ fontWeight: 600, margin: 0, fontSize: 16 }}>No custom fields yet</p>
          <p style={{ margin: '8px 0 20px', color: 'var(--color-text-secondary)', fontSize: 14 }}>
            Add a field to track partner-specific data like contract value, region, or tier.
          </p>
          {activeSpaceId && (
            <button
              onClick={() => setShowModal(true)}
              style={{
                padding: '8px 18px',
                background: 'var(--color-brand-ink)',
                color: 'white',
                border: 'none',
                borderRadius: 6,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              Add first field
            </button>
          )}
        </div>
      ) : (
        <div
          style={{ background: 'white', border: '1px solid var(--color-border)', borderRadius: 8, overflow: 'hidden' }}
        >
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#F7F6F3' }}>
                {['Label', 'Slug / variable', 'Type', 'Required', ''].map((h) => (
                  <th
                    key={h}
                    style={{
                      textAlign: 'left',
                      padding: '10px 16px',
                      fontSize: 11,
                      fontWeight: 700,
                      letterSpacing: '0.05em',
                      textTransform: 'uppercase',
                      color: 'var(--color-text-secondary)',
                      borderBottom: '1px solid var(--color-border)',
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {defs.map((def, i) => (
                <tr
                  key={def.id}
                  style={{ borderBottom: i < defs.length - 1 ? '1px solid var(--color-border)' : 'none' }}
                >
                  <td style={{ padding: '12px 16px', fontWeight: 500 }}>{def.label}</td>
                  <td style={{ padding: '12px 16px' }}>
                    <code
                      style={{
                        background: '#F7F6F3',
                        padding: '2px 6px',
                        borderRadius: 4,
                        fontSize: 12,
                        color: 'var(--color-brand)',
                      }}
                    >{`{{${def.slug}}}`}</code>
                  </td>
                  <td style={{ padding: '12px 16px', color: 'var(--color-text-secondary)' }}>
                    {TYPE_LABELS[def.fieldType] ?? def.fieldType}
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: 20,
                        background: def.required ? '#fef3c7' : '#F7F6F3',
                        color: def.required ? '#92400e' : 'var(--color-text-secondary)',
                      }}
                    >
                      {def.required ? 'Required' : 'Optional'}
                    </span>
                  </td>
                  <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                    <button
                      onClick={() => handleDelete(def.id, def.label)}
                      disabled={deleting === def.id}
                      style={{
                        padding: '4px 12px',
                        border: '1px solid #fca5a5',
                        borderRadius: 6,
                        background: '#fff5f5',
                        color: '#dc2626',
                        fontSize: 12,
                        cursor: 'pointer',
                        opacity: deleting === def.id ? 0.7 : 1,
                      }}
                    >
                      {deleting === def.id ? '…' : 'Delete'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showModal && activeSpaceId && (
        <AddFieldModal
          spaceId={activeSpaceId}
          onClose={() => setShowModal(false)}
          onCreated={(def) => {
            setDefs((prev) => [...prev, def]);
            setShowModal(false);
          }}
        />
      )}
    </div>
  );
}
