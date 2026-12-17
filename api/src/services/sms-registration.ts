import type { Db } from '../db/index.js';
import { decryptSecret, encryptSecret } from '../lib/encrypt.js';
import { listPlainTextEins, replacePlainTextEin } from '../repositories/admin/sms-registrations.js';

const PLAIN_EIN = /^\d{2}-\d{7}$/;

export const encryptEin = (ein: string) => encryptSecret(ein);

/** Last four digits of a stored EIN, which is encrypted, or plain text in rows saved before it was encrypted. */
function einLast4(stored: string | null | undefined): string | null {
  if (!stored) return null;
  try {
    const ein = PLAIN_EIN.test(stored) ? stored : decryptSecret(stored);
    return ein.slice(-4);
  } catch (err) {
    console.error('[sms-registration] stored EIN cannot be decrypted:', err instanceof Error ? err.message : err);
    return null;
  }
}

/** The registration as any member may see it: the EIN is replaced by its last four digits. */
export function toPublicRegistration<T extends { ein?: string | null }>(registration: T) {
  const { ein, ...rest } = registration;
  return { ...rest, einLast4: einLast4(ein) };
}

/** Encrypts every EIN saved before EINs were encrypted (one organisation's when `orgId` is given). Safe to run again; returns how many rows it changed. */
export async function encryptPlainTextEins(db: Db, orgId?: string): Promise<number> {
  let changed = 0;
  for (const row of await listPlainTextEins(db, orgId)) {
    if (row.ein && (await replacePlainTextEin(db, row.id, row.ein, encryptEin(row.ein)))) changed += 1;
  }
  return changed;
}
