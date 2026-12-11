import { randomUUID } from 'node:crypto';
import type { createDb } from '../db/index.js';
import type { AiTier } from './ai-models.js';
import { aiPrice, creditsEnforced } from './credit-spend.js';
import { refundCredits, spendCredits } from './credit-wallet.js';

type Db = ReturnType<typeof createDb>;

/** An AI call that cannot go ahead for credits; the message is plain text for the person. */
export class AiCreditsError extends Error {}

/**
 * Takes the price of one AI call nobody asked for from the team's shared credits before the call, and gives it
 * back when the call fails. Does nothing until staff switch credits on.
 */
export async function withAiCredits<T>(db: Db, orgId: string, tier: AiTier, run: () => Promise<T>): Promise<T> {
  if (!(await creditsEnforced(db))) return run();
  const price = await aiPrice(db, tier);
  if (price === null) throw new AiCreditsError('No credit price is set for AI help. Ask ChannelOps support.');
  if (price === 0) return run();
  const charge = { orgId, userId: null, type: 'ai', reference: `ai:${randomUUID()}` };
  const result = await spendCredits(db, { ...charge, amount: price });
  if (!result.ok) {
    throw new AiCreditsError(
      `Not enough AI credits: this needs ${price} and your team's shared credits have ${result.balance} (short by ${result.shortBy}). Ask an Org Owner or Org Admin to add credits.`,
    );
  }
  try {
    return await run();
  } catch (err) {
    await refundCredits(db, charge).catch((refundErr: unknown) =>
      console.error(
        '[ai-credits] could not give credits back:',
        refundErr instanceof Error ? refundErr.message : refundErr,
      ),
    );
    throw err;
  }
}
