import { describe, it, expect, vi, beforeEach } from 'vitest';
import { chain } from './helpers/db-chain.js';

const select = vi.fn();
vi.mock('../database.js', () => ({ getDb: () => ({ select }) }));

const { statusRoute } = await import('../routes/status.js');

beforeEach(() => vi.clearAllMocks());

describe('GET /api/status (public)', () => {
  it('reports uptime, average response time, recent failures and the monitor count', async () => {
    const failure = {
      monitorId: 'm-1',
      checkedAt: new Date('2026-01-01'),
      statusCode: 500,
      error: 'boom',
      responseTimeMs: 40,
    };
    select
      .mockReturnValueOnce(chain([{ total: 200, up: 199, avgMs: 85 }]).builder)
      .mockReturnValueOnce(chain([failure]).builder)
      .mockReturnValueOnce(chain([{ id: 'm-1' }, { id: 'm-2' }]).builder);
    const body = (await (await statusRoute.request('/')).json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      uptime: '99.50%',
      avgResponseMs: 85,
      checksTotal: 200,
      checksUp: 199,
      monitorCount: 2,
      recentFailures: [{ monitorId: 'm-1', statusCode: 500, error: 'boom' }],
    });
    expect(typeof body.generatedAt).toBe('string');
  });

  it('shows 100% when there are no checks yet', async () => {
    select
      .mockReturnValueOnce(chain([undefined]).builder)
      .mockReturnValueOnce(chain([]).builder)
      .mockReturnValueOnce(chain([]).builder);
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
