/** Plain-text EINs saved before EINs were encrypted are encrypted by the backfill. Requires a live DATABASE_URL. */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { smsRegistrations } from '../db/index.js';
import { decryptSecret } from '../lib/encrypt.js';
import { encryptPlainTextEins } from '../services/sms-registration.js';
import { signUpTestOrg, removeTestOrg, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

let org: TestOrg;
const stored = async () =>
  (await getDb().select().from(smsRegistrations).where(eq(smsRegistrations.orgId, org.orgId)))[0]?.ein;

beforeAll(async () => {
  vi.stubEnv('BYOK_ENCRYPTION_KEY', 'backfill-test-key');
  org = await signUpTestOrg('ein-backfill');
  await getDb().insert(smsRegistrations).values({ orgId: org.orgId, ein: '12-3456789' });
});

afterAll(async () => {
  await getDb().delete(smsRegistrations).where(eq(smsRegistrations.orgId, org.orgId));
  await removeTestOrg(org);
  vi.unstubAllEnvs();
});

describe('encryptPlainTextEins', () => {
  it('encrypts a plain-text EIN so it can be read back with the key', async () => {
    expect(await encryptPlainTextEins(getDb(), org.orgId)).toBe(1);
    const value = (await stored()) ?? '';
    expect(value).not.toContain('12-3456789');
    expect(decryptSecret(value)).toBe('12-3456789');
  });

  it('changes nothing the second time', async () => {
    const before = await stored();
    expect(await encryptPlainTextEins(getDb(), org.orgId)).toBe(0);
    expect(await stored()).toBe(before);
  });
});
