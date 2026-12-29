import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { blockList } from '../db/index.js';
import { addBlockedIdentifier, addUnsubscribeBlock, isEmailBlocked } from '../repositories/block-list.js';
import { removeTestOrg, signUpTestOrg, type TestOrg } from './helpers/test-org.js';

const db = getDb();
let org: TestOrg;

beforeAll(async () => {
  org = await signUpTestOrg('block-case');
});
afterAll(async () => {
  await db.delete(blockList).where(eq(blockList.orgId, org.orgId));
  await removeTestOrg(org);
});

describe('an email address on the block list', () => {
  it('is stored lower-case when the recipient unsubscribes with capitals', async () => {
    await addUnsubscribeBlock(db, org.orgId, 'Ada@Example.COM');
    const rows = await db.query.blockList.findMany({ where: (b, { eq }) => eq(b.orgId, org.orgId) });
    expect(rows.map((r) => r.identifier)).toEqual(['ada@example.com']);
  });

  it('is stored lower-case when it is blocked for a bounce, and one entry covers both spellings', async () => {
    await addBlockedIdentifier(db, org.orgId, { identifier: 'Bob@Example.com', platform: 'email', reason: 'bounce' });
    await addBlockedIdentifier(db, org.orgId, { identifier: 'bob@example.com', platform: 'email', reason: 'bounce' });
    const rows = await db.query.blockList.findMany({ where: (b, { eq }) => eq(b.orgId, org.orgId) });
    expect(rows.map((r) => r.identifier).sort()).toEqual(['ada@example.com', 'bob@example.com']);
    expect(await isEmailBlocked(db, org.orgId, 'BOB@example.com')).toBe(true);
  });

  it('keeps a phone number as it is', async () => {
    await addBlockedIdentifier(db, org.orgId, { identifier: '+15550100', platform: 'sms', reason: 'stop' });
    const rows = await db.query.blockList.findMany({ where: (b, { eq }) => eq(b.orgId, org.orgId) });
    expect(rows.map((r) => r.identifier)).toContain('+15550100');
  });
});
