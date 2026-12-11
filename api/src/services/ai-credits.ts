import { randomUUID } from 'node:crypto';
import type { Db } from '../db/index.js';
import { aiRateClass, type AiTier } from '../lib/ai-models.js';
import { refundCredits, spendCredits } from './credits.js';
import { FALLBACK_COUNTRY, getRate } from './pricing.js';
import { creditsEnforced, notEnoughMessage } from './send-credits.js';

/** An AI call that cannot go ahead for credits; the message is plain text for the person. */
export class AiCreditsError extends Error {}

type Payer = { orgId: string; userId: string | null };

async function shortMessage(db: Db, payer: Payer, short: { needed: number; have: number }): Promise<string> {
  if (payer.userId) return notEnoughMessage(db, { type: 'ai', ...short, payerId: payer.userId });
  return `Not enough AI credits: this needs ${short.needed} and your team's shared credits have ${short.have} (short by ${short.needed - short.have}). Ask an Org Owner or Org Admin to add credits.`;
}

/**
 * Takes the price of one AI call from the person's credits (the team's shared credits when nobody asked for it)
 * before the call, and gives it back when the call fails. Does nothing until staff switch credits on.
 */
export async function withAiCredits<T>(db: Db, payer: Payer, tier: AiTier, run: () => Promise<T>): Promise<T> {
  if (!(await creditsEnforced(db))) return run();
  const rate = await getRate(db, { creditType: 'ai', country: FALLBACK_COUNTRY, category: aiRateClass(tier) });
  if (rate === null) throw new AiCreditsError('No credit price is set for AI help. Ask ChannelOps support.');
  if (rate === 0) return run();
  const charge = { orgId: payer.orgId, userId: payer.userId, type: 'ai' as const, reference: `ai:${randomUUID()}` };
  const result = await spendCredits(db, { ...charge, amount: rate });
  if (!result.ok) {
    throw new AiCreditsError(await shortMessage(db, payer, { needed: rate, have: result.balance }));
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
