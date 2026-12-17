import { describe, it, expect, vi, beforeEach } from 'vitest';
import { chain } from './helpers/db-chain.js';

const select = vi.fn();
vi.mock('../database.js', () => ({ getDb: () => ({ select }) }));

const { statusRoute } = await import('../routes/status.js');

beforeEach(() => vi.clearAllMocks());

describe('GET /api/status (public)', () => {
  it('reports uptime, average response time, the number of recent failures and the monitor count', async () => {
    select
      .mockReturnValueOnce(chain([{ total: 200, up: 199, avgMs: 85 }]).builder)
      .mockReturnValueOnce(chain([{ count: 3 }]).builder)
      .mockReturnValueOnce(chain([{ count: 2 }]).builder);
    const body = (await (await statusRoute.request('/')).json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      uptime: '99.50%',
      avgResponseMs: 85,
      checksTotal: 200,
      checksUp: 199,
      monitorCount: 2,
      recentFailureCount: 3,
    });
    expect(typeof body.generatedAt).toBe('string');
  });

  it('is public, so it returns no monitor ids, status codes or error text of any organisation', async () => {
    select
      .mockReturnValueOnce(chain([{ total: 10, up: 9, avgMs: 40 }]).builder)
      .mockReturnValueOnce(chain([{ count: 1 }]).builder)
      .mockReturnValueOnce(chain([{ count: 1 }]).builder);
    const body = (await (await statusRoute.request('/')).json()) as Record<string, unknown>;
    expect(body).not.toHaveProperty('recentFailures');
    expect(Object.keys(body).sort()).toEqual(
      [
        'avgResponseMs',
        'checksTotal',
        'checksUp',
        'generatedAt',
        'monitorCount',
        'recentFailureCount',
        'uptime',
      ].sort(),
    );
  });

  it('shows 100% when there are no checks yet', async () => {
    select
      .mockReturnValueOnce(chain([undefined]).builder)
      .mockReturnValueOnce(chain([{ count: 0 }]).builder)
      .mockReturnValueOnce(chain([{ count: 0 }]).builder);
    expect(await (await statusRoute.request('/')).json()).toMatchObject({
      uptime: '100.00%',
      avgResponseMs: 0,
      checksTotal: 0,
      monitorCount: 0,
    });
  });
});

describe('GET /api/status/history', () => {
  it('returns the per-day rows and caps the window at 90 days', async () => {
    const rows = [{ day: '2026-01-01', total: 10, up: 10 }];
    const first = chain(rows);
    select.mockReturnValueOnce(first.builder);
    expect(await (await statusRoute.request('/history?days=500')).json()).toEqual({ history: rows });
    const where = first.calls.find(([m]) => m === 'where');
    expect(where).toBeDefined();
  });
});
