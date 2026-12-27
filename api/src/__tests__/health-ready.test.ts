import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createReadinessRoute, defaultReadinessDeps, type ReadinessDeps } from '../routes/health.js';

function deps(over: Partial<ReadinessDeps> = {}): ReadinessDeps {
  return {
    checkDatabase: async () => {},
    appliedMigrations: async () => ['0001_a', '0002_b'],
    expectedMigrations: () => ['0001_a', '0002_b'],
    checkRedis: async () => {},
    ...over,
  };
}

async function get(d: ReadinessDeps) {
  const res = await createReadinessRoute(d).fetch(new Request('http://localhost/'));
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

beforeEach(() => vi.stubEnv('TENANT_RLS', ''));
afterEach(() => vi.unstubAllEnvs());

describe('GET /health/ready', () => {
  it('is ready when db, migrations and redis are all fine', async () => {
    const { status, body } = await get(deps());
    expect(status).toBe(200);
    expect(body['status']).toBe('ready');
    expect(body['checks']).toEqual({ database: 'ok', migrations: 'ok', redis: 'ok' });
  });

  it('is 503 while migrations are pending, and reports how many', async () => {
    const { status, body } = await get(deps({ appliedMigrations: async () => ['0001_a'] }));
    expect(status).toBe(503);
    expect(body['checks']).toMatchObject({ database: 'ok', migrations: 'fail', redis: 'ok' });
    expect(body['pendingMigrations']).toBe(1);
  });

  it('is 503 when the database is unreachable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { status, body } = await get(
      deps({
        checkDatabase: async () => {
          throw new Error('connect ECONNREFUSED postgres://user:hunter2@host/db');
        },
      }),
    );
    expect(status).toBe(503);
    expect(body['checks']).toMatchObject({ database: 'fail', migrations: 'fail', redis: 'ok' });
    // Connection details and passwords must never appear in the response.
    expect(JSON.stringify(body)).not.toContain('hunter2');
  });

  it('is 503 when redis is unreachable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { status, body } = await get(
      deps({
        checkRedis: async () => {
          throw new Error('boom');
        },
      }),
    );
    expect(status).toBe(503);
    expect(body['checks']).toMatchObject({ database: 'ok', migrations: 'ok', redis: 'fail' });
  });

  it('treats a missing schema_migrations table as not ready', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { status, body } = await get(
      deps({
        appliedMigrations: async () => {
          throw new Error('relation "schema_migrations" does not exist');
        },
      }),
    );
    expect(status).toBe(503);
    expect(body['checks']).toMatchObject({ database: 'ok', migrations: 'fail' });
  });
});

describe('GET /health/ready with TENANT_RLS=on', () => {
  it('is ready when the tenant role is usable', async () => {
    vi.stubEnv('TENANT_RLS', 'on');
    const { status, body } = await get(deps({ tenantRoleReady: async () => true }));
    expect(status).toBe(200);
    expect(body['checks']).toMatchObject({ tenantIsolation: 'ok' });
  });

  it('is not ready when the role is missing or has no grants', async () => {
    vi.stubEnv('TENANT_RLS', 'on');
    const { status, body } = await get(deps({ tenantRoleReady: async () => false }));
    expect(status).toBe(503);
    expect(body['checks']).toMatchObject({ tenantIsolation: 'fail' });
  });

  it('is not ready when the check cannot be run', async () => {
    vi.stubEnv('TENANT_RLS', 'on');
    const { status } = await get(deps({ tenantRoleReady: async () => Promise.reject(new Error('down')) }));
    expect(status).toBe(503);
  });

  it('does not look at the role while the switch is off', async () => {
    const check = vi.fn(async () => false);
    const { status, body } = await get(deps({ tenantRoleReady: check }));
    expect(status).toBe(200);
    expect(check).not.toHaveBeenCalled();
    expect(body['checks']).not.toHaveProperty('tenantIsolation');
  });
});

describe('GET /health/ready when a check fails', () => {
  afterEach(() => vi.restoreAllMocks());

  const failingDb = () => {
    throw new Error('database timed out');
  };

  it('logs what the database sees of our connections, and keeps it out of the response', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { status, body } = await get(
      deps({
        checkDatabase: failingDb,
        describeSessions: async () => 'sessions: 3 idle, 1 active; longest running 41s; pool max 10',
      }),
    );
    expect(status).toBe(503);
    await vi.waitFor(() =>
      expect(log.mock.calls.flat().join(' ')).toContain('sessions: 3 idle, 1 active; longest running 41s; pool max 10'),
    );
    expect(JSON.stringify(body)).not.toContain('sessions');
  });

  it('answers without waiting for the session look', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const never = new Promise<string>(() => {});
    const { status } = await get(deps({ checkDatabase: failingDb, describeSessions: () => never }));
    expect(status).toBe(503);
  });

  it('says so when the sessions cannot be read, and still answers 503', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { status } = await get(
      deps({
        checkDatabase: failingDb,
        describeSessions: async () => {
          throw new Error('connect ETIMEDOUT postgres://user:hunter2@host/db');
        },
      }),
    );
    expect(status).toBe(503);
    await vi.waitFor(() => expect(log.mock.calls.flat().join(' ')).toContain('could not read database sessions'));
    expect(log.mock.calls.flat().join(' ')).not.toContain('hunter2');
  });

  it('does not read sessions when everything is ready', async () => {
    const describeSessions = vi.fn(async () => 'x');
    const { status } = await get(deps({ describeSessions }));
    expect(status).toBe(200);
    expect(describeSessions).not.toHaveBeenCalled();
  });

  it('looks at the sessions once for a burst of failing probes', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const describeSessions = vi.fn(async () => 'x');
    const route = createReadinessRoute(deps({ checkDatabase: failingDb, describeSessions }));
    await route.fetch(new Request('http://localhost/'));
    await route.fetch(new Request('http://localhost/'));
    await route.fetch(new Request('http://localhost/'));
    expect(describeSessions).toHaveBeenCalledTimes(1);
  });

  it('the default look reads this database and closes its connection', async () => {
    const line = await defaultReadinessDeps.describeSessions!();
    expect(line).toMatch(/^database sessions: .*pool max \d+$/);
  });
});
