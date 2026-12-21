import { PageContainer } from '../../../components/PageContainer';

export default function SegmentsLoading() {
  return (
    <PageContainer>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 }}>
        <div className="skeleton" style={{ width: 120, height: 24 }} />
        <div className="skeleton" style={{ width: 130, height: 36, borderRadius: 8 }} />
      </div>
      {[...Array(4)].map((_, i) => (
        <div
          key={i}
          style={{
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: 10,
            padding: '18px 22px',
            marginBottom: 10,
            display: 'flex',
            alignItems: 'center',
            gap: 16,
          }}
        >
          <div style={{ flex: 1 }}>
            <div className="skeleton" style={{ width: '50%', height: 15, marginBottom: 8 }} />
            <div className="skeleton" style={{ width: '70%', height: 12 }} />
          </div>
          <div className="skeleton" style={{ width: 48, height: 22, borderRadius: 11 }} />
          <div className="skeleton" style={{ width: 80, height: 30, borderRadius: 6 }} />
        </div>
      ))}
    </PageContainer>
  );
}
