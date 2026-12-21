import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const postgresMock = vi.fn((..._args: unknown[]) => ({}));
vi.mock('postgres', () => ({ default: (...args: unknown[]) => postgresMock(...args) }));
vi.mock('drizzle-orm/postgres-js', () => ({ drizzle: () => ({}) }));

import { createDb } from '../db/client.js';

beforeEach(() => postgresMock.mockClear());
afterEach(() => vi.unstubAllEnvs());

describe('createDb', () => {
  it('opens the live pool with the idle and connect timeouts', () => {
    vi.stubEnv('VITEST', 'false');
    createDb('postgres://live', 4);
    expect(postgresMock).toHaveBeenCalledWith(
      'postgres://live',
      expect.objectContaining({ prepare: false, idle_timeout: 20, connect_timeout: 10, max: 4 }),
    );
  });

  it('opens the test pool from the same options, capped at 3', () => {
    createDb('postgres://test');
    expect(postgresMock).toHaveBeenCalledWith(
      'postgres://test',
      expect.objectContaining({ prepare: false, idle_timeout: 20, connect_timeout: 10, max: 3 }),
    );
  });
});
