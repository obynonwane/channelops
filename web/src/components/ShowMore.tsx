'use client';

const format = (n: number) => n.toLocaleString('en-US');

type Props = {
  shown: number;
  total: number | null;
  hasMore: boolean;
  loading: boolean;
  failed: boolean;
  noun: string;
  onMore: () => void;
  onRetry: () => void;
};

export default function ShowMore({ shown, total, hasMore, loading, failed, noun, onMore, onRetry }: Props) {
  const muted = { fontSize: 12, color: 'var(--color-text-secondary)' } as const;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', flexWrap: 'wrap' }}>
      {total !== null && total > 0 && <span style={muted}>{`Showing ${format(shown)} of ${format(total)}`}</span>}
      {failed && (
        <span style={muted}>
          {`Could not load ${noun}. `}
          <button type="button" className="btn" onClick={onRetry}>
            Try again
          </button>
        </span>
      )}
      {hasMore && !failed && (
        <button type="button" className="btn" disabled={loading} onClick={onMore}>
          Show more
        </button>
      )}
    </div>
  );
}
