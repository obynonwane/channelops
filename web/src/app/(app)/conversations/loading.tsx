import { PageContainer } from '../../../components/PageContainer';

export default function ConversationsLoading() {
  return (
    <PageContainer>
      <div style={{ display: 'flex', height: '100%', minHeight: 'calc(100vh - 56px)' }}>
        {/* Conversation list pane */}
        <div
          style={{
            width: 320,
            flexShrink: 0,
            borderRight: '1px solid var(--color-border)',
            background: 'var(--color-surface)',
            padding: '16px 0',
          }}
        >
          <div style={{ padding: '0 16px', marginBottom: 12 }}>
            <div className="skeleton" style={{ width: '100%', height: 34, borderRadius: 6 }} />
          </div>
          {[...Array(8)].map((_, i) => (
            <div
              key={i}
              style={{ padding: '12px 16px', borderBottom: '1px solid var(--color-border)', display: 'flex', gap: 12 }}
            >
              <div className="skeleton" style={{ width: 36, height: 36, borderRadius: '50%', flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                <div className="skeleton" style={{ width: '70%', height: 13, marginBottom: 6 }} />
                <div className="skeleton" style={{ width: '90%', height: 12 }} />
              </div>
            </div>
          ))}
        </div>

        {/* Detail pane */}
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ textAlign: 'center' }}>
            <div className="skeleton" style={{ width: 48, height: 48, borderRadius: '50%', margin: '0 auto 16px' }} />
            <div className="skeleton" style={{ width: 180, height: 16, margin: '0 auto 8px' }} />
            <div className="skeleton" style={{ width: 260, height: 14, margin: '0 auto' }} />
          </div>
        </div>
      </div>
    </PageContainer>
  );
}
