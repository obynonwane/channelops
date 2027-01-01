import type { DeliveryRow } from './api';
import { CHAR_LIMITS } from './message-preview';
import { PLATFORM_LABELS } from './platform';

export type CorrectionMethod = 'edit' | 'follow_up' | 'both';
export type PlanLabel = 'Edited in place' | 'New message' | 'Not sent';
export type PlanRow = { platform: string; name: string; label: PlanLabel; channels: number };

const EDITABLE = new Set([
  'slack',
  'telegram',
  'discord',
  'teams',
  'google-chat',
  'google_chat',
  'mattermost',
  'rocketchat',
]);

function labelFor(platform: string, method: CorrectionMethod): PlanLabel {
  if (method === 'follow_up') return 'New message';
  if (EDITABLE.has(platform)) return 'Edited in place';
  return method === 'edit' ? 'Not sent' : 'New message';
}

/** What a correction will do on each platform the announcement was delivered to, as the worker will do it. */
export function correctionPlan(delivery: DeliveryRow[], method: CorrectionMethod): PlanRow[] {
  const counts = new Map<string, number>();
  for (const row of delivery) {
    if (row.status !== 'sent' || !row.channel) continue;
    counts.set(row.channel.platform, (counts.get(row.channel.platform) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([platform, channels]) => ({
      platform,
      name: PLATFORM_LABELS[platform] ?? platform,
      label: labelFor(platform, method),
      channels,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export const METHOD_CHOICES: Array<{ value: CorrectionMethod; title: string }> = [
  { value: 'both', title: 'Edit the message, or send a new one where it cannot be edited' },
  { value: 'edit', title: 'Only edit the message' },
  { value: 'follow_up', title: 'Only send a new message' },
];

/** The first platform the correction would reach whose message limit the text is over, if any. */
export function tooLongFor(plan: PlanRow[], length: number): PlanRow | undefined {
  return plan.find((row) => {
    const limit = CHAR_LIMITS[row.platform];
    return row.label !== 'Not sent' && limit != null && length > limit;
  });
}

/** Nothing to send, nothing changed, nobody to send it to, or over a limit. */
export function cannotSend(source: string, original: string, plan: PlanRow[]): boolean {
  const empty = !source.trim();
  const unchanged = source.trim() === original.trim();
  return (
    empty || unchanged || plan.every((row) => row.label === 'Not sent') || tooLongFor(plan, source.length) !== undefined
  );
}
