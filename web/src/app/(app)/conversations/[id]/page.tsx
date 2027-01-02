'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { conversations as api, conversationAi, type Conversation, type EmailReply } from '../../../../lib/api';
import { EmailReplyPanel } from '../../../../components/EmailReplyPanel';
import { PLATFORM_COLORS, PLATFORM_LABELS } from '../../../../lib/platform';

const TYPE_META: Record<string, { label: string; color: string; bg: string }> = {
  question: { label: 'Question', color: '#60A5FA', bg: 'rgba(59,130,246,0.12)' },
  incident: { label: 'Incident', color: '#F87171', bg: 'rgba(239,68,68,0.12)' },
  status: { label: 'Status update', color: '#34D399', bg: 'rgba(52,211,153,0.12)' },
  ack: { label: 'Confirmation', color: '#34D399', bg: 'rgba(52,211,153,0.12)' },
  noise: { label: 'Noise', color: '#9CA3AF', bg: 'rgba(156,163,175,0.12)' },
};

const PRIORITY_COLOR: Record<string, string> = {
  urgent: '#F87171',
  normal: 'var(--color-text-secondary)',
  low: 'var(--color-text-disabled)',
};

type Message = {
  id: string;
  role: 'partner' | 'operator';
  body: string;
  senderName: string;
  sentAt: string;
};

function fmtTime(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function PlatformPill({ platform }: { platform: string }) {
  const color = PLATFORM_COLORS[platform] ?? '#94A3B8';
  const label = PLATFORM_LABELS[platform] ?? platform;
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        fontSize: 11,
        fontWeight: 600,
        padding: '3px 8px',
        borderRadius: 4,
        background: `${color}18`,
        color,
      }}
    >
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: color, flexShrink: 0 }} />
      {label}
    </span>
  );
}

function MessageBubble({ msg }: { msg: Message }) {
  const isPartner = msg.role === 'partner';
  return (
    <div
      style={{
        display: 'flex',
        gap: 10,
        flexDirection: isPartner ? 'row' : 'row-reverse',
        marginBottom: 18,
      }}
    >
      {/* Avatar */}
      <div
        style={{
          width: 30,
          height: 30,
          borderRadius: '50%',
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 12,
          fontWeight: 700,
          background: isPartner ? 'rgba(var(--color-brand-rgb), 0.15)' : 'rgba(99,102,241,0.15)',
          color: isPartner ? 'var(--color-brand)' : '#818CF8',
        }}
      >
        {msg.senderName.charAt(0).toUpperCase()}
      </div>

      <div className="max-w-[85%] md:max-w-[72%]">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            marginBottom: 4,
            flexDirection: isPartner ? 'row' : 'row-reverse',
          }}
        >
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text)' }}>{msg.senderName}</span>
          <span style={{ fontSize: 11, color: 'var(--color-text-disabled)' }}>{fmtTime(msg.sentAt)}</span>
        </div>

        <div
          style={{
            padding: '10px 14px',
            borderRadius: isPartner ? '4px 12px 12px 12px' : '12px 4px 12px 12px',
            background: isPartner ? 'var(--color-surface)' : 'rgba(99,102,241,0.12)',
            border: isPartner ? '1px solid var(--color-border)' : '1px solid rgba(99,102,241,0.2)',
            fontSize: 13,
            lineHeight: 1.6,
            color: 'var(--color-text)',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
          }}
        >
          {msg.body}
        </div>
      </div>
    </div>
  );
}

