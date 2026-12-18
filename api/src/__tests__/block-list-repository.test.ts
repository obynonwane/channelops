import { describe, it, expect, vi } from 'vitest';
import { addUnsubscribeBlock } from '../repositories/block-list.js';

function fakeDb(fail = false) {
  const onConflictDoNothing = vi.fn(async () => {
    if (fail) throw new Error('insert failed');
  });
  const values = vi.fn(() => ({ onConflictDoNothing }));
  const db = { insert: vi.fn(() => ({ values })) };
  return { db: db as never, values };
}

describe('addUnsubscribeBlock', () => {
  it('blocks the address for the organisation, ignoring one that is already blocked', async () => {
    const { db, values } = fakeDb();
    await addUnsubscribeBlock(db, 'org-1', 'a@example.com');
    expect(values).toHaveBeenCalledWith({
      orgId: 'org-1',
      identifier: 'a@example.com',
      platform: 'email',
      reason: 'unsubscribe',
    });
  });

  it('lets an insert failure surface', async () => {
    const { db } = fakeDb(true);
    await expect(addUnsubscribeBlock(db, 'org-1', 'a@example.com')).rejects.toThrow('insert failed');
  });
});
