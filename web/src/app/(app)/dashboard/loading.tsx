import { PageContainer } from '../../../components/PageContainer';

export default function DashboardLoading() {
  return (
    <PageContainer>
      {/* Greeting skeleton */}
      <div style={{ marginBottom: 32 }}>
        <div className="skeleton" style={{ width: 240, height: 24, marginBottom: 8 }} />
        <div className="skeleton" style={{ width: 280, height: 16 }} />
      </div>

      {/* Stat cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
          gap: 12,
          marginBottom: 32,
        }}
      >
        {[...Array(4)].map((_, i) => (
          <div
            key={i}
            style={{
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: 10,
              padding: '20px 22px',
              display: 'flex',
              alignItems: 'flex-start',
              gap: 14,
            }}
          >
            <div className="skeleton" style={{ width: 36, height: 36, borderRadius: 8, flexShrink: 0 }} />
            <div style={{ flex: 1 }}>
              <div className="skeleton" style={{ width: 80, height: 11, marginBottom: 10 }} />
              <div className="skeleton" style={{ width: 48, height: 28 }} />
            </div>
          </div>
        ))}
      </div>

      {/* Quick actions */}
      <div style={{ marginBottom: 32 }}>
        <div className="skeleton" style={{ width: 100, height: 16, marginBottom: 12 }} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
          {[...Array(4)].map((_, i) => (
            <div
              key={i}
              style={{
                background: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                borderRadius: 10,
                padding: '18px 20px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 14,
              }}
            >
              <div className="skeleton" style={{ width: 34, height: 34, borderRadius: 8, flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                <div className="skeleton" style={{ width: 120, height: 14, marginBottom: 6 }} />
                <div className="skeleton" style={{ width: '80%', height: 12 }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </PageContainer>
  );
}
