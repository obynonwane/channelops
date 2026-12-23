const NOT_MEANT_TO_SEND = new Set(['draft', 'pending_approval', 'cancelled']);
const EARLY_GRACE_MS = 60_000;

/**
 * A queued job outlives a stop or an edit of its announcement, so a live send checks that the announcement is still meant to go
 * out now: not a draft, not waiting for approval, not cancelled, and not scheduled for more than a minute later.
 */
export function skipsLiveSend(announcement: { status: string; sendAt: Date | null }, now: Date = new Date()): boolean {
  if (NOT_MEANT_TO_SEND.has(announcement.status)) return true;
  return (
    announcement.status === 'scheduled' &&
    announcement.sendAt !== null &&
    announcement.sendAt.getTime() > now.getTime() + EARLY_GRACE_MS
  );
}
