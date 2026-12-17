/**
 * A legal hold's record count must equal the number of items on it, however often an item is added.
 * Requires a live DATABASE_URL; the throwaway organisation is removed in afterAll.
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../database.js';
import { legalHolds } from '../db/index.js';
import { signUpTestOrg, removeTestOrg, createTestPartner, type TestOrg } from './helpers/test-org.js';

vi.mock('../queues.js', () => ({
  announcementQueue: { add: vi.fn() },
  reminderQueue: { add: vi.fn() },
  correctionQueue: { add: vi.fn() },
}));

let org: TestOrg;
let holdId = '';

const addItem = (itemId: string) =>
  org.call('POST', `/api/legal-holds/${holdId}/items`, { itemType: 'partner', itemId });
const recordCount = async () => {
  const [hold] = await getDb().select().from(legalHolds).where(eq(legalHolds.id, holdId));
  return hold?.recordCount;
};

beforeAll(async () => {
  org = await signUpTestOrg('hold-count');
});

beforeEach(async () => {
  const created = await org.call('POST', '/api/legal-holds', { name: 'Case 1' });
  holdId = ((await created.json()) as { id: string }).id;
});

afterAll(async () => {
  await removeTestOrg(org);
});

describe('legal hold record count', () => {
  it('counts an item once however many times it is added', async () => {
    const itemId = await createTestPartner(org);
    expect((await addItem(itemId)).status).toBe(201);
    expect((await addItem(itemId)).status).toBe(201);
    expect(await recordCount()).toBe(1);
  });

  it('counts each different item', async () => {
    expect((await addItem(await createTestPartner(org))).status).toBe(201);
    expect((await addItem(await createTestPartner(org))).status).toBe(201);
    expect(await recordCount()).toBe(2);
  });
});
