import { describe, it, expect, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import { addUnsubscribeBlock } from '../repositories/block-list.js';

const dialect = new PgDialect();

function fakeDb(failOn?: 'execute' | 'insert') {
  const calls: string[] = [];
  const tx = {
    execute: vi.fn(async (query: Parameters<typeof dialect.sqlToQuery>[0]) => {
      if (failOn === 'execute') throw new Error('set_config failed');
      calls.push(dialect.sqlToQuery(query).sql);
    }),
    insert: vi.fn(() => ({
      values: vi.fn(() => ({
        onConflictDoNothing: vi.fn(async () => {
          if (failOn === 'insert') throw new Error('insert failed');
          calls.push('insert');
        }),
      })),
    })),
  };
  const db = { transaction: vi.fn(async (fn: (t: typeof tx) => Promise<void>) => fn(tx)) };
  return { db: db as never, calls, transaction: db.transaction };
}

describe('addUnsubscribeBlock', () => {
  it('sets the org inside one transaction, transaction-local, before the insert', async () => {
    const { db, calls, transaction } = fakeDb();
    await addUnsubscribeBlock(db, 'org-1', 'a@example.com');
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(calls[0]).toContain("set_config('app.org_id'");
    expect(calls[0]).toMatch(/,\s*true\)/);
    expect(calls[1]).toBe('insert');
  });

  it('lets a failure to set the org surface instead of inserting without it', async () => {
    const { db, calls } = fakeDb('execute');
    await expect(addUnsubscribeBlock(db, 'org-1', 'a@example.com')).rejects.toThrow('set_config failed');
    expect(calls).not.toContain('insert');
  });

  it('lets an insert failure surface', async () => {
    const { db } = fakeDb('insert');
    await expect(addUnsubscribeBlock(db, 'org-1', 'a@example.com')).rejects.toThrow('insert failed');
  });
});
