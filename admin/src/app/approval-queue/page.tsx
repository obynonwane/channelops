'use client';

import { useState, useEffect } from 'react';
import { adminFetch, isSuperAdmin } from '@/lib/admin-fetch';
import { usePagedFetch } from '@/lib/use-paged-fetch';
import { ShowMore } from '@/components/ShowMore';

type ApprovalItem = {
  id: string;
  requestedBy: string;
  actionType: string;
  orgName: string | null;
  orgId: string | null;
  reason: string;
  status: 'pending' | 'approved' | 'declined' | 'expired';
  reviewedBy: string | null;
  reviewReason: string | null;
  expiresAt: string | null;
  createdAt: string;
};

const ACTION_LABELS: Record<string, string> = {
  org_delete: 'Org deletion',
  large_credit: 'Large credit',
  plan_downgrade: 'Plan downgrade',
};

const STATUS_STYLES: Record<string, { bg: string; color: string; label: string }> = {
  pending: { bg: '#FEF3C7', color: '#92400E', label: 'Pending' },
  approved: { bg: '#D1FAE5', color: '#065F46', label: 'Approved' },
  declined: { bg: '#FEE2E2', color: '#991B1B', label: 'Declined' },
  expired: { bg: '#F3F4F6', color: '#6B7280', label: 'Expired' },
};

function StatusBadge({ status }: { status: string }) {
  const s = STATUS_STYLES[status] ?? { bg: '#F3F4F6', color: '#6B7280', label: status };
  return (
    <span
      style={{
        fontSize: 11,
        fontWeight: 700,
        padding: '2px 8px',
        borderRadius: 20,
        background: s.bg,
        color: s.color,
        display: 'inline-block',
      }}
    >
      {s.label}
    </span>
  );
}

type ModalState = { type: 'approve'; item: ApprovalItem } | { type: 'decline'; item: ApprovalItem } | null;

/** The waiting count beside the Pending tab. On the All tab it is read on its own, so it never disappears. */
function usePendingCount(tab: 'pending' | 'all', list: { total: number | null; rows: unknown[] }) {
  const [other, setOther] = useState(0);
  useEffect(() => {
    if (tab !== 'all') return;
    adminFetch<{ total?: number }>('/admin/approval-queue?status=pending&limit=1')
      .then((r) => setOther(r.total ?? 0))
      .catch(() => setOther(0));
  }, [tab, list.rows.length]);
  return tab === 'pending' ? (list.total ?? list.rows.length) : other;
}

