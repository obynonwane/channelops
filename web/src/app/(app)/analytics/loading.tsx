import { PageContainer } from '../../../components/PageContainer';

export default function AnalyticsLoading() {
  return (
    <PageContainer>
      {/* Header */}
      <div style={{ marginBottom: 28 }}>
        <div className="skeleton" style={{ width: 120, height: 22, marginBottom: 8 }} />
        <div className="skeleton" style={{ width: 320, height: 14 }} />
      </div>

      {/* Stat row */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
          gap: 12,
          marginBottom: 28,
        }}
      >
        {[...Array(4)].map((_, i) => (
          <div
            key={i}
            style={{
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: 10,
              padding: '18px 20px',
            }}
          >
            <div className="skeleton" style={{ width: 80, height: 11, marginBottom: 10 }} />
            <div className="skeleton" style={{ width: 60, height: 28, marginBottom: 6 }} />
            <div className="skeleton" style={{ width: 100, height: 12 }} />
          </div>
        ))}
      </div>

      {/* Chart placeholder */}
      <div
        style={{
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 10,
          padding: '24px',
          marginBottom: 20,
          height: 240,
          display: 'flex',
          alignItems: 'flex-end',
          gap: 8,
        }}
      >
        {[60, 85, 45, 90, 70, 55, 80, 65, 95, 50, 75, 88].map((h, i) => (
          <div key={i} className="skeleton" style={{ flex: 1, height: `${h}%`, borderRadius: '4px 4px 0 0' }} />
        ))}
      </div>

      {/* Table */}
      <div
        style={{
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 10,
          overflow: 'hidden',
        }}
      >
        {[...Array(5)].map((_, i) => (
          <div
            key={i}
            className="table-row"
            style={{ padding: '0 20px', display: 'flex', alignItems: 'center', gap: 16 }}
          >
            <div className="skeleton" style={{ width: 200, height: 13 }} />
            <div className="skeleton" style={{ width: 60, height: 13, marginLeft: 'auto' }} />
            <div className="skeleton" style={{ width: 60, height: 13 }} />
            <div className="skeleton" style={{ width: 60, height: 13 }} />
          </div>
        ))}
      </div>
    </PageContainer>
  );
}
