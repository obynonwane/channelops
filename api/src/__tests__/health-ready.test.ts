import { describe, it, expect, vi } from 'vitest';
import { createReadinessRoute, type ReadinessDeps } from '../routes/health.js';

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
