type Props = { summary: string | null; reason: string | null; reasonId?: string };

export default function SendSummaryLine({ summary, reason, reasonId }: Props) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 13 }}>
      {summary && (
        <span aria-live="polite" style={{ fontWeight: 600, color: 'var(--color-text)' }}>
          {summary}
        </span>
      )}
      <span id={reasonId} style={{ color: 'var(--color-text-secondary)' }}>
        {reason}
      </span>
    </div>
  );
}