export default function ConversationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const bottomRef = useRef<HTMLDivElement>(null);

  const [conv, setConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [reply, setReply] = useState('');
  const [replying, setReplying] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestError, setSuggestError] = useState('');
  const [statusLoading, setStatusLoading] = useState(false);
  const [error, setError] = useState('');
  const [emailReply, setEmailReply] = useState<EmailReply | null>(null);

  useEffect(() => {
    if (!id) return;
    setEmailReply(null);
    api
      .get(id)
      .then((r) => {
        setConv(r.conversation);
        setEmailReply(r.emailReply);
        const raw = r.conversation.messages as Record<string, unknown>[];
        setMessages(
          Array.isArray(raw)
            ? raw.map((m): Message => ({
                id: String(m['id'] ?? crypto.randomUUID()),
                role: m['role'] === 'operator' ? 'operator' : 'partner',
                body: String(m['body'] ?? ''),
                senderName: String(m['senderName'] ?? 'Partner'),
                sentAt: String(m['sentAt'] ?? new Date().toISOString()),
              }))
            : [],
        );
      })
      .catch(() => setError('Could not load this conversation.'))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function suggestReply() {
    if (!id || suggesting) return;
    setSuggesting(true);
    setSuggestError('');
    try {
      const { draft } = await conversationAi.suggestReply(id);
      setReply(draft);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'AI suggestion failed';
      setSuggestError(
        msg.includes('503') || msg.includes('not configured')
          ? 'AI replies are not configured for this workspace.'
          : 'Could not generate a suggestion. Try again.',
      );
    } finally {
      setSuggesting(false);
    }
  }

  async function handleReply(e: React.FormEvent) {
    e.preventDefault();
    if (!reply.trim() || replying || !id) return;
    setReplying(true);
    setError('');
    const text = reply.trim();
    setReply('');
    try {
      await api.reply(id, text);
      const optimistic: Message = {
        id: crypto.randomUUID(),
        role: 'operator',
        body: text,
        senderName: 'You',
        sentAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimistic]);
    } catch {
      setError('Reply failed. Try again.');
      setReply(text);
    } finally {
      setReplying(false);
    }
  }

  async function toggleStatus() {
    if (!conv || !id) return;
    const nextStatus = conv.status === 'open' ? 'resolved' : 'open';
    setStatusLoading(true);
    try {
      const r = await api.update(id, { status: nextStatus }, conv);
      setConv(r.conversation);
    } catch {
      setError('Status update failed.');
    } finally {
      setStatusLoading(false);
    }
  }

  async function setPriority(priority: Conversation['priority']) {
    if (!conv || !id) return;
    try {
      const r = await api.update(id, { priority }, conv);
      setConv(r.conversation);
    } catch {
      setError('Priority update failed.');
    }
  }

  if (loading) {
    return (
      <div style={{ padding: 32, maxWidth: 800 }}>
        <div className="skeleton" style={{ width: 120, height: 13, marginBottom: 24 }} />
        <div className="skeleton" style={{ width: '60%', height: 24, marginBottom: 12 }} />
        <div className="skeleton" style={{ width: '40%', height: 13, marginBottom: 32 }} />
        {[1, 2, 3].map((i) => (
          <div key={i} style={{ display: 'flex', gap: 10, marginBottom: 18 }}>
            <div className="skeleton" style={{ width: 30, height: 30, borderRadius: '50%', flexShrink: 0 }} />
            <div className="skeleton" style={{ flex: 1, height: 60, borderRadius: 8 }} />
          </div>
        ))}
      </div>
    );
  }

  if (error && !conv) {
    return (
      <div style={{ padding: 32, maxWidth: 800 }}>
        <Link
          href="/conversations"
          style={{ fontSize: 13, color: 'var(--color-text-secondary)', textDecoration: 'none' }}
        >
          ← Back
        </Link>
        <div style={{ marginTop: 32, textAlign: 'center', padding: '48px 0' }}>
          <p style={{ fontSize: 14, color: 'var(--color-text-secondary)', marginBottom: 16 }}>{error}</p>
          <button onClick={() => router.push('/conversations')} className="btn btn-secondary">
            Back to conversations
          </button>
        </div>
      </div>
    );
  }

  const typeMeta = conv ? ((conv.type ? TYPE_META[conv.type] : undefined) ?? TYPE_BADGE_FALLBACK) : null;
  const isResolved = conv?.status === 'resolved';

  return (
    <div className="p-4 md:p-8" style={{ maxWidth: 800, display: 'flex', flexDirection: 'column', gap: 0 }}>
      {/* Back link */}
      <Link
        href="/conversations"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          fontSize: 13,
          color: 'var(--color-text-secondary)',
          textDecoration: 'none',
          marginBottom: 20,
        }}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden
        >
          <path d="M19 12H5M12 5l-7 7 7 7" />
        </svg>
        Conversations
      </Link>

      {/* Header card */}
      {conv && (
        <div className="card px-4 py-4 md:px-6 md:py-5" style={{ marginBottom: 20 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: 16,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                <PlatformPill platform={conv.platform} />
                {typeMeta && (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '3px 8px',
                      borderRadius: 4,
                      color: typeMeta.color,
                      background: typeMeta.bg,
                    }}
                  >
                    {typeMeta.label}
                  </span>
                )}
                {conv.priority === 'urgent' && (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: PRIORITY_COLOR.urgent,
                      background: 'rgba(248,113,113,0.1)',
                      borderRadius: 4,
                      padding: '3px 8px',
                    }}
                  >
                    URGENT
                  </span>
                )}
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    padding: '3px 8px',
                    borderRadius: 4,
                    color: isResolved ? '#4ADE80' : '#F59E0B',
                    background: isResolved ? 'rgba(74,222,128,0.1)' : 'rgba(245,158,11,0.1)',
                  }}
                >
                  {isResolved ? 'Resolved' : 'Open'}
                </span>
              </div>
              <h1
                style={{
                  fontSize: 15,
                  fontWeight: 600,
                  margin: '0 0 4px',
                  color: 'var(--color-text)',
                  lineHeight: 1.4,
                }}
              >
                {conv.subject}
              </h1>
              <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: 0 }}>
                {conv.partnerName} · {conv.channelName} · {timeAgo(conv.lastMessageAt)}
              </p>
            </div>

            {/* Actions */}
            <div className="w-full md:w-auto" style={{ display: 'flex', gap: 8, flexShrink: 0, flexWrap: 'wrap' }}>
              {/* Priority selector */}
              <select
                className="min-h-[44px] md:min-h-0"
                value={conv.priority}
                onChange={(e) => setPriority(e.target.value as Conversation['priority'])}
                style={{
                  fontSize: 12,
                  padding: '5px 10px',
                  borderRadius: 6,
                  cursor: 'pointer',
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                  color: PRIORITY_COLOR[conv.priority],
                  fontWeight: 600,
                }}
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="urgent">Urgent</option>
              </select>

              <button
                onClick={toggleStatus}
                disabled={statusLoading}
                className="min-h-[44px] md:min-h-0"
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  padding: '5px 14px',
                  borderRadius: 6,
                  border: 'none',
                  cursor: 'pointer',
                  background: isResolved ? 'rgba(99,102,241,0.15)' : 'rgba(74,222,128,0.15)',
                  color: isResolved ? '#818CF8' : '#4ADE80',
                  opacity: statusLoading ? 0.6 : 1,
                }}
              >
                {isResolved ? '↩ Reopen' : '✓ Resolve'}
              </button>
            </div>
          </div>
        </div>
      )}

      {emailReply && <EmailReplyPanel conversationId={id} reply={emailReply} />}

      {/* Thread */}
      <div className="card p-4 md:p-6" style={{ marginBottom: 0, flex: 1, minHeight: 300 }}>
        {messages.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '48px 0' }}>
            <div style={{ fontSize: 28, marginBottom: 12 }}>💬</div>
            <p style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>No messages yet.</p>
          </div>
        ) : (
          messages.map((msg) => <MessageBubble key={msg.id} msg={msg} />)
        )}
        <div ref={bottomRef} />
      </div>

      {/* Reply box */}
      {!isResolved && (
        <div
          className="card sticky bottom-0 z-10 md:static p-3 md:px-5 md:py-4"
          style={{ marginTop: 8, borderTop: 'none', borderTopLeftRadius: 0, borderTopRightRadius: 0 }}
        >
          {error && <p style={{ fontSize: 12, color: '#F87171', marginBottom: 8 }}>{error}</p>}
          <form
            onSubmit={handleReply}
            className="flex-col md:flex-row md:items-end"
            style={{ display: 'flex', gap: 10 }}
          >
            <textarea
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer: fine)').matches) {
                  e.preventDefault();
                  void handleReply(e as unknown as React.FormEvent);
                }
              }}
              placeholder="Reply to this partner…"
              rows={2}
              className="w-full md:w-auto text-[16px] md:text-[13px]"
              style={{
                flex: 1,
                resize: 'none',
                padding: '9px 12px',
                borderRadius: 8,
                background: 'var(--color-surface-subtle)',
                border: '1px solid var(--color-border)',
                color: 'var(--color-text)',
                fontFamily: 'inherit',
                outline: 'none',
                lineHeight: 1.5,
              }}
            />
            <button
              type="submit"
              disabled={replying || !reply.trim()}
              className="w-full md:w-auto min-h-[48px] md:min-h-0"
              style={{
                padding: '9px 18px',
                borderRadius: 8,
                fontSize: 13,
                fontWeight: 600,
                background: 'var(--color-brand-ink)',
                border: 'none',
                color: '#fff',
                cursor: replying || !reply.trim() ? 'not-allowed' : 'pointer',
                opacity: replying || !reply.trim() ? 0.5 : 1,
                flexShrink: 0,
                whiteSpace: 'nowrap',
              }}
            >
              {replying ? 'Sending…' : 'Send reply'}
            </button>
          </form>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 8 }}>
            <p
              className="hidden [@media(pointer:fine)]:block"
              style={{ fontSize: 11, color: 'var(--color-text-disabled)', margin: 0, flex: 1 }}
            >
              Press Enter to send · Shift+Enter for a new line
            </p>
            <button
              type="button"
              onClick={suggestReply}
              disabled={suggesting}
              className="min-h-[44px] md:min-h-0 ml-auto"
              style={{
                background: 'none',
                border: '1px solid var(--color-border)',
                borderRadius: 6,
                padding: '4px 10px',
                fontSize: 12,
                cursor: suggesting ? 'wait' : 'pointer',
                color: 'var(--color-text-secondary)',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                whiteSpace: 'nowrap',
              }}
            >
              {suggesting ? '⏳' : '✨'} {suggesting ? 'Thinking…' : 'Suggest reply'}
            </button>
          </div>
          {suggestError && <p style={{ fontSize: 12, color: '#F87171', marginTop: 4 }}>{suggestError}</p>}
        </div>
      )}

      {isResolved && (
        <div
          style={{
            marginTop: 8,
            padding: '12px 20px',
            borderRadius: 8,
            textAlign: 'center',
            background: 'rgba(74,222,128,0.06)',
            border: '1px solid rgba(74,222,128,0.15)',
            fontSize: 13,
            color: '#4ADE80',
          }}
        >
          This conversation is resolved.{' '}
          <button
            onClick={toggleStatus}
            style={{
              background: 'none',
              border: 'none',
              color: '#818CF8',
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: 600,
              padding: 0,
            }}
          >
            Reopen it →
          </button>
        </div>
      )}
    </div>
  );
}

const TYPE_BADGE_FALLBACK = { label: 'Unknown', color: '#9CA3AF', bg: 'rgba(156,163,175,0.12)' };
