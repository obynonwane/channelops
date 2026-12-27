import type { Db } from '../db/index.js';
import { readSettingValues } from '../repositories/credit-settings.js';

export const ACTIVE_EMAIL_PROVIDER_KEY = 'active_email_provider';
const FIRST_PROVIDER = 'resend';

export async function readActiveEmailProvider(db: Db): Promise<string> {
  const values = await readSettingValues(db, [ACTIVE_EMAIL_PROVIDER_KEY]);
  return values[ACTIVE_EMAIL_PROVIDER_KEY] || FIRST_PROVIDER;
}
