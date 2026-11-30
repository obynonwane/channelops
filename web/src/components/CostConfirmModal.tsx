'use client';

interface CostConfirmModalProps {
  whatsappCount: number;
  smsCount: number;
  onConfirm: () => void;
  onCancel: () => void;
}

export function CostConfirmModal({ whatsappCount, smsCount, onConfirm, onCancel }: CostConfirmModalProps) {
  const platforms: { label: string; count: number; rate: string }[] = [];
  if (whatsappCount > 0)
    platforms.push({ label: 'WhatsApp', count: whatsappCount, rate: '~$0.05–$0.15 per conversation' });
  if (smsCount > 0) platforms.push({ label: 'SMS', count: smsCount, rate: '~$0.0079 per message' });

  if (platforms.length === 0) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9000,
        background: 'rgba(0,0,0,0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        style={{
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 14,
          padding: '28px 32px',
          maxWidth: 480,
          width: '100%',
          boxShadow: '0 20px 60px rgba(0,0,0,0.25)',
        }}
      >
        <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--color-text)', marginBottom: 8 }}>Confirm send</h2>
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 20, lineHeight: 1.5 }}>
          This announcement will be sent via {platforms.map((p) => p.label).join(' and ')}.
        </p>

        <div
          style={{
            background: 'var(--color-surface-subtle)',
            border: '1px solid var(--color-border)',
            borderRadius: 9,
            padding: '14px 18px',
            marginBottom: 20,
          }}
        >
          {platforms.map((p) => (
            <div
              key={p.label}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                marginBottom: 8,
                gap: 12,
              }}
            >
              <div>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)' }}>{p.label}</span>
                <span style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginLeft: 6 }}>
                  {p.count} channel{p.count !== 1 ? 's' : ''}
                </span>
              </div>
              <span style={{ fontSize: 12, color: 'var(--color-text-disabled)', whiteSpace: 'nowrap' }}>{p.rate}</span>
            </div>
          ))}
        </div>

        <p style={{ fontSize: 12, color: 'var(--color-text-disabled)', marginBottom: 24, lineHeight: 1.5 }}>
          These charges are billed by your provider (Twilio / Meta), not ChannelOps. Actual costs depend on your
          agreement with your provider.
        </p>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button
            onClick={onCancel}
            style={{
              padding: '8px 20px',
              borderRadius: 7,
              fontSize: 13,
              fontWeight: 500,
              background: 'none',
              border: '1px solid var(--color-border)',
              color: 'var(--color-text)',
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            style={{
              padding: '8px 20px',
              borderRadius: 7,
              fontSize: 13,
              fontWeight: 600,
              background: 'var(--color-brand)',
              border: 'none',
              color: '#fff',
              cursor: 'pointer',
            }}
          >
            Send anyway
          </button>
        </div>
      </div>
    </div>
  );
}
