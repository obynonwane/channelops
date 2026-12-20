const TILE_COUNT = 6;

function tileIndex(name: string): number {
  let sum = 0;
  for (const ch of name) sum += ch.charCodeAt(0);
  return (sum % TILE_COUNT) + 1;
}

export function SpaceTile({ name, size = 28 }: { name: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size / 4),
        background: `var(--space-tile-${tileIndex(name)})`,
        color: 'var(--color-surface)',
        fontSize: Math.round(size / 2),
        fontWeight: 700,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      {(name.trim()[0] ?? '?').toUpperCase()}
    </span>
  );
}
