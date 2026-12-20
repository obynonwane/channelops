export function SharedTag() {
  return (
    <span
      title="People from another company are in this channel"
      style={{
        fontSize: 11,
        color: 'var(--color-warning)',
        background: 'var(--color-warning-bg, rgba(245,158,11,0.1))',
        padding: '1px 6px',
        borderRadius: 4,
      }}
    >
      Shared
    </span>
  );
}
