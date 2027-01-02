'use client';

import { useEffect, useState } from 'react';
import { campaigns as campaignsApi } from '../../../lib/api';
import { usePagedList } from '../../../lib/use-paged-list';
import ShowMore from '../../../components/ShowMore';
import { useSpace } from '../../../contexts/SpaceContext';
import { PageContainer } from '../../../components/PageContainer';
import CampaignDetailView, { type CampaignDetail } from '../../../components/CampaignDetailView';

type Campaign = {
  id: string;
  name: string;
  description: string | null;
  status: string;
  spaceId: string;
  createdAt: string;
  announcementCount: number;
};

const STATUS_COLORS: Record<string, { bg: string; color: string }> = {
  draft: { bg: '#F7F6F3', color: '#6B7280' },
  active: { bg: '#ecfdf5', color: '#059669' },
  completed: { bg: '#eff6ff', color: '#2563eb' },
  archived: { bg: '#fef2f2', color: '#9ca3af' },
};

function SkeletonRow() {
  return (
    <div
      style={{
        background: '#fff',
        border: '1px solid #E5E3DF',
        borderRadius: 8,
        padding: '1rem 1.5rem',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
      }}
    >
      <div style={{ flex: 1 }}>
        <div style={{ height: 14, width: '40%', background: '#F0EEE9', borderRadius: 4, marginBottom: 8 }} />
        <div style={{ height: 12, width: '60%', background: '#F7F6F3', borderRadius: 4 }} />
      </div>
      <div style={{ width: 60, height: 32, background: '#F7F6F3', borderRadius: 6 }} />
    </div>
  );
}

