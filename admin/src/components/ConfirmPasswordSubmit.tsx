const INPUT: React.CSSProperties = {
  display: 'block',
  width: '100%',
  padding: '0.6rem 0.75rem',
  border: '1px solid #D1CEC9',
  borderRadius: 6,
  fontSize: 14,
  boxSizing: 'border-box',
  outline: 'none',
  marginTop: 6,
};

interface Props {
  label: string;
  confirm: string;
  onConfirm: (value: string) => void;
  error: string;
  submitting: boolean;
  idleText: string;
  busyText: string;
}

export function ConfirmPasswordSubmit({ label, confirm, onConfirm, error, submitting, idleText, busyText }: Props) {
  return (
    <>
      <div style={{ marginBottom: '1.25rem' }}>
        <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#333' }}>{label}</label>
        <input
          type="password"
          value={confirm}
          onChange={(e) => onConfirm(e.target.value)}
          required
          autoComplete="new-password"
          placeholder="••••••••••••"
          style={INPUT}
        />
      </div>
      {error && <p style={{ color: '#C84000', fontSize: 13, margin: '0 0 1rem', lineHeight: 1.4 }}>{error}</p>}
      <button
        type="submit"
        disabled={submitting}
        style={{
          width: '100%',
          padding: '0.65rem',
          background: '#C84000',
          color: '#fff',
          border: 'none',
          borderRadius: 6,
          fontSize: 14,
          fontWeight: 700,
          cursor: submitting ? 'not-allowed' : 'pointer',
          opacity: submitting ? 0.7 : 1,
          letterSpacing: '-0.01em',
        }}
      >
        {submitting ? busyText : idleText}
      </button>
    </>
  );
}
