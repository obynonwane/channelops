export type SendSummary = { tone: 'success' | 'warning' | 'error'; text: string };

/** One honest line about a send: how many channels it reached out of how many were targeted. */
export function sendSummary({ sent, failed, total }: { sent: number; failed: number; total: number }): SendSummary {
  if (total === 0) return { tone: 'warning', text: 'No channels were targeted' };
  const channels = (n: number) => `${n} channel${n === 1 ? '' : 's'}`;
  if (sent === 0 && failed > 0) return { tone: 'error', text: `Not sent to any of the ${channels(total)}` };
  if (failed > 0 || sent < total) return { tone: 'warning', text: `Sent to ${sent} of ${channels(total)}` };
  return { tone: 'success', text: total === 1 ? 'Sent to 1 channel' : `Sent to all ${channels(total)}` };
}
