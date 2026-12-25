import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

const getEndpointMonitor = vi.fn();
const createMonitorRule = vi.fn();

vi.mock('../database.js', () => ({ getDb: () => ({}) }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    await next();
  },
}));
vi.mock('../repositories/endpoint-monitor-mappings.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getEndpointMonitor,
}));
vi.mock('../repositories/monitor-rules.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createMonitorRule,
}));

vi.mock('../lib/space-access.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  canSeeSpace: async () => true,
  canManageSpace: async () => true,
}));

const { monitorRulesRoute } = await import('../routes/monitor-rules.js');
const app = new Hono().route('/api/monitors', monitorRulesRoute);
const body = {
  name: 'Page me',
  conditions: [{ field: 'status_code', operator: 'eq', value: '500' }],
  destinations: [{ type: 'email', config: { to: 'a@example.com' } }],
};
const create = () =>
  app.request('/api/monitors/mon-1/rules', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

beforeEach(() => vi.clearAllMocks());

describe('POST /api/monitors/:monitorId/rules', () => {
  it("answers 404 and creates nothing when the monitor is not in the caller's organisation", async () => {
    getEndpointMonitor.mockResolvedValueOnce(undefined);
    expect((await create()).status).toBe(404);
    expect(getEndpointMonitor).toHaveBeenCalledWith(expect.anything(), 'org-1', 'mon-1');
    expect(createMonitorRule).not.toHaveBeenCalled();
  });

  it("creates the rule for the organisation's own monitor", async () => {
    getEndpointMonitor.mockResolvedValueOnce({ id: 'mon-1', spaceId: 'space-1' });
    createMonitorRule.mockResolvedValueOnce({ rule: { id: 'r-1' }, conditions: [], destinations: [] });
    expect((await create()).status).toBe(201);
    expect(createMonitorRule).toHaveBeenCalledWith(
      expect.anything(),
      { orgId: 'org-1', spaceId: 'space-1' },
      'mon-1',
      expect.objectContaining({ name: 'Page me' }),
    );
  });
});
