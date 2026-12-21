import { PageContainer } from '../../../components/PageContainer';

export default function CampaignsLoading() {
  return (
    <PageContainer>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 }}>
        <div className="skeleton" style={{ width: 140, height: 24 }} />
        <div className="skeleton" style={{ width: 140, height: 36, borderRadius: 8 }} />
      </div>
      {[...Array(3)].map((_, i) => (
        <div
          key={i}
          style={{
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: 10,
            padding: '22px 26px',
            marginBottom: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 16 }}>
            <div>
              <div className="skeleton" style={{ width: 200, height: 16, marginBottom: 8 }} />
              <div className="skeleton" style={{ width: 140, height: 12 }} />
            </div>
            <div className="skeleton" style={{ width: 70, height: 24, borderRadius: 12 }} />
          </div>
          <div style={{ display: 'flex', gap: 24 }}>
            {[...Array(4)].map((_, j) => (
              <div key={j}>
                <div className="skeleton" style={{ width: 40, height: 20, marginBottom: 4 }} />
                <div className="skeleton" style={{ width: 60, height: 11 }} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </PageContainer>
  );
}
