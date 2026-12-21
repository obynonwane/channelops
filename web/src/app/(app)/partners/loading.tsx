import { PageContainer } from '../../../components/PageContainer';

export default function PartnersLoading() {
  return (
    <PageContainer>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
        <div className="skeleton" style={{ width: 120, height: 24 }} />
        <div style={{ display: 'flex', gap: 10 }}>
          <div className="skeleton" style={{ width: 200, height: 36, borderRadius: 8 }} />
          <div className="skeleton" style={{ width: 120, height: 36, borderRadius: 8 }} />
        </div>
      </div>
      <div
        style={{
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 10,
          overflow: 'hidden',
        }}
      >
        {[...Array(6)].map((_, i) => (
          <div
            key={i}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              padding: '14px 20px',
              borderBottom: i < 5 ? '1px solid var(--color-border)' : 'none',
            }}
          >
            <div className="skeleton" style={{ width: 36, height: 36, borderRadius: '50%', flexShrink: 0 }} />
            <div style={{ flex: 1 }}>
              <div className="skeleton" style={{ width: 160, height: 14, marginBottom: 6 }} />
              <div className="skeleton" style={{ width: 100, height: 11 }} />
            </div>
            <div className="skeleton" style={{ width: 60, height: 22, borderRadius: 11 }} />
          </div>
        ))}
      </div>
    </PageContainer>
  );
}
