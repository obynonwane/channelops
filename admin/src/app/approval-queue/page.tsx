'use client';

import { useState, useEffect } from 'react';
import { adminFetch, isSuperAdmin } from '@/lib/admin-fetch';
import { usePagedFetch } from '@/lib/use-paged-fetch';
import { ShowMore } from '@/components/ShowMore';
import {
  Btn,
  Card,
  EmptyState,
  FormField,
  Modal,
  Note,
  PageHead,
  Pill,
  Segmented,
  Table,
  TextArea,
  type Tone,
} from '@/components/ui';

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

const STATUS: Record<string, { tone: Tone; label: string }> = {
  pending: { tone: 'warn', label: 'Pending' },
  approved: { tone: 'good', label: 'Approved' },
  declined: { tone: 'bad', label: 'Declined' },
  expired: { tone: 'idle', label: 'Expired' },
};

function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? { tone: 'idle' as Tone, label: status };
  return <Pill tone={s.tone}>{s.label}</Pill>;
}

function ReasonCell({ item }: { item: ApprovalItem }) {
  return (
    <td style={{ maxWidth: 240 }}>
      <span style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
        {item.reason}
      </span>
      {item.reviewReason && <div className="ui-sub">Review: {item.reviewReason}</div>}
    </td>
  );
}

function ApprovalRow(p: {
  item: ApprovalItem;
  superAdmin: boolean;
  onApprove: (i: ApprovalItem) => void;
  onDecline: (i: ApprovalItem) => void;
}) {
  const { item } = p;
  return (
    <tr className="ui-tr">
      <td style={{ fontWeight: 600 }}>{ACTION_LABELS[item.actionType] ?? item.actionType}</td>
      <td>{item.orgName ?? '—'}</td>
      <td>{item.requestedBy}</td>
      <ReasonCell item={item} />
      <td className="ui-num">{new Date(item.createdAt).toLocaleDateString()}</td>
      <td className="ui-num">{item.expiresAt ? new Date(item.expiresAt).toLocaleDateString() : '—'}</td>
      <td>
        <StatusBadge status={item.status} />
        {item.reviewedBy && <div className="ui-sub">by {item.reviewedBy}</div>}
      </td>
      {p.superAdmin && (
        <td>
          {item.status === 'pending' && (
            <div style={{ display: 'flex', gap: 8 }}>
              <Btn small onClick={() => p.onApprove(item)}>
                Approve
              </Btn>
              <Btn small variant="danger" onClick={() => p.onDecline(item)}>
                Decline
              </Btn>
            </div>
          )}
        </td>
      )}
    </tr>
  );
}

function ReviewModal(p: {
  modal: NonNullable<ModalState>;
  note: string;
  setNote: (v: string) => void;
  error: string;
  submitting: boolean;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  const approve = p.modal.type === 'approve';
  const { item } = p.modal;
  return (
    <Modal
      onClose={p.onCancel}
      title={approve ? 'Approve request' : 'Decline request'}
      subtitle={
        <>
          {ACTION_LABELS[item.actionType] ?? item.actionType}
          {item.orgName && (
            <>
              {' '}
              for <strong>{item.orgName}</strong>
            </>
          )}
        </>
      }
    >
      <FormField label={approve ? 'Approval note (required)' : 'Reason for declining (required)'}>
        <TextArea
          rows={3}
          value={p.note}
          onChange={(e) => p.setNote(e.target.value)}
          placeholder={approve ? 'Reason for approving…' : 'Why is this being declined?'}
        />
      </FormField>
      <Note message={p.error ? { ok: false, text: p.error } : null} />
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
        <Btn variant="secondary" disabled={p.submitting} onClick={p.onCancel}>
          Cancel
        </Btn>
        <Btn variant={approve ? 'primary' : 'danger-solid'} disabled={p.submitting} onClick={p.onSubmit}>
          {p.submitting ? '…' : approve ? 'Approve' : 'Decline'}
        </Btn>
      </div>
    </Modal>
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

  const headers = [
    'Action',
    'Org',
    'Requested by',
    'Reason',
    'Requested',
    'Expires',
    'Status',
    ...(superAdmin ? ['Actions'] : []),
  ];
  return (
    <div className="ui-page" style={{ maxWidth: 1280 }}>
      {modal && (
        <ReviewModal
          modal={modal}
          note={modalNote}
          setNote={setModalNote}
          error={submitError}
          submitting={submitting}
          onSubmit={() => void handleSubmit()}
          onCancel={() => setModal(null)}
        />
      )}
      <PageHead title={pendingCount > 0 ? `Approval queue (${pendingCount} waiting)` : 'Approval queue'}>
        High-impact actions that need a second Super Admin to approve. Refresh to see the latest.
      </PageHead>
      <div style={{ marginBottom: 16 }}>
        <Segmented
          options={[
            { id: 'pending', label: `Pending${pendingCount > 0 ? ` (${pendingCount})` : ''}` },
            { id: 'all', label: 'All' },
          ]}
          value={activeTab}
          onChange={setActiveTab}
        />
      </div>
      <Note message={error ? { ok: false, text: error } : null} />
      <Card>
        {loading && <EmptyState title="Loading queue…" />}
        {!loading && items.length === 0 && (
          <EmptyState title={activeTab === 'pending' ? 'No pending approvals' : 'No approvals yet'}>
            {activeTab === 'pending' ? 'Requests that need a second Super Admin show up here.' : undefined}
          </EmptyState>
        )}
        {!loading && items.length > 0 && (
          <Table headers={headers}>
            {items.map((item) => (
              <ApprovalRow
                key={item.id}
                item={item}
                superAdmin={superAdmin}
                onApprove={openApprove}
                onDecline={openDecline}
              />
            ))}
          </Table>
        )}
      </Card>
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
