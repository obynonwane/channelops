import type { Db } from '../db/index.js';
import { CREDIT_TYPES, type CreditType } from '../lib/credit-types.js';
import { listActiveMembers, listOrgWallets, listSpendSince } from '../repositories/credit-purchases.js';
import { countPendingRequests } from '../repositories/credit-requests.js';

const DAY = 24 * 3600 * 1000;
const SPEND_WINDOW_DAYS = 30;

type WalletRow = { userId: string | null; creditType: string; allowance: number; topup: number };

function summarise(wallets: WalletRow[], owner: string | null) {
  return CREDIT_TYPES.map((type) => {
    const wallet = wallets.find((w) => w.userId === owner && w.creditType === type);
    return { type, allowance: wallet?.allowance ?? 0, topup: wallet?.topup ?? 0 };
  });
}

/** For owners and admins: the shared reserve, each person's credits and what they spent in the last 30 days. */
export async function getTeamUsage(db: Db, orgId: string, now: Date) {
  const since = new Date(now.getTime() - SPEND_WINDOW_DAYS * DAY);
  const [members, wallets, spend, pendingRequests] = await Promise.all([
    listActiveMembers(db, orgId),
    listOrgWallets(db, orgId),
    listSpendSince(db, orgId, since),
    countPendingRequests(db, { orgId }),
  ]);
  const spentBy = (userId: string | null) =>
    Object.fromEntries(
      CREDIT_TYPES.map((type: CreditType) => [
        type,
        spend.find((s) => s.userId === userId && s.creditType === type)?.spent ?? 0,
      ]),
    );
  return {
    windowDays: SPEND_WINDOW_DAYS,
    pendingRequests,
    reserve: summarise(wallets, null),
    members: members.map((m) => ({ ...m, wallets: summarise(wallets, m.id), spent: spentBy(m.id) })),
  };
}
