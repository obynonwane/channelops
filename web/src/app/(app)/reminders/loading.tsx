import { PageContainer } from '../../../components/PageContainer';

export default function RemindersLoading() {
  return (
    <PageContainer>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 }}>
        <div className="skeleton" style={{ width: 140, height: 24 }} />
        <div className="skeleton" style={{ width: 120, height: 36, borderRadius: 8 }} />
      </div>
      {[...Array(4)].map((_, i) => (
        <div
          key={i}
          style={{
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: 10,
            padding: '20px 24px',
            marginBottom: 10,
            display: 'flex',
            alignItems: 'center',
            gap: 16,
          }}
        >
          <div className="skeleton" style={{ width: 36, height: 36, borderRadius: 8, flexShrink: 0 }} />
          <div style={{ flex: 1 }}>
            <div className="skeleton" style={{ width: '60%', height: 15, marginBottom: 8 }} />
            <div className="skeleton" style={{ width: '40%', height: 12 }} />
          </div>
          <div className="skeleton" style={{ width: 70, height: 24, borderRadius: 12 }} />
        </div>
      ))}
    </PageContainer>
  );
}
