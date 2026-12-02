import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Hono } from 'hono';
import { chain } from './helpers/db-chain.js';

const select = vi.fn();
const insert = vi.fn();
const update = vi.fn();
const del = vi.fn();
const queueAdd = vi.fn();
const checkFeature = vi.fn();

/** The connector calls safeFetch; these tests stub the global fetch, so safeFetch hands the call to it. */
vi.mock('../lib/safe-fetch.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  safeFetch: (url: string, init?: object) => globalThis.fetch(url, init),
}));

vi.mock('bullmq', () => ({
  Queue: class {
    add = queueAdd;
  },
}));
vi.mock('../database.js', () => ({ getDb: () => ({ select, insert, update, delete: del }) }));
vi.mock('../middleware/plan-limits.js', () => ({ checkFeature }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    await next();
  },
}));

const { agentTriggersRoute } = await import('../routes/agent-triggers.js');
const app = new Hono().route('/api/agent-triggers', agentTriggersRoute);
const T = '44444444-4444-4444-8444-444444444444';
const S = '55555555-5555-4555-8555-555555555555';
const send = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  app.request(`/api/agent-triggers${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
const trigger = {
  id: T,
  orgId: 'org-1',
  name: 'Pager',
  source: 'pagerduty',
  spaceId: S,
  webhookUrl: 'https://app.example/api/agent-triggers/webhook/x',
  webhookSecret: 'abcdef123456',
  autoApprove: false,
  lastFiredAt: null,
  createdAt: new Date('2026-01-01'),
};

beforeEach(() => {
  vi.clearAllMocks();
  queueAdd.mockResolvedValue({ id: 'job-1' });
});
afterEach(() => vi.unstubAllGlobals());

describe('POST /webhook/:id (public)', () => {
  it('404s for an unknown trigger and 401s for a missing, wrong or different-length secret, queuing nothing', async () => {
    select.mockReturnValueOnce(chain([]).builder);
    expect((await send('POST', `/webhook/${T}`, {})).status).toBe(404);
    select.mockReturnValue(chain([trigger]).builder);
    expect((await send('POST', `/webhook/${T}`, {})).status).toBe(401);
    expect((await send('POST', `/webhook/${T}`, {}, { 'X-ChannelOps-Secret': 'abcdef123457' })).status).toBe(401);
    expect((await send('POST', `/webhook/${T}`, {}, { 'X-ChannelOps-Secret': 'short' })).status).toBe(401);
    expect(queueAdd).not.toHaveBeenCalled();
  });

  it('queues a draft job and records the firing time when the secret matches', async () => {
    select.mockReturnValueOnce(chain([trigger]).builder);
    const { builder, calls } = chain(undefined);
    update.mockReturnValueOnce(builder);
    const res = await send('POST', `/webhook/${T}`, { alert: 1 }, { 'X-ChannelOps-Secret': 'abcdef123456' });
    expect(await res.json()).toEqual({ queued: true, jobId: 'job-1' });
    expect(queueAdd).toHaveBeenCalledWith('draft', { triggerId: T, payload: { alert: 1 } });
    expect(calls.find(([m]) => m === 'set')?.[1][0]).toMatchObject({ lastFiredAt: expect.any(Date) });
  });
});

describe('trigger management', () => {
  it('lists triggers with the secret masked', async () => {
    select.mockReturnValueOnce(chain([trigger]).builder);
    const body = (await (await send('GET', '')).json()) as { triggers: { webhookSecret: string }[] };
    expect(body.triggers[0]?.webhookSecret).toBe('...3456');
  });

  it('creates a trigger only when the plan allows it, then sets its webhook url from the new id', async () => {
    checkFeature.mockRejectedValueOnce(new Error('upgrade'));
    expect((await send('POST', '', { name: 'P', source: 'webhook', spaceId: S })).status).toBe(402);
    expect(insert).not.toHaveBeenCalled();

    checkFeature.mockResolvedValueOnce(undefined);
    const created = chain([{ ...trigger, webhookUrl: 'pending' }]);
    insert.mockReturnValueOnce(created.builder);
    const updated = chain([trigger]);
    update.mockReturnValueOnce(updated.builder);
    const res = await send('POST', '', { name: 'P', source: 'webhook', spaceId: S, webhookSecret: 'mine' });
    expect(res.status).toBe(201);
    expect(created.calls.find(([m]) => m === 'values')?.[1][0]).toMatchObject({
      orgId: 'org-1',
      spaceId: S,
      webhookUrl: 'pending',
      webhookSecret: 'mine',
    });
    expect(updated.calls.find(([m]) => m === 'set')?.[1][0]).toEqual({
      webhookUrl: expect.stringMatching(new RegExp(`/api/agent-triggers/webhook/${T}$`)),
    });
  });

  it('updates and deletes only within the organisation, 404 otherwise', async () => {
    update.mockReturnValueOnce(chain([]).builder);
    expect((await send('PATCH', `/${T}`, { name: 'N' })).status).toBe(404);
    update.mockReturnValueOnce(chain([{ ...trigger, name: 'N' }]).builder);
    expect((await send('PATCH', `/${T}`, { name: 'N' })).status).toBe(200);
    del.mockReturnValueOnce(chain([]).builder);
    expect((await send('DELETE', `/${T}`)).status).toBe(404);
    del.mockReturnValueOnce(chain([{ id: T }]).builder);
    expect(await (await send('DELETE', `/${T}`)).json()).toEqual({ deleted: true });
  });

  it('fires a test event at the trigger url with its secret, and records it', async () => {
    select.mockReturnValueOnce(chain([trigger]).builder);
    update.mockReturnValueOnce(chain(undefined).builder);
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal('fetch', fetchMock);
    const body = (await (await send('POST', `/${T}/test`)).json()) as { ok: boolean; status: string };
    expect(body).toMatchObject({ ok: true, status: 'ok' });
    expect(fetchMock.mock.calls[0]?.[0]).toBe(trigger.webhookUrl);
    expect((fetchMock.mock.calls[0]?.[1] as { headers: Record<string, string> }).headers['X-ChannelOps-Secret']).toBe(
      'abcdef123456',
    );

    select.mockReturnValueOnce(chain([]).builder);
    expect((await send('POST', `/${T}/test`)).status).toBe(404);
  });
});
