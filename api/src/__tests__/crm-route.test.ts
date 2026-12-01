import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Hono } from 'hono';
import { chain } from './helpers/db-chain.js';

const q = { crmConnections: { findFirst: vi.fn(), findMany: vi.fn() } };
const insert = vi.fn();
const update = vi.fn();
const del = vi.fn();
const queueAdd = vi.fn();

vi.mock('bullmq', () => ({
  Queue: class {
    add = queueAdd;
  },
}));
vi.mock('../database.js', () => ({ getDb: () => ({ query: q, insert, update, delete: del }) }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    await next();
  },
}));

const { crmRoute } = await import('../routes/crm.js');
const app = new Hono().route('/api/crm', crmRoute);
const send = (method: string, path: string, body?: unknown) =>
  app.request(`/api/crm${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
const setOf = (calls: [string, unknown[]][]) => calls.find(([m]) => m === 'set')?.[1][0];
const valuesOf = (calls: [string, unknown[]][]) => calls.find(([m]) => m === 'values')?.[1][0];
const location = (res: Response) => res.headers.get('location') ?? '';

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('HUBSPOT_CLIENT_ID', 'hub-id');
  vi.stubEnv('HUBSPOT_CLIENT_SECRET', 'hub-secret');
  vi.stubEnv('APP_URL', 'https://app.example.com');
  insert.mockImplementation(() => chain(undefined).builder);
  update.mockImplementation(() => chain(undefined).builder);
  del.mockImplementation(() => chain(undefined).builder);
});
afterEach(() => vi.unstubAllGlobals());

describe('listing and disconnecting', () => {
  it("lists the organisation's connections without their tokens", async () => {
    q.crmConnections.findMany.mockResolvedValueOnce([{ id: 'c-1', provider: 'hubspot', status: 'connected' }]);
    expect(await (await send('GET', '')).json()).toEqual({
      connections: [{ id: 'c-1', provider: 'hubspot', status: 'connected' }],
    });
    expect(q.crmConnections.findMany.mock.calls[0]?.[0].columns).toEqual({
      id: true,
      provider: true,
      status: true,
      lastSyncedAt: true,
      createdAt: true,
    });
  });

  it('refuses an unknown provider and removes a known one', async () => {
    expect((await send('POST', '/zendesk/disconnect')).status).toBe(400);
    expect(del).not.toHaveBeenCalled();
    expect((await send('POST', '/airtable/disconnect')).status).toBe(200);
    expect(del).toHaveBeenCalledTimes(1);
  });
});

describe('connecting', () => {
  it('Airtable: checks the token first, then stores it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({ ok: false, json: async () => ({ error: { message: 'Bad token' } }) }),
    );
    const bad = await send('POST', '/airtable/connect', { accessToken: 't', baseId: 'b', tableName: 'T' });
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { error: string }).error).toBe('Bad token');
    expect(insert).not.toHaveBeenCalled();

    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: true }));
    const { builder, calls } = chain(undefined);
    insert.mockReturnValueOnce(builder);
    expect((await send('POST', '/airtable/connect', { accessToken: 't', baseId: 'b', tableName: 'T' })).status).toBe(
      200,
    );
    expect(valuesOf(calls)).toEqual({
      orgId: 'org-1',
      provider: 'airtable',
      status: 'connected',
      meta: { access_token: 't', base_id: 'b', table_name: 'T' },
    });
    expect(calls.some(([m]) => m === 'onConflictDoUpdate')).toBe(true);
  });

  it('OAuth: refuses an unknown provider, one that is not configured, and otherwise returns the sign-in address', async () => {
    expect((await send('POST', '/zendesk/connect')).status).toBe(400);
    expect((await send('POST', '/salesforce/connect')).status).toBe(503);
    expect(insert).not.toHaveBeenCalled();

    const { builder, calls } = chain(undefined);
    insert.mockReturnValueOnce(builder);
    const body = (await (await send('POST', '/hubspot/connect')).json()) as { authUrl: string };
    const url = new URL(body.authUrl);
    expect(url.hostname).toBe('app.hubspot.com');
    expect(url.searchParams.get('client_id')).toBe('hub-id');
    expect(url.searchParams.get('state')).toBe('org-1');
    expect(valuesOf(calls)).toEqual({ orgId: 'org-1', provider: 'hubspot', status: 'pending' });
    expect(setOf(calls)).toBeUndefined();
  });
});

describe('OAuth callback', () => {
  const callback = (query: string, provider = 'hubspot') => send('GET', `/${provider}/callback${query}`);

  it('rejects an unknown provider and a missing code or state', async () => {
    expect((await callback('?code=x&state=org-1', 'zendesk')).status).toBe(400);
    expect((await callback('?state=org-1')).status).toBe(400);
    expect((await callback('?code=x')).status).toBe(400);
  });

  it("refuses a state that is another organisation's id, contacting the provider and changing nothing", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const res = await callback('?code=abc&state=org-other');
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('stores the token and sends the user back to the settings page', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ json: async () => ({ access_token: 'tok' }) }));
    const { builder, calls } = chain(undefined);
    insert.mockReturnValueOnce(builder);
    const res = await callback('?code=abc&state=org-1');
    expect(location(res)).toBe('https://app.example.com/settings/crm?connected=hubspot');
    expect(valuesOf(calls)).toEqual({
      orgId: 'org-1',
      provider: 'hubspot',
      status: 'connected',
      meta: { access_token: 'tok' },
    });
  });

  it('marks the connection as failed when the provider gives no token or errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ json: async () => ({}) }));
    const noToken = chain(undefined);
    update.mockReturnValueOnce(noToken.builder);
    expect(location(await callback('?code=abc&state=org-1'))).toContain('error=no_token');
    expect(setOf(noToken.calls)).toEqual({ status: 'error' });

    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('network')));
    const failed = chain(undefined);
    update.mockReturnValueOnce(failed.builder);
    expect(location(await callback('?code=abc&state=org-1'))).toContain('error=oauth_failed');
    expect(setOf(failed.calls)).toEqual({ status: 'error' });
    expect(insert).not.toHaveBeenCalled();
  });

  it('keeps Notion pending until a database is chosen', async () => {
    vi.stubEnv('NOTION_CLIENT_ID', 'n');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ json: async () => ({ access_token: 'tok' }) }));
    const { builder, calls } = chain(undefined);
    insert.mockReturnValueOnce(builder);
    const res = await callback('?code=abc&state=org-1', 'notion');
    expect(location(res)).toBe('https://app.example.com/settings/crm/notion/pick');
    expect(valuesOf(calls)).toMatchObject({ status: 'pending' });
  });
});

describe('Notion database choice', () => {
  const connected = { meta: { access_token: 'tok', other: 1 } };

  it('lists the databases the token can see', async () => {
    q.crmConnections.findFirst.mockResolvedValueOnce(undefined);
    expect((await send('GET', '/notion/databases')).status).toBe(404);
    q.crmConnections.findFirst.mockResolvedValueOnce({ meta: {} });
    expect((await send('GET', '/notion/databases')).status).toBe(400);

    q.crmConnections.findFirst.mockResolvedValueOnce(connected);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce({
        ok: true,
        json: async () => ({ results: [{ id: 'd-1', title: [{ plain_text: 'Partners' }] }, { id: 'd-2' }] }),
      }),
    );
    expect(await (await send('GET', '/notion/databases')).json()).toEqual({
      databases: [
        { id: 'd-1', name: 'Partners' },
        { id: 'd-2', name: 'Untitled' },
      ],
    });
    q.crmConnections.findFirst.mockResolvedValueOnce(connected);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: false }));
    expect((await send('GET', '/notion/databases')).status).toBe(502);
  });

  it('saves the chosen database next to the existing settings and marks Notion connected', async () => {
    q.crmConnections.findFirst.mockResolvedValueOnce(undefined);
    expect((await send('POST', '/notion/select-database', { databaseId: 'd-1' })).status).toBe(404);
    q.crmConnections.findFirst.mockResolvedValueOnce(connected);
    const { builder, calls } = chain(undefined);
    update.mockReturnValueOnce(builder);
    expect((await send('POST', '/notion/select-database', { databaseId: 'd-1' })).status).toBe(200);
    expect(setOf(calls)).toEqual({ status: 'connected', meta: { access_token: 'tok', other: 1, database_id: 'd-1' } });
  });
});

describe('manual sync', () => {
  it('queues one job per connected CRM, and refuses when none is connected', async () => {
    q.crmConnections.findMany.mockResolvedValueOnce([]);
    expect((await send('POST', '/sync')).status).toBe(400);
    expect(queueAdd).not.toHaveBeenCalled();

    q.crmConnections.findMany.mockResolvedValueOnce([
      { id: 'c-1', provider: 'hubspot' },
      { id: 'c-2', provider: 'airtable' },
    ]);
    expect(await (await send('POST', '/sync')).json()).toEqual({ ok: true, queued: ['hubspot', 'airtable'] });
    expect(queueAdd).toHaveBeenCalledWith('sync', { orgId: 'org-1', provider: 'hubspot', connectionId: 'c-1' });
    expect(queueAdd).toHaveBeenCalledTimes(2);
  });
});
