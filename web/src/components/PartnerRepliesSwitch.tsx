'use client';

/** The "See partner replies" switch on a channel row. */
export default function PartnerRepliesSwitch({
  on,
  disabled,
  busy,
  onChange,
}: {
  on: boolean;
  disabled?: boolean | undefined;
  busy?: boolean | undefined;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="See partner replies"
      title={disabled ? 'This channel is send-only' : 'See partner replies'}
      disabled={disabled || busy}
      onClick={() => onChange(!on)}
      style={{
        width: 34,
        height: 20,
        borderRadius: 10,
        border: 'none',
        padding: 2,
        cursor: disabled ? 'not-allowed' : 'pointer',
        background: on ? 'var(--color-accent, #C84000)' : 'var(--color-border)',
        opacity: disabled || busy ? 0.5 : 1,
        display: 'flex',
        justifyContent: on ? 'flex-end' : 'flex-start',
        transition: 'background 150ms',
      }}
    >
      <span style={{ width: 16, height: 16, borderRadius: '50%', background: '#fff' }} />
    </button>
  );
}
