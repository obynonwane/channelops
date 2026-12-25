'use client';

import { useEffect, useState } from 'react';
import { useSpace } from '../../../../contexts/SpaceContext';
import { useRouter } from 'next/navigation';
import ShowMore from '../../../../components/ShowMore';
import { announcementTemplates, auth, type AnnouncementTemplate } from '../../../../lib/api';
import { usePagedList } from '../../../../lib/use-paged-list';

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '7px 11px',
  border: '1px solid var(--color-border)',
  borderRadius: 4,
  fontSize: 13,
  background: '#fff',
  color: 'var(--color-text)',
  outline: 'none',
  fontFamily: 'inherit',
  boxSizing: 'border-box',
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 13,
  fontWeight: 500,
  marginBottom: 5,
  color: 'var(--color-text)',
};

type FormData = {
  name: string;
  category: string;
  description: string;
  source: string;
  visibility: 'personal' | 'org';
  shared: boolean;
};

const EMPTY_FORM: FormData = {
  name: '',
  category: '',
  description: '',
  source: '',
  visibility: 'org',
  shared: false,
};

export default function TemplatesPage() {
  const router = useRouter();
  const { activeSpaceId, activeSpace } = useSpace();
  const [orgRole, setOrgRole] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    auth
      .me()
      .then((r) => setOrgRole(r.orgRole ?? null))
      .catch(() => {});
  }, []);
  const viewerOnly =
    activeSpace?.myRole === 'space_viewer' &&
    orgRole !== undefined &&
    orgRole !== 'org_admin' &&
    orgRole !== 'org_owner';
  const canChange = () => !viewerOnly;
  const list = usePagedList<AnnouncementTemplate>(
    (cursor) =>
      announcementTemplates
        .list({ cursor })
        .then((d) => ({ items: d.templates, nextCursor: d.nextCursor, total: d.total })),
    `templates:${activeSpaceId ?? ''}`,
  );
  const { rows: templates, loading } = list;
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormData>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  function openCreate() {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setShowForm(true);
    setError('');
  }

  function openEdit(t: AnnouncementTemplate) {
    setForm({
      name: t.name,
      category: t.category ?? '',
      description: t.description ?? '',
      source: t.source,
      visibility: t.visibility,
      shared: t.shared,
    });
    setEditingId(t.id);
    setShowForm(true);
    setError('');
  }

  async function handleSave() {
    if (!form.name.trim() || !form.source.trim()) return;
    setSaving(true);
    setError('');
    try {
      const body = {
        name: form.name.trim(),
        source: form.source.trim(),
        ...(form.category.trim() && { category: form.category.trim() }),
        ...(form.description.trim() && { description: form.description.trim() }),
        visibility: form.visibility,
        shared: form.shared,
      };
      if (editingId) {
        await announcementTemplates.update(editingId, body);
      } else {
        await announcementTemplates.create(body);
      }
      setShowForm(false);
      setForm(EMPTY_FORM);
      setEditingId(null);
      void list.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save template');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    setConfirmDeleteId(null);
    setDeleteId(id);
    try {
      await announcementTemplates.delete(id);
      list.removeWhere((t) => t.id === id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete template');
    } finally {
      setDeleteId(null);
    }
  }

  function useTemplate(t: AnnouncementTemplate) {
    const params = new URLSearchParams({ templateSource: t.source, templateName: t.name });
    router.push(`/announcements/new?${params.toString()}`);
  }

  return (
    <div style={{ padding: 32, maxWidth: 720 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Announcement templates</h1>
          <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '4px 0 0' }}>
            Save reusable message drafts to speed up recurring announcements.
          </p>
        </div>
        {!viewerOnly && (
          <button
            onClick={openCreate}
            className="btn btn-primary"
            style={{ fontSize: 13, padding: '8px 14px', flexShrink: 0 }}
          >
            + New template
          </button>
        )}
      </div>

      {error && (
        <div
          style={{
            padding: '10px 12px',
            background: 'var(--color-error-light)',
            border: '1px solid #FECACA',
            borderRadius: 4,
            fontSize: 13,
            color: 'var(--color-error)',
            marginBottom: 16,
          }}
        >
          {error}
        </div>
      )}

      {showForm && (
        <div
          style={{
            border: '1px solid var(--color-border)',
            borderRadius: 8,
            padding: 20,
            marginBottom: 24,
            background: 'var(--color-surface)',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <h2 style={{ fontSize: 15, fontWeight: 600, margin: 0 }}>{editingId ? 'Edit template' : 'New template'}</h2>

          <div>
            <label style={labelStyle}>
              Name <span style={{ color: '#EF4444' }}>*</span>
            </label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              style={inputStyle}
              placeholder="Quarterly update"
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <div>
              <label style={labelStyle}>Category</label>
              <input
                type="text"
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                style={inputStyle}
                placeholder="e.g. Security, Maintenance"
              />
            </div>
            <div>
              <label style={labelStyle}>Visibility</label>
              <select
                value={form.visibility}
                onChange={(e) => setForm((f) => ({ ...f, visibility: e.target.value as 'personal' | 'org' }))}
                style={inputStyle}
              >
                <option value="org">Everyone in the Space</option>
                <option value="personal">Only me</option>
              </select>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, marginTop: 8 }}>
                <input
                  type="checkbox"
                  checked={form.shared}
                  onChange={(e) => setForm((f) => ({ ...f, shared: e.target.checked }))}
                />
                Share with every Space
              </label>
            </div>
          </div>

          <div>
            <label style={labelStyle}>Description</label>
            <input
              type="text"
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              style={inputStyle}
              placeholder="When to use this template"
            />
          </div>

          <div>
            <label style={labelStyle}>
              Message (Markdown) <span style={{ color: '#EF4444' }}>*</span>
            </label>
            <textarea
              rows={8}
              value={form.source}
              onChange={(e) => setForm((f) => ({ ...f, source: e.target.value }))}
              style={{ ...inputStyle, fontFamily: 'monospace', resize: 'vertical' }}
              placeholder="Write your template in Markdown…"
            />
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={handleSave}
              disabled={saving || !form.name.trim() || !form.source.trim()}
              className="btn btn-primary"
              style={{ fontSize: 13, padding: '8px 14px' }}
            >
              {saving ? 'Saving…' : editingId ? 'Save changes' : 'Create template'}
            </button>
            <button
              onClick={() => {
                setShowForm(false);
                setEditingId(null);
                setForm(EMPTY_FORM);
              }}
              className="btn"
              style={{ fontSize: 13, padding: '8px 14px' }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Loading…</p>
      ) : templates.length === 0 && !showForm && !list.failed ? (
        <div
          style={{
            textAlign: 'center',
            padding: '48px 24px',
            border: '1px dashed var(--color-border)',
            borderRadius: 8,
            color: 'var(--color-text-secondary)',
            fontSize: 13,
          }}
        >
          <p style={{ margin: '0 0 12px' }}>No templates yet.</p>
          {!viewerOnly && (
            <button onClick={openCreate} className="btn btn-primary" style={{ fontSize: 13 }}>
              Create your first template
            </button>
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {templates.map((t) => (
            <div
              key={t.id}
              style={{
                border: '1px solid var(--color-border)',
                borderRadius: 8,
                padding: 16,
                background: 'var(--color-surface)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: 12,
                  marginBottom: t.description ? 6 : 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 600, fontSize: 14 }}>{t.name}</span>
                  {t.category && (
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 500,
                        padding: '2px 7px',
                        borderRadius: 10,
                        background: 'var(--color-surface-subtle)',
                        border: '1px solid var(--color-border)',
                        color: 'var(--color-text-secondary)',
                      }}
                    >
                      {t.category}
                    </span>
                  )}
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 500,
                      padding: '2px 7px',
                      borderRadius: 10,
                      background: t.visibility === 'personal' ? '#EFF6FF' : '#F0FDF4',
                      border: `1px solid ${t.visibility === 'personal' ? '#BFDBFE' : '#BBF7D0'}`,
                      color: t.visibility === 'personal' ? '#1D4ED8' : '#166534',
                    }}
                  >
                    {t.visibility === 'personal' ? 'Personal' : t.shared ? 'Every Space' : 'This Space'}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  <button
                    onClick={() => useTemplate(t)}
                    className="btn btn-primary"
                    style={{ fontSize: 12, padding: '4px 10px' }}
                  >
                    Use
                  </button>
                  {canChange() && (
                    <button
                      onClick={() => openEdit(t)}
                      className="btn btn-secondary"
                      style={{ fontSize: 12, padding: '4px 10px' }}
                    >
                      Edit
                    </button>
                  )}
                  {!canChange() ? null : confirmDeleteId === t.id ? (
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontSize: 12, color: 'var(--color-error)', fontWeight: 500 }}>Delete?</span>
                      <button
                        onClick={() => handleDelete(t.id)}
                        disabled={deleteId === t.id}
                        className="btn"
                        style={{
                          fontSize: 12,
                          padding: '4px 10px',
                          background: 'var(--color-error)',
                          color: '#fff',
                          border: 'none',
                        }}
                      >
                        {deleteId === t.id ? '…' : 'Yes, delete'}
                      </button>
                      <button
                        onClick={() => setConfirmDeleteId(null)}
                        className="btn btn-secondary"
                        style={{ fontSize: 12, padding: '4px 10px' }}
                      >
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button
                      onClick={() => setConfirmDeleteId(t.id)}
                      className="btn btn-secondary"
                      style={{ fontSize: 12, padding: '4px 10px', color: 'var(--color-error)' }}
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
              {t.description && (
                <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: '0 0 10px' }}>
                  {t.description}
                </p>
              )}
              <pre
                style={{
                  fontSize: 12,
                  fontFamily: 'monospace',
                  color: 'var(--color-text-secondary)',
                  background: 'var(--color-bg)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 4,
                  padding: '8px 10px',
                  margin: 0,
                  whiteSpace: 'pre-wrap',
                  maxHeight: 80,
                  overflow: 'hidden',
                }}
              >
                {t.source.length > 200 ? t.source.slice(0, 200) + '…' : t.source}
              </pre>
            </div>
          ))}
        </div>
      )}
      {!loading && (
        <ShowMore
          shown={templates.length}
          total={list.total}
          hasMore={list.hasMore}
          loading={list.loadingMore}
          failed={list.failed}
          noun="templates"
          onMore={list.loadMore}
          onRetry={list.retry}
        />
      )}
    </div>
  );
}
