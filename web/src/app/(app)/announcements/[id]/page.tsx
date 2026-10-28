'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  announcements as announcementsApi,
  announcementVersions,
  type Announcement,
  type DeliveryRow,
  type AnnouncementVersion,
} from '../../../../lib/api';
import { PLATFORM_COLORS } from '../../../../lib/platform';
import { fmtDatetime } from '../../../../lib/fmt';

const STATUS_BADGE: Record<string, { bg: string; text: string }> = {
  pending: { bg: 'rgba(100,116,139,0.15)', text: '#64748B' },
  sent:    { bg: 'rgba(74,222,128,0.12)',  text: '#4ADE80' },
  failed:  { bg: 'rgba(248,113,113,0.12)', text: '#F87171' },
  skipped: { bg: 'rgba(100,116,139,0.12)', text: '#475569' },
};

const ANN_STATUS_LABEL: Record<string, string> = {
  draft:            'Draft',
  pending_approval: 'Pending approval',
  approved:         'Scheduled',
  sending:          'Sending…',
  sent:             'Sent',
  failed:           'Failed',
  cancelled:        'Cancelled',
};


export default function AnnouncementDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [ann, setAnn] = useState<Announcement | null>(null);
  const [delivery, setDelivery] = useState<DeliveryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionError, setActionError] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [approving, setApproving] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [versions, setVersions] = useState<AnnouncementVersion[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [restoringVersion, setRestoringVersion] = useState<number | null>(null);

  useEffect(() => {
    if (!id) return;
    Promise.all([
      announcementsApi.get(id),
      announcementsApi.delivery(id),
    ])
      .then(([a, d]) => {
        setAnn(a.announcement);
        setDelivery(d.delivery);
      })
      .catch(() => {/* not authed */})
      .finally(() => setLoading(false));
  }, [id]);

  async function handleApprove() {
    if (!id || !ann) return;
    setApproving(true);
    setActionError('');
    try {
      const { status } = await announcementsApi.approve(id);
      setAnn({ ...ann, status });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not approve. Please try again.');
    } finally {
      setApproving(false);
    }
  }

  async function handleReject() {
    if (!id || !ann) return;
    setRejecting(true);
    setActionError('');
    try {
      await announcementsApi.reject(id);
      setAnn({ ...ann, status: 'draft' });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not reject. Please try again.');
    } finally {
      setRejecting(false);
    }
  }

  async function handleCancel() {
    if (!id || !ann) return;
    setCancelling(true);
    setActionError('');
    try {
      await announcementsApi.cancel(id);
      setAnn({ ...ann, status: 'cancelled' });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not cancel. Please try again.');
    } finally {
      setCancelling(false);
    }
  }

  async function handleToggleHistory() {
    if (!id) return;
    if (!showHistory) {
      setVersionsLoading(true);
      try {
        const { versions: v } = await announcementVersions.list(id);
        setVersions(v);
      } catch {
        /* ignore */
      } finally {
        setVersionsLoading(false);
      }
    }
    setShowHistory(s => !s);
  }

  async function handleRestore(version: number) {
    if (!id) return;
    setRestoringVersion(version);
    try {
      await announcementVersions.restore(id, version);
      const { announcement: updated } = await announcementsApi.get(id);
      setAnn(updated);
      setShowHistory(false);
    } catch {
      /* ignore */
    } finally {
      setRestoringVersion(null);
    }
  }

  if (loading) {
    return (
      <div className="p-8">
        <p className="text-slate-500 text-sm">Loading…</p>
      </div>
    );
  }

  if (!ann) {
    return (
      <div className="p-8">
        <p className="text-slate-400">Announcement not found.</p>
        <button
          onClick={() => router.push('/announcements')}
          className="text-blue-400 text-sm mt-2 hover:text-blue-300"
        >
          ← Back to announcements
        </button>
      </div>
    );
  }

  const sentCount   = delivery.filter(d => d.status === 'sent').length;
  const failedCount = delivery.filter(d => d.status === 'failed').length;
  const totalCount  = delivery.length;

  return (
    <div className="p-8 max-w-3xl">
      {/* Back */}
      <button
        onClick={() => router.push('/announcements')}
        className="text-slate-500 text-sm hover:text-slate-300 transition-colors mb-6 flex items-center gap-1"
      >
        ← Announcements
      </button>

      {/* Header */}
      <div className="flex items-start justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold mb-1">{ann.title}</h1>
          <p className="text-slate-400 text-sm">
            {ANN_STATUS_LABEL[ann.status] ?? ann.status}
            {ann.sendAt ? ` · Scheduled for ${fmtDatetime(ann.sendAt)}` : ''}
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <button
            onClick={handleToggleHistory}
            className="text-sm px-3 py-2 rounded-lg transition-colors"
            style={{ border: '1px solid var(--surface-border)', color: showHistory ? 'var(--color-brand)' : undefined, background: showHistory ? 'var(--color-brand-light)' : undefined }}
          >
            History
          </button>
          {ann.status === 'pending_approval' && (
            <>
              <button
                onClick={handleApprove}
                disabled={approving || rejecting}
                className="text-sm px-4 py-2 rounded-lg font-medium disabled:opacity-50 transition-colors"
                style={{ background: 'rgba(74,222,128,0.15)', color: '#4ADE80', border: '1px solid rgba(74,222,128,0.3)' }}
              >
                {approving ? 'Approving…' : 'Approve & send'}
              </button>
              <button
                onClick={handleReject}
                disabled={approving || rejecting}
                className="text-sm px-4 py-2 rounded-lg text-red-400 hover:text-red-300 transition-colors disabled:opacity-50"
                style={{ border: '1px solid rgba(248,113,113,0.3)' }}
              >
                {rejecting ? 'Rejecting…' : 'Send back'}
              </button>
            </>
          )}
          {ann.status === 'scheduled' && (
            <button
              onClick={handleCancel}
              disabled={cancelling}
              className="text-sm px-4 py-2 rounded-lg text-red-400 hover:text-red-300 transition-colors disabled:opacity-50"
              style={{ border: '1px solid rgba(248,113,113,0.3)' }}
            >
              {cancelling ? 'Cancelling…' : 'Cancel'}
            </button>
          )}
        </div>
      </div>

      {/* Action error */}
      {actionError && (
        <div style={{
          background: 'var(--color-error-light)',
          border: '1px solid #FECACA',
          borderRadius: 8,
          padding: '10px 14px',
          marginBottom: 16,
          color: 'var(--color-error)',
          fontSize: 13,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <span>{actionError}</span>
          <button onClick={() => setActionError('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-error)', fontSize: 16, lineHeight: 1, padding: '0 2px' }}>×</button>
        </div>
      )}

      {/* Approval banner */}
      {ann.status === 'pending_approval' && (
        <div
          className="rounded-xl p-4 mb-6 flex items-start gap-3"
          style={{ background: 'rgba(250,204,21,0.08)', border: '1px solid rgba(250,204,21,0.2)' }}
        >
          <span className="text-yellow-400 text-lg leading-none shrink-0">⏳</span>
          <div>
            <p className="text-sm font-medium text-yellow-300">Waiting for approval</p>
            <p className="text-xs text-yellow-500 mt-0.5">
              A Space Admin or Org Admin must approve this announcement before it is sent.
              Use the buttons above to approve or send back for revision.
            </p>
          </div>
        </div>
      )}

      {/* Delivery summary */}
      {totalCount > 0 && (
        <div className="grid grid-cols-3 gap-3 mb-8">
          {[
            { label: 'Total channels', value: totalCount },
            { label: 'Delivered',      value: sentCount,   color: '#4ADE80' },
            { label: 'Failed',         value: failedCount, color: failedCount > 0 ? '#F87171' : undefined },
          ].map(card => (
            <div
              key={card.label}
              className="rounded-xl p-4"
              style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}
            >
              <p className="text-slate-500 text-xs mb-1">{card.label}</p>
              <p
                className="text-2xl font-bold"
                style={{ color: card.color ?? 'inherit' }}
              >
                {card.value}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Source */}
      <div
        className="rounded-xl p-5 mb-6"
        style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}
      >
        <p className="text-xs text-slate-500 font-medium uppercase tracking-wide mb-3">Message</p>
        <pre className="text-sm text-slate-300 font-mono whitespace-pre-wrap leading-relaxed">
          {ann.source}
        </pre>
      </div>

      {/* Version history panel */}
      {showHistory && (
        <div
          className="rounded-xl p-5 mb-6"
          style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}
        >
          <p className="text-xs text-slate-500 font-medium uppercase tracking-wide mb-3">Version history</p>
          {versionsLoading ? (
            <p className="text-sm text-slate-500">Loading…</p>
          ) : versions.length === 0 ? (
            <p className="text-sm text-slate-500">No saved versions yet.</p>
          ) : (
            <div className="space-y-2">
              {versions.map(v => (
                <div
                  key={v.id}
                  style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0', borderBottom: '1px solid var(--surface-border)' }}
                >
                  <span className="text-sm font-mono text-slate-400" style={{ minWidth: 32 }}>v{v.version}</span>
                  <span className="text-xs text-slate-500 capitalize" style={{ minWidth: 56 }}>{v.saveType}</span>
                  <span className="text-xs text-slate-600 flex-1">{fmtDatetime(v.createdAt)}</span>
                  <button
                    onClick={() => handleRestore(v.version)}
                    disabled={restoringVersion === v.version}
                    className="text-xs px-3 py-1 rounded transition-colors"
                    style={{ border: '1px solid var(--surface-border)', color: 'var(--color-brand)' }}
                  >
                    {restoringVersion === v.version ? 'Restoring…' : 'Restore'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Delivery log */}
      {delivery.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold text-slate-400 uppercase tracking-wide mb-3">
            Delivery log
          </h2>
          <div className="space-y-2">
            {delivery.map(row => {
              const badge = STATUS_BADGE[row.status] ?? STATUS_BADGE['pending']!;
              const platformColor = PLATFORM_COLORS[row.channel.platform] ?? '#6B7280';
              return (
                <div
                  key={row.id}
                  className="rounded-xl px-4 py-3 flex items-center gap-3"
                  style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ background: platformColor }}
                  />
                  <span className="font-medium text-sm flex-1">{row.channel.name}</span>
                  <span className="text-xs text-slate-500 capitalize">{row.channel.platform}</span>
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                      row.channel.env === 'test' ? 'bg-yellow-500/15 text-yellow-400' : ''
                    }`}
                    style={row.channel.env !== 'test' ? { display: 'none' } : undefined}
                  >
                    test
                  </span>
                  <span className="text-xs text-slate-600">{fmtDatetime(row.sentAt)}</span>
                  <span
                    className="text-xs px-2 py-0.5 rounded-full font-medium"
                    style={{ background: badge.bg, color: badge.text }}
                  >
                    {row.status}
                  </span>
                  {row.error && (
                    <span className="text-xs text-red-400 truncate max-w-[180px]" title={row.error}>
                      {row.error}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {delivery.length === 0 && ann.status === 'draft' && (
        <p className="text-slate-500 text-sm">
          Submit this announcement to see delivery status.
        </p>
      )}
    </div>
  );
}
