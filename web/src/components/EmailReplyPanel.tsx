'use client';

import { useState } from 'react';
import { replyFileUrl, type EmailReply, type EmailReplyFile } from '../lib/api';

const sizeText = (bytes: number): string =>
  bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const NOTE_STYLE: React.CSSProperties = { fontSize: 12, color: 'var(--color-text-muted)' };

function Tag({ children, tone }: { children: React.ReactNode; tone: 'neutral' | 'warning' }) {
  const color = tone === 'warning' ? 'var(--color-warning)' : 'var(--color-text-secondary)';
  const background = tone === 'warning' ? 'var(--color-warning-light)' : 'var(--color-surface-subtle)';
  return (
    <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 4, color, background }}>
      {children}
    </span>
  );
}

function FileRow({ conversationId, file }: { conversationId: string; file: EmailReplyFile }) {
  return (
    <li style={{ display: 'flex', gap: 8, alignItems: 'baseline', fontSize: 13, padding: '4px 0' }}>
      {file.state === 'ready' ? (
        <a
          href={replyFileUrl(conversationId, file.id)}
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: 'var(--color-brand)', fontWeight: 600, wordBreak: 'break-all' }}
        >
          {file.filename}
        </a>
      ) : (
        <span style={{ color: 'var(--color-text-secondary)', wordBreak: 'break-all' }}>{file.filename}</span>
      )}
      <span style={NOTE_STYLE}>{sizeText(file.size)}</span>
      {file.state === 'virus' && <Tag tone="warning">Removed: virus found</Tag>}
      {file.state === 'not_kept' && (
        <Tag tone="neutral">Not kept: too large, an unsafe type, or could not be checked</Tag>
      )}
    </li>
  );
}

/** What an email reply adds to a conversation: the subject, who it came from, the earlier messages and the files. */
export function EmailReplyPanel({ conversationId, reply }: { conversationId: string; reply: EmailReply }) {
  const [open, setOpen] = useState(false);
  const hasEarlier = reply.earlierMessages.trim().length > 0;
  return (
    <section
      aria-label="Email details"
      className="card p-4"
      style={{ marginBottom: 12, display: 'grid', gap: 10, background: 'var(--color-surface)' }}
    >
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>
          {reply.subject || '(no subject)'}
        </span>
        {reply.automatic && <Tag tone="neutral">Automatic reply</Tag>}
        {reply.fromOtherAddress && <Tag tone="warning">Sent from a different address than we wrote to</Tag>}
        {reply.senderUnverified && <Tag tone="warning">We could not confirm who sent this</Tag>}
      </div>

      {reply.attachments.length > 0 && (
        <div>
          <div style={{ ...NOTE_STYLE, fontWeight: 600, marginBottom: 2 }}>Files</div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {reply.attachments.map((f) => (
              <FileRow key={f.id} conversationId={conversationId} file={f} />
            ))}
          </ul>
        </div>
      )}

      {hasEarlier && (
        <div>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            style={{
              background: 'none',
              border: 'none',
              padding: 0,
              cursor: 'pointer',
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--color-text-secondary)',
            }}
          >
            {open ? '▾ Hide earlier messages' : '▸ Earlier messages'}
          </button>
          {open && (
            <pre
              style={{
                margin: '8px 0 0',
                padding: 12,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                fontFamily: 'inherit',
                fontSize: 13,
                lineHeight: 1.5,
                color: 'var(--color-text-secondary)',
                background: 'var(--color-surface-subtle)',
                borderRadius: 6,
              }}
            >
              {reply.earlierMessages}
            </pre>
          )}
        </div>
      )}
    </section>
  );
}
