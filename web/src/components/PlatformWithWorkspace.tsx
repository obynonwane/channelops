import { PLATFORM_LABELS } from '../lib/platform';

const HAS_WORKSPACES = new Set(['slack', 'discord', 'teams']);

export function PlatformWithWorkspace({
  platform,
  workspaceName,
}: {
  platform: string;
  workspaceName?: string | null | undefined;
}) {
  const label = PLATFORM_LABELS[platform] ?? platform;
  const name = workspaceName?.trim();
  if (!name || !HAS_WORKSPACES.has(platform)) return <>{label}</>;
  return (
    <div style={{ display: 'grid', gap: 1 }}>
      <span>{label}</span>
      <span style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>{name}</span>
    </div>
  );
}
