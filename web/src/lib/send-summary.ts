export type SendSummary = { tone: 'success' | 'warning' | 'error'; text: string };

const skippedNote = (n: number) => (n > 0 ? `, ${n} skipped` : '');

const channelCount = (n: number) => `${n} channel${n === 1 ? '' : 's'}`;

function onlyWaitingRemains(n: { sent: number; failed: number; total: number; skipped: number; waiting: number }) {
  return n.failed === 0 && n.waiting > 0 && n.sent + n.waiting + n.skipped >= n.total;
}

/** One honest line about a send: how many channels it reached out of how many were targeted. */
export function sendSummary({
  sent,
  failed,
  total,
  skipped = 0,
  waiting = 0,
}: {
  sent: number;
  failed: number;
  total: number;
  skipped?: number;
  waiting?: number;
}): SendSummary {
  if (total === 0) return { tone: 'warning', text: 'No channels were targeted' };
  const channels = channelCount;
  if (sent === 0 && failed > 0) return { tone: 'error', text: `Not sent to any of the ${channels(total)}` };
  if (onlyWaitingRemains({ sent, failed, total, skipped, waiting }))
    return { tone: 'success', text: `Sent to ${sent} of ${channels(total)}, ${waiting} waiting for a reply` };
  if (failed > 0 || sent < total)
    return { tone: 'warning', text: `Sent to ${sent} of ${channels(total)}${skippedNote(skipped)}` };
  return { tone: 'success', text: total === 1 ? 'Sent to 1 channel' : `Sent to all ${channels(total)}` };
}
