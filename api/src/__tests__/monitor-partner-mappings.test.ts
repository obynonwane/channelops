import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { chain } from './helpers/db-chain.js';

const monitorFindFirst = vi.fn();
const partnerFindFirst = vi.fn();
const select = vi.fn();
const insert = vi.fn();
const update = vi.fn();
const del = vi.fn();

vi.mock('../database.js', () => ({
  getDb: () => ({
    query: { endpointMonitors: { findFirst: monitorFindFirst }, partners: { findFirst: partnerFindFirst } },
    select,
    insert,
    update,
    delete: del,
  }),
}));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    await next();
  },
}));

vi.mock('../lib/space-access.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  canSeeSpace: async () => true,
  canManageSpace: async () => true,
}));

const { monitorPartnerMappingsRoute } = await import('../routes/monitor-partner-mappings.js');
const app = new Hono().route('/api/monitors', monitorPartnerMappingsRoute);
const M = '22222222-2222-4222-8222-222222222222';
const P = '33333333-3333-4333-8333-333333333333';
const body = { arrayPath: 'services', idField: 'id', fieldValue: 'a', partnerId: P };
const send = (method: string, path: string, json?: unknown) =>
  app.request(`/api/monitors/${M}/partner-mappings${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(json !== undefined && { body: JSON.stringify(json) }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  partnerFindFirst.mockResolvedValue({ id: P, spaceId: 'space-1' });
});

describe('monitor partner mappings', () => {
  it.each([
    ['GET', '', undefined],
    ['POST', '', body],
    ['PATCH', '/m-1', { fieldValue: 'b' }],
    ['DELETE', '/m-1', undefined],
  ])(
    '%s answers 404 and touches no mapping when the monitor is not in the organisation',
    async (method, path, json) => {
      monitorFindFirst.mockResolvedValueOnce(undefined);
      expect((await send(method, path, json)).status).toBe(404);
      expect(select).not.toHaveBeenCalled();
      expect(insert).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
      expect(del).not.toHaveBeenCalled();
    },
  );

  it('lists the mappings of a monitor in the organisation', async () => {
    monitorFindFirst.mockResolvedValueOnce({ id: M, spaceId: 'space-1' });
    select.mockReturnValueOnce(chain([{ mapping: { id: 'm-1' }, partnerName: 'Alpha Co' }]).builder);
    expect(await (await send('GET', '')).json()).toEqual({ mappings: [{ id: 'm-1', partnerName: 'Alpha Co' }] });
  });

  it('creates or updates a mapping for the monitor', async () => {
    monitorFindFirst.mockResolvedValueOnce({ id: M, spaceId: 'space-1' });
    const { builder, calls } = chain([{ id: 'm-1', ...body }]);
    insert.mockReturnValueOnce(builder);
    const res = await send('POST', '', body);
    expect(res.status).toBe(201);
    expect(calls.find(([m]) => m === 'values')?.[1][0]).toEqual({ monitorId: M, ...body });
    expect(calls.some(([m]) => m === 'onConflictDoUpdate')).toBe(true);
  });

  it.each([
    ['POST', '', body],
    ['PATCH', '/m-1', { partnerId: P }],
  ])(
    '%s answers 404 and saves nothing when the partner belongs to another organisation',
    async (method, path, json) => {
      monitorFindFirst.mockResolvedValueOnce({ id: M, spaceId: 'space-1' });
      partnerFindFirst.mockResolvedValueOnce(undefined);
      const res = await send(method, path, json);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: 'Partner not found' });
      expect(insert).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
    },
  );

  it('does not look up a partner when a change leaves the partner alone', async () => {
    monitorFindFirst.mockResolvedValueOnce({ id: M, spaceId: 'space-1' });
    update.mockReturnValueOnce(chain([{ id: 'm-1' }]).builder);
    expect((await send('PATCH', '/m-1', { fieldValue: 'b' })).status).toBe(200);
    expect(partnerFindFirst).not.toHaveBeenCalled();
  });

  it('answers 404 when the mapping to change or remove does not exist', async () => {
    monitorFindFirst.mockResolvedValue({ id: M, spaceId: 'space-1' });
    update.mockReturnValueOnce(chain([]).builder);
    expect((await send('PATCH', '/m-9', { fieldValue: 'b' })).status).toBe(404);
    del.mockReturnValueOnce(chain([]).builder);
    expect((await send('DELETE', '/m-9')).status).toBe(404);
  });

  it('changes and removes an existing mapping', async () => {
    monitorFindFirst.mockResolvedValue({ id: M, spaceId: 'space-1' });
    update.mockReturnValueOnce(chain([{ id: 'm-1', fieldValue: 'b' }]).builder);
    expect(await (await send('PATCH', '/m-1', { fieldValue: 'b' })).json()).toEqual({
      mapping: { id: 'm-1', fieldValue: 'b' },
    });
    del.mockReturnValueOnce(chain([{ id: 'm-1' }]).builder);
    expect(await (await send('DELETE', '/m-1')).json()).toEqual({ deleted: true });
  });
});