export default function CampaignsPage() {
  const { activeSpaceId } = useSpace();
  const paged = usePagedList<Campaign>(
    (cursor) =>
      campaignsApi
        .list(activeSpaceId ?? undefined, { cursor })
        .then((r) => ({ items: r.campaigns, nextCursor: r.nextCursor, total: r.total })),
    activeSpaceId ?? '',
    !!activeSpaceId,
  );
  const { rows: list, loading } = paged;
  const loadError = paged.failed && list.length === 0 ? 'Failed to load campaigns.' : '';
  const [selected, setSelected] = useState<CampaignDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: '', description: '', spaceId: '' });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  function openCreateModal() {
    setShowCreate(true);
    setFormError('');
    setForm((f) => ({ ...f, spaceId: activeSpaceId ?? '' }));
  }

  async function openDetail(id: string) {
    setDetailLoading(true);
    try {
      const detail = await campaignsApi.get(id);
      setSelected(detail);
    } catch (e) {
      console.error(e);
    } finally {
      setDetailLoading(false);
    }
  }

  useEffect(() => {
    const open = new URLSearchParams(window.location.search).get('open');
    if (open) void openDetail(open);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- opens the campaign named in the address once, on arrival
  }, []);

  async function create() {
    if (!form.name.trim()) {
      setFormError('Campaign name is required.');
      return;
    }
    if (!form.spaceId) {
      setFormError('Please select a space.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await campaignsApi.create(form.name, form.spaceId, form.description || undefined);
      setShowCreate(false);
      setForm({ name: '', description: '', spaceId: activeSpaceId ?? '' });
      void paged.refresh();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Failed to create campaign.');
    } finally {
      setSaving(false);
    }
  }

  if (selected) {
    return (
      <PageContainer>
        <CampaignDetailView
          detail={selected}
          onBack={() => {
            setSelected(null);
            void paged.refresh();
          }}
          onChanged={() => void openDetail(selected.campaign.id)}
        />
        {detailLoading && (
          <div style={{ textAlign: 'center', padding: '1rem', color: 'var(--color-text-secondary)', fontSize: 13 }}>
            Refreshing…
          </div>
        )}
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <div
        style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '1.5rem' }}
      >
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: '#0F0E0C', margin: '0 0 4px' }}>Campaigns</h1>
          <p style={{ color: '#6B7280', fontSize: 14, margin: 0 }}>
            Group announcements that belong together. An announcement is in one campaign at a time.
          </p>
        </div>
        <button
          onClick={openCreateModal}
          style={{
            background: 'var(--color-brand-ink)',
            color: '#fff',
            border: 'none',
            borderRadius: 6,
            padding: '8px 16px',
            fontSize: 13,
            fontWeight: 600,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          + New campaign
        </button>
      </div>

      {/* Create modal */}
      {showCreate && (
        <>
          <div
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 100 }}
            onClick={() => setShowCreate(false)}
          />
          <div
            style={{
              position: 'fixed',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%,-50%)',
              background: '#fff',
              borderRadius: 10,
              padding: '2rem',
              width: 'min(460px, calc(100vw - 2rem))',
              zIndex: 101,
              boxShadow: '0 20px 60px rgba(0,0,0,0.2)',
            }}
          >
            <h2 style={{ fontSize: 17, fontWeight: 700, margin: '0 0 1.5rem', color: '#0F0E0C' }}>New Campaign</h2>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 4 }}>
              Campaign name *
            </label>
            <input
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Q4 Partner Engagement"
              autoFocus
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: 6,
                border: '1px solid #E5E3DF',
                fontSize: 14,
                marginBottom: '1rem',
                boxSizing: 'border-box',
              }}
            />
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#374151', marginBottom: 4 }}>
              Description <span style={{ color: '#9CA3AF', fontWeight: 400 }}>(optional)</span>
            </label>
            <textarea
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="Brief description of this campaign's purpose…"
              rows={2}
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: 6,
                border: '1px solid #E5E3DF',
                fontSize: 14,
                resize: 'vertical',
                marginBottom: '1rem',
                boxSizing: 'border-box',
              }}
            />
            {formError && <p style={{ fontSize: 13, color: '#dc2626', margin: '0 0 1rem' }}>{formError}</p>}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button
                onClick={() => setShowCreate(false)}
                style={{
                  background: '#fff',
                  border: '1px solid #E5E3DF',
                  borderRadius: 6,
                  padding: '8px 16px',
                  fontSize: 13,
                  cursor: 'pointer',
                  color: '#6B7280',
                }}
              >
                Cancel
              </button>
              <button
                onClick={create}
                disabled={saving}
                style={{
                  background: 'var(--color-brand-ink)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 6,
                  padding: '8px 16px',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                  opacity: saving ? 0.7 : 1,
                }}
              >
                {saving ? 'Creating…' : 'Create campaign'}
              </button>
            </div>
          </div>
        </>
      )}

      {loading && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {[1, 2, 3].map((i) => (
            <SkeletonRow key={i} />
          ))}
        </div>
      )}

      {!loading && loadError && (
        <div
          style={{
            textAlign: 'center',
            padding: '3rem',
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: 8,
          }}
        >
          <p style={{ fontSize: 14, color: '#dc2626', margin: '0 0 1rem' }}>{loadError}</p>
          <button
            onClick={() => void paged.retry()}
            style={{
              background: 'var(--color-brand-ink)',
              color: '#fff',
              border: 'none',
              borderRadius: 6,
              padding: '8px 20px',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !loadError && list.length === 0 && (
        <div
          style={{
            textAlign: 'center',
            padding: '4rem 2rem',
            background: '#fff',
            border: '1px solid #E5E3DF',
            borderRadius: 8,
          }}
        >
          <div style={{ fontSize: 36, marginBottom: 12 }}>📋</div>
          <h3 style={{ fontSize: 16, fontWeight: 600, color: '#0F0E0C', margin: '0 0 6px' }}>No campaigns yet</h3>
          <p
            style={{
              fontSize: 14,
              color: '#6B7280',
              margin: '0 0 1.5rem',
              maxWidth: 400,
              marginLeft: 'auto',
              marginRight: 'auto',
            }}
          >
            Group announcements into campaigns to organise multi-part communication programmes — onboarding sequences,
            quarterly check-ins, and more.
          </p>
          <button
            onClick={openCreateModal}
            style={{
              background: 'var(--color-brand-ink)',
              color: '#fff',
              border: 'none',
              borderRadius: 6,
              padding: '8px 20px',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Create your first campaign
          </button>
        </div>
      )}

      {!loading && !loadError && list.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {list.map((c) => {
            const badge = STATUS_COLORS[c.status] ?? STATUS_COLORS['draft']!;
            return (
              <div
                key={c.id}
                onClick={() => openDetail(c.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && openDetail(c.id)}
                style={{
                  background: '#fff',
                  border: '1px solid #E5E3DF',
                  borderRadius: 8,
                  padding: '1rem 1.5rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  transition: 'border-color 150ms, box-shadow 150ms',
                }}
                onMouseEnter={(e) => {
                  (e.currentTarget as HTMLElement).style.borderColor = 'var(--color-brand)';
                  (e.currentTarget as HTMLElement).style.boxShadow = '0 0 0 2px rgba(var(--color-brand-rgb), 0.1)';
                }}
                onMouseLeave={(e) => {
                  (e.currentTarget as HTMLElement).style.borderColor = '#E5E3DF';
                  (e.currentTarget as HTMLElement).style.boxShadow = 'none';
                }}
              >
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <span style={{ fontSize: 14, fontWeight: 600, color: '#0F0E0C' }}>{c.name}</span>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: '1px 8px',
                        borderRadius: 20,
                        background: badge.bg,
                        color: badge.color,
                        textTransform: 'capitalize',
                      }}
                    >
                      {c.status}
                    </span>
                  </div>
                  {c.description && <p style={{ fontSize: 13, color: '#6B7280', margin: 0 }}>{c.description}</p>}
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <p style={{ fontSize: 13, fontWeight: 600, color: '#0F0E0C', margin: 0 }}>{c.announcementCount}</p>
                  <p style={{ fontSize: 12, color: '#6B7280', margin: 0 }}>
                    announcement{c.announcementCount !== 1 ? 's' : ''}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {!loading && !loadError && list.length > 0 && (
        <ShowMore
          shown={list.length}
          total={paged.total}
          hasMore={paged.hasMore}
          loading={paged.loadingMore}
          failed={paged.failed}
          noun="campaigns"
          onMore={paged.loadMore}
          onRetry={paged.retry}
        />
      )}
    </PageContainer>
  );
}
