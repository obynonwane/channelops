export type EmailPref = { key: string; events: string[] };

/** The email rows on the notifications page and the api events each one switches. */
export const EMAIL_EVENTS: EmailPref[] = [
  { key: 'send_success', events: ['send_succeeded'] },
  { key: 'send_failure', events: ['send_failed'] },
  { key: 'channel_disconnected', events: ['channel_disconnected'] },
  { key: 'approval_needed', events: ['approval_pending'] },
  { key: 'approval_done', events: ['approval_approved', 'approval_rejected'] },
  { key: 'reminder_fires', events: ['reminder_deadline'] },
  { key: 'credit_request', events: ['credit_request'] },
];

/** A row is on when every event it switches is on. */
export function prefsFromEvents(emailOn: string[]): Record<string, boolean> {
  return Object.fromEntries(EMAIL_EVENTS.map((p) => [p.key, p.events.every((e) => emailOn.includes(e))]));
}

/** The events to save: those of the rows that are on, plus any event the page does not show, left as it was. */
export function eventsFromPrefs(prefs: Record<string, boolean>, previous: string[]): string[] {
  const shown = new Set(EMAIL_EVENTS.flatMap((p) => p.events));
  const kept = previous.filter((e) => !shown.has(e));
  const on = EMAIL_EVENTS.filter((p) => prefs[p.key]).flatMap((p) => p.events);
  return [...kept, ...on];
}
