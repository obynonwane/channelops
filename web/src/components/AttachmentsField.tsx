'use client';

import { useRef, useState } from 'react';

const MAX_FILES = 5;

export type Attachment = { name: string; size: number; type: string; url: string };

type Uploaded = { attachment: Attachment } | { error: string };

async function uploadFile(file: File): Promise<Uploaded> {
  if (file.size > 25 * 1024 * 1024) return { error: `${file.name} exceeds 25 MB` };
  const form = new FormData();
  form.append('file', file);
  const base = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
  try {
    const res = await fetch(`${base}/api/attachments/upload`, { method: 'POST', credentials: 'include', body: form });
    if (!res.ok) {
      const d = (await res.json().catch(() => ({ error: 'Upload failed' }))) as { error?: string };
      return { error: d.error ?? `Failed to upload ${file.name}` };
    }
    const d = (await res.json()) as Attachment;
    return { attachment: { url: d.url, name: d.name, size: d.size, type: d.type } };
  } catch {
    return { error: `Failed to upload ${file.name} — check your connection` };
  }
}

function AttachmentChip({ attachment: a, onRemove }: { attachment: Attachment; onRemove: () => void }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        padding: '5px 10px',
        border: '1px solid var(--color-border)',
        borderRadius: 7,
        fontSize: 12,
        background: 'var(--color-bg)',
      }}
    >
      <span>{a.type.startsWith('image/') ? '🖼' : '📄'}</span>
      <span style={{ color: 'var(--color-text)' }}>{a.name}</span>
      {a.size > 0 && (
        <span style={{ color: 'var(--color-text-muted)' }}>
          {a.size < 1048576 ? `${(a.size / 1024).toFixed(0)}KB` : `${(a.size / 1048576).toFixed(1)}MB`}
        </span>
      )}
      <button
        type="button"
        onClick={onRemove}
        style={{
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          color: 'var(--color-text-muted)',
          fontSize: 16,
          padding: '0 2px',
          lineHeight: 1,
        }}
      >
        ×
      </button>
    </div>
  );
}

export function AttachmentsField({
  value: attachments,
  onChange,
}: {
  value: Attachment[];
  onChange: (next: Attachment[]) => void;
}) {
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const full = attachments.length >= MAX_FILES;
  const locked = uploadingFiles || full;

  return (
    <div style={{ marginBottom: 32 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: '0.07em',
            textTransform: 'uppercase',
            color: 'var(--color-text-secondary)',
          }}
        >
          Attachments
        </span>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={locked}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            padding: '4px 10px',
            fontSize: 12,
            fontWeight: 500,
            border: '1px solid var(--color-border)',
            borderRadius: 6,
            background: 'transparent',
            cursor: locked ? 'not-allowed' : 'pointer',
            color: 'var(--color-text-secondary)',
            opacity: locked ? 0.5 : 1,
          }}
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" />
          </svg>
          {uploadingFiles ? 'Uploading…' : 'Attach file'}
        </button>
        {full && <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>Max 5</span>}
      </div>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,.pdf,.docx,.xlsx,.txt"
        style={{ display: 'none' }}
        onChange={async (e) => {
          const input = e.target;
          const files = Array.from(input.files ?? []);
          if (!files.length) return;
          setUploadingFiles(true);
          setUploadError('');
          let current = attachments;
          for (const file of files.slice(0, Math.max(0, MAX_FILES - attachments.length))) {
            const result = await uploadFile(file);
            if ('error' in result) setUploadError(result.error);
            else {
              current = [...current, result.attachment];
              onChange(current);
            }
          }
          setUploadingFiles(false);
          input.value = '';
        }}
      />
      {uploadError && <div style={{ fontSize: 12, color: 'var(--color-error)', marginBottom: 6 }}>{uploadError}</div>}
      {attachments.length > 0 ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {attachments.map((a, i) => (
            <AttachmentChip key={i} attachment={a} onRemove={() => onChange(attachments.filter((_, j) => j !== i))} />
          ))}
        </div>
      ) : (
        !uploadingFiles && (
          <p style={{ fontSize: 12, color: 'var(--color-text-muted)', margin: 0 }}>
            PNG, JPG, GIF, PDF, DOCX, XLSX · Max 25 MB · Up to 5 files
          </p>
        )
      )}
    </div>
  );
}
