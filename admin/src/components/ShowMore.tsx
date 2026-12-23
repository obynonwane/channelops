'use client';

type Props = { shown: number; total: number | null; hasMore: boolean; loading: boolean; onMore: () => void };

export function ShowMore({ shown, total, hasMore, loading, onMore }: Props) {
  if (shown === 0) return null;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: '0.75rem' }}>
      <span style={{ fontSize: 12, color: '#6B7280' }}>
        {total !== null && hasMore ? `Showing ${shown} of ${total}` : `Showing ${shown}`}
      </span>
      {hasMore && (
        <button
          type="button"
          onClick={onMore}
          disabled={loading}
          style={{
            padding: '0.4rem 0.9rem',
            background: '#fff',
            border: '1px solid #D1CEC9',
            borderRadius: 6,
            fontSize: 13,
            color: '#555',
            cursor: loading ? 'not-allowed' : 'pointer',
            opacity: loading ? 0.6 : 1,
          }}
        >
          {loading ? 'Loading…' : 'Show more'}
        </button>
      )}
    </div>
  );
}
