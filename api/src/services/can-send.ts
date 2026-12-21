import { getReadOnlyAt } from '../repositories/orgs.js';
import type { Db } from '../db/index.js';

export const READ_ONLY_MESSAGE =
  'Sending is paused because a payment is overdue. Update the payment method to send again.';

/** A refusal about who an announcement goes to; its message is already plain English. */
export class RecipientError extends Error {}

export class OrgReadOnlyError extends Error {
  constructor() {
    super(READ_ONLY_MESSAGE);
    this.name = 'OrgReadOnlyError';
  }
}

/** The message to show when the organisation may not send, or null when it may. */
export async function readOnlyMessage(db: Db, orgId: string): Promise<string | null> {
  const readOnlyAt = await getReadOnlyAt(db, orgId);
  return readOnlyAt !== null && readOnlyAt <= new Date() ? READ_ONLY_MESSAGE : null;
}

/** Every path that sends a message calls this first. */
export async function assertCanSend(db: Db, orgId: string): Promise<void> {
  if ((await readOnlyMessage(db, orgId)) !== null) throw new OrgReadOnlyError();
}

/** The plain-English answer for a send that threw: 402 when payment is overdue, otherwise 400. */
export function sendFailure(err: unknown): { body: { error: string }; status: 400 | 402 } {
  if (err instanceof OrgReadOnlyError) return { body: { error: err.message }, status: 402 };
  if (err instanceof RecipientError) return { body: { error: err.message }, status: 400 };
  return { body: { error: String(err) }, status: 400 };
}
