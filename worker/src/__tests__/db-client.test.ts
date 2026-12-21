import { describe, it, expect, vi, beforeEach } from 'vitest';

const postgresMock = vi.fn((..._args: unknown[]) => ({}));
vi.mock('postgres', () => ({ default: (...args: unknown[]) => postgresMock(...args) }));
vi.mock('drizzle-orm/postgres-js', () => ({ drizzle: () => ({}) }));

import { createDb } from '../db/client.js';

beforeEach(() => postgresMock.mockClear());

describe('createDb', () => {
  it('opens the pool with the idle and connect timeouts', () => {
    createDb('postgres://pool-a');
    expect(postgresMock).toHaveBeenCalledWith(
      'postgres://pool-a',
      expect.objectContaining({ prepare: false, idle_timeout: 20, connect_timeout: 10 }),
    );
  });

  it('reuses one pool per connection string instead of opening one per job', () => {
    const first = createDb('postgres://pool-b');
    const second = createDb('postgres://pool-b');
    expect(second).toBe(first);
    expect(postgresMock.mock.calls.filter((c) => c[0] === 'postgres://pool-b')).toHaveLength(1);
  });
});
