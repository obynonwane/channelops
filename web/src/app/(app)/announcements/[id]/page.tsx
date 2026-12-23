'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  announcements as announcementsApi,
  announcementVersions,
  announcementCorrections,
  auth,
  type Announcement,
  type DeliveryRow,
  type AnnouncementAck,
  type AnnouncementVersion,
} from '../../../../lib/api';
import { PLATFORM_COLORS } from '../../../../lib/platform';
import { fmtDatetime } from '../../../../lib/fmt';
import { PresenceAvatars } from '../../../../components/PresenceAvatars';
import ConfirmationsList from '../../../../components/ConfirmationsList';
import LinkClicksPanel from '../../../../components/LinkClicksPanel';
import { sendSummary } from '../../../../lib/send-summary';
import { deliveryStatusLabel, isFailedDelivery } from '../../../../lib/delivery-status';
import Markdown from '../../../../components/Markdown';
import { useRefreshWhile } from '../../../../lib/use-refresh-while';
import DeliveryRetryButton from '../../../../components/DeliveryRetryButton';
import DraftControls from '../../../../components/DraftControls';
import { operatorGate } from '../../../../lib/operator-gate';

const BANNER_COLOURS = {
  success: {
    bg: 'var(--color-success-light)',
    border: 'var(--color-success)',
    text: 'var(--color-success)',
    mark: '✓',
  },
  warning: {
    bg: 'var(--color-warning-light)',
    border: 'var(--color-warning)',
    text: 'var(--color-warning)',
    mark: '!',
  },
  error: { bg: 'var(--color-error-light)', border: 'var(--color-error)', text: 'var(--color-error)', mark: '✕' },
} as const;

function SentBanner({ summary }: { summary: { tone: keyof typeof BANNER_COLOURS; text: string } }) {
  const c = BANNER_COLOURS[summary.tone];
  return (
    <div
      className="rounded-xl p-4 mb-6 flex items-start gap-3"
      style={{ background: c.bg, border: `1px solid ${c.border}` }}
    >
      <span className="text-lg leading-none shrink-0" style={{ color: c.text }}>
        {c.mark}
      </span>
      <div>
        <p className="text-sm font-medium" style={{ color: c.text }}>
          {summary.text}
        </p>
        <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
          The delivery log below shows each channel. Partner replies are in{' '}
          <Link href="/conversations" style={{ color: 'var(--color-brand)', textDecoration: 'underline' }}>
            Conversations
          </Link>
          .
        </p>
      </div>
    </div>
  );
}

const STATUS_BADGE: Record<string, { bg: string; text: string }> = {
  pending: { bg: 'rgba(100,116,139,0.15)', text: '#64748B' },
  sent: { bg: 'rgba(74,222,128,0.12)', text: 'var(--color-success)' },
  failed: { bg: 'rgba(248,113,113,0.12)', text: 'var(--color-error)' },
  skipped: { bg: 'rgba(100,116,139,0.12)', text: '#475569' },
};

