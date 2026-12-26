type Props = { summary: string; reason: string | null };

export default function SendSummaryLine({ summary, reason }: Props) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 13 }}>
      <span style={{ fontWeight: 600, color: 'var(--color-text)' }}>{summary}</span>
      {reason && <span style={{ color: 'var(--color-text-secondary)' }}>{reason}</span>}
    </div>
  );
}
