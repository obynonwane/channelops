import { describe, it, expect } from 'vitest';
import { poolOptions } from '../db/pool-options.js';

describe('poolOptions', () => {
  it('closes idle connections and bounds the wait for a new one by default', () => {
    expect(poolOptions({})).toEqual({ prepare: false, idle_timeout: 20, connect_timeout: 10 });
  });

  it('reads the timeouts from the environment', () => {
    expect(poolOptions({ DB_IDLE_TIMEOUT_SECONDS: '5', DB_CONNECT_TIMEOUT_SECONDS: '3' })).toMatchObject({
      idle_timeout: 5,
      connect_timeout: 3,
    });
  });

  it('ignores a value that is not a positive number', () => {
    expect(poolOptions({ DB_IDLE_TIMEOUT_SECONDS: 'soon', DB_CONNECT_TIMEOUT_SECONDS: '0' })).toMatchObject({
      idle_timeout: 20,
      connect_timeout: 10,
    });
  });

  it('leaves the connection maximum age to the library unless set, and then retires at that age', () => {
    expect(poolOptions({})).not.toHaveProperty('max_lifetime');
    expect(poolOptions({ DB_MAX_LIFETIME_SECONDS: '600' })).toMatchObject({ max_lifetime: 600 });
    expect(poolOptions({ DB_MAX_LIFETIME_SECONDS: 'never' })).not.toHaveProperty('max_lifetime');
    expect(poolOptions({ DB_MAX_LIFETIME_SECONDS: '-5' })).not.toHaveProperty('max_lifetime');
  });

  it('caps the pool size when asked', () => {
    expect(poolOptions({}, 4)).toMatchObject({ max: 4 });
  });
});
