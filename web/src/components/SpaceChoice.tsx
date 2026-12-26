type Props = {
  spaces: { id: string; name: string }[];
  value: string;
  disabled: boolean;
  onChange: (id: string) => void;
};

export default function SpaceChoice({ spaces, value, disabled, onChange }: Props) {
  if (spaces.length === 0) return null;
  if (spaces.length === 1) {
    return (
      <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '0 0 12px' }}>
        Sending in: {spaces[0]!.name}
      </p>
    );
  }
  return (
    <div style={{ marginBottom: 22 }}>
      <label
        htmlFor="compose-space"
        style={{
          display: 'block',
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: '0.07em',
          textTransform: 'uppercase',
          color: 'var(--color-text-secondary)',
          marginBottom: 6,
        }}
      >
        Space
      </label>
      <select
        id="compose-space"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        style={{
          padding: '8px 12px',
          border: '1.5px solid var(--color-border)',
          borderRadius: 8,
          fontSize: 13,
          background: 'var(--color-surface)',
          color: 'var(--color-text)',
          outline: 'none',
          cursor: 'pointer',
          fontFamily: 'inherit',
        }}
      >
        {spaces.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </div>
  );
}
