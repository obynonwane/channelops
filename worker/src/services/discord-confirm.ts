import { and, eq } from 'drizzle-orm';
import { announcementAcks, announcementConfirmations } from '../db/index.js';
import type { Db } from './discord-ingest.js';
import { markAcknowledged } from './ack-mark.js';

export const REPLY_THANKS = 'Thanks, you are confirmed.';
export const REPLY_ALREADY = 'You already confirmed.';
export const REPLY_CLOSED = 'This confirmation is no longer open.';
export const REPLY_RETRY = 'Something went wrong. Please press Confirm again.';

const NAME_MAX = 80;

type Member = { nick?: string | null; user?: { id?: string; username?: string; global_name?: string | null } };

/** The server nickname, else the Discord display name, else the username. */
export function displayNameOf(member: Member | undefined): string {
  const name = member?.nick || member?.user?.global_name || member?.user?.username || 'A member';
  return Array.from(name).slice(0, NAME_MAX).join('');
}

/**
 * Records one person's press. The first press by a person stores them and, when the channel's confirmation is still
 * pending, marks it confirmed in the same transaction. Returns the text to show only that person.
 */
export async function recordConfirmation(
  db: Db,
  input: { token: string; userId: string; name: string },
): Promise<string> {
  const ack = await db.query.announcementAcks.findFirst({ where: eq(announcementAcks.ackToken, input.token) });
  if (!ack) return REPLY_CLOSED;
  const now = new Date();
  const result = await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(announcementConfirmations)
      .values({
        announcementId: ack.announcementId,
        ackId: ack.id,
        channelId: ack.channelId,
        discordUserId: input.userId,
        displayName: input.name,
        confirmedAt: now,
      })
      .onConflictDoNothing()
      .returning({ id: announcementConfirmations.id });
    if (inserted.length === 0) return 'already' as const;
    if (ack.status === 'pending') {
      const changed = await tx
        .update(announcementAcks)
        .set({ status: 'acknowledged', acknowledgedAt: now, platform: 'discord' })
        .where(and(eq(announcementAcks.id, ack.id), eq(announcementAcks.status, 'pending')))
        .returning({ id: announcementAcks.id });
      return changed.length > 0 ? ('marked' as const) : ('stored' as const);
    }
    return 'stored' as const;
  });
  if (result === 'already') return REPLY_ALREADY;
  // The same code the reaction uses; it also tells integrations when every confirmation is in.
  if (result === 'marked')
    await markAcknowledged(db, ack.id, ack.announcementId, 'discord', now).catch(() =>
      console.error('[discord-gateway] a confirmation was stored but its completion check failed'),
    );
  return REPLY_THANKS;
}