const ANN_STATUS_LABEL: Record<string, string> = {
  draft: 'Draft',
  pending_approval: 'Pending approval',
  approved: 'Scheduled',
  sending: 'Sending…',
  sent: 'Sent',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

export default function AnnouncementDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [ann, setAnn] = useState<Announcement | null>(null);
  const [delivery, setDelivery] = useState<DeliveryRow[]>([]);
  const [acks, setAcks] = useState<AnnouncementAck[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionError, setActionError] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [approving, setApproving] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [rejectNote, setRejectNote] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [versions, setVersions] = useState<AnnouncementVersion[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [restoringVersion, setRestoringVersion] = useState<number | null>(null);
  const [dupeSendPending, setDupeSendPending] = useState(false);
  const [confirmDupe, setConfirmDupe] = useState(false);
  const [currentUserId, setCurrentUserId] = useState('');
  const [showCorrectionModal, setShowCorrectionModal] = useState(false);
  const [correctionSource, setCorrectionSource] = useState('');
  const [correctionType, setCorrectionType] = useState<'edit' | 'follow_up' | 'both'>('both');
  const [sendingCorrection, setSendingCorrection] = useState(false);
  const [correctionError, setCorrectionError] = useState('');
  const [correctionSuccess, setCorrectionSuccess] = useState('');
  const [retryingSms, setRetryingSms] = useState(false);
  const [retryError, setRetryError] = useState('');
  const [retrySuccess, setRetrySuccess] = useState('');

  useEffect(() => {
    auth
      .session()
      .then((s) => {
        if (s.user?.id) setCurrentUserId(s.user.id);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!id) return;
    Promise.all([
      announcementsApi.get(id),
      announcementsApi.delivery(id),
      announcementsApi.acks(id).catch(() => ({ acks: [] as AnnouncementAck[] })),
    ])
      .then(([a, d, k]) => {
        setAnn(a.announcement);
        setDelivery(d.delivery);
        setAcks(k.acks);
      })
      .catch(() => {
        /* not authed */
      })
      .finally(() => setLoading(false));
  }, [id]);

  async function handleApprove(force = false) {
    if (!id || !ann) return;
    setApproving(true);
    setActionError('');
    setConfirmDupe(false);
    try {
      const { status } = await announcementsApi.approve(id, force ? { force: true } : undefined);
      setAnn({ ...ann, status });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (
        msg.includes('409') ||
        msg.toLowerCase().includes('already sent') ||
        msg.toLowerCase().includes('duplicate')
      ) {
        setDupeSendPending(true);
      } else {
        setActionError(msg || 'Could not approve. Please try again.');
      }
    } finally {
      setApproving(false);
    }
  }

  async function handleReject(note?: string) {
    if (!id || !ann) return;
    setRejecting(true);
    setActionError('');
    try {
      await announcementsApi.reject(id, note?.trim() || undefined);
      setAnn({ ...ann, status: 'draft' });
      setRejectNote('');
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
    setShowHistory((s) => !s);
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

  async function handleSendCorrection() {
    if (!id || !correctionSource.trim()) return;
    setSendingCorrection(true);
    setCorrectionError('');
    setCorrectionSuccess('');
    try {
      await announcementCorrections.send(id, { correctedSource: correctionSource, correctionType });
      setCorrectionSuccess('Correction sent — channels will be updated shortly.');
      setShowCorrectionModal(false);
    } catch (err) {
      setCorrectionError(err instanceof Error ? err.message : 'Failed to send correction');
    } finally {
      setSendingCorrection(false);
    }
  }

  async function refreshDelivery() {
    if (!id) return;
    const { delivery: fresh } = await announcementsApi.delivery(id);
    setDelivery(fresh);
  }

  useRefreshWhile(
    delivery.some((d) => d.status === 'pending'),
    refreshDelivery,
    4000,
  );

  async function handleRetrySms() {
    if (!id) return;
    setRetryingSms(true);
    setRetryError('');
    setRetrySuccess('');
    try {
      const { retried } = await announcementsApi.retrySmsFailedSends(id);
      setRetrySuccess(`${retried} SMS send${retried !== 1 ? 's' : ''} re-queued. Status will update shortly.`);
      // Refresh delivery rows so the 'pending' reset is visible
      const { delivery: fresh } = await announcementsApi.delivery(id);
      setDelivery(fresh);
    } catch (err) {
      setRetryError(err instanceof Error ? err.message : 'Retry failed. Try again.');
    } finally {
      setRetryingSms(false);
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
        <p className="text-slate-600">Announcement not found.</p>
        <button
          onClick={() => router.push('/announcements')}
          className="text-blue-700 text-sm mt-2 hover:text-blue-900"
        >
          ← Back to announcements
        </button>
      </div>
    );
  }

  const sentCount = delivery.filter((d) => d.status === 'sent').length;
  const failedCount = delivery.filter((d) => isFailedDelivery(d.status)).length;
  const totalCount = delivery.length;
  const failedSmsCount = delivery.filter((d) => isFailedDelivery(d.status) && d.channel?.platform === 'sms').length;
  const showSmsRetry = failedSmsCount > 0 && (ann.status === 'sent' || ann.status === 'sending');

  // Post-send ack nudge: show for first 5 sent announcements when ack tracking is off
  const isSent = ann.status === 'sent';
  const hasAck = (ann as unknown as Record<string, unknown>).requestAck === true;
  const showAckNudge = (() => {
    if (!isSent || hasAck) return false;
    try {
      const n = parseInt(localStorage.getItem('channelops_sent_count') ?? '0', 10);
      return n < 5;
    } catch {
      return false;
    }
  })();
  // Increment sent count once per unique announcement view
  if (isSent) {
    try {
      const key = `channelops_seen_sent_${id}`;
      if (!localStorage.getItem(key)) {
        localStorage.setItem(key, '1');
        const n = parseInt(localStorage.getItem('channelops_sent_count') ?? '0', 10);
        localStorage.setItem('channelops_sent_count', String(n + 1));
      }
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="p-4 md:p-8 max-w-4xl">
      {/* Back */}
      <button
        onClick={() => router.push('/announcements')}
        className="text-slate-500 text-sm hover:text-slate-700 transition-colors mb-6 flex items-center gap-1"
      >
        ← Announcements
      </button>

      {/* Post-send ack nudge */}
      {showAckNudge && sentCount > 0 && (
        <div
          style={{
            marginBottom: 20,
            padding: '16px 18px',
            borderRadius: 10,
            background: 'rgba(74,222,128,0.07)',
            border: '1px solid rgba(74,222,128,0.2)',
          }}
        >
          <p style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 600, color: 'var(--color-text)' }}>
            🎉 Sent to {sentCount} channel{sentCount !== 1 ? 's' : ''}
          </p>
          <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--color-text-secondary)' }}>
            Partners are seeing your message. You won&apos;t know if they acted on it without confirmation tracking.
          </p>
          <a
            href="/reminders/new"
            style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-brand)', textDecoration: 'none' }}
          >
            Enable confirmation tracking on your next announcement →
          </a>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-4 mb-6 md:mb-8">
        <div className="min-w-0">
          <h1 className="text-xl md:text-2xl font-bold mb-1 break-words">{ann.title}</h1>
          <p className="text-slate-600 text-sm">
            {ANN_STATUS_LABEL[ann.status] ?? ann.status}
            {ann.sendAt ? ` · Scheduled for ${fmtDatetime(ann.sendAt)}` : ''}
          </p>
          {ann.campaign && (
            <p className="text-sm text-slate-600">
              In campaign:{' '}
              <Link
                href={`/campaigns?open=${ann.campaign.id}`}
                className="underline"
                style={{ color: 'var(--color-brand)' }}
              >
                {ann.campaign.name}
              </Link>
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 md:shrink-0">
          {ann.status === 'draft' && id && currentUserId && (
            <PresenceAvatars announcementId={id} currentUserId={currentUserId} />
          )}
          <div className="flex gap-2">
            <button
              onClick={handleToggleHistory}
              className="text-sm px-3 py-2 rounded-lg transition-colors"
              style={{
                border: '1px solid var(--surface-border)',
                color: showHistory ? 'var(--color-brand)' : undefined,
                background: showHistory ? 'var(--color-brand-light)' : undefined,
              }}
            >
              History
            </button>
            {ann.status === 'pending_approval' && (
              <>
                <button
                  onClick={() => handleApprove()}
                  disabled={approving || rejecting}
                  className="hidden md:block text-sm px-4 py-2 rounded-lg font-medium disabled:opacity-50 transition-colors"
                  style={{
                    background: 'rgba(74,222,128,0.15)',
                    color: 'var(--color-success)',
                    border: '1px solid rgba(74,222,128,0.3)',
                  }}
                >
                  {approving ? 'Approving…' : 'Approve & send'}
                </button>
                <button
                  onClick={() => handleReject()}
                  disabled={approving || rejecting}
                  className="hidden md:block text-sm px-4 py-2 rounded-lg text-red-600 hover:text-red-700 transition-colors disabled:opacity-50"
                  style={{ border: '1px solid rgba(248,113,113,0.3)' }}
                >
                  {rejecting ? 'Rejecting…' : 'Send back'}
                </button>
              </>
            )}
            {ann.status === 'approved' && (
              <button
                onClick={handleCancel}
                disabled={cancelling || operatorGate(ann).disabled}
                title={operatorGate(ann).title}
                className="text-sm px-4 py-2 rounded-lg text-red-600 hover:text-red-700 transition-colors disabled:opacity-50"
                style={{ border: '1px solid rgba(248,113,113,0.3)' }}
              >
                {cancelling ? 'Cancelling…' : 'Cancel scheduled'}
              </button>
            )}
            {ann.status === 'sent' && (
              <Link
                href={`/reminders/new?announcementId=${ann.id}`}
                className="text-sm px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
              >
                Send a reminder
              </Link>
            )}
            {ann.status === 'sent' && (
              <button
                onClick={() => {
                  setCorrectionSource(ann.source ?? '');
                  setShowCorrectionModal(true);
                }}
                className="text-sm px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
                disabled={operatorGate(ann).disabled}
                title={
                  operatorGate(ann).title ??
                  'Slack, Telegram and other chats are edited in place. A long Telegram message is corrected by sending a new message.'
                }
                style={{
                  border: '1px solid var(--color-brand)',
                  color: 'var(--color-brand)',
                  background: 'var(--color-brand-light)',
                }}
              >
                Send correction
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Correction success */}
      {correctionSuccess && (
        <div
          style={{
            background: 'rgba(74,222,128,0.08)',
            border: '1px solid rgba(74,222,128,0.25)',
            borderRadius: 8,
            padding: '10px 14px',
            marginBottom: 16,
            color: 'var(--color-success)',
            fontSize: 13,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>{correctionSuccess}</span>
          <button
            onClick={() => setCorrectionSuccess('')}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--color-success)',
              fontSize: 16,
              lineHeight: 1,
            }}
          >
            ×
          </button>
        </div>
      )}

      {/* Correction modal */}
      {showCorrectionModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(0,0,0,0.65)',
          }}
        >
          <div
            style={{
              background: 'var(--color-surface)',
              border: '1px solid var(--surface-border)',
              borderRadius: 12,
              padding: 28,
              maxWidth: 520,
              width: '92%',
            }}
          >
            <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 4 }}>Send a correction</h3>
            <p style={{ fontSize: 13, color: 'var(--color-text-muted)', marginBottom: 20, lineHeight: 1.6 }}>
              This announcement has already been sent. Edit the content below — platforms that support in-place editing
              (Slack, Telegram, Discord) will update the original message. Others will receive a follow-up prefixed with
              "CORRECTION:".
            </p>

            <label
              style={{
                display: 'block',
                fontSize: 12,
                fontWeight: 500,
                color: 'var(--color-text-muted)',
                marginBottom: 6,
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
              }}
            >
              Corrected message
            </label>
            <textarea
              value={correctionSource}
              onChange={(e) => setCorrectionSource(e.target.value)}
              rows={6}
              style={{
                width: '100%',
                borderRadius: 8,
                border: '1px solid var(--surface-border)',
                background: 'var(--color-surface-subtle)',
                color: 'var(--color-text)',
                padding: '10px 12px',
                fontSize: 13,
                fontFamily: 'inherit',
                resize: 'vertical',
                boxSizing: 'border-box',
                marginBottom: 16,
              }}
            />

            <label
              style={{
                display: 'block',
                fontSize: 12,
                fontWeight: 500,
                color: 'var(--color-text-muted)',
                marginBottom: 8,
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
              }}
            >
              Correction method
            </label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
              {(['both', 'edit', 'follow_up'] as const).map((opt) => (
                <label
                  key={opt}
                  style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer', fontSize: 13 }}
                >
                  <input
                    type="radio"
                    name="correctionType"
                    value={opt}
                    checked={correctionType === opt}
                    onChange={() => setCorrectionType(opt)}
                    style={{ marginTop: 2 }}
                  />
                  <span>
                    <strong>
                      {opt === 'both'
                        ? 'Both (recommended)'
                        : opt === 'edit'
                          ? 'Edit in-place only'
                          : 'Follow-up message only'}
                    </strong>
                    <span style={{ color: 'var(--color-text-muted)', marginLeft: 6, fontSize: 12 }}>
                      {opt === 'both'
                        ? '— edit where possible, follow-up elsewhere'
                        : opt === 'edit'
                          ? '— only platforms that support it'
                          : '— send "CORRECTION: …" to all channels'}
                    </span>
                  </span>
                </label>
              ))}
            </div>

            {correctionError && (
              <p style={{ color: 'var(--color-error)', fontSize: 13, marginBottom: 12 }}>{correctionError}</p>
            )}

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button
                onClick={() => setShowCorrectionModal(false)}
                style={{
                  padding: '8px 16px',
                  borderRadius: 6,
                  border: '1px solid var(--surface-border)',
                  background: 'none',
                  color: 'var(--color-text-muted)',
                  cursor: 'pointer',
                  fontSize: 13,
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleSendCorrection}
                disabled={sendingCorrection || !correctionSource.trim()}
                style={{
                  padding: '8px 20px',
                  borderRadius: 6,
                  border: 'none',
                  background: '#C84000',
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: 13,
                  fontWeight: 600,
                  opacity: sendingCorrection || !correctionSource.trim() ? 0.5 : 1,
                }}
              >
                {sendingCorrection ? 'Sending…' : 'Send correction'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Action error */}
      {actionError && (
        <div
          style={{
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
          }}
        >
          <span>{actionError}</span>
          <button
            onClick={() => setActionError('')}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'var(--color-error)',
              fontSize: 16,
              lineHeight: 1,
              padding: '0 2px',
            }}
          >
            ×
          </button>
        </div>
      )}

      {/* Duplicate send guard modal */}
      {dupeSendPending && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(0,0,0,0.6)',
          }}
        >
          <div
            style={{
              background: '#1A1D24',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: 12,
              padding: 24,
              maxWidth: 420,
              width: '90%',
            }}
          >
            <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>This looks like a duplicate</h3>
            <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.55)', marginBottom: 20, lineHeight: 1.6 }}>
              A very similar announcement was sent to the same channels recently. Are you sure you want to send it
              again?
            </p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button
                onClick={() => setDupeSendPending(false)}
                style={{
                  padding: '8px 16px',
                  borderRadius: 6,
                  border: '1px solid rgba(255,255,255,0.12)',
                  background: 'none',
                  color: 'rgba(255,255,255,0.7)',
                  cursor: 'pointer',
                  fontSize: 13,
                }}
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setDupeSendPending(false);
                  handleApprove(true);
                }}
                style={{
                  padding: '8px 16px',
                  borderRadius: 6,
                  border: 'none',
                  background: '#C84000',
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                Send anyway
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Failed SMS sends — retry banner */}
      {showSmsRetry && (
        <div
          style={{
            background: 'rgba(248,113,113,0.08)',
            border: '1px solid rgba(248,113,113,0.25)',
            borderRadius: 10,
            padding: '14px 18px',
            marginBottom: 20,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
              flexWrap: 'wrap',
            }}
          >
            <div>
              <p style={{ margin: '0 0 4px', fontSize: 14, fontWeight: 600, color: 'var(--color-error)' }}>
                {failedSmsCount} SMS send{failedSmsCount !== 1 ? 's' : ''} failed
              </p>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-secondary)' }}>
                Top up your SMS credits, then retry to re-queue the failed contacts.
              </p>
            </div>
            <button
              onClick={handleRetrySms}
              disabled={retryingSms || operatorGate(ann).disabled}
              title={operatorGate(ann).title}
              style={{
                padding: '8px 16px',
                borderRadius: 8,
                border: '1.5px solid rgba(248,113,113,0.4)',
                background: 'transparent',
                color: 'var(--color-error)',
                fontSize: 13,
                fontWeight: 600,
                cursor: retryingSms ? 'not-allowed' : 'pointer',
                opacity: retryingSms ? 0.6 : 1,
                whiteSpace: 'nowrap',
              }}
            >
              {retryingSms ? 'Retrying…' : `Retry ${failedSmsCount} send${failedSmsCount !== 1 ? 's' : ''}`}
            </button>
          </div>
          {retryError && <p style={{ margin: '10px 0 0', fontSize: 13, color: 'var(--color-error)' }}>{retryError}</p>}
          {retrySuccess && (
            <p style={{ margin: '10px 0 0', fontSize: 13, color: 'var(--color-success)' }}>{retrySuccess}</p>
          )}
        </div>
      )}

      {/* Post-send "what's next" banner */}
      {ann.status === 'sent' && (
        <SentBanner summary={sendSummary({ sent: sentCount, failed: failedCount, total: totalCount })} />
      )}

      {/* Approval banner */}
      {ann.status === 'pending_approval' && (
        <div
          className="hidden md:flex rounded-xl p-4 mb-6 items-start gap-3"
          style={{ background: 'rgba(250,204,21,0.08)', border: '1px solid rgba(250,204,21,0.2)' }}
        >
          <span className="text-amber-700 text-lg leading-none shrink-0">⏳</span>
          <div>
            <p className="text-sm font-medium text-amber-700">Waiting for approval</p>
            <p className="text-xs text-amber-700 mt-0.5">
              An approver for this Space must approve this announcement before it is sent. Use the buttons above to
              approve or send back for revision.
            </p>
          </div>
        </div>
      )}

      {/* Approval panel (phones): message, optional note, one tap each */}
      {ann.status === 'pending_approval' && (
        <section
          className="md:hidden rounded-xl p-4 mb-6"
          aria-label="Approve this announcement"
          style={{ background: 'rgba(250,204,21,0.08)', border: '1px solid rgba(250,204,21,0.2)' }}
        >
          <p className="text-sm font-semibold mb-3" style={{ color: 'var(--color-text)' }}>
            Waiting for your approval
          </p>
          <div className="mb-4 overflow-auto" style={{ maxHeight: '26vh' }}>
            <Markdown source={ann.source} />
          </div>
          <label htmlFor="reject-note" className="block text-xs mb-1" style={{ color: 'var(--color-text-secondary)' }}>
            Note if you send it back (optional)
          </label>
          <textarea
            id="reject-note"
            value={rejectNote}
            onChange={(e) => setRejectNote(e.target.value)}
            maxLength={2000}
            rows={2}
            className="w-full rounded-lg mb-4 p-3 text-sm"
            style={{
              border: '1px solid var(--surface-border)',
              background: 'var(--color-surface-subtle)',
              color: 'var(--color-text)',
              fontFamily: 'inherit',
              boxSizing: 'border-box',
            }}
          />
          <button
            onClick={() => handleApprove()}
            disabled={approving || rejecting}
            className="w-full rounded-lg font-semibold text-base disabled:opacity-50 mb-3"
            style={{ minHeight: 48, background: 'var(--color-brand)', color: '#fff', border: 'none' }}
          >
            {approving ? 'Approving…' : 'Approve & send'}
          </button>
          <button
            onClick={() => handleReject(rejectNote)}
            disabled={approving || rejecting}
            className="w-full rounded-lg font-medium text-base disabled:opacity-50"
            style={{
              minHeight: 48,
              color: 'var(--color-error)',
              background: 'transparent',
              border: '1px solid var(--color-error)',
            }}
          >
            {rejecting ? 'Sending back…' : 'Send back'}
          </button>
        </section>
      )}

      {/* Delivery summary */}
      {totalCount > 0 && (
        <div className="grid grid-cols-3 gap-2 md:gap-3 mb-6 md:mb-8">
          {[
            { label: 'Total channels', value: totalCount },
            { label: 'Delivered', value: sentCount, color: 'var(--color-success)' },
            { label: 'Failed', value: failedCount, color: failedCount > 0 ? 'var(--color-error)' : undefined },
          ].map((card) => (
            <div
              key={card.label}
              className="rounded-xl p-3 md:p-4"
              style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}
            >
              <p className="text-slate-500 text-xs mb-1">{card.label}</p>
              <p className="text-2xl font-bold" style={{ color: card.color ?? 'inherit' }}>
                {card.value}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Source */}
      <div
        className={`rounded-xl p-4 md:p-5 mb-6 ${ann.status === 'pending_approval' ? 'hidden md:block' : ''}`}
        style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}
      >
        <p className="text-xs text-slate-500 font-medium uppercase tracking-wide mb-3">Message</p>
        <Markdown source={ann.source} />
      </div>

      {ann.status === 'draft' && id && ann.canDraft && (
        <DraftControls
          key={`${ann.title}|${ann.source}`}
          id={id}
          title={ann.title}
          source={ann.source}
          onSaved={(fields) => setAnn({ ...ann, ...fields })}
          onDeleted={() => router.push('/announcements')}
        />
      )}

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
              {versions.map((v) => (
                <div
                  key={v.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '8px 0',
                    borderBottom: '1px solid var(--surface-border)',
                  }}
                >
                  <span className="text-sm font-mono text-slate-600" style={{ minWidth: 32 }}>
                    v{v.version}
                  </span>
                  <span className="text-xs text-slate-500 capitalize" style={{ minWidth: 56 }}>
                    {v.saveType}
                  </span>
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

      <ConfirmationsList acks={acks} />

      {ann.status !== 'draft' && <LinkClicksPanel announcementId={ann.id} />}

      {/* Delivery log */}
      {delivery.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold text-slate-600 uppercase tracking-wide mb-3">Delivery log</h2>
          <div className="space-y-2">
            {delivery.map((row) => {
              const badge =
                STATUS_BADGE[isFailedDelivery(row.status) ? 'failed' : row.status] ?? STATUS_BADGE['pending']!;
              const platformColor = PLATFORM_COLORS[row.channel.platform] ?? '#6B7280';
              return (
                <div
                  key={row.id}
                  className="rounded-xl px-4 py-3 flex flex-wrap items-center gap-x-3 gap-y-1"
                  style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)' }}
                >
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ background: platformColor }} />
                  <span className="font-medium text-sm flex-1 min-w-[8rem] break-words">{row.channel.name}</span>
                  <span className="text-xs text-slate-500 capitalize">{row.channel.platform}</span>
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                      row.channel.env === 'test' ? 'bg-yellow-500/15 text-amber-700' : ''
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
                    {deliveryStatusLabel(row.status)}
                  </span>
                  {row.canRetry && (
                    <DeliveryRetryButton announcementId={ann.id} channelId={row.channelId} onDone={refreshDelivery} />
                  )}
                  {row.error && (
                    <span
                      className={`text-xs max-w-full ${
                        row.status === 'sent' ? 'text-amber-700 break-words' : 'text-red-600 break-words'
                      }`}
                      title={row.error}
                    >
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
        <p className="text-slate-500 text-sm">Submit this announcement to see delivery status.</p>
      )}
    </div>
  );
}