export default function ApprovalQueuePage() {
  const [superAdmin, setSuperAdmin] = useState(false);
  const [activeTab, setActiveTab] = useState<'pending' | 'all'>('pending');
  const list = usePagedFetch<ApprovalItem>(
    `/admin/approval-queue${activeTab === 'pending' ? '?status=pending' : ''}`,
    'entries',
  );
  const { rows: items, loading, error } = list;
  const [modal, setModal] = useState<ModalState>(null);
  const [modalNote, setModalNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    setSuperAdmin(isSuperAdmin());
  }, []);

  const visible = items;
  const pendingCount = usePendingCount(activeTab, list);

  const openApprove = (item: ApprovalItem) => {
    setModal({ type: 'approve', item });
    setModalNote('');
    setSubmitError('');
  };

  const openDecline = (item: ApprovalItem) => {
    setModal({ type: 'decline', item });
    setModalNote('');
    setSubmitError('');
  };

  const handleSubmit = async () => {
    if (!modal) return;
    if (!modalNote.trim()) {
      setSubmitError(modal.type === 'approve' ? 'A note is required to approve.' : 'A reason is required to decline.');
      return;
    }
    setSubmitting(true);
    setSubmitError('');
    try {
      if (modal.type === 'approve') {
        await adminFetch<unknown>(`/admin/approval-queue/${modal.item.id}/approve`, {
          method: 'POST',
          body: JSON.stringify({ reason: modalNote.trim() }),
        });
      } else {
        await adminFetch<unknown>(`/admin/approval-queue/${modal.item.id}/reject`, {
          method: 'POST',
          body: JSON.stringify({ reason: modalNote.trim() }),
        });
      }
      setModal(null);
      list.reload();
    } catch (e) {
      setSubmitError(String(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      {/* Modal */}
      {modal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 999,
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: 10,
              padding: '1.75rem 2rem',
              width: 420,
              maxWidth: '90vw',
              boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
            }}
          >
            <h3 style={{ margin: '0 0 0.25rem', fontSize: 15, fontWeight: 700 }}>
              {modal.type === 'approve' ? 'Approve request' : 'Decline request'}
            </h3>
            <p style={{ margin: '0 0 1rem', fontSize: 13, color: '#666' }}>
              {ACTION_LABELS[modal.item.actionType] ?? modal.item.actionType}
              {modal.item.orgName && (
                <>
                  {' '}
                  for <strong>{modal.item.orgName}</strong>
                </>
              )}
            </p>

            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#555', marginBottom: 5 }}>
                {modal.type === 'approve' ? 'Approval note (required)' : 'Reason for declining (required)'}
              </label>
              <textarea
                value={modalNote}
                onChange={(e) => setModalNote(e.target.value)}
                placeholder={modal.type === 'approve' ? 'Reason for approving…' : 'Why is this being declined?'}
                rows={3}
                style={{
                  width: '100%',
                  padding: '0.5rem 0.6rem',
                  border: '1px solid #D1CEC9',
                  borderRadius: 6,
                  fontSize: 13,
                  boxSizing: 'border-box',
                  resize: 'vertical',
                }}
              />
            </div>

            {submitError && <p style={{ fontSize: 13, color: '#DC2626', margin: '0 0 0.75rem' }}>{submitError}</p>}

            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <button
                onClick={() => void handleSubmit()}
                disabled={submitting}
                style={{
                  flex: 1,
                  padding: '0.6rem',
                  background: modal.type === 'approve' ? '#059669' : '#DC2626',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 6,
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: submitting ? 'not-allowed' : 'pointer',
                  opacity: submitting ? 0.7 : 1,
                }}
              >
                {submitting ? '…' : modal.type === 'approve' ? 'Approve' : 'Decline'}
              </button>
              <button
                onClick={() => setModal(null)}
                disabled={submitting}
                style={{
                  flex: 1,
                  padding: '0.6rem',
                  background: '#fff',
                  color: '#555',
                  border: '1px solid #D1CEC9',
                  borderRadius: 6,
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`@keyframes _spin { to { transform: rotate(360deg); } }`}</style>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: '#0F0E0C' }}>Approval queue</h1>
        {pendingCount > 0 && (
          <span
            style={{
              background: '#C84000',
              color: '#fff',
              fontSize: 11,
              fontWeight: 700,
              padding: '2px 8px',
              borderRadius: 20,
            }}
          >
            {pendingCount}
          </span>
        )}
      </div>
      <p style={{ margin: '0 0 1.25rem', fontSize: 13, color: '#666' }}>
        High-impact actions that require a second Super Admin to approve. Refresh to see latest.
      </p>

      {/* Tabs */}
      <div style={{ display: 'flex', borderBottom: '1px solid #E5E3DF', marginBottom: '1.25rem' }}>
        {(['pending', 'all'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            style={{
              padding: '0.45rem 1rem',
              fontSize: 13,
              fontWeight: activeTab === tab ? 700 : 400,
              color: activeTab === tab ? '#C84000' : '#666',
              background: 'none',
              border: 'none',
              borderBottom: activeTab === tab ? '2px solid #C84000' : '2px solid transparent',
              cursor: 'pointer',
              textTransform: 'capitalize',
            }}
          >
            {tab === 'pending' ? `Pending${pendingCount > 0 ? ` (${pendingCount})` : ''}` : 'All'}
          </button>
        ))}
      </div>

      {error && <p style={{ color: '#C84000', fontSize: 13, marginBottom: '1rem' }}>{error}</p>}

      {loading ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#888', fontSize: 13 }}>
          <div
            style={{
              width: 18,
              height: 18,
              border: '3px solid #E5E3DF',
              borderTopColor: '#C84000',
              borderRadius: '50%',
              animation: '_spin 0.8s linear infinite',
              flexShrink: 0,
            }}
          />
          Loading queue…
        </div>
      ) : (
        <div style={{ background: '#fff', border: '1px solid #E5E3DF', borderRadius: 8, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: '#F9F8F6', borderBottom: '1px solid #E5E3DF', textAlign: 'left' }}>
                <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Action</th>
                <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Org</th>
                <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Requested by</th>
                <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Reason</th>
                <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Requested</th>
                <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Expires</th>
                <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Status</th>
                {superAdmin && <th style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#555' }}>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {visible.map((item) => (
                <tr key={item.id} style={{ borderBottom: '1px solid #E5E3DF' }}>
                  <td style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>
                    {ACTION_LABELS[item.actionType] ?? item.actionType}
                  </td>
                  <td style={{ padding: '0.75rem 1rem', color: '#555' }}>{item.orgName ?? '—'}</td>
                  <td style={{ padding: '0.75rem 1rem', color: '#555', fontSize: 12 }}>{item.requestedBy}</td>
                  <td style={{ padding: '0.75rem 1rem', color: '#666', fontSize: 12, maxWidth: 200 }}>
                    <span
                      style={{
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {item.reason}
                    </span>
                    {item.reviewReason && (
                      <div style={{ marginTop: 4, fontSize: 11, color: '#aaa', fontStyle: 'italic' }}>
                        Review: {item.reviewReason}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '0.75rem 1rem', color: '#888', fontSize: 12, whiteSpace: 'nowrap' }}>
                    {new Date(item.createdAt).toLocaleDateString()}
                  </td>
                  <td style={{ padding: '0.75rem 1rem', color: '#888', fontSize: 12, whiteSpace: 'nowrap' }}>
                    {item.expiresAt ? new Date(item.expiresAt).toLocaleDateString() : '—'}
                  </td>
                  <td style={{ padding: '0.75rem 1rem' }}>
                    <StatusBadge status={item.status} />
                    {item.reviewedBy && (
                      <div style={{ fontSize: 10, color: '#aaa', marginTop: 3 }}>by {item.reviewedBy}</div>
                    )}
                  </td>
                  {superAdmin && (
                    <td style={{ padding: '0.75rem 1rem' }}>
                      {item.status === 'pending' && (
                        <div style={{ display: 'flex', gap: '0.4rem' }}>
                          <button
                            onClick={() => openApprove(item)}
                            style={{
                              padding: '0.3rem 0.65rem',
                              background: '#059669',
                              color: '#fff',
                              border: 'none',
                              borderRadius: 5,
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            Approve
                          </button>
                          <button
                            onClick={() => openDecline(item)}
                            style={{
                              padding: '0.3rem 0.65rem',
                              background: '#fff',
                              color: '#DC2626',
                              border: '1px solid #FECACA',
                              borderRadius: 5,
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            Decline
                          </button>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td
                    colSpan={superAdmin ? 8 : 7}
                    style={{ padding: '2rem', textAlign: 'center', color: '#aaa', fontSize: 13 }}
                  >
                    {activeTab === 'pending' ? 'No pending approvals' : 'No approvals yet'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <ShowMore
        shown={items.length}
        total={list.total}
        hasMore={list.hasMore}
        loading={list.loadingMore}
        onMore={() => void list.loadMore()}
      />
    </div>
  );
}
