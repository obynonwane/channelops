import { PLATFORM_LABELS } from '../lib/platform';

const HAS_WORKSPACES = new Set(['slack', 'discord']);

/** The workspace or server name to show for a channel, or '' when the platform has none. */
export const workspaceOf = (platform: string, workspaceName?: string | null): string =>
  HAS_WORKSPACES.has(platform) ? (workspaceName?.trim() ?? '') : '';

export function PlatformWithWorkspace({
  platform,
  workspaceName,
}: {
  platform: string;
  workspaceName?: string | null | undefined;
}) {
  const label = PLATFORM_LABELS[platform] ?? platform;
  const name = workspaceOf(platform, workspaceName);
  if (!name) return <>{label}</>;
  return (
    <div style={{ display: 'grid', gap: 1 }}>
      <span>{label}</span>
      <span style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>{name}</span>
    </div>
  );
}
