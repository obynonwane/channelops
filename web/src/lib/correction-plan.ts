import type { DeliveryRow } from './api';
import { CHAR_LIMITS } from './message-preview';
import { PLATFORM_LABELS } from './platform';

const CORRECTION_PREFIX = 'Correction: ';

export type CorrectionMethod = 'edit' | 'follow_up' | 'both';
export type PlanLabel =
  'Edited in place' | 'Edited in place, new title' | 'New message' | 'New message, with the new title' | 'Not sent';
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

function labelFor(platform: string, method: CorrectionMethod, titleChanged: boolean): PlanLabel {
  const edited = titleChanged ? 'Edited in place, new title' : 'Edited in place';
  const fresh = titleChanged ? 'New message, with the new title' : 'New message';
  if (method === 'follow_up') return fresh;
  if (EDITABLE.has(platform)) return edited;
  return method === 'edit' ? 'Not sent' : fresh;
}

/** What a correction will do on each platform the announcement was delivered to, as the worker will do it. */
export function correctionPlan(delivery: DeliveryRow[], method: CorrectionMethod, titleChanged = false): PlanRow[] {
  const counts = new Map<string, number>();
  for (const row of delivery) {
    if (row.status !== 'sent' || !row.channel) continue;
    counts.set(row.channel.platform, (counts.get(row.channel.platform) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([platform, channels]) => ({
      platform,
      name: PLATFORM_LABELS[platform] ?? platform,
      label: labelFor(platform, method, titleChanged),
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
export function tooLongFor(plan: PlanRow[], length: number, titleLength = 0): PlanRow | undefined {
  return plan.find((row) => {
    const limit = CHAR_LIMITS[row.platform];
    if (row.label === 'Not sent' || limit == null) return false;
    const marker = row.label.startsWith('New message') ? CORRECTION_PREFIX.length : 0;
    return length + titleLength + marker > limit;
  });
}

/** Nothing to send, nothing changed, nobody to send it to, or over a limit. */
export function cannotSend(
  source: string,
  original: string,
  plan: PlanRow[],
  title: { changed: boolean; problem: string | null; length: number } = {
    changed: false,
    problem: null,
    length: 0,
  },
): boolean {
  const empty = !source.trim();
  const unchanged = source.trim() === original.trim() && !title.changed;
  return (
    empty ||
    unchanged ||
    title.problem !== null ||
    plan.every((row) => row.label === 'Not sent') ||
    tooLongFor(plan, source.length, title.length) !== undefined
  );
}

export type TitleState = {
  editable: boolean;
  changed: boolean;
  problem: string | null;
  /** Length of the title the corrected message will carry. */
  length: number;
};

/** Whether the title can be changed, has been, and whether what is typed can be sent. */
export function titleState(original: string, current: string): TitleState {
  const typed = current.trim();
  const kept = original.trim();
  if (original.includes('{{')) return { editable: false, changed: false, problem: null, length: 0 };
  const problem = titleProblem(typed, kept);
  const changed = problem === null && !!typed && typed !== kept;
  return { editable: true, changed, problem, length: changed ? typed.length : kept.length };
}

function titleProblem(typed: string, kept: string): string | null {
  if (typed.includes('{{')) return 'A title cannot contain per-partner details such as a partner name.';
  if (!typed && kept) return 'Enter a title, or leave it as it is.';
  return null;
}
