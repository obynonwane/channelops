import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Hono } from 'hono';
import { chain } from './helpers/db-chain.js';

const q = { crmConnections: { findFirst: vi.fn(), findMany: vi.fn() } };
const insert = vi.fn();
const update = vi.fn();
const del = vi.fn();
const queueAdd = vi.fn();
const markUsed = vi.fn();

vi.mock('bullmq', () => ({
  Queue: class {
    add = queueAdd;
  },
}));
vi.mock('../database.js', () => ({ getDb: () => ({ query: q, insert, update, delete: del }) }));
vi.mock('../repositories/oauth-states.js', () => ({ markOAuthStateUsed: markUsed }));
vi.mock('../middleware/org-context.js', () => ({
  orgContext: async (c: { set: (k: string, v: string) => void }, next: () => Promise<void>) => {
    c.set('orgId', 'org-1');
    c.set('userId', 'user-1');
    await next();
  },
}));

const { crmRoute } = await import('../routes/crm.js');
const { generateOAuthState, verifyOAuthState } = await import('../lib/oauth-state.js');
const { encryptSecret, decryptSecret } = await import('../lib/secrets.js');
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
  markUsed.mockResolvedValue(true);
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
    const stored = valuesOf(calls) as { meta: Record<string, string> };
    expect(stored.meta['access_token']).not.toBe('t');
    expect(decryptSecret(stored.meta['access_token']!)).toBe('t');
    expect(valuesOf(calls)).toEqual({
      orgId: 'org-1',
      provider: 'airtable',
      status: 'connected',
      meta: { access_token: stored.meta['access_token'], base_id: 'b', table_name: 'T' },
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
    expect(verifyOAuthState(url.searchParams.get('state') ?? '', 'user-1')).toBe(true);
    expect(verifyOAuthState(url.searchParams.get('state') ?? '', 'user-2')).toBe(false);
    expect(valuesOf(calls)).toEqual({ orgId: 'org-1', provider: 'hubspot', status: 'pending' });
    expect(setOf(calls)).toBeUndefined();
  });
});

describe('OAuth callback', () => {
  const callback = (query: string, provider = 'hubspot') => send('GET', `/${provider}/callback${query}`);
  const state = () => generateOAuthState('user-1');

  it('rejects an unknown provider and a missing code or state', async () => {
    expect((await callback(`?code=x&state=${state()}`, 'zendesk')).status).toBe(400);
    expect((await callback(`?state=${state()}`)).status).toBe(400);
    expect((await callback('?code=x')).status).toBe(400);
  });

  it.each([
    ['a plain organisation id, even the caller’s own', 'org-1'],
    ['another organisation’s id', 'org-other'],
    ['a state signed for a different user', generateOAuthState('user-2')],
    ['a state with a forged signature', Buffer.from('user-1:' + Date.now() + ':deadbeef').toString('base64url')],
  ])('refuses %s as state, contacting the provider and changing nothing', async (_label, badState) => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const res = await callback(`?code=abc&state=${badState}`);
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('refuses a state that was already used, contacting the provider and changing nothing', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    markUsed.mockResolvedValueOnce(false);
    const res = await callback(`?code=abc&state=${state()}`);
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('spends the state only when its signature is good', async () => {
    await callback(`?code=abc&state=${generateOAuthState('user-2')}`);
    expect(markUsed).not.toHaveBeenCalled();
  });

  it('stores the token and sends the user back to the settings page', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ json: async () => ({ access_token: 'tok' }) }));
    const { builder, calls } = chain(undefined);
    insert.mockReturnValueOnce(builder);
    const res = await callback(`?code=abc&state=${state()}`);
    expect(location(res)).toBe('https://app.example.com/settings/crm?connected=hubspot');
    const stored = valuesOf(calls) as { meta: { access_token: string } };
    expect(stored.meta.access_token).not.toBe('tok');
    expect(decryptSecret(stored.meta.access_token)).toBe('tok');
    expect(valuesOf(calls)).toMatchObject({ orgId: 'org-1', provider: 'hubspot', status: 'connected' });
  });

  it('marks the connection as failed when the provider gives no token or errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ json: async () => ({}) }));
    const noToken = chain(undefined);
    update.mockReturnValueOnce(noToken.builder);
    expect(location(await callback(`?code=abc&state=${state()}`))).toContain('error=no_token');
    expect(setOf(noToken.calls)).toEqual({ status: 'error' });

    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('network')));
    const failed = chain(undefined);
    update.mockReturnValueOnce(failed.builder);
    expect(location(await callback(`?code=abc&state=${state()}`))).toContain('error=oauth_failed');
    expect(setOf(failed.calls)).toEqual({ status: 'error' });
    expect(insert).not.toHaveBeenCalled();
  });

  it('keeps Notion pending until a database is chosen', async () => {
    vi.stubEnv('NOTION_CLIENT_ID', 'n');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ json: async () => ({ access_token: 'tok' }) }));
    const { builder, calls } = chain(undefined);
    insert.mockReturnValueOnce(builder);
    const res = await callback(`?code=abc&state=${state()}`, 'notion');
    expect(location(res)).toBe('https://app.example.com/settings/crm/notion/pick');
    expect(valuesOf(calls)).toMatchObject({ status: 'pending' });
  });
});

describe('Notion database choice', () => {
  const connected = { meta: { access_token: 'tok', other: 1 } };

  it('reads a stored token that is encrypted, and still one stored before tokens were encrypted', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ results: [] }) });
    vi.stubGlobal('fetch', fetchMock);
    q.crmConnections.findFirst.mockResolvedValueOnce({ meta: { access_token: encryptSecret('secret-tok') } });
    await send('GET', '/notion/databases');
    q.crmConnections.findFirst.mockResolvedValueOnce({ meta: { access_token: 'legacy-plain-tok' } });
    await send('GET', '/notion/databases');
    expect(
      fetchMock.mock.calls.map((c) => (c[1] as { headers: Record<string, string> }).headers['Authorization']),
    ).toEqual(['Bearer secret-tok', 'Bearer legacy-plain-tok']);
  });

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
