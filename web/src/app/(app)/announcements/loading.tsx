import { PageContainer } from '../../../components/PageContainer';

export default function AnnouncementsLoading() {
  return (
    <PageContainer>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 }}>
        <div>
          <div className="skeleton" style={{ width: 160, height: 22, marginBottom: 8 }} />
          <div className="skeleton" style={{ width: 260, height: 14 }} />
        </div>
        <div className="skeleton" style={{ width: 140, height: 34, borderRadius: 6 }} />
      </div>

      {/* Filter bar */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
        {[...Array(4)].map((_, i) => (
          <div key={i} className="skeleton" style={{ width: 80, height: 30, borderRadius: 6 }} />
        ))}
      </div>

      {/* Table rows */}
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
            className="table-row"
            style={{ padding: '0 20px', display: 'flex', alignItems: 'center', gap: 16 }}
          >
            <div className="skeleton" style={{ width: 280, height: 14 }} />
            <div className="skeleton" style={{ width: 60, height: 20, borderRadius: 4, marginLeft: 'auto' }} />
            <div className="skeleton" style={{ width: 80, height: 14 }} />
            <div className="skeleton" style={{ width: 90, height: 14 }} />
          </div>
        ))}
      </div>
    </PageContainer>
  );
}
