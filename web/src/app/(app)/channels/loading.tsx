import { PageContainer } from '../../../components/PageContainer';

export default function ChannelsLoading() {
  return (
    <PageContainer>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 }}>
        <div className="skeleton" style={{ width: 120, height: 24 }} />
        <div className="skeleton" style={{ width: 140, height: 36, borderRadius: 8 }} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
        {[...Array(6)].map((_, i) => (
          <div
            key={i}
            style={{
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: 10,
              padding: '20px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
              <div className="skeleton" style={{ width: 40, height: 40, borderRadius: 8 }} />
              <div>
                <div className="skeleton" style={{ width: 100, height: 14, marginBottom: 6 }} />
                <div className="skeleton" style={{ width: 64, height: 11 }} />
              </div>
            </div>
            <div className="skeleton" style={{ width: '100%', height: 32, borderRadius: 6 }} />
          </div>
        ))}
      </div>
    </PageContainer>
  );
}
